import { expect, test } from './fixtures'
import {
  addEntry,
  addToList,
  choiceField,
  clickAndConfirm,
  commitPendingChanges,
  configValue,
  login,
  openDrawer,
  queueDrawer,
  queueSettings,
  removeService,
  resetConfig,
  serviceSwitch,
  setConfig,
  settingsForm,
  tableRow,
  textField,
  vyosHas,
} from './helpers'

const VETH = ['interfaces', 'virtual-ethernet']
const DHCP = ['service', 'dhcp-server']
const NETWORK = [...DHCP, 'shared-network-name', 'E2E']
const SUBNET = [...NETWORK, 'subnet', '100.64.9.0/24']
const LAB = [...DHCP, 'shared-network-name', 'E2E-LAB']
const UPDATES = [...DHCP, 'dynamic-dns-update']
const SECRET = 'ZTJlLXRzaWctc2VjcmV0LWtleQ=='

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  await resetConfig([DHCP])
  await resetConfig([
    [...VETH, 'veth74'],
    [...VETH, 'veth75'],
  ])
  await resetConfig([['vrf', 'name', 'e2e-dhcp']])
})

/**
 * Sets the less common options of the DHCP server, and gives an address to a
 * real client: the other end of a virtual cable, in a VRF of its own, so that
 * it never changes how the tests reach the router.
 */
test('sets options, client classes and DNS updates, and makes a real lease static', async ({ page }) => {
  await setConfig([
    ['vrf', 'name', 'e2e-dhcp', 'table', '1709'],
    [...VETH, 'veth74', 'peer-name', 'veth75'],
    [...VETH, 'veth74', 'vrf', 'e2e-dhcp'],
    [...VETH, 'veth75', 'peer-name', 'veth74'],
    [...VETH, 'veth75', 'address', '100.64.9.1/24'],
    [...SUBNET, 'subnet-id', '9'],
    [...SUBNET, 'range', '0', 'start', '100.64.9.100'],
    [...SUBNET, 'range', '0', 'stop', '100.64.9.109'],
    [...LAB, 'subnet', '198.51.100.0/24', 'subnet-id', '10'],
    [...LAB, 'subnet', '198.51.100.0/24', 'range', '0', 'start', '198.51.100.10'],
    [...LAB, 'subnet', '198.51.100.0/24', 'range', '0', 'stop', '198.51.100.19'],
  ])
  const hasClasses = await vyosHas(...DHCP, 'client-class', 'E2E', 'disable')
  // The first versions with classes only know them by what a relay adds.
  const hasClassOptions = await vyosHas(...DHCP, 'client-class', 'E2E', 'vendor-class-id')

  await login(page)
  await page.goto('/service/dhcp-server/networks')
  const server = settingsForm(page, 'DHCP server')
  await server.getByRole('checkbox', { name: 'Names of the devices in DNS' }).check()
  await server.getByRole('button', { name: /^Where the server answers/ }).click()
  await addToList(server, 'Only on these interfaces', 'veth75')
  await queueSettings(server)

  let drawer
  if (hasClasses) {
    await page.goto('/service/dhcp-server/classes')
    drawer = await openDrawer(page, 'Add client class')
    await textField(drawer, 'Name').fill('E2E')
    if (hasClassOptions) {
      await textField(drawer, 'Vendor class contains').fill('e2e-phone')
      await addToList(drawer, 'Time servers', '100.64.9.3')
    } else {
      await textField(drawer, 'Circuit ID of the relay').fill('e2e-port')
      await expect(textField(drawer, 'Vendor class contains')).toHaveCount(0)
    }
    await queueDrawer(drawer)
  }

  await page.goto('/service/dhcp-server/dns-updates')
  await page.getByRole('button', { name: 'Switch on DNS updates' }).click()
  const updates = settingsForm(page, 'DNS updates')
  await textField(updates, 'Domain for the names').fill('e2e.example.com')
  await queueSettings(updates)

  await page.goto('/service/dhcp-server/networks/E2E')
  const network = settingsForm(page, 'DHCP network E2E')
  await textField(network, 'Description').fill('E2E network')
  await textField(network, 'Default router').fill('100.64.9.1')
  await network.getByRole('button', { name: 'Network boot (PXE)' }).click()
  await textField(network, 'Boot server').fill('100.64.9.5')
  await textField(network, 'Boot file').fill('undionly.kpxe')
  await network.getByRole('button', { name: 'Static routes for the devices' }).click()
  const route = await addEntry(network, 'route')
  await textField(route, 'Network').fill('10.99.0.0/16')
  await textField(route, 'Router').fill('100.64.9.2')
  await network.getByRole('button', { name: 'UniFi and other access points' }).click()
  await textField(network, 'UniFi controller').fill('100.64.9.6')
  await network.getByRole('button', { name: 'Web proxy and login page' }).click()
  await textField(network, 'Proxy settings (WPAD)').fill('http://100.64.9.1/wpad.dat')
  await textField(network, 'Captive portal').fill('https://portal.example.com/api')
  await network.getByRole('button', { name: 'Time zone' }).click()
  await choiceField(network, 'Time zone').fill('Europe/Berlin')
  await textField(network, 'Offset from UTC (seconds)').fill('-3600')
  await network.getByRole('button', { name: 'Rarely needed' }).click()
  await textField(network, 'MTU').fill('1400')
  await network.getByRole('button', { name: 'DNS updates' }).click()
  await choiceField(network, 'Make up names').selectOption('when-not-present')
  await network.getByRole('checkbox', { name: 'Check that an address is free' }).check()
  await queueSettings(network)

  drawer = await openDrawer(page, 'Edit subnet 100.64.9.0/24')
  const range = drawer.getByRole('group', { name: 'range 1' })
  await range.getByRole('button', { name: 'Settings for this range' }).click()
  await textField(range, 'Domain').fill('range.example.com')
  if (hasClasses) {
    const phones = await addEntry(drawer, 'range')
    await textField(phones, 'First address').fill('100.64.9.200')
    await textField(phones, 'Last address').fill('100.64.9.209')
    await choiceField(phones, 'Only for the client class').selectOption('E2E')
  }
  const printer = await addEntry(drawer, 'reservation')
  await textField(printer, 'Host name').fill('printer')
  await textField(printer, 'MAC address').fill('02:00:00:00:00:01')
  await printer.getByRole('button', { name: 'Settings for this device' }).click()
  await printer.getByRole('button', { name: 'Network boot (PXE)' }).click()
  await textField(printer, 'Boot file').fill('printer.bin')
  await printer.getByRole('checkbox', { name: 'Disable this reservation' }).check()
  await queueDrawer(drawer)
  await page.getByRole('link', { name: 'Networks' }).first().click()
  await clickAndConfirm(page, 'Disable DHCP network E2E-LAB', 'Disable')

  // Last, because a queued secret doesn't survive loading another page.
  await page.goto('/service/dhcp-server/dns-updates')
  drawer = await openDrawer(page, 'Add key')
  await textField(drawer, 'Name').fill('e2e-key')
  await drawer.getByLabel('Secret').fill(SECRET)
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add zone for names')
  await textField(drawer, 'Zone').fill('e2e.example.com')
  await choiceField(drawer, 'Key').fill('e2e-key')
  await textField(drawer, 'Address').fill('100.64.9.53')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/service/dhcp-server/networks')
  await expect(tableRow(page, 'E2E-LAB')).toHaveText(/Disabled.*10 addresses/)
  expect(await configValue(...NETWORK, 'option', 'static-route', '10.99.0.0/16', 'next-hop')).toBe('100.64.9.2')
  expect(await configValue(...UPDATES, 'tsig-key', 'e2e-key', 'secret')).toBe(SECRET)
  await page.goto('/config-tree/set-commands')
  await expect(page.getByText('tsig-key', { exact: false }).first()).toBeVisible()
  expect(await page.content()).not.toContain(SECRET)

  // The client asks for an address, and its lease becomes a reservation.
  await setConfig([
    [...VETH, 'veth74', 'dhcp-options', 'host-name', 'e2e-client'],
    [...VETH, 'veth74', 'dhcp-options', 'vendor-class-id', 'e2e-phone 1'],
    [...VETH, 'veth74', 'address', 'dhcp'],
  ])
  const lease = tableRow(page, 'e2e-client')
  await expect(async () => {
    await page.goto('/service/dhcp-server/leases')
    await expect(lease).toBeVisible({ timeout: 8_000 })
  }).toPass({ timeout: 90_000 })
  await expect(lease).toContainText('100.64.9.')
  await lease.getByRole('button', { name: /^Make static/ }).click()
  drawer = page.getByRole('dialog')
  await textField(drawer, 'Host name').fill('e2e-client')
  await drawer.getByRole('button', { name: 'Settings for this device' }).click()
  await textField(drawer, 'Default router').fill('100.64.9.7')
  await queueDrawer(drawer)

  await page.goto('/service/dhcp-server/networks')
  await expect(tableRow(page, '100.64.9.0/24')).toHaveText(/1 of \d+ leased/)
  await server.getByRole('button', { name: 'High availability' }).click()
  await choiceField(server, 'This router is the').selectOption('primary')
  await choiceField(server, 'Address of this router').fill('100.64.9.1')
  await textField(server, 'Address of the other router').fill('100.64.9.2')
  await textField(server, 'Host name of the other router').fill('router2')
  await queueSettings(server)

  // What is removed must not leave a node that VyOS rejects.
  await page.goto('/service/dhcp-server/networks/E2E')
  await network.getByRole('button', { name: 'Remove route 1' }).click()
  await textField(network, 'UniFi controller').fill('')
  await queueSettings(network)
  if (hasClasses) {
    drawer = await openDrawer(page, 'Edit subnet 100.64.9.0/24')
    await drawer.getByRole('button', { name: 'Remove range 2' }).click()
    await queueDrawer(drawer)
    await page.goto('/service/dhcp-server/classes')
    drawer = await openDrawer(page, 'Edit client class E2E')
    if (hasClassOptions) {
      await textField(drawer, 'Vendor class contains').fill('')
      await textField(drawer, 'Host name is exactly').fill('e2e-client')
    } else {
      await textField(drawer, 'Circuit ID of the relay').fill('')
      await textField(drawer, 'Remote ID of the relay').fill('e2e-switch')
    }
    await queueDrawer(drawer)
  }
  await page.goto('/service/dhcp-server/dns-updates')
  await page.getByRole('button', { name: 'Delete zone for names e2e.example.com.' }).click()
  await page.getByRole('button', { name: 'Delete DNS update key e2e-key' }).click()
  await commitPendingChanges(page)

  expect(await configValue(...SUBNET, 'static-mapping', 'e2e-client', 'option', 'default-router')).toBe('100.64.9.7')
  expect(await configValue(...DHCP, 'high-availability', 'name')).toBe('router2')

  await removeService(page, 'DNS updates')
  await page.goto('/service/dhcp-server/networks')
  for (const label of ['Address of the other router', 'Host name of the other router']) {
    await textField(server, label).fill('')
  }
  await choiceField(server, 'Address of this router').fill('')
  await choiceField(server, 'This router is the').selectOption('')
  await queueSettings(server)
  await commitPendingChanges(page)
  await page.goto('/service/dhcp-server/dns-updates')
  await expect(serviceSwitch(page, 'DNS updates')).toHaveText(/Off\s*Switch on/)
})
