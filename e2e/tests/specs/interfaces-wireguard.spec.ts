import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import {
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
} from './helpers'

const WG7 = ['interfaces', 'wireguard', 'wg7']
const WG8 = ['interfaces', 'wireguard', 'wg8']
// A valid key that nobody uses.
const OTHER_KEY = Buffer.from('e2e-wireguard-peer-without-owner').toString('base64')

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() => resetConfig([WG8, WG7]))

/**
 * Creates an interface and a device, and gives the configuration of the device
 * to a second interface of the same router: they connect over the loopback.
 * Then changes and deletes everything.
 *
 * Safety: the tunnel network is not used anywhere else, so the REST API stays
 * reachable over eth0.
 */
test('connects a device with the configuration that the app creates', async ({ page }) => {
  const sent: string[] = []
  page.on('request', (request) => sent.push(`${request.url()} ${request.postData() ?? ''}`))
  const card = page.getByRole('group', { name: 'WireGuard interface wg7', exact: true })

  await login(page)
  await page.goto('/interfaces/wireguard')
  let drawer = await openDrawer(page, 'Add interface')
  await textField(drawer, 'Name').fill('wg7')
  await textField(drawer, 'Port').fill('51877')
  await drawer.getByRole('button', { name: 'Create a new key' }).click()
  await expect(drawer.getByText('Public key:')).toBeVisible()
  await addToList(drawer, 'Addresses', '10.77.0.1/24', 'fd77::1/64')
  await drawer.getByRole('button', { name: 'Packet size of TCP (MSS)' }).click()
  await choiceField(drawer, 'IPv4 MSS').fill('clamp-mss-to-pmtu')
  await drawer.getByRole('button', { name: 'IPv4 options' }).click()
  await choiceField(drawer, 'Check the IPv4 sender').selectOption('loose')
  await drawer.getByRole('button', { name: 'Copy or redirect traffic' }).click()
  await choiceField(drawer, 'Copy incoming traffic to').fill('eth2')
  await queueDrawer(drawer)

  drawer = await openDrawer(page, 'Add peer to wg7')
  await textField(drawer, 'Name').fill('phone')
  await expect(drawer.getByText('10.77.0.2/32')).toBeVisible()
  await drawer.getByRole('radio', { name: /^Only these networks/ }).check()
  await choiceField(drawer, 'Address of this router').fill('127.0.0.1')
  await textField(drawer, 'Device keepalive (seconds)').fill('5')
  await drawer.getByRole('checkbox', { name: 'Also use a preshared key' }).check()
  await drawer.getByRole('button', { name: 'Queue changes' }).click()

  const dialog = page.getByRole('dialog', { name: 'Configuration for phone' })
  await expect(dialog.getByRole('img', { name: /QR code/ })).toBeVisible()
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Download file' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('phone.conf')
  const config = readFileSync(await file.path(), 'utf8')
  const valueOf = (key: string) => new RegExp(`^${key} = (.+)$`, 'm').exec(config)![1]
  await dialog.getByRole('button', { name: 'Done' }).click()
  await commitPendingChanges(page)

  const privateKey = valueOf('PrivateKey')
  const storage = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))
  expect(sent.join('\n')).toContain('10.77.0.2/32')
  expect((sent.join('\n') + storage).includes(privateKey), 'the private key left the page').toBe(false)
  expect(valueOf('Endpoint')).toBe('127.0.0.1:51877')
  await setConfig([
    [...WG8, 'private-key', privateKey],
    [...WG8, 'peer', 'router', 'public-key', valueOf('PublicKey')],
    [...WG8, 'peer', 'router', 'preshared-key', valueOf('PresharedKey')],
    ...valueOf('AllowedIPs').split(', ').map((network) => [...WG8, 'peer', 'router', 'allowed-ips', network]),
    [...WG8, 'peer', 'router', 'address', '127.0.0.1'],
    [...WG8, 'peer', 'router', 'port', '51877'],
    [...WG8, 'peer', 'router', 'persistent-keepalive', valueOf('PersistentKeepalive')],
  ])

  await expect(async () => {
    await page.goto('/vpn/wireguard')
    await expect(tableRow(page, 'phone')).toContainText(/wg7\s*Connected\s*\d+s ago.*received, .*sent/, { timeout: 8_000 })
  }).toPass({ timeout: 90_000 })
  await expect(tableRow(page, 'router')).toContainText('Connected')

  await page.getByRole('link', { name: 'Interfaces and peers' }).click()
  await expect(card).toContainText(`Public key: ${valueOf('PublicKey')}`)
  drawer = await openDrawer(page, 'Edit WireGuard interface wg7')
  await textField(drawer, 'MTU').fill('1400')
  await choiceField(drawer, 'IPv4 MSS').fill('')
  await choiceField(drawer, 'Copy incoming traffic to').fill('')
  await choiceField(drawer, 'Redirect incoming traffic to').fill('eth2')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Edit WireGuard peer phone of wg7')
  await textField(drawer, 'Description').fill('e2e phone')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add peer to wg7')
  await textField(drawer, 'Name').fill('branch')
  await drawer.getByRole('radio', { name: /I have the public key/ }).check()
  await textField(drawer, 'Public key').fill(OTHER_KEY)
  await addToList(drawer, 'Allowed addresses', '10.78.0.0/16')
  await drawer.getByRole('button', { name: 'Connect from this router' }).click()
  await textField(drawer, 'Address of the peer').fill('localhost')
  await textField(drawer, 'Port of the peer').fill('51879')
  await textField(drawer, 'Keepalive (seconds)').fill('25')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/interfaces/wireguard')
  await expect(card).toContainText('10.77.0.1/24, fd77::1/64 · port 51877 · MTU 1400')
  await expect(tableRow(card, 'branch')).toContainText(/10\.78\.0\.0\/16\s*Down/)
  await expect(tableRow(card, 'phone')).toContainText('e2e phone')
  expect(await configValue(...WG7, 'redirect')).toBe('eth2')
  expect(await configValue(...WG7, 'peer', 'branch', 'host-name')).toBe('localhost')
  await page.getByRole('button', { name: 'Delete WireGuard peer branch of wg7' }).click()
  await page.getByRole('button', { name: 'Delete WireGuard interface wg8' }).click()
  await commitPendingChanges(page)

  await page.goto('/interfaces/wireguard')
  await expect(tableRow(card, 'phone')).toBeVisible()
  await expect(tableRow(card, 'branch')).toHaveCount(0)
  await page.getByRole('button', { name: 'Delete WireGuard interface wg7' }).click()
  await commitPendingChanges(page)
  await page.goto('/interfaces/wireguard')
  await expect(page.getByText('No WireGuard interfaces yet.')).toBeVisible()
})
