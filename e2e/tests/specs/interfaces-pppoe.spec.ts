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
} from './helpers'

const PPPOE = ['interfaces', 'pppoe', 'pppoe7']
const BR7 = ['interfaces', 'bridge', 'br7']
const VETH = ['interfaces', 'virtual-ethernet']
const PPPOE_SERVER = ['service', 'pppoe-server']
const DHCP_SUBNET = ['service', 'dhcp-server', 'shared-network-name', 'E2E-ISP', 'subnet', '100.64.7.0/24']

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  await resetConfig([PPPOE, BR7, PPPOE_SERVER, ['service', 'dhcp-server']])
  await resetConfig([...[70, 71, 72, 73].map((n) => [...VETH, `veth${n}`]), ['interfaces', 'dummy', 'dum7']])
  await resetConfig([['vrf', 'name', 'e2e-wan']])
})

/**
 * The router is its own provider: one end of each virtual cable has a PPPoE or
 * DHCP server, and the other one connects to it.
 *
 * Safety: the PPPoE connection has the worst default route, and the one with
 * DHCP is in a VRF of its own, so the REST API stays reachable over eth0.
 */
test('connects with PPPoE and DHCP', async ({ page }) => {
  await setConfig([
    ['vrf', 'name', 'e2e-wan', 'table', '1700'],
    [...VETH, 'veth70', 'peer-name', 'veth71'],
    [...VETH, 'veth71', 'peer-name', 'veth70'],
    [...VETH, 'veth72', 'peer-name', 'veth73'],
    [...VETH, 'veth73', 'peer-name', 'veth72'],
    [...VETH, 'veth73', 'address', '100.64.7.1/24'],
    ['interfaces', 'dummy', 'dum7'],
  ])
  await setConfig([
    [...PPPOE_SERVER, 'interface', 'veth71'],
    [...PPPOE_SERVER, 'gateway-address', '100.64.8.1'],
    [...PPPOE_SERVER, 'client-ip-pool', 'e2e', 'range', '100.64.8.0/24'],
    [...PPPOE_SERVER, 'default-pool', 'e2e'],
    [...PPPOE_SERVER, 'authentication', 'mode', 'local'],
    [...PPPOE_SERVER, 'authentication', 'local-users', 'username', 'e2e@isp', 'password', 'e2e-pppoe-secret'],
    [...DHCP_SUBNET, 'subnet-id', '7'],
    [...DHCP_SUBNET, 'option', 'default-router', '100.64.7.1'],
    [...DHCP_SUBNET, 'range', 'e2e', 'start', '100.64.7.100'],
    [...DHCP_SUBNET, 'range', 'e2e', 'stop', '100.64.7.109'],
  ])

  await login(page)
  await page.goto('/interfaces/pppoe')
  let drawer = await openDrawer(page, 'Add connection')
  await expect(drawer.getByRole('alert')).toContainText('can change the default route')
  await textField(drawer, 'Name').fill('pppoe7')
  await textField(drawer, 'User name').fill('e2e@isp')
  await drawer.getByLabel('Password').fill('e2e-pppoe-secret')
  await choiceField(drawer, 'Connect through').fill('veth70')
  await drawer.getByRole('button', { name: 'DNS and default route', exact: true }).click()
  await drawer.getByRole('checkbox', { name: "Don't use the provider's DNS servers" }).check()
  await textField(drawer, 'Distance of the default route').fill('250')
  await drawer.getByRole('button', { name: 'Packet size of TCP (MSS)', exact: true }).click()
  await choiceField(drawer, 'IPv4 MSS').fill('clamp-mss-to-pmtu')
  await drawer.getByRole('button', { name: 'IPv6 options', exact: true }).click()
  await drawer.getByRole('checkbox', { name: 'Get an address by itself (SLAAC)' }).check()
  await drawer.getByRole('button', { name: /prefix delegation/ }).click()
  await addEntry(drawer, 'request')
  const network = await addEntry(drawer, 'network')
  await choiceField(network, 'Interface').fill('dum7')
  await textField(network, 'Part').fill('5')
  await queueDrawer(drawer)

  await page.getByRole('link', { name: 'Bridge', exact: true }).click()
  drawer = await openDrawer(page, 'Add bridge')
  await textField(drawer, 'Name').fill('br7')
  const member = await addEntry(drawer, 'member')
  await choiceField(member, 'Interface').fill('veth72')
  await addToList(drawer, 'Addresses', 'dhcp', 'dhcpv6')
  await choiceField(drawer, 'VRF').fill('e2e-wan')
  await drawer.getByRole('button', { name: 'DHCP options', exact: true }).click()
  await textField(drawer, 'Client ID').fill('e2e client')
  await textField(drawer, 'Vendor class').fill('01:02:03')
  await drawer.getByRole('button', { name: 'DHCPv6 options', exact: true }).click()
  await drawer.getByRole('checkbox', { name: "Don't use the provider's DNS servers" }).check()
  await drawer.getByRole('checkbox', { name: "Don't give addresses back" }).check()
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await expect(async () => {
    await page.goto('/interfaces/pppoe')
    await expect(tableRow(page, 'pppoe7')).toContainText(/Connected.*100\.64\.8\.\d+/, { timeout: 8_000 })
  }).toPass({ timeout: 90_000 })
  const pd = [...PPPOE, 'dhcpv6-options', 'pd', '0']
  expect(await configValue(...pd, 'length')).toBe('56')
  expect(await configValue(...pd, 'interface', 'dum7', 'sla-id')).toBe('5')
  expect(await configValue(...PPPOE, 'ip', 'adjust-mss')).toBe('clamp-mss-to-pmtu')
  expect(await configValue(...BR7, 'dhcp-options', 'client-id')).toBe('e2e client')

  drawer = await openDrawer(page, 'Edit PPPoE connection pppoe7')
  await textField(drawer, 'Description').fill('e2e provider')
  await drawer.getByRole('checkbox', { name: 'No default route' }).check()
  await expect(drawer.getByText(/can change the default route/)).toBeVisible()
  await drawer.getByRole('button', { name: 'Connecting', exact: true }).click()
  await drawer.getByRole('checkbox', { name: 'Connect only when needed' }).check()
  await drawer.getByRole('checkbox', { name: 'Get an address by itself (SLAAC)' }).uncheck()
  await drawer.getByRole('button', { name: 'Remove request 1' }).click()
  await queueDrawer(drawer)

  await page.getByRole('link', { name: 'Bridge', exact: true }).click()
  await expect(async () => {
    drawer = await openDrawer(page, 'Edit bridge br7')
    try {
      await expect(drawer).toContainText(/From the provider\s*Address\s*100\.64\.7\.10\d/, { timeout: 8_000 })
    } catch (error) {
      await drawer.getByRole('button', { name: 'Cancel' }).click()
      throw error
    }
  }).toPass({ timeout: 90_000 })
  await textField(drawer, 'Client ID').fill('')
  await textField(drawer, 'Distance of the default route').fill('5')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await expect(async () => {
    await page.goto('/interfaces/pppoe')
    await expect(tableRow(page, 'pppoe7')).toContainText(/Waits for traffic.*e2e provider/, { timeout: 8_000 })
  }).toPass({ timeout: 90_000 })
  expect(await configValue(...pd, 'length')).toBeUndefined()
  expect(await configValue(...BR7, 'dhcp-options', 'default-route-distance')).toBe('5')
  await page.goto('/config-tree/set-commands')
  await expect(page.locator('pre')).toContainText('pppoe pppoe7 authentication password')
  await expect(page.locator('pre')).not.toContainText('e2e-pppoe-secret')

  await page.goto('/interfaces/pppoe')
  await page.getByRole('button', { name: 'Delete PPPoE connection pppoe7' }).click()
  await page.getByRole('link', { name: 'Bridge', exact: true }).click()
  await page.getByRole('button', { name: 'Delete bridge br7' }).click()
  // It has a default route, in its own VRF.
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await commitPendingChanges(page)
  await page.goto('/interfaces/pppoe')
  await expect(page.getByText('No PPPoE connections yet.')).toBeVisible()
})
