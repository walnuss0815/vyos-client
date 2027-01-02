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
  removeService,
  resetConfig,
  serviceSwitch,
  setConfig,
  settingsForm,
  show,
  tableRow,
  textField,
  vyosHas,
} from './helpers'

const VETH = ['interfaces', 'virtual-ethernet']
const DUMMY = ['interfaces', 'dummy', 'dum78']
const ROUTER = ['service', 'dhcp-server']
const VRF = 'e2e-dhcp'
const DHCP = ['vrf', 'name', VRF, 'service', 'dhcp-server']
const NETWORK = [...DHCP, 'shared-network-name', 'E2E-VRF']
const NAME = `VRF ${VRF} DHCP server`
const SECRET = 'ZTJlLXZyZi10c2lnLXNlY3JldA=='
const TWICE = 'Devices can stay without an address'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  await resetConfig([ROUTER, DHCP])
  await resetConfig([...['veth76', 'veth77', 'veth78', 'veth79'].map((name) => [...VETH, name]), DUMMY])
  await resetConfig([VRF, 'e2e-cli1', 'e2e-cli2'].map((name) => ['vrf', 'name', name]))
})

/** Waits for the lease of a client, and returns its row. */
async function expectLease(page: Page, vrf: string, client: string) {
  const lease = tableRow(page, client)
  await expect(async () => {
    await page.goto(`/service/dhcp-server/leases${vrf && `?vrf=${vrf}`}`)
    await expect(lease).toBeVisible({ timeout: 8_000 })
  }).toPass({ timeout: 90_000 })
  return lease
}

/**
 * Runs the DHCP server of a VRF next to that of the router itself. Each gives an
 * address to a real client: the other end of a virtual cable, in a VRF of its own.
 * Another interface has the same address as that of the VRF, where VyOS would
 * answer instead without the choice of an interface.
 */
test('gives out addresses in a VRF while the DHCP server of the router runs too', async ({ page }) => {
  const cable = (near: string, far: string, client: string, address: string) => [
    [...VETH, near, 'peer-name', far],
    [...VETH, near, 'address', address],
    [...VETH, far, 'peer-name', near],
    [...VETH, far, 'vrf', client],
  ]
  const own = [...ROUTER, 'shared-network-name', 'E2E', 'subnet', '100.64.8.0/24']
  await setConfig([
    ['vrf', 'name', VRF, 'table', '1721'],
    ['vrf', 'name', 'e2e-cli1', 'table', '1722'],
    ['vrf', 'name', 'e2e-cli2', 'table', '1723'],
    ...cable('veth76', 'veth77', 'e2e-cli1', '100.64.8.1/24'),
    ...cable('veth78', 'veth79', 'e2e-cli2', '100.64.9.1/24'),
    [...VETH, 'veth78', 'vrf', VRF],
    [...DUMMY, 'address', '100.64.9.1/24'],
    [...DUMMY, 'vrf', 'e2e-cli1'],
    // VyOS keeps the lease, and would count it for the next subnet with its ID.
    [...own, 'subnet-id', '11'],
    [...own, 'range', '0', 'start', '100.64.8.100'],
    [...own, 'range', '0', 'stop', '100.64.8.109'],
  ])
  const hasClasses = await vyosHas(...DHCP, 'client-class', 'E2E', 'relay-agent-information', 'circuit-id')

  await login(page)
  await page.goto('/service/dhcp-server/networks')
  await expect(page.getByRole('link', { name: 'E2E', exact: true })).toBeVisible()
  await choiceField(page, 'VRF').selectOption(VRF)
  await page.getByRole('button', { name: `Switch on ${NAME}` }).click()
  let drawer = page.getByRole('dialog')
  await textField(drawer, 'Name').fill('E2E-VRF')
  await textField(drawer, 'Subnet').fill('100.64.9.0/24')
  // Not that of a subnet of the router.
  await expect(textField(drawer, 'ID')).toHaveValue('12')
  await textField(drawer, 'First address').fill('100.64.9.100')
  await textField(drawer, 'Last address').fill('100.64.9.109')
  await textField(drawer, 'Default router').fill('100.64.9.1')
  await queueDrawer(drawer)

  await expect(page.getByText(TWICE)).toBeVisible()
  await expect(page.getByText(/^dum78 in VRF e2e-cli1 has the address 100.64.9.1 too/)).toBeVisible()
  const server = settingsForm(page, NAME)
  await server.getByRole('checkbox', { name: 'Names of the devices in DNS' }).check()
  await server.getByRole('button', { name: /^Where the server answers/ }).click()
  await addToList(server, 'Only on these interfaces', 'veth78')
  await queueSettings(server)
  await expect(page.getByText(TWICE)).toHaveCount(0)

  if (hasClasses) {
    await page.getByRole('link', { name: 'Client Classes' }).click()
    drawer = await openDrawer(page, 'Add client class')
    await textField(drawer, 'Name').fill('E2E')
    await textField(drawer, 'Circuit ID of the relay').fill('e2e-port')
    await queueDrawer(drawer)
  } else await expect(page.getByRole('link', { name: 'Client Classes' })).toHaveCount(0)
  // Last, because a queued secret doesn't survive loading another page.
  await page.getByRole('link', { name: 'DNS Updates' }).click()
  await page.getByRole('button', { name: `Switch on VRF ${VRF} DNS updates` }).click()
  drawer = await openDrawer(page, 'Add key')
  await textField(drawer, 'Name').fill('e2e-key')
  await drawer.getByLabel('Secret').fill(SECRET)
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  expect(await configValue(...DHCP, 'dynamic-dns-update', 'tsig-key', 'e2e-key', 'secret')).toBe(SECRET)
  await page.goto('/config-tree/set-commands')
  await expect(page.getByText('tsig-key', { exact: false }).first()).toBeVisible()
  expect(await page.content()).not.toContain(SECRET)

  // Both servers get a client, and each lease only shows with its own server.
  await setConfig(
    [
      ['veth77', 'e2e-own'],
      ['veth79', 'e2e-vrf'],
    ].flatMap(([name, client]) => [
      [...VETH, name, 'dhcp-options', 'host-name', client],
      [...VETH, name, 'address', 'dhcp'],
    ]),
  )
  await expect(await expectLease(page, '', 'e2e-own')).toContainText('100.64.8.10')
  await expect(tableRow(page, 'e2e-vrf')).toHaveCount(0)
  const lease = await expectLease(page, VRF, 'e2e-vrf')
  await expect(lease).toContainText('100.64.9.10')
  await expect(tableRow(page, 'e2e-own')).toHaveCount(0)
  await lease.getByRole('button', { name: /^Make static/ }).click()
  await queueDrawer(page.getByRole('dialog'))
  await expect(lease).toContainText('Static')

  await page.getByRole('link', { name: 'Networks' }).click()
  await expect(tableRow(page, 'E2E-VRF')).toHaveText(/1 of 10 leased/)
  await page.getByRole('link', { name: 'E2E-VRF' }).click()
  const network = settingsForm(page, `VRF ${VRF} DHCP network E2E-VRF`)
  await textField(network, 'Description').fill('E2E network')
  await queueSettings(network)
  await commitPendingChanges(page)
  expect(await configValue(...NETWORK, 'description')).toBe('E2E network')
  expect(await configValue(...NETWORK, 'subnet', '100.64.9.0/24', 'static-mapping', 'e2e-vrf', 'ip-address')).toMatch(
    /^100\.64\.9\.10\d$/,
  )

  await page.goto('/interfaces/vrfs')
  const deletion = page.getByRole('button', { name: `Delete VRF ${VRF}` })
  await expect(deletion).not.toHaveAttribute('aria-disabled')
  await deletion.click()
  await expect(page.getByRole('dialog')).toContainText('Its DHCP server is deleted too, with E2E-VRF.')
  await page.getByRole('button', { name: 'Cancel' }).click()

  await page.goto('/service')
  await expect(tableRow(page, `DHCP server of VRF ${VRF}`)).toHaveText(/On\s*1 network/)
  await page.getByRole('link', { name: `DHCP server of VRF ${VRF}` }).click()
  await removeService(page, NAME)
  await commitPendingChanges(page)
  await expect(serviceSwitch(page, NAME)).toHaveText(/Off\s*Switch on/)
  expect(await show('dhcp', 'server', 'vrf', VRF, 'leases')).toContain('not configured')
  await expectLease(page, '', 'e2e-own')
})
