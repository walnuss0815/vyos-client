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

const VETH = ['interfaces', 'virtual-ethernet']
const TUN7 = ['interfaces', 'tunnel', 'tun7']
const TUN8 = ['interfaces', 'tunnel', 'tun8']
const DUM8 = ['interfaces', 'dummy', 'dum8']
const LOOPBACK = ['interfaces', 'loopback', 'lo']
const ROUTE = ['protocols', 'static', 'route6', '2001:db8:78::/48']
const IPSEC = ['vpn', 'ipsec']
const PEER = [...IPSEC, 'site-to-site', 'peer', 'e2e-vti']

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  await resetConfig([ROUTE, IPSEC])
  await resetConfig([
    TUN7,
    TUN8,
    DUM8,
    ['interfaces', 'vti', 'vti7'],
    [...LOOPBACK, 'address'],
    [...LOOPBACK, 'description'],
    [...VETH, 'veth80'],
    [...VETH, 'veth81'],
  ])
  await resetConfig([['vrf', 'name', 'e2e-tun']])
})

/**
 * A VRF is the other side of the tunnels, at the end of a virtual cable.
 *
 * Safety: the tunnels only have networks that nothing else uses, so the REST
 * API stays reachable over eth0.
 */
test('connects tunnels, and creates, changes and deletes virtual interfaces', async ({ page }) => {
  await setConfig([
    ['vrf', 'name', 'e2e-tun', 'table', '1801'],
    [...VETH, 'veth80', 'peer-name', 'veth81'],
    [...VETH, 'veth81', 'peer-name', 'veth80'],
    [...VETH, 'veth80', 'address', '198.18.0.1/30'],
    [...VETH, 'veth81', 'address', '198.18.0.2/30'],
    [...VETH, 'veth81', 'vrf', 'e2e-tun'],
  ])
  await login(page)

  async function addTunnel(name: string, kind: string, local: string, remote: string, address: string) {
    const drawer = await openDrawer(page, 'Add tunnel')
    await textField(drawer, 'Name').fill(name)
    await choiceField(drawer, 'Kind').selectOption(kind)
    await choiceField(drawer, 'Local address').fill(local)
    await textField(drawer, 'Remote address').fill(remote)
    await addToList(drawer, 'Addresses', address)
    return drawer
  }

  /** Not with goto: a queued key doesn't survive when the page loads again. */
  async function openType(name: string) {
    await page.getByRole('navigation', { name: 'Interfaces' }).getByRole('link', { name: 'More' }).click()
    await page.getByRole('link', { name, exact: true }).click()
  }

  async function traceThroughTunnel() {
    await page.goto('/diagnostics/traceroute')
    await textField(page, 'Target').fill('2001:db8:77::1')
    await page.getByRole('button', { name: 'Trace route' }).click()
    await expect(tableRow(page, '2001:db8:77::1')).toContainText(/^1.*[\d.]+ ms$/, { timeout: 40_000 })
  }

  // Like the tunnel of a broker.
  await page.goto('/interfaces/more/tunnels')
  let drawer = await addTunnel('tun7', 'sit', '198.18.0.1', '198.18.0.2', '2001:db8:77::2/64')
  await textField(drawer, 'MTU').fill('1480')
  await queueDrawer(drawer)
  drawer = await addTunnel('tun8', 'sit', '198.18.0.2', '198.18.0.1', '2001:db8:77::1/64')
  await choiceField(drawer, 'VRF').fill('e2e-tun')
  await queueDrawer(drawer)

  await openType('VTI')
  drawer = await openDrawer(page, 'Add VTI interface')
  await textField(drawer, 'Name').fill('vti7')
  await addToList(drawer, 'Addresses', '10.97.0.1/30')
  await drawer.getByRole('button', { name: 'Packet size of TCP (MSS)' }).click()
  await choiceField(drawer, 'IPv4 MSS').fill('1350')
  await queueDrawer(drawer)

  await openType('Dummy')
  drawer = await openDrawer(page, 'Add dummy interface')
  await textField(drawer, 'Name').fill('dum8')
  await addToList(drawer, 'Addresses', '10.98.0.1/32', '2001:db8:98::1/128')
  await drawer.getByRole('button', { name: 'IPv4 options' }).click()
  await drawer.getByRole('checkbox', { name: "Don't route IPv4" }).check()
  await queueDrawer(drawer)

  await openType('Loopback')
  await expect(tableRow(page, '127.0.0.1/8')).toContainText('automatic')
  drawer = await openDrawer(page, 'Edit loopback interface lo')
  await addToList(drawer, 'Addresses', '10.99.0.1/32')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await traceThroughTunnel()

  await page.goto('/interfaces/more')
  await expect(tableRow(page, 'Tunnels')).toContainText(/In use\s*2 tunnels/)
  await openType('Tunnels')
  await expect(tableRow(page, 'tun7')).toContainText(/Up\s*SIT.*2001:db8:77::2\/64/)
  await expect(tableRow(page, 'tun8')).toContainText('e2e-tun')
  await openType('Loopback')
  await expect(tableRow(page, /^lo/)).toContainText(/10\.99\.0\.1\/32.*127\.0\.0\.1\/8/)

  await setConfig([
    [...ROUTE, 'interface', 'tun7'],
    [...IPSEC, 'esp-group', 'E2E', 'proposal', '1', 'encryption', 'aes256'],
    [...IPSEC, 'ike-group', 'E2E', 'proposal', '1', 'encryption', 'aes256'],
    [...IPSEC, 'ike-group', 'E2E', 'proposal', '1', 'dh-group', '14'],
    [...IPSEC, 'authentication', 'psk', 'e2e', 'id', '198.18.0.2'],
    [...IPSEC, 'authentication', 'psk', 'e2e', 'secret', 'e2e-vti-secret'],
    [...PEER, 'authentication', 'mode', 'pre-shared-secret'],
    [...PEER, 'ike-group', 'E2E'],
    [...PEER, 'default-esp-group', 'E2E'],
    [...PEER, 'local-address', '198.18.0.1'],
    [...PEER, 'remote-address', '198.18.0.2'],
    [...PEER, 'vti', 'bind', 'vti7'],
  ])

  // Now GRE, with a key.
  await page.goto('/interfaces/more/tunnels')
  await page.getByRole('button', { name: 'Delete tunnel tun7' }).click()
  await expect(page.getByRole('dialog')).toContainText('Still used by Protocols: Static route 2001:db8:78::/48.')
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  for (const name of ['tun7', 'tun8']) {
    drawer = await openDrawer(page, `Edit tunnel ${name}`)
    await choiceField(drawer, 'Kind').selectOption('gre')
    await drawer.getByLabel('Key').fill('4711')
    await drawer.getByRole('button', { name: 'Tunnel options' }).click()
    await drawer.getByRole('checkbox', { name: 'Allow multicast' }).check()
    await textField(drawer, 'Time to live (TTL)').fill('32')
    await textField(drawer, 'MTU').fill('1472')
    await queueDrawer(drawer)
  }
  await openType('VTI')
  await expect(tableRow(page, 'vti7')).toContainText(/Down\s*e2e-vti/)
  drawer = await openDrawer(page, 'Edit VTI interface vti7')
  await textField(drawer, 'MTU').fill('1400')
  await queueDrawer(drawer)
  await openType('Dummy')
  drawer = await openDrawer(page, 'Edit dummy interface dum8')
  await textField(drawer, 'Description').fill('e2e service')
  await drawer.getByRole('checkbox', { name: "Don't route IPv4" }).uncheck()
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  expect(await configValue(...TUN7, 'parameters', 'ip', 'key')).toBe('4711')
  expect(await configValue(...DUM8, 'description')).toBe('e2e service')
  await traceThroughTunnel()

  await page.goto('/interfaces/more/vti')
  await page.getByRole('link', { name: 'e2e-vti' }).click()
  await expect(choiceField(page, 'Interface')).toHaveValue('vti7')
  await resetConfig([ROUTE, IPSEC])

  await page.goto('/interfaces/more/tunnels')
  await page.getByRole('button', { name: 'Delete tunnel tun7' }).click()
  await page.getByRole('button', { name: 'Delete tunnel tun8' }).click()
  await openType('VTI')
  await page.getByRole('button', { name: 'Delete VTI interface vti7' }).click()
  await openType('Dummy')
  await page.getByRole('button', { name: 'Delete dummy interface dum8' }).click()
  await openType('Loopback')
  drawer = await openDrawer(page, 'Edit loopback interface lo')
  await choiceField(drawer, 'Addresses').press('Backspace')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await expect(tableRow(page, /^lo/)).not.toContainText('10.99.0.1/32')
  await expect(tableRow(page, /^lo/)).toContainText('127.0.0.1/8')
  await openType('Tunnels')
  await expect(page.getByText('No tunnels yet.')).toBeVisible()
})
