import type { Page } from '@playwright/test'
import { createPrivateKey, createPublicKey } from 'node:crypto'
import { expect, test } from './fixtures'
import {
  addEntry,
  addToList,
  choiceField,
  commitPendingChanges,
  configTree,
  configValue,
  login,
  openDrawer,
  queueDrawer,
  resetConfig,
  textField,
  vyosHas,
} from './helpers'

const NAME = 'e2e-generated'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  await resetConfig([
    ['vpn', 'ipsec'],
    ['interfaces', 'macsec', 'macsec6'],
  ])
  await resetConfig([
    ['pki', 'key-pair', NAME],
    ['pki', 'openssh', NAME],
    ['pki', 'openvpn', 'shared-secret', NAME],
  ])
})

/** Opens another page without losing the queued secrets. */
async function follow(page: Page, menu: string, ...links: string[]) {
  await page.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name: menu, exact: true }).click()
  for (const name of links) await page.getByRole('link', { name, exact: true }).click()
}

/** VyOS reads all of them at the commit, and rejects what it can't use. */
test('generates keys and secrets that VyOS accepts', async ({ page }) => {
  // Older versions don't have them.
  const hasPpk = await vyosHas('vpn', 'ipsec', 'authentication', 'ppk', NAME)
  await login(page)
  await page.goto('/pki/key-material')
  const shown: Record<string, string> = {}
  for (const noun of ['key pair', 'OpenSSH key', 'OpenVPN key']) {
    const drawer = await openDrawer(page, `Add ${noun}`)
    await textField(drawer, 'Name').fill(NAME)
    await drawer.getByRole('button', { name: /^Generate/ }).click()
    shown[noun] = await drawer.getByRole('status').locator('p').nth(1).innerText()
    await queueDrawer(drawer)
  }

  await follow(page, 'Interfaces', 'More', 'MACsec')
  let drawer = await openDrawer(page, 'Add MACsec interface')
  await textField(drawer, 'Name').fill('macsec6')
  await choiceField(drawer, 'Interface').fill('eth1')
  await choiceField(drawer, 'Cipher').selectOption('gcm-aes-128')
  await drawer.getByRole('button', { name: 'Generate Key name (CKN)' }).click()
  await drawer.getByRole('button', { name: 'Generate Key (CAK)' }).click()
  await queueDrawer(drawer)

  await follow(page, 'VPN', 'IPsec Crypto Groups')
  drawer = await openDrawer(page, 'Add IKE group')
  await textField(drawer, 'Name').fill('E2E-IKE')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add ESP group')
  await textField(drawer, 'Name').fill('E2E-ESP')
  await queueDrawer(drawer)
  for (const [kind, noun] of Object.entries({ psk: 'pre-shared key', ...(hasPpk && { ppk: 'post-quantum key' }) })) {
    drawer = await openDrawer(page, `Add ${noun}`)
    await textField(drawer, 'Name').fill(NAME)
    await addToList(drawer, 'IDs', '192.0.2.1')
    await drawer.getByRole('button', { name: 'Generate Key' }).click()
    shown[kind] = await drawer.getByRole('status').locator('p').nth(1).innerText()
    await queueDrawer(drawer)
  }
  await page.getByRole('link', { name: 'IPsec Remote Access', exact: true }).click()
  drawer = await openDrawer(page, 'Add connection')
  await textField(drawer, 'Name').fill(NAME)
  await choiceField(drawer, 'Local address').fill('192.0.2.1')
  await choiceField(drawer, 'IKE group').selectOption('E2E-IKE')
  await choiceField(drawer, 'ESP group').selectOption('E2E-ESP')
  await choiceField(drawer, 'Proves who it is with').selectOption('pre-shared-secret')
  await drawer.getByRole('button', { name: 'Generate Pre-shared secret' }).click()
  const user = await addEntry(drawer, 'user')
  await textField(user, 'User name').fill('alice')
  await user.locator('input[type=password]').fill('e2e-vpn-secret')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  const pki = (await configTree('pki')) as Record<string, Record<string, never>>
  const pair = pki['key-pair'][NAME] as { public: { key: string }; private: { key: string } }
  const key = createPrivateKey({ key: Buffer.from(pair.private.key, 'base64'), format: 'der', type: 'pkcs8' })
  expect(createPublicKey(key).export({ format: 'pem', type: 'spki' })).toBe(`${shown['key pair'].trim()}\n`)
  expect(pair.public.key).toBe(shown['key pair'].replace(/-----.*?-----|\s/g, ''))
  const ssh = pki.openssh[NAME] as { public: { key: string; type: string } }
  expect(`${ssh.public.type} ${ssh.public.key}`).toBe(shown['OpenSSH key'])
  expect((pki.openvpn['shared-secret'] as Record<string, unknown>)[NAME]).toEqual({
    key: shown['OpenVPN key'].replace(/-----.*?-----|\s/g, ''),
    version: '1',
  })

  expect(await configValue('vpn', 'ipsec', 'authentication', 'psk', NAME, 'secret')).toBe(shown.psk)
  if (hasPpk) {
    expect(await configValue('vpn', 'ipsec', 'authentication', 'ppk', NAME, 'secret')).toBe(shown.ppk)
  }

  // A new key takes a second click, and replaces the one on the router.
  await page.goto('/pki/key-material')
  drawer = await openDrawer(page, `Edit key pair ${NAME}`)
  await drawer.getByRole('button', { name: 'Generate key pair' }).click()
  await expect(drawer.getByLabel('Private key', { exact: true })).toHaveValue('')
  await drawer.getByRole('button', { name: 'Replace key pair' }).click()
  await expect(drawer.getByRole('status')).toBeVisible()
  await queueDrawer(drawer)
  await commitPendingChanges(page)
  const after = (await configTree('pki', 'key-pair', NAME)) as typeof pair
  expect(after.public.key).not.toBe(pair.public.key)
})
