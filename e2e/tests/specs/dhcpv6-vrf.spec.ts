import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  addEntry,
  addToList,
  choiceField,
  commitPendingChanges,
  configTree,
  configValue,
  login,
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
} from './helpers'

const VETH = ['interfaces', 'virtual-ethernet']
const TASK = ['system', 'task-scheduler', 'task']
const ROUTER = ['service', 'dhcpv6-server']
const VRF = 'e2e-dhcp6'
const DHCP = ['vrf', 'name', VRF, 'service', 'dhcpv6-server']
const NAME = `VRF ${VRF} DHCPv6 server`
const OWN = '2001:db8:76::'
const SUBNET = '2001:db8:78::'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  await resetConfig([[...TASK, 'veth77'], [...TASK, 'veth79'], ROUTER, DHCP])
  await resetConfig(['veth76', 'veth77', 'veth78', 'veth79'].map((name) => [...VETH, name]))
  await resetConfig([VRF, 'e2e-cli1', 'e2e-cli2'].map((name) => ['vrf', 'name', name]))
})

/** Waits for a lease and returns its row. */
async function expectLease(page: Page, vrf: string, text: string | RegExp) {
  const lease = tableRow(page, text)
  await expect(async () => {
    await page.goto(`/service/dhcpv6-server/leases${vrf && `?vrf=${vrf}`}`)
    await expect(lease.first()).toBeVisible({ timeout: 8_000 })
  }).toPass({ timeout: 150_000 })
  return lease.first()
}

/**
 * Runs the DHCPv6 server of a VRF next to that of the router itself. Each gives an
 * address and a prefix to a real client: the other end of a virtual cable, in a
 * VRF of its own. The client of VyOS doesn't start without a hardware UUID, so a
 * scheduled task runs another one.
 */
test('gives out addresses and prefixes in a VRF while the DHCPv6 server of the router runs too', async ({ page }) => {
  test.setTimeout(300_000)
  const cable = (near: string, far: string, client: string, address: string) => [
    [...VETH, near, 'peer-name', far],
    [...VETH, near, 'address', `${address}1/64`],
    [...VETH, far, 'peer-name', near],
    [...VETH, far, 'vrf', client],
  ]
  const own = [...ROUTER, 'shared-network-name', 'E2E', 'subnet', `${OWN}/64`]
  await setConfig([
    ['vrf', 'name', VRF, 'table', '1731'],
    ['vrf', 'name', 'e2e-cli1', 'table', '1732'],
    ['vrf', 'name', 'e2e-cli2', 'table', '1733'],
    ...cable('veth76', 'veth77', 'e2e-cli1', OWN),
    ...cable('veth78', 'veth79', 'e2e-cli2', SUBNET),
    [...VETH, 'veth78', 'vrf', VRF],
    [...ROUTER, 'listen-interface', 'veth76'],
    [...ROUTER, 'shared-network-name', 'E2E', 'interface', 'veth76'],
    // VyOS keeps the lease, and would count it for the next subnet with its ID.
    [...own, 'subnet-id', '11'],
    [...own, 'range', '1', 'prefix', `${OWN}100/120`],
  ])

  await login(page)
  await page.goto('/service/dhcpv6-server/networks')
  await expect(page.getByRole('link', { name: 'E2E', exact: true })).toBeVisible()
  await choiceField(page, 'VRF').selectOption(VRF)
  await page.getByRole('button', { name: `Switch on ${NAME}` }).click()
  const drawer = page.getByRole('dialog')
  await textField(drawer, 'Name').fill('E2E-VRF')
  await textField(drawer, 'Subnet').fill(`${SUBNET}/64`)
  await textField(drawer, 'First address').fill(`${SUBNET}100`)
  await textField(drawer, 'Last address').fill(`${SUBNET}1ff`)
  const prefix = await addEntry(drawer, 'prefix')
  await textField(prefix, 'Prefix').fill('2001:db8:7800::')
  await textField(prefix, 'Length').fill('48')
  await textField(prefix, 'Length for each router').fill('56')
  await queueDrawer(drawer)

  // Without an interface, the server has no address for the devices.
  await expect(page.getByText(/^The network E2E-VRF has no interface, .* Choose veth78/)).toBeVisible()
  await expect(page.getByText(/^This server also answers the devices of the other DHCPv6 servers/)).toBeVisible()
  await expect(page.getByText(/^VyOS adds the routes to delegated prefixes outside of the VRF/)).toBeVisible()
  const server = settingsForm(page, NAME)
  await addToList(server, 'Listen interfaces', 'veth78')
  await textField(server, 'Preference').fill('7')
  await queueSettings(server)
  await page.getByRole('link', { name: 'E2E-VRF' }).click()
  const network = settingsForm(page, `VRF ${VRF} DHCPv6 network E2E-VRF`)
  await choiceField(network, 'Interface').fill('veth78')
  await textField(network, 'Description').fill('E2E network')
  await queueSettings(network)
  await expect(page.getByText(/^The network E2E-VRF has no interface/)).toHaveCount(0)
  await commitPendingChanges(page)
  expect(await configValue(...DHCP, 'shared-network-name', 'E2E-VRF', 'interface')).toBe('veth78')

  // Both servers get a client, and each lease only shows with its own server.
  await setConfig(
    [
      ['veth77', 'e2e-cli1'],
      ['veth79', 'e2e-cli2'],
    ].flatMap(([name, client]) => {
      const files = `-sf /bin/true -pf /run/e2e-${name}.pid -lf /run/e2e-${name}.lease`
      return [
        [...TASK, name, 'interval', '1m'],
        [...TASK, name, 'executable', 'path', '/usr/bin/timeout'],
        [...TASK, name, 'executable', 'arguments', `40 /sbin/ip vrf exec ${client} /sbin/dhclient -6 -d -N -P ${files} ${name}`],
      ]
    }),
  )
  await expectLease(page, '', '2001:db8:76::1')
  await expect(tableRow(page, '2001:db8:78')).toHaveCount(0)
  await expectLease(page, VRF, /2001:db8:7800:\S*\/56/)
  await expect(tableRow(page, '2001:db8:76::1')).toHaveCount(0)
  await resetConfig([
    [...TASK, 'veth77'],
    [...TASK, 'veth79'],
  ])

  // One reservation for the device, with its address and its prefix.
  for (const kind of [/^Make static 2001:db8:78::1/, /^Make static 2001:db8:7800:/]) {
    await page.getByRole('button', { name: kind }).first().click()
    await queueDrawer(page.getByRole('dialog'))
  }
  await expect(page.getByText('Static', { exact: true })).toHaveCount(2)
  await page.getByRole('link', { name: 'Networks' }).click()
  await expect(tableRow(page, 'E2E-VRF')).toHaveText(/of 256 leased.*prefix(es)? delegated/)
  await commitPendingChanges(page)
  const reservations = await configTree(...DHCP, 'shared-network-name', 'E2E-VRF', 'subnet', `${SUBNET}/64`, 'static-mapping')
  expect(Object.values((reservations as Record<string, object>)['static-mapping'])).toEqual([
    {
      duid: expect.stringMatching(/^00:/),
      'ipv6-address': expect.stringMatching(/^2001:db8:78::1/),
      'ipv6-prefix': expect.stringMatching(/^2001:db8:7800:.*\/56$/),
    },
  ])

  await page.goto('/service')
  await expect(tableRow(page, `DHCPv6 server of VRF ${VRF}`)).toHaveText(/On\s*1 network/)
  await page.getByRole('link', { name: `DHCPv6 server of VRF ${VRF}` }).click()
  await removeService(page, NAME)
  await commitPendingChanges(page)
  await expect(serviceSwitch(page, NAME)).toHaveText(/Off\s*Switch on/)
  expect(await show('dhcpv6', 'server', 'vrf', VRF, 'leases')).toContain('not configured')
  await expectLease(page, '', '2001:db8:76::1')
})
