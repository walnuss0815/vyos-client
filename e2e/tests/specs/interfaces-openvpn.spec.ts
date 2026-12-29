import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import {
  addEntry,
  addToList,
  choiceField,
  commitPendingChanges,
  configValue,
  login,
  openDrawer,
  queueDrawer,
  resetConfig,
  setConfig,
  tableRow,
  textField,
  vyosHas,
} from './helpers'

const VRF = 'e2e-ovpn'
const CA = 'e2e-ovpn-ca'
const KEY = 'e2e-ovpn-key'
const SERVER = 'e2e-ovpn-server'
const CLIENT = 'e2e-ovpn-client'
const VTUN = (name: string, ...rest: string[]) => ['interfaces', 'openvpn', name, ...rest]
const PKI = [
  ['pki', 'ca', CA],
  ['pki', 'certificate', SERVER],
  ['pki', 'certificate', CLIENT],
  ['pki', 'openvpn', 'shared-secret', KEY],
]
const PASSWORD = 'e2e-ovpn-password'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  await resetConfig([VTUN('vtun7'), VTUN('vtun8'), VTUN('vtun9')])
  await resetConfig([...PKI, ['vrf', 'name', VRF]])
})

/** The settings for a CA and two certificates from it, created for each run. */
function createCertificates(): string[][] {
  const dir = mkdtempSync(join(tmpdir(), 'vyos-client-openvpn-'))
  const openssl = (...args: string[]) =>
    execFileSync('openssl', args, { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'] })
  const body = (file: string) => readFileSync(join(dir, file), 'utf8').replace(/-----[^-]+-----|\s/g, '')
  try {
    // prettier-ignore
    openssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'ca.key', '-out', 'ca.pem', '-days', '3650',
      '-subj', `/CN=${CA}`, '-addext', 'keyUsage=critical,keyCertSign,cRLSign')
    const leaves = [
      [SERVER, 'serverAuth'],
      [CLIENT, 'clientAuth'],
    ].flatMap(([name, usage]) => {
      writeFileSync(join(dir, 'ext'), `keyUsage=digitalSignature\nextendedKeyUsage=${usage}\n`)
      openssl('req', '-newkey', 'rsa:2048', '-nodes', '-keyout', `${name}.key`, '-out', `${name}.csr`, '-subj', `/CN=${name}`)
      // prettier-ignore
      openssl('x509', '-req', '-in', `${name}.csr`, '-CA', 'ca.pem', '-CAkey', 'ca.key', '-CAcreateserial',
        '-days', '3650', '-extfile', 'ext', '-out', `${name}.pem`)
      return [
        ['pki', 'certificate', name, 'certificate', body(`${name}.pem`)],
        ['pki', 'certificate', name, 'private', 'key', body(`${name}.key`)],
      ]
    })
    return [['pki', 'ca', CA, 'certificate', body('ca.pem')], ...leaves]
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/**
 * Connects a client to a server on the same router over the loopback. The
 * client's end of the tunnel is in a VRF of its own. Next to them is one side of
 * a site-to-site tunnel. Then changes and deletes everything.
 *
 * Safety: the tunnel networks are not used anywhere else, and no route is sent
 * that the REST API needs, so it stays reachable over eth0.
 */
test('connects a client to a server, and shows only a state that it knows', async ({ page }) => {
  test.setTimeout(240_000)
  await setConfig([['vrf', 'name', VRF, 'table', '1077'], ...createCertificates()])
  const hasFallback = await vyosHas(...VTUN('vtun9', 'encryption', 'data-ciphers-fallback'))

  await login(page)
  await page.goto('/pki/key-material')
  let drawer = await openDrawer(page, 'Add OpenVPN key')
  await textField(drawer, 'Name').fill(KEY)
  await textField(drawer, 'Key').fill(
    `-----BEGIN OpenVPN Static key V1----- ${randomBytes(256).toString('hex')} -----END OpenVPN Static key V1-----`,
  )
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/interfaces/openvpn')
  drawer = await openDrawer(page, 'Add OpenVPN interface')
  await textField(drawer, 'Name').fill('vtun7')
  await drawer.getByRole('radio', { name: 'Server' }).check()
  await textField(drawer, 'Port').fill('11947')
  await addToList(drawer, 'Network for the clients', '10.87.0.0/24')
  await choiceField(drawer, 'Certificate').selectOption(SERVER)
  await addToList(drawer, 'CA certificates', CA)
  await textField(await addEntry(drawer, 'network'), 'Network').fill('10.86.0.0/24')
  await addToList(drawer, 'DNS servers', '10.87.0.1')
  await drawer.getByRole('button', { name: 'Addresses of the clients', exact: true }).click()
  await textField(drawer, 'First address').fill('10.87.0.100')
  await textField(drawer, 'Last address').fill('10.87.0.199')
  await drawer.getByRole('button', { name: 'Limits and one-time codes', exact: true }).click()
  await drawer.getByRole('checkbox', { name: 'Only clients with settings of their own' }).check()
  await drawer.getByRole('button', { name: 'More security', exact: true }).click()
  await choiceField(drawer, 'tls-crypt key').selectOption(KEY)
  await drawer.getByRole('button', { name: 'Connection', exact: true }).click()
  await textField(drawer, 'Lost after missing').fill('6')
  await queueDrawer(drawer)

  drawer = await openDrawer(page, 'Add client settings')
  await textField(drawer, 'Name').fill(CLIENT)
  await textField(drawer, 'Fixed address').fill('10.87.0.9')
  await addToList(drawer, 'Networks behind the client', '10.85.0.0/24')
  await queueDrawer(drawer)

  drawer = await openDrawer(page, 'Add OpenVPN interface')
  await textField(drawer, 'Name').fill('vtun8')
  await drawer.getByRole('radio', { name: 'Client' }).check()
  await addToList(drawer, 'Server', '127.0.0.1')
  await textField(drawer, 'Port of the server').fill('11947')
  await choiceField(drawer, 'Certificate').selectOption(CLIENT)
  await addToList(drawer, 'CA certificates', CA)
  await textField(drawer, 'User name').fill('e2e-ovpn-user')
  await textField(drawer, 'Password').fill(PASSWORD)
  await choiceField(drawer, 'VRF').fill(VRF)
  await drawer.getByRole('button', { name: 'More security', exact: true }).click()
  await choiceField(drawer, 'tls-crypt key').selectOption(KEY)
  await drawer.getByRole('button', { name: 'Raw OpenVPN options', exact: true }).click()
  await addToList(drawer, 'Options', 'route-nopull')
  await queueDrawer(drawer)

  drawer = await openDrawer(page, 'Add OpenVPN interface')
  await textField(drawer, 'Name').fill('vtun9')
  await drawer.getByRole('radio', { name: 'Site-to-site' }).check()
  await textField(drawer, 'Port').fill('11949')
  await addToList(drawer, 'Own address in the tunnel', '10.84.0.1')
  await addToList(drawer, 'Other address in the tunnel', '10.84.0.2')
  await choiceField(drawer, 'Certificate').selectOption(SERVER)
  await choiceField(drawer, 'Role').selectOption('passive')
  if (!hasFallback) await choiceField(drawer, 'Cipher').selectOption('')
  await addToList(drawer, 'Fingerprints of the other side', Array(32).fill('AB').join(':'))
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  // OpenVPN writes the list of clients every 30 seconds.
  const clients = page.getByRole('region', { name: 'Clients of vtun7' })
  await expect(async () => {
    await page.goto('/interfaces/openvpn')
    await expect(tableRow(clients, CLIENT)).toContainText(/Connected\s*10\.87\.0\.9\s*127\.0\.0\.1:\d+\s*since 20/, { timeout: 8_000 })
  }).toPass({ timeout: 90_000 })
  await expect(tableRow(page, /^vtun7/)).toContainText('Running')
  await expect(tableRow(page, /^vtun8/)).toContainText('Connected')
  await expect(tableRow(page, /^vtun9/)).toContainText('Unknown')
  await page.goto('/vpn/openvpn')
  await expect(tableRow(page, CLIENT)).toContainText('vtun7')
  await page.goto('/config-tree/set-commands')
  await expect(page.getByText(/vtun8 authentication password/)).toBeVisible()
  await expect(page.getByText(new RegExp(`${PASSWORD}|e2e-ovpn-user`))).toHaveCount(0)

  await page.goto('/interfaces/openvpn')
  drawer = await openDrawer(page, `Edit OpenVPN client ${CLIENT} of vtun7`)
  await drawer.getByRole('checkbox', { name: 'Disabled' }).check()
  await textField(drawer, 'Fixed address').fill('')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Edit OpenVPN interface vtun7')
  await textField(drawer, 'Description').fill('e2e server')
  await textField(drawer, 'First address').fill('')
  await textField(drawer, 'Last address').fill('')
  await choiceField(drawer, 'Traffic through the tunnel').selectOption('local')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Edit OpenVPN interface vtun8')
  for (const secret of ['User name', 'Password']) {
    await drawer.getByRole('button', { name: `Remove ${secret}` }).click()
  }
  await drawer.getByRole('button', { name: 'Connection', exact: true }).click()
  await drawer.getByRole('checkbox', { name: 'Persistent interface' }).check()
  await queueDrawer(drawer)
  // A shared secret instead of certificates.
  drawer = await openDrawer(page, 'Edit OpenVPN interface vtun9')
  await drawer.getByRole('radio', { name: /shared secret/ }).check()
  await choiceField(drawer, 'Shared secret').selectOption(KEY)
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/interfaces/openvpn')
  await expect(tableRow(page, /^vtun7/)).toContainText('e2e server')
  await expect(tableRow(clients, CLIENT)).toContainText('Disabled')
  expect(await configValue(...VTUN('vtun9', 'shared-secret-key'))).toBe(KEY)
  expect(await configValue(...VTUN('vtun8', 'tls', 'certificate'))).toBe(CLIENT)
  // With a persistent interface, "up" doesn't mean connected.
  await expect(tableRow(page, /^vtun8/)).toContainText(/Unknown|Not connected/)

  await page.getByRole('button', { name: `Delete OpenVPN client ${CLIENT} of vtun7` }).click()
  drawer = await openDrawer(page, 'Edit OpenVPN interface vtun7')
  await drawer.getByRole('checkbox', { name: 'Only clients with settings of their own' }).uncheck()
  await queueDrawer(drawer)
  await page.getByRole('button', { name: 'Delete OpenVPN interface vtun8' }).click()
  await page.getByRole('button', { name: 'Delete OpenVPN interface vtun9' }).click()
  await commitPendingChanges(page)
  await page.goto('/interfaces/openvpn')
  await expect(clients).toContainText('No clients yet.')
  await expect(tableRow(page, /^vtun8/)).toHaveCount(0)

  // Another mode takes everything of the old one along.
  drawer = await openDrawer(page, 'Edit OpenVPN interface vtun7')
  await drawer.getByRole('radio', { name: 'Client' }).check()
  await addToList(drawer, 'Server', '127.0.0.1')
  await queueDrawer(drawer)
  await commitPendingChanges(page)
  await page.goto('/interfaces/openvpn')
  await expect(tableRow(page, /^vtun7/)).toContainText('to 127.0.0.1')
  await page.getByRole('button', { name: 'Delete OpenVPN interface vtun7' }).click()
  await commitPendingChanges(page)
  await page.goto('/interfaces/openvpn')
  await expect(page.getByText('No OpenVPN interfaces yet.')).toBeVisible()
})
