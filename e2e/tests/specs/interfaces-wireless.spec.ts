import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  addToList,
  choiceField,
  commitPendingChanges,
  configValue,
  login,
  openDrawer,
  queueDrawer,
  queueSettings,
  resetConfig,
  setConfig,
  settingsForm,
  tableRow,
  textField,
  vyosHas,
} from './helpers'

const VRF = 'e2e-wifi'
const PKI = 'e2e-sstp'
const TASK = ['system', 'task-scheduler', 'task', 'e2e-wifi-cards']
const PASSWORD = 'e2e-wifi-password'
const LOGIN = 'e2e-sstp-password'
const MORE = '/interfaces/more'

/** Runs modprobe on the router. VyOS starts a task within a minute. */
const scheduleModprobe = (args: string) =>
  setConfig([
    [...TASK, 'executable', 'path', '/sbin/modprobe'],
    [...TASK, 'executable', 'arguments', args],
    [...TASK, 'interval', '1m'],
  ])

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  test.setTimeout(400_000)
  await resetConfig([['interfaces', 'bridge', 'br77']])
  await resetConfig([
    ['interfaces', 'wireless'],
    ['interfaces', 'wwan'],
    ['interfaces', 'sstpc'],
    ['interfaces', 'ethernet', 'eth1', 'eapol'],
    TASK,
  ])
  await resetConfig([
    ['system', 'wireless'],
    ['vpn', 'sstp'],
    ['vrf', 'name', VRF],
    ['protocols', 'static', 'route', '10.97.9.0/24'],
  ])
  await resetConfig([
    ['pki', 'ca', PKI],
    ['pki', 'certificate', PKI],
  ])
})

/** A CA and a certificate of it for the server 127.0.0.1, created for each run. */
function createCertificates(): string[][] {
  const dir = mkdtempSync(join(tmpdir(), 'vyos-client-sstp-'))
  const openssl = (...args: string[]) => execFileSync('openssl', args, { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'] })
  const body = (file: string) => readFileSync(join(dir, file), 'utf8').replace(/-----[^-]+-----|\s/g, '')
  try {
    // prettier-ignore
    openssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'ca.key', '-out', 'ca.pem', '-days', '3650',
      '-subj', `/CN=${PKI}`, '-addext', 'keyUsage=critical,keyCertSign,cRLSign')
    openssl('req', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'server.key', '-out', 'server.csr', '-subj', '/CN=127.0.0.1')
    // prettier-ignore
    openssl('x509', '-req', '-in', 'server.csr', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-CAcreateserial', '-days', '3650',
      '-out', 'server.pem')
    return [
      ['pki', 'ca', PKI, 'certificate', body('ca.pem')],
      ['pki', 'certificate', PKI, 'certificate', body('server.pem')],
      ['pki', 'certificate', PKI, 'private', 'key', body('server.key')],
    ]
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** The number of the first simulated card. Linux goes on counting when they are
 * loaded again. */
async function firstCard(): Promise<number> {
  const PROBE = ['interfaces', 'wireless', 'wlan9']
  for (let number = 0; number < 40; number++) {
    try {
      await setConfig([[...PROBE, 'physical-device', `phy${number}`]])
    } catch {
      continue
    }
    await resetConfig([PROBE])
    return number
  }
  throw new Error('the router has no simulated Wi-Fi cards')
}

const network = (page: Page, name: string) => page.getByRole('group', { name: `Wi-Fi network ${name}` })

/** Opens a page again until it shows the state. */
async function waitForState(page: Page, path: string, check: () => Promise<void>) {
  await expect(async () => {
    await page.goto(MORE + path)
    await check()
  }).toPass({ timeout: 90_000 })
}

/**
 * Linux can simulate Wi-Fi cards that reach each other, so an access point and
 * a client on the same router really connect. The client is in a VRF of its own.
 *
 * Safety: nothing of this is on eth0, which the REST API is reached through.
 */
test('connects a client to an access point, and changes and deletes both', async ({ page }) => {
  test.setTimeout(400_000)
  await setConfig([['vrf', 'name', VRF, 'table', '1812']])
  await login(page)

  const interfaces = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/interfaces')
  await page.goto(`${MORE}/wireless`)
  await expect(page.getByText('No Wi-Fi networks yet.')).toBeVisible()
  // A failed attempt can leave the cards behind.
  if (!(await (await interfaces).text()).includes('"hwsim0"')) {
    await expect(page.getByText(/shows no Wi-Fi interface/)).toBeVisible()
    // VyOS only says so itself after its driver for Wi-Fi was loaded once.
    let drawer = await openDrawer(page, 'Add Wi-Fi network')
    await choiceField(drawer, 'Role').selectOption('Client of another Wi-Fi')
    await textField(drawer, 'Network name (SSID)').fill('nowhere')
    await drawer.getByLabel('Wi-Fi password').fill(PASSWORD)
    await queueDrawer(drawer)
    await page.getByRole('button', { name: 'Commit', exact: true }).click()
    await expect(page.getByText(/The router has no Wi-Fi card|PHY "phy0" does not exist/)).toBeVisible({ timeout: 30_000 })
    await page.reload()
    await page.getByRole('button', { name: 'Delete Wi-Fi network wlan0' }).click()

    await scheduleModprobe('mac80211_hwsim radios=2')
    await expect(async () => {
      await page.goto('/interfaces/live')
      await expect(page.getByText('wlan1').first()).toBeVisible({ timeout: 8_000 })
    }).toPass({ timeout: 120_000 })
    await resetConfig([TASK])
  }
  const card = await firstCard()

  await page.goto(`${MORE}/wireless`)
  let drawer = await openDrawer(page, 'Add Wi-Fi network')
  await textField(drawer, 'Name').fill('wlan0')
  await textField(drawer, 'Network name (SSID)').fill('e2e net')
  await drawer.getByLabel('Wi-Fi password').fill(PASSWORD)
  await choiceField(drawer, 'Protection').selectOption('WPA3')
  await choiceField(drawer, 'Wi-Fi card').fill(`phy${card}`)
  await choiceField(drawer, 'Channel').fill('6')
  await addToList(drawer, 'Addresses', '10.97.1.1/24')
  await queueDrawer(drawer)
  await expect(page.getByText(/Choose the country below/)).toBeVisible()
  const country = settingsForm(page, 'Wi-Fi country')
  await choiceField(country, 'Country').selectOption('Germany')
  await queueSettings(country)

  drawer = await openDrawer(page, 'Add Wi-Fi network')
  await textField(drawer, 'Name').fill('wlan1')
  await choiceField(drawer, 'Role').selectOption('Client of another Wi-Fi')
  await textField(drawer, 'Network name (SSID)').fill('e2e net')
  await choiceField(drawer, 'Wi-Fi card').fill(`phy${card + 1}`)
  await choiceField(drawer, 'Protection').selectOption('WPA3')
  await drawer.getByLabel('Wi-Fi password').fill(PASSWORD)
  await addToList(drawer, 'Addresses', '10.97.1.2/24')
  await choiceField(drawer, 'VRF').fill(VRF)
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await waitForState(page, '/wireless', async () => {
    await expect(network(page, 'wlan0')).toContainText('On the air, 1 device', { timeout: 15_000 })
    await expect(network(page, 'wlan1')).toContainText('Connected')
  })
  await expect(tableRow(page, /dBm, good/)).toContainText(/([\da-f]{2}:){5}[\da-f]{2}/)
  await page.goto('/config-tree/set-commands')
  await expect(page.locator('pre')).toContainText('wlan0 security wpa pass')
  await expect(page.locator('pre')).not.toContainText(PASSWORD)

  // On 5 GHz with 80 MHz, in a bridge, and with nearly all other options.
  await page.goto(`${MORE}/wireless`)
  drawer = await openDrawer(page, 'Edit Wi-Fi network wlan0')
  await drawer.getByRole('button', { name: 'Remove 10.97.1.1/24' }).click()
  await choiceField(drawer, 'Band').selectOption('5 GHz, Wi-Fi 5 (ac)')
  await choiceField(drawer, 'Channel').fill('40')
  await choiceField(drawer, 'Channel width').selectOption('80 MHz')
  await drawer.getByRole('button', { name: 'Who can connect' }).click()
  await drawer.getByRole('checkbox', { name: 'Keep devices apart' }).check()
  await textField(drawer, 'Most devices at once').fill('9')
  await addToList(drawer, 'Blocked devices', '02:00:00:00:77:77')
  await drawer.getByRole('button', { name: 'Visibility and range' }).click()
  await drawer.getByRole('checkbox', { name: 'Hide the network name' }).check()
  await textField(drawer, 'Send weaker by (dB)').fill('3')
  await addToList(drawer, 'Ciphers', 'CCMP')
  await drawer.getByRole('button', { name: 'Wi-Fi 4 in detail (HT)' }).click()
  await drawer.getByRole('checkbox', { name: 'With 20 MHz' }).check()
  await queueDrawer(drawer)
  await page.getByRole('main').getByRole('link', { name: 'bridge', exact: true }).click()
  drawer = await openDrawer(page, 'Add bridge')
  await textField(drawer, 'Name').fill('br77')
  await drawer.getByRole('button', { name: 'Add member' }).click()
  await choiceField(drawer, 'Interface').fill('wlan0')
  await addToList(drawer, 'Addresses', '10.97.1.1/24')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  expect(await configValue('interfaces', 'wireless', 'wlan0', 'capabilities', 'vht', 'center-channel-freq', 'freq-1')).toBe('42')
  await waitForState(page, '/wireless', async () => {
    await expect(network(page, 'wlan0')).toContainText('On the air, 1 device', { timeout: 15_000 })
    await expect(network(page, 'wlan0')).toContainText('in bridge br77')
  })

  await page.goto('/interfaces/bridge')
  await page.getByRole('button', { name: 'Delete bridge br77' }).click()
  await page.getByRole('navigation', { name: 'Interfaces' }).getByRole('link', { name: 'More' }).click()
  await page.getByRole('link', { name: 'Wi-Fi', exact: true }).click()
  await page.getByRole('button', { name: 'Delete Wi-Fi network wlan0' }).click()
  await page.getByRole('button', { name: 'Delete Wi-Fi network wlan1' }).click()
  await choiceField(country, 'Country').selectOption('Not set')
  await queueSettings(country)
  await commitPendingChanges(page)
  await expect(page.getByText('No Wi-Fi networks yet.')).toBeVisible()

  // The card is no longer in use, so it can go too.
  await scheduleModprobe('-r mac80211_hwsim')
  await expect(async () => {
    await page.goto('/interfaces/live')
    await expect(page.getByText('eth1').first()).toBeVisible()
    await expect(page.getByText(/^(hwsim|wlan)\d/)).toHaveCount(0)
  }).toPass({ timeout: 120_000 })
})

/**
 * The SSTP client connects to the SSTP server of the same router. No modem and
 * no switch that asks for 802.1X can be simulated, so their settings are only
 * committed.
 */
test('connects to an SSTP server, and commits a mobile connection and 802.1X', async ({ page }) => {
  test.setTimeout(300_000)
  await setConfig(createCertificates())
  const SERVER = ['vpn', 'sstp']
  await setConfig([
    [...SERVER, 'authentication', 'mode', 'local'],
    [...SERVER, 'authentication', 'local-users', 'username', 'e2e', 'password', LOGIN],
    [...SERVER, 'client-ip-pool', 'E2E', 'range', '10.97.8.10-10.97.8.20'],
    [...SERVER, 'default-pool', 'E2E'],
    [...SERVER, 'gateway-address', '10.97.8.1'],
    [...SERVER, 'ssl', 'certificate', PKI],
    [...SERVER, 'ssl', 'ca-certificate', PKI],
    [...SERVER, 'port', '8444'],
  ])
  // 2025.11 fails to save a mobile connection without a modem.
  const canSaveWwan = await vyosHas('interfaces', 'wireless', 'wlan0', 'security', 'wpa', 'password')
  await login(page)

  await page.goto(`${MORE}/sstpc`)
  let drawer = await openDrawer(page, 'Add SSTP connection')
  await textField(drawer, 'Name').fill('sstpc7')
  await textField(drawer, 'Server').fill('127.0.0.1')
  await textField(drawer, 'Port').fill('8444')
  await choiceField(drawer, 'CA certificate').selectOption(PKI)
  await textField(drawer, 'User name').fill('e2e')
  await drawer.getByLabel('Password').fill(LOGIN)
  await queueDrawer(drawer)

  await page.getByRole('navigation', { name: 'Interfaces' }).getByRole('link', { name: 'Ethernet' }).click()
  drawer = await openDrawer(page, 'Edit Ethernet port eth1')
  await drawer.getByRole('button', { name: 'Sign-in with a certificate (802.1X)' }).click()
  await choiceField(drawer, 'Certificate').selectOption(PKI)
  await addToList(drawer, 'CA certificates', PKI)
  await queueDrawer(drawer)

  if (canSaveWwan) {
    await page.getByRole('navigation', { name: 'Interfaces' }).getByRole('link', { name: 'More' }).click()
    await page.getByRole('link', { name: 'Mobile (LTE and 5G)', exact: true }).click()
    drawer = await openDrawer(page, 'Add mobile connection')
    await textField(drawer, 'Name').fill('wwan7')
    await textField(drawer, 'Access point (APN)').fill('internet')
    await textField(drawer, 'User name').fill('e2e')
    await drawer.getByLabel('Password').fill(LOGIN)
    // Otherwise the commit waits a minute for the modem.
    await drawer.getByRole('checkbox', { name: 'Disabled' }).check()
    await queueDrawer(drawer)
  }
  await commitPendingChanges(page)

  await waitForState(page, '/sstpc', () =>
    expect(tableRow(page, 'sstpc7')).toContainText(/Connected.*127\.0\.0\.1:8444.*10\.97\.8\.1\d/, { timeout: 8_000 }),
  )
  expect(await configValue('interfaces', 'ethernet', 'eth1', 'eapol', 'certificate')).toBe(PKI)
  await page.goto('/config-tree/set-commands')
  await expect(page.locator('pre')).toContainText('sstpc7 authentication password')
  await expect(page.locator('pre')).not.toContainText(LOGIN)

  await page.goto(`${MORE}/sstpc`)
  drawer = await openDrawer(page, 'Edit SSTP connection sstpc7')
  await textField(drawer, 'Password').fill('wrong-password')
  await drawer.getByRole('button', { name: 'MTU and VRF' }).click()
  await textField(drawer, 'MTU').fill('1400')
  await queueDrawer(drawer)
  await page.getByRole('navigation', { name: 'Interfaces' }).getByRole('link', { name: 'Ethernet' }).click()
  drawer = await openDrawer(page, 'Edit Ethernet port eth1')
  await choiceField(drawer, 'Certificate').selectOption('No sign-in')
  await drawer.getByRole('button', { name: `Remove ${PKI}` }).click()
  await queueDrawer(drawer)
  if (canSaveWwan) {
    await page.getByRole('navigation', { name: 'Interfaces' }).getByRole('link', { name: 'More' }).click()
    await page.getByRole('link', { name: 'Mobile (LTE and 5G)', exact: true }).click()
    await expect(tableRow(page, 'wwan7')).toContainText(/Disabled.*internet/)
    await page.getByRole('button', { name: 'Delete mobile connection wwan7' }).click()
  }
  await commitPendingChanges(page)
  expect(await configValue('interfaces', 'ethernet', 'eth1', 'eapol', 'certificate')).toBeUndefined()

  await waitForState(page, '/sstpc', () => expect(tableRow(page, 'sstpc7')).toContainText('Not connected', { timeout: 8_000 }))
  await page.getByRole('button', { name: 'Delete SSTP connection sstpc7' }).click()
  await commitPendingChanges(page)
  await expect(page.getByText('No SSTP connections yet.')).toBeVisible()
})
