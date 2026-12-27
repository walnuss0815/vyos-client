import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  addEntry,
  addToList,
  choiceField,
  commitPendingChanges,
  login,
  openDrawer,
  queueDrawer,
  queueSettings,
  removeService,
  resetConfig,
  serviceSwitch,
  settingsForm,
  tableRow,
  textField,
  vyosHas,
} from './helpers'

const CA = 'e2e-vpn-ca'
const CERTIFICATE = 'e2e-vpn-cert'
const KEY_PAIR = 'e2e-vpn-pair'
const SECRET = 'e2e-vpn-secret'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() =>
  resetConfig([
    ['vpn', 'l2tp'],
    ['vpn', 'openconnect'],
    ['vpn', 'ipsec'],
    ['pki', 'ca', CA],
    ['pki', 'certificate', CERTIFICATE],
    ['pki', 'key-pair', KEY_PAIR],
  ]),
)

const pem = { ca: '', certificate: '', key: '', publicKey: '' }

/** Creates the keys for each run, so that none is in the repository. */
test.beforeAll(() => {
  const dir = mkdtempSync(join(tmpdir(), 'vyos-client-vpn-'))
  const openssl = (...args: string[]) =>
    execFileSync('openssl', args, { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'] })
  try {
    // prettier-ignore
    openssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'caKey', '-out', 'ca', '-days', '3650',
      '-subj', '/CN=e2e-vpn-ca', '-addext', 'keyUsage=critical,keyCertSign,cRLSign')
    openssl('req', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'key', '-out', 'request', '-subj', '/CN=vpn.example.com')
    // prettier-ignore
    openssl('x509', '-req', '-in', 'request', '-CA', 'ca', '-CAkey', 'caKey', '-CAcreateserial', '-out', 'certificate',
      '-days', '3650')
    openssl('pkey', '-in', 'key', '-pubout', '-out', 'publicKey')
    for (const name of Object.keys(pem) as (keyof typeof pem)[]) pem[name] = readFileSync(join(dir, name), 'utf8')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

/** Queues a CA, a certificate and a key pair, for the VPN pages to choose. */
async function queueKeys(page: Page) {
  await page.goto('/pki/cas')
  let drawer = await openDrawer(page, 'Add CA')
  await textField(drawer, 'Name').fill(CA)
  await textField(drawer, 'Certificate').fill(pem.ca)
  await queueDrawer(drawer)
  await page.getByRole('link', { name: 'Certificates' }).click()
  drawer = await openDrawer(page, 'Add certificate')
  await textField(drawer, 'Name').fill(CERTIFICATE)
  await textField(drawer, 'Certificate').fill(pem.certificate)
  await drawer.getByLabel('Private key', { exact: true }).fill(pem.key)
  await queueDrawer(drawer)
  await page.getByRole('link', { name: 'Key Material' }).click()
  drawer = await openDrawer(page, 'Add key pair')
  await textField(drawer, 'Name').fill(KEY_PAIR)
  await drawer.getByLabel('Public key', { exact: true }).fill(pem.publicKey)
  await drawer.getByLabel('Private key', { exact: true }).fill(pem.key)
  await queueDrawer(drawer)
  await page.getByRole('link', { name: 'VPN', exact: true }).click()
}

/** Opens another page of the area, without losing the queued secrets. */
async function tab(page: Page, name: string) {
  const link = page.getByRole('navigation', { name: 'VPN', exact: true }).getByRole('link', { name, exact: true })
  await link.click()
  await expect(link).toHaveAttribute('aria-current', 'page')
}

/** The cell with the live state of a peer in the list. */
const stateOf = (page: Page, peer: string): Locator =>
  page.getByRole('row').filter({ has: page.getByRole('link', { name: peer, exact: true }) }).getByRole('cell').nth(1)

/** The live list of the users of a server. */
const connectedUsers = (page: Page) => page.getByRole('region', { name: 'Connected users' })

/**
 * Creates groups, a pre-shared key and two peers in one commit, changes one
 * peer to a certificate, and deletes everything, reading it back from the VM.
 *
 * Safety: the addresses are from the documentation networks, and the VM
 * doesn't have the local one, so it can't reach anyone with it.
 */
test('creates, changes and deletes a site-to-site peer through real VyOS commits', async ({ page }) => {
  const hasPpk = await vyosHas('vpn', 'ipsec', 'authentication', 'ppk', 'e2e-ppk')
  const hasChildless = await vyosHas('vpn', 'ipsec', 'site-to-site', 'peer', 'e2e-peer', 'childless')
  await login(page)
  await queueKeys(page)
  await tab(page, 'IPsec Crypto Groups')
  let drawer = await openDrawer(page, 'Add IKE group')
  await textField(drawer, 'Name').fill('E2E-IKE')
  const proposal = await addEntry(drawer, 'proposal')
  await choiceField(proposal, 'Encryption').selectOption('aes128gcm128')
  await drawer.getByRole('checkbox', { name: 'Check whether the other side still answers' }).check()
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add ESP group')
  await textField(drawer, 'Name').fill('E2E-ESP')
  await choiceField(drawer, 'PFS').selectOption('dh-group19')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add pre-shared key')
  await textField(drawer, 'Name').fill('e2e')
  await addToList(drawer, 'IDs', '192.0.2.1', '203.0.113.1')
  await drawer.locator('input[type=password]').fill(SECRET)
  await queueDrawer(drawer)
  if (hasPpk) {
    drawer = await openDrawer(page, 'Add post-quantum key')
    await textField(drawer, 'Name').fill('e2e-ppk')
    await addToList(drawer, 'IDs', 'e2e-id')
    await drawer.locator('input[type=password]').fill(SECRET)
    await queueDrawer(drawer)
  }

  await tab(page, 'IPsec Site-to-Site')
  drawer = await openDrawer(page, 'Add peer')
  await textField(drawer, 'Name').fill('e2e-peer')
  await textField(drawer, 'Description').fill('e2e')
  await addToList(drawer, 'Remote addresses', '203.0.113.1')
  await choiceField(drawer, 'Local address').fill('192.0.2.1')
  await choiceField(drawer, 'IKE group').selectOption('E2E-IKE')
  await choiceField(drawer, 'ESP group').selectOption('E2E-ESP')
  await choiceField(drawer, 'Method').selectOption('pre-shared-secret')
  const tunnel = await addEntry(drawer, 'tunnel')
  await addToList(tunnel, 'Local networks', '198.51.100.0/25')
  await addToList(tunnel, 'Remote networks', '198.51.100.128/25')
  await queueDrawer(drawer)

  // With keys that are only queued yet.
  drawer = await openDrawer(page, 'Add peer')
  await textField(drawer, 'Name').fill('e2e-rsa')
  await drawer.getByRole('checkbox', { name: 'Disabled' }).first().check()
  await choiceField(drawer, 'Local address').fill('any')
  await choiceField(drawer, 'IKE group').selectOption('E2E-IKE')
  await choiceField(drawer, 'Method').selectOption('rsa')
  await choiceField(drawer, 'Local key').selectOption(KEY_PAIR)
  await choiceField(drawer, 'Remote key').selectOption(KEY_PAIR)
  await choiceField(await addEntry(drawer, 'tunnel'), 'Other ESP group').selectOption('E2E-ESP')
  await queueDrawer(drawer)

  await page.getByRole('link', { name: 'e2e-peer' }).click()
  const form = settingsForm(page, 'IPsec peer e2e-peer')
  await choiceField(form, 'Who connects').selectOption('none')
  if (hasPpk) {
    await form.getByRole('button', { name: 'Post-quantum key', exact: true }).click()
    await choiceField(form, 'Key ID').fill('e2e-id')
  }
  if (hasChildless) await choiceField(form, 'Childless IKE').selectOption('allow')
  await queueSettings(form)
  await commitPendingChanges(page)

  await page.goto('/vpn/ipsec-crypto')
  await expect(tableRow(page, 'E2E-IKE')).toContainText(
    '10: aes256 / sha256 / dh14, 20: aes128gcm128 / sha256 / dh14',
  )
  await expect(tableRow(page, 'E2E-IKE')).toContainText('peer e2e-peer, peer e2e-rsa')
  await expect(tableRow(page, '192.0.2.1, 203.0.113.1')).toContainText('set')
  await expect(page.getByText(SECRET)).toHaveCount(0)

  await tab(page, 'IPsec Site-to-Site')
  // It waits for the other side, and a disabled peer has no state.
  await expect(stateOf(page, 'e2e-peer')).toHaveText('Not connected')
  await expect(stateOf(page, 'e2e-rsa')).toHaveText('')
  await expect(tableRow(page, 'e2e-rsa')).toHaveText(/e2e-rsa\s*Disabled\s*any\s*any\s*rsa\s*router ↔ peer/)
  await page.getByRole('button', { name: 'Delete IPsec peer e2e-rsa' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await expect(tableRow(page, 'e2e-peer')).toContainText('198.51.100.0/25 ↔ 198.51.100.128/25')
  await page.getByRole('link', { name: 'e2e-peer' }).click()
  if (hasPpk) await expect(choiceField(form, 'Key ID')).toHaveValue('e2e-id')
  await choiceField(form, 'Who connects').selectOption('initiate')
  await choiceField(form, 'Method').selectOption('x509')
  await choiceField(form, 'Certificate').selectOption(CERTIFICATE)
  await addToList(form, 'CA certificates', CA)
  if (hasPpk) await choiceField(form, 'Key ID').fill('')
  await choiceField(form, 'Childless IKE').selectOption('')
  await textField(form.getByRole('group', { name: 'tunnel 1' }), 'Remote port').fill('443')
  await queueSettings(form)
  await commitPendingChanges(page)

  await page.goto('/vpn/ipsec-site-to-site/e2e-peer')
  await expect(choiceField(form, 'Certificate')).toHaveValue(CERTIFICATE)
  // Now the router should connect, but nobody answers.
  await expect(tableRow(page.getByRole('region', { name: 'Live status' }), '198.51.100.0/25')).toHaveText(
    /^1\s*Down\s*198\.51\.100\.0\/25 ↔ 198\.51\.100\.128\/25\s*$/,
  )
  await expect(form.getByRole('button', { name: `Remove ${CA}` })).toBeVisible()
  await expect(form.getByRole('button', { name: 'Post-quantum key', exact: true })).toHaveAttribute('aria-expanded', 'false')
  await expect(textField(form.getByRole('group', { name: 'tunnel 1' }), 'Remote port')).toHaveValue('443')

  // The group is still in use until the peer is gone too.
  await tab(page, 'IPsec Crypto Groups')
  await page.getByRole('button', { name: 'Delete IPsec IKE group E2E-IKE' }).click()
  await expect(page.getByRole('dialog')).toContainText('Still used by peer e2e-peer')
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await expect(tableRow(page, 'E2E-IKE')).toContainText('Still in use')
  await tab(page, 'IPsec Site-to-Site')
  await page.getByRole('button', { name: 'Delete IPsec peer e2e-peer' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await commitPendingChanges(page)
  await page.goto('/vpn/ipsec-site-to-site')
  await expect(page.getByText('No site-to-site peers yet.')).toBeVisible()
  await page.goto('/vpn/ipsec-crypto')
  await expect(page.getByText('No IKE groups yet.')).toBeVisible()
  await expect(tableRow(page, 'E2E-ESP')).toContainText('nothing')
})

/**
 * Switches L2TP and OpenConnect on and adds an IKEv2 connection, all in one
 * commit, then changes users, pools and settings, and removes the servers.
 *
 * Safety: the ports are not those of the API or the app, and nothing changes
 * the addresses of the VM.
 */
test('sets up, changes and removes remote access servers through real VyOS commits', async ({ page }) => {
  await login(page)
  await queueKeys(page)

  await tab(page, 'IPsec Crypto Groups')
  let drawer = await openDrawer(page, 'Add IKE group')
  await textField(drawer, 'Name').fill('E2E-IKE')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add ESP group')
  await textField(drawer, 'Name').fill('E2E-ESP')
  await queueDrawer(drawer)
  await tab(page, 'IPsec Remote Access')
  drawer = await openDrawer(page, 'Add address pool')
  await textField(drawer, 'Name').fill('e2e-pool')
  await textField(drawer, 'Network').fill('198.51.100.0/26')
  await addToList(drawer, 'DNS servers', '192.0.2.53')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add connection')
  await textField(drawer, 'Name').fill('e2e-staff')
  await choiceField(drawer, 'Local address').fill('192.0.2.1')
  await choiceField(drawer, 'IKE group').selectOption('E2E-IKE')
  await choiceField(drawer, 'ESP group').selectOption('E2E-ESP')
  await choiceField(drawer, 'Certificate').selectOption(CERTIFICATE)
  await addToList(drawer, 'CA certificates', CA)
  const user = await addEntry(drawer, 'user')
  await textField(user, 'User name').fill('alice')
  await user.locator('input[type=password]').fill(SECRET)
  await addToList(drawer, 'Address pools', 'e2e-pool')
  await queueDrawer(drawer)

  await tab(page, 'L2TP')
  await page.getByRole('button', { name: 'Switch on L2TP' }).click()
  drawer = page.getByRole('dialog')
  await textField(drawer, 'First user').fill('alice')
  await drawer.getByLabel(/^Password/).fill(SECRET)
  await drawer.getByLabel(/^Pre-shared secret/).fill(SECRET)
  await textField(drawer, 'Outside address').fill('192.0.2.1')
  await textField(drawer, 'Gateway address').fill('198.51.100.65')
  await addToList(drawer, 'Addresses for clients', '198.51.100.70-198.51.100.79')
  await queueDrawer(drawer)

  await tab(page, 'OpenConnect')
  await page.getByRole('button', { name: 'Switch on OpenConnect' }).click()
  drawer = page.getByRole('dialog')
  await textField(drawer, 'First user').fill('alice')
  await drawer.getByLabel(/^Password/).fill(SECRET)
  await choiceField(drawer, 'Certificate').selectOption(CERTIFICATE)
  await textField(drawer, 'IPv4 network for clients').fill('198.51.100.128/26')
  await queueDrawer(drawer)
  const openconnect = settingsForm(page, 'OpenConnect')
  await textField(openconnect, 'TCP port').fill('4443')
  await textField(openconnect, 'UDP port').fill('4443')
  await queueSettings(openconnect)
  await expect(connectedUsers(page)).toHaveCount(0)
  await commitPendingChanges(page)

  // The servers run, but nobody is connected.
  for (const server of ['ipsec-remote-access', 'openconnect', 'l2tp']) {
    await page.goto(`/vpn/${server}`)
    await expect(connectedUsers(page)).toContainText('No users are connected.')
  }

  // Users, pools and servers are changed, not deleted and added again.
  await page.goto('/vpn/l2tp')
  await expect(serviceSwitch(page, 'L2TP')).toHaveText(/On\s*Remove/)
  await expect(page.getByText(SECRET)).toHaveCount(0)
  drawer = await openDrawer(page, 'Edit L2TP user alice')
  await textField(drawer, 'Fixed address').fill('198.51.100.90')
  await textField(drawer, 'Upload (kbit/s)').fill('1000')
  await textField(drawer, 'Download (kbit/s)').fill('2000')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add IPv4 pool')
  await textField(drawer, 'Name').fill('more')
  await addToList(drawer, 'Addresses', '198.51.100.96/28')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Edit L2TP IPv4 pool clients')
  await choiceField(drawer, 'Continue with').selectOption('more')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add IPv6 pool')
  await textField(drawer, 'Name').fill('six')
  const prefix = await addEntry(drawer, 'prefix')
  await textField(prefix, 'Prefix').fill('2001:db8::/48')
  await textField(prefix, 'Length for each client').fill('64')
  await queueDrawer(drawer)
  const l2tp = settingsForm(page, 'L2TP')
  await expect(choiceField(l2tp, 'Default IPv4 pool')).toHaveValue('clients')
  await choiceField(l2tp, 'Default IPv6 pool').selectOption('six')
  await l2tp.getByRole('checkbox', { name: 'mschap-v2' }).check()
  await textField(l2tp, 'New connections').fill('10/min')
  await l2tp.getByRole('button', { name: 'PPP and other options' }).click()
  await choiceField(l2tp, 'IPv6').selectOption('allow')
  await queueSettings(l2tp)

  await tab(page, 'OpenConnect')
  drawer = await openDrawer(page, 'Add RADIUS server')
  await textField(drawer, 'Address').fill('192.0.2.9')
  await drawer.locator('input[type=password]').fill(SECRET)
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add accounting server')
  await textField(drawer, 'Address').fill('192.0.2.9')
  await drawer.locator('input[type=password]').fill(SECRET)
  await textField(drawer, 'Port').fill('1646')
  await queueDrawer(drawer)
  await choiceField(openconnect, 'Clients sign in with').selectOption('radius')
  await openconnect.getByRole('checkbox', { name: 'Take the settings of each user from RADIUS' }).check()
  await openconnect.getByRole('checkbox', { name: 'Report sessions to the accounting servers' }).check()
  await addToList(openconnect, 'Routes', '192.0.2.0/24')
  await queueSettings(openconnect)

  await tab(page, 'IPsec Remote Access')
  drawer = await openDrawer(page, 'Edit IPsec connection e2e-staff')
  await choiceField(drawer, 'Proves who it is with').selectOption('pre-shared-secret')
  await drawer.getByLabel(/^Pre-shared secret/).fill(SECRET)
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/vpn/ipsec-remote-access')
  await expect(tableRow(page, 'e2e-staff')).toHaveText(/e2e-staff\s*192\.0\.2\.1\s*eap-mschapv2\s*alice\s*e2e-pool/)
  await page.goto('/vpn/openconnect')
  await expect(choiceField(openconnect, 'Clients sign in with')).toHaveValue('radius')
  await expect(
    openconnect.getByRole('checkbox', { name: 'Take the settings of each user from RADIUS' }),
  ).toBeChecked()
  await expect(textField(openconnect, 'TCP port')).toHaveValue('4443')
  await page.goto('/vpn/l2tp')
  await expect(tableRow(page, 'alice')).toContainText('1000 up, 2000 down (kbit/s)')
  await expect(tableRow(page, '198.51.100.70-198.51.100.79')).toContainText('more')
  await expect(tableRow(page, '2001:db8::/48 (/64 each)')).toBeVisible()
  await expect(l2tp.getByRole('checkbox', { name: 'mschap-v2' })).toBeChecked()

  await removeService(page, 'L2TP')
  await tab(page, 'OpenConnect')
  await removeService(page, 'OpenConnect')
  await tab(page, 'IPsec Settings')
  await removeService(page, 'IPsec')
  await commitPendingChanges(page)
  for (const [path, name] of [
    ['l2tp', 'L2TP'],
    ['openconnect', 'OpenConnect'],
    ['ipsec-settings', 'IPsec'],
  ]) {
    await page.goto(`/vpn/${path}`)
    await expect(serviceSwitch(page, name)).toHaveText(/Off\s*Switch on$/)
  }
})
