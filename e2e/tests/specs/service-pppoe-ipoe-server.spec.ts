import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  addEntry,
  addToList,
  choiceField,
  commitPendingChanges,
  configValue,
  login,
  openDrawer,
  queueDrawer,
  queueSettings,
  removeService,
  resetConfig,
  setConfig,
  settingsForm,
  tableRow,
  textField,
  vyosHas,
  vyosVersion,
} from './helpers'

const PPPOE = ['service', 'pppoe-server']
const IPOE = ['service', 'ipoe-server']
const CLIENT = ['interfaces', 'pppoe', 'pppoe6']
const VETH = ['interfaces', 'virtual-ethernet']
const BR6 = ['interfaces', 'bridge', 'br6']
const MAC = '02:00:00:e2:e0:01'
const PASSWORD = 'e2e-customer-secret'
const RADIUS_KEY = 'e2e-provider-radius'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  await resetConfig([CLIENT, BR6, PPPOE, IPOE])
  await resetConfig([64, 65, 66, 67].map((n) => [...VETH, `veth${n}`]))
  await resetConfig([['vrf', 'name', 'e2e-customer']])
})

/** Waits until a customer is in the list of the server. */
async function expectConnected(page: Page, path: string, customer: string, address: RegExp) {
  await expect(async () => {
    await page.goto(path)
    const users = page.getByRole('region', { name: 'Connected users' })
    await expect(tableRow(users, customer)).toContainText(address, { timeout: 8_000 })
  }).toPass({ timeout: 120_000 })
}

/**
 * The router is the provider and its customers: one end of each virtual cable has a
 * server, and the other one connects to it.
 *
 * Safety: the customers are in a VRF of their own, so the REST API stays reachable
 * over eth0.
 */
test('serves PPPoE and IPoE customers', async ({ page }) => {
  test.slow()
  const hasLeaseTime = await vyosHas(...IPOE, 'lease-time')
  await setConfig([
    ['vrf', 'name', 'e2e-customer', 'table', '1719'],
    ...[
      ['veth64', 'veth65'],
      ['veth66', 'veth67'],
    ].flatMap(([a, b]) => [
      [...VETH, a, 'peer-name', b],
      [...VETH, b, 'peer-name', a],
    ]),
    [...BR6, 'mac', MAC],
    [...BR6, 'member', 'interface', 'veth66'],
    [...BR6, 'vrf', 'e2e-customer'],
  ])

  await login(page)
  await page.goto('/service')
  await page.getByRole('link', { name: 'PPPoE server' }).click()
  let drawer = await openDrawer(page, 'Switch on PPPoE server')
  await choiceField(drawer, 'Interface').fill('veth65')
  await textField(drawer, 'First user').fill('e2e@homes')
  await drawer.getByLabel(/^Password/).fill(PASSWORD)
  await textField(drawer, 'Gateway address').fill('100.64.18.1')
  await addToList(drawer, 'Addresses for clients', '100.64.18.0/24')
  await queueDrawer(drawer)

  await page.getByRole('link', { name: 'All services' }).click()
  await page.getByRole('link', { name: 'IPoE server' }).click()
  drawer = await openDrawer(page, 'Switch on IPoE server')
  await choiceField(drawer, 'Interface').fill('veth67')
  await textField(drawer, 'MAC address of the first device').fill(MAC)
  await textField(drawer, 'Network for the devices').fill('100.64.19.0/24')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  const client = [
    ['source-interface', 'veth64'],
    ['authentication', 'username', 'e2e@homes'],
    ['authentication', 'password', PASSWORD],
    ['vrf', 'e2e-customer'],
    ['no-default-route'],
    ['no-peer-dns'],
    ['ipv6', 'address', 'autoconf'],
  ]
  await setConfig([...client.map((option) => [...CLIENT, ...option]), [...BR6, 'address', 'dhcp']])
  await expectConnected(page, '/service/pppoe-server', 'e2e@homes', /100\.64\.18\.\d+/)
  await expectConnected(page, '/service/ipoe-server', MAC, /veth67.*100\.64\.19\.2/)

  // Devices on VLANs of their own, with addresses from a pool. The PPPoE server starts
  // last, so VyOS wouldn't create the VLAN.
  await setConfig([[...VETH, 'veth67', 'vif', '100']])
  await page.reload()
  drawer = await openDrawer(page, 'Edit IPoE server interface veth67')
  await textField(drawer, 'Network for the devices').fill('')
  await addToList(drawer, 'VLANs', '100-199')
  await drawer.getByRole('checkbox', { name: 'Create missing VLAN interfaces' }).check()
  await drawer.getByRole('button', { name: 'How devices are connected' }).click()
  await choiceField(drawer, 'Network').selectOption('vlan')
  await queueDrawer(drawer)
  await expect(page.getByText(/only creates missing VLAN interfaces for the one that started last/)).toBeVisible()
  drawer = await openDrawer(page, `Edit IPoE server device ${MAC} on veth67`)
  await textField(drawer, 'VLAN').fill('100')
  await textField(drawer, 'Upload (kbit/s)').fill('10000')
  await textField(drawer, 'Download (kbit/s)').fill('20000')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add device')
  await textField(drawer, 'MAC address').fill('02:00:00:e2:e0:02')
  await textField(drawer, 'VLAN').fill('101')
  await textField(drawer, 'Fixed address').fill('100.64.20.9')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add IPv4 pool')
  await textField(drawer, 'Name').fill('rooms')
  await addToList(drawer, 'Addresses', '100.64.20.0/24')
  await queueDrawer(drawer)
  let form = settingsForm(page, 'IPoE server')
  await addToList(form, 'Gateway addresses', '100.64.20.1/24')
  await choiceField(form, 'Default IPv4 pool').selectOption('rooms')
  await addToList(form, 'DNS servers', '9.9.9.9')
  if (hasLeaseTime) {
    await form.getByRole('button', { name: 'Leases and user names' }).click()
    await textField(form, 'Lease (seconds)').fill('120')
    await textField(form, 'End idle session (seconds)').fill('3600')
  } else await expect(textField(form, 'Lease (seconds)')).toHaveCount(0)
  await form.getByRole('button', { name: 'Other options', exact: true }).click()
  await choiceField(form, 'Log level').selectOption('4')
  await queueSettings(form)

  await page.getByRole('link', { name: 'All services' }).click()
  await page.getByRole('link', { name: 'PPPoE server' }).click()
  drawer = await openDrawer(page, 'Edit PPPoE server interface veth65')
  await addToList(drawer, 'VLANs', '10-12', '20')
  await drawer.getByRole('checkbox', { name: 'Also listen without a VLAN' }).check()
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Edit PPPoE server user e2e@homes')
  await textField(drawer, 'Fixed address').fill('100.64.18.77')
  await textField(drawer, 'Upload (kbit/s)').fill('10000')
  await textField(drawer, 'Download (kbit/s)').fill('20000')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add IPv6 pool')
  await textField(drawer, 'Name').fill('homes6')
  const prefix = await addEntry(drawer, 'prefix')
  await textField(prefix, 'Prefix').fill('2001:db8:1800::/48')
  const network = await addEntry(drawer, 'network')
  await textField(network, 'Hand out from').fill('2001:db8:1900::/40')
  await textField(network, 'Length for each client').fill('56')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add RADIUS server')
  await textField(drawer, 'Address').fill('192.0.2.9')
  await drawer.getByLabel(/^Key/).fill(RADIUS_KEY)
  await queueDrawer(drawer)
  form = settingsForm(page, 'PPPoE server')
  await textField(form, 'Name of this server').fill('e2e-ac')
  await choiceField(form, 'Same user twice').selectOption('deny')
  await addToList(form, 'Service names', 'e2e-homes')
  await form.getByRole('checkbox', { name: 'Also accept clients that ask for no service name' }).check()
  const delay = await addEntry(form, 'delay')
  await choiceField(delay, 'Wait (milliseconds)').fill('disable')
  await textField(delay, 'From this many sessions').fill('500')
  await choiceField(form, 'Default IPv6 pool').selectOption('homes6')
  await textField(form, 'Sign-ins at once').fill('50')
  await form.getByRole('button', { name: 'PPP and other options' }).click()
  await choiceField(form, 'IPv6').selectOption('allow')
  await form.getByRole('button', { name: 'RADIUS: other options' }).click()
  await choiceField(form, 'Called station').selectOption('ifname:mac')
  await queueSettings(form)
  await commitPendingChanges(page)

  await expectConnected(page, '/service/pppoe-server', 'e2e@homes', /100\.64\.18\.77, 2001:db8:1800:/)
  await resetConfig([BR6])
  const vlan = [...VETH, 'veth66', 'vif', '100']
  await setConfig([
    [...vlan, 'mac', MAC],
    [...vlan, 'vrf', 'e2e-customer'],
    [...vlan, 'address', 'dhcp'],
  ])
  await expectConnected(page, '/service/ipoe-server', MAC, /veth67\.100.*100\.64\.20\.\d+/)
  expect(await configValue(...PPPOE, 'pado-delay', 'disable', 'sessions')).toBe('500')
  expect(await configValue(...PPPOE, 'authentication', 'radius', 'called-sid-format')).toBe('ifname:mac')
  if (hasLeaseTime) expect(await configValue(...IPOE, 'lease-time')).toBe('120')
  await page.goto('/config-tree/set-commands')
  await expect(page.locator('pre')).toContainText('pppoe-server authentication local-users username e2e@homes password')
  await expect(page.locator('pre')).not.toContainText(PASSWORD)
  await expect(page.locator('pre')).not.toContainText(RADIUS_KEY)

  // Without its devices, the server needs another way to let customers in.
  await page.goto('/service/ipoe-server')
  for (const mac of [MAC, '02:00:00:e2:e0:02']) {
    await page.getByRole('button', { name: `Delete IPoE server device ${mac} on veth67` }).click()
    // IPoE restarts for every change, so deleting a device asks first.
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
  }
  await expect(page.getByText('Add a device, or choose another authentication.')).toBeVisible()
  form = settingsForm(page, 'IPoE server')
  await choiceField(form, 'Method').selectOption('noauth')
  await queueSettings(form)
  await page.getByRole('link', { name: 'All services' }).click()
  await page.getByRole('link', { name: 'PPPoE server' }).click()
  await page.getByRole('button', { name: 'Delete PPPoE server RADIUS server 192.0.2.9' }).click()
  // Only from 2026.11, VyOS restarts PPPoE for a change of a RADIUS server.
  if ((await vyosVersion(page)) >= '2026.11') {
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
  }
  form = settingsForm(page, 'PPPoE server')
  await form.getByRole('button', { name: 'Remove delay 1' }).click()
  await textField(form, 'Name of this server').fill('')
  await queueSettings(form)
  await commitPendingChanges(page)
  // Without the empty node of the interface, which VyOS would reject.
  expect(await configValue(...IPOE, 'authentication', 'mode')).toBe('noauth')
  expect(await configValue(...IPOE, 'authentication', 'interface', 'veth67', 'mac', MAC, 'vlan')).toBeUndefined()
  await page.goto('/service/ipoe-server')
  expect(await configValue(...PPPOE, 'pado-delay', 'disable', 'sessions')).toBeUndefined()

  await removeService(page, 'IPoE server')
  await page.getByRole('link', { name: 'All services' }).click()
  await page.getByRole('link', { name: 'PPPoE server' }).click()
  await removeService(page, 'PPPoE server')
  await commitPendingChanges(page)
  await page.goto('/service/pppoe-server')
  await expect(page.getByRole('button', { name: 'Switch on PPPoE server' })).toBeVisible()
})
