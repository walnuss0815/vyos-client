import type { Page } from '@playwright/test'
import { FAMILIES, route, startBgpSpeaker } from './bgpSpeaker'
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
  show,
  tableRow,
  textField,
  vyosHas,
} from './helpers'

const [RED, BLUE, CUSTOMER] = ['E2ERED', 'E2EBLUE', 'E2ECUST']
const VRFS = [RED, BLUE, CUSTOMER]
const bgpOf = (vrf?: string) => [...(vrf ? ['vrf', 'name', vrf] : []), 'protocols', 'bgp']

// Leave nothing behind on the shared VM (see resetConfig). VyOS wants the
// import between VRFs to go first, then BGP, and then the VRFs.
test.afterEach(async () => {
  await resetConfig([undefined, ...VRFS].map((vrf) => [...bgpOf(vrf), 'address-family']))
  await resetConfig([undefined, ...VRFS].map(bgpOf))
  await restartRoutingService()
  await resetConfig([
    ['interfaces', 'bridge', 'br71'],
    ['interfaces', 'vxlan', 'vxlan71'],
    ['interfaces', 'virtual-ethernet', 'veth71'],
    ['interfaces', 'virtual-ethernet', 'veth72'],
    ...['dum70', 'dum71', 'dum72', 'dum73'].map((name) => ['interfaces', 'dummy', name]),
  ])
  await resetConfig(VRFS.map((vrf) => ['vrf', 'name', vrf]))
})

/**
 * After VRFs and the router exchanged routes and all BGP is gone, the routing
 * service of VyOS can crash when BGP is switched on again. The API can't restart
 * it, but a scheduled task can.
 */
async function restartRoutingService() {
  const task = ['system', 'task-scheduler', 'task', 'E2EBGP']
  const starts = async () => (await show('log')).match(/bgpd state -> up/g)?.length ?? 0
  const before = await starts()
  await setConfig([
    [...task, 'interval', '1m'],
    [...task, 'executable', 'path', '/usr/lib/frr/watchfrr.sh'],
    [...task, 'executable', 'arguments', 'restart bgpd'],
  ])
  try {
    await expect.poll(starts, { timeout: 100_000, intervals: [5_000] }).toBeGreaterThan(before)
  } finally {
    await resetConfig([['system', 'task-scheduler']])
  }
}

/** The networks in use that a VRF has from BGP. */
async function learned(vrf?: string): Promise<string[]> {
  const table = await show('ip', 'route', ...(vrf ? ['vrf', vrf] : []))
  return [...table.matchAll(/^B>\* +(\S+)/gm)].map(([, network]) => network).sort()
}

/** The IPv4 networks of eth3, if the test router has addresses there (dev-vm.sh gives it one, CI doesn't): they
 * are connected routes like those of the interfaces of the test. */
async function networksOfEth3(): Promise<string[]> {
  const addresses = [(await configValue('interfaces', 'ethernet', 'eth3', 'address')) ?? []].flat() as string[]
  return addresses
    .filter((address) => !address.includes(':'))
    .map((address) => {
      const [ip, length] = address.split('/')
      const mask = (0xffffffff << (32 - Number(length))) >>> 0
      const network = (ip.split('.').reduce((sum, octet) => sum * 256 + Number(octet), 0) & mask) >>> 0
      return `${[24, 16, 8, 0].map((shift) => (network >>> shift) & 255).join('.')}/${length}`
    })
}

/** The connected networks of the test, and those of eth3. */
const withEth3 = async (...networks: string[]) => [...networks, ...(await networksOfEth3())].sort()

// Loading the page anew would drop a queued password.
const open = (page: Page, tab: string) =>
  page.getByRole('navigation', { name: 'BGP' }).getByRole('link', { name: tab, exact: true }).click()

const chooseVrf = (page: Page, vrf: string) => choiceField(page.getByRole('main'), 'VRF').selectOption(vrf)

async function switchOn(page: Page, name: string, as: string) {
  await page.getByRole('button', { name: `Switch on ${name}`, exact: true }).click()
  await textField(settingsForm(page, name), 'System AS').fill(as)
  await queueSettings(settingsForm(page, name))
}

async function redistributeConnected(page: Page) {
  const drawer = await openDrawer(page, 'Add source to IPv4 redistribution')
  await choiceField(drawer, 'Source').selectOption('connected')
  await queueDrawer(drawer)
}

/**
 * Commits the rare options of all families that this release of VyOS has, so
 * that its routing service sees them, and takes them back.
 *
 * Safety: the only neighbor is shut down.
 */
test('commits the rare options of the address families', async ({ page }) => {
  test.setTimeout(240_000)
  const neighbor = [...bgpOf(), 'neighbor', '192.0.2.2', 'address-family']
  const hasLinkState = await vyosHas(...neighbor, 'link-state')
  const hasMultiDomain = await vyosHas(...bgpOf(), 'interface', 'eth0', 'mpls', 'l3vpn-multi-domain-switching')
  const evpn = settingsForm(page, 'BGP EVPN')
  const vpn = settingsForm(page, 'BGP VRF and VPN')
  const settings = settingsForm(page, 'BGP')

  await login(page)
  await page.goto('/protocols/bgp')
  await switchOn(page, 'BGP', '65001')
  let drawer = await openDrawer(page, 'Add neighbor')
  await choiceField(drawer, 'Address or interface').fill('192.0.2.2')
  await choiceField(drawer, 'Remote AS').fill('65001')
  await drawer.getByRole('button', { name: 'Connection' }).click()
  await drawer.getByRole('checkbox', { name: 'Shut down' }).check()
  const families = [
    'EVPN',
    'IPv4 VPN',
    'IPv6 VPN',
    'IPv4 labeled',
    'IPv6 labeled',
    'IPv4 flowspec',
    'IPv6 flowspec',
    'IPv4 multicast',
    'IPv6 multicast',
  ]
  for (const name of families) {
    await choiceField(drawer, 'Add other routes').selectOption(name)
    await drawer.getByRole('button', { name: `Limits and preference, ${name}`, exact: true }).click()
    const group = drawer.getByRole('group', { name: `${name} routes`, exact: true })
    await group.getByRole('checkbox', { name: 'Keep received routes' }).check()
    if (/VPN$|labeled|multicast/.test(name) && name !== 'EVPN') await textField(group, 'Weight').fill('10')
    await group.getByRole('button', { name: /^Reflection/ }).click()
    await group.getByRole('checkbox', { name: 'Route reflector client' }).check()
  }
  if (hasLinkState) await choiceField(drawer, 'Add other routes').selectOption('Link-state')
  else await expect(choiceField(drawer, 'Add other routes').getByRole('option', { name: 'Link-state' })).toHaveCount(0)
  await queueDrawer(drawer)

  await open(page, 'Networks')
  for (const [kind, prefix] of [['labeled', '100.64.73.0/24'], ['multicast', '2001:db8:73::/48']]) {
    drawer = await openDrawer(page, 'Add network')
    await addToList(drawer, 'Prefixes', prefix)
    await drawer.getByRole('button', { name: 'Another address family' }).click()
    await choiceField(drawer, 'Kind of routes').selectOption(kind)
    await queueDrawer(drawer)
  }
  for (const [kind, prefix] of [['labeled', '2001:db8::/32'], ['multicast', '100.64.0.0/10']]) {
    drawer = await openDrawer(page, 'Add summary')
    await textField(drawer, 'Prefix').fill(prefix)
    await drawer.getByRole('button', { name: 'Another address family' }).click()
    await choiceField(drawer, 'Kind of routes').selectOption(kind)
    await queueDrawer(drawer)
  }
  await vpn.getByRole('button', { name: 'SRv6 instead of MPLS' }).click()
  await choiceField(vpn, 'Locator').fill('E2E')
  await choiceField(vpn, 'SRv6 segment for all routes').fill('auto')
  await queueSettings(vpn)

  await evpn.getByRole('checkbox', { name: 'Announce all VXLAN networks of this router' }).check()
  await evpn.getByRole('button', { name: 'Identification of the routes and gateways' }).click()
  await textField(evpn, 'Route distinguisher').fill('65001:1')
  await addToList(evpn, 'Route targets', '65001:1')
  await addToList(evpn, 'Route targets, only wanted', '65001:2', '65001:3')
  await textField(evpn, 'Site of origin').fill('65001:4')
  for (const name of ['Automatic targets as in RFC 8365', /^Announce the addresses/, /^Announce this router as the gateway/]) {
    await evpn.getByRole('checkbox', { name }).check()
  }
  await evpn.getByRole('button', { name: 'Broadcasts and devices on two routers' }).click()
  await choiceField(evpn, 'Broadcasts and unknown addresses').selectOption("Don't send them")
  await evpn.getByRole('checkbox', { name: /^Use a router before/ }).check()
  await evpn.getByRole('checkbox', { name: /^Only announce the connection/ }).check()
  await textField(evpn, 'Networks in each announcement').fill('10')
  await addToList(evpn, 'Route targets of the connection', '65001:5')
  await queueSettings(evpn)

  await open(page, 'Settings')
  await settings.getByRole('button', { name: 'Distances' }).click()
  await settings.getByRole('button', { name: 'Multicast routes' }).click()
  for (const name of ['Other ASes', 'Own AS', 'Own routes']) await textField(settings, `${name}, IPv4 multicast`).fill('30')
  await settings.getByRole('button', { name: 'MPLS', exact: true }).click()
  await textField(settings, 'Labeled IPv4 paths over other ASes').fill('2')
  const port = await addEntry(settings, 'interface')
  await textField(port, 'Interface').fill('eth0')
  if (hasMultiDomain) await port.getByRole('checkbox', { name: 'Pass on VPN routes to the other AS' }).check()
  else await expect(port.getByRole('checkbox', { name: 'Pass on VPN routes to the other AS' })).toHaveCount(0)
  await settings.getByRole('button', { name: 'Flowspec' }).click()
  await addToList(settings, 'Interfaces for IPv4 rules', 'eth1', 'eth2')
  await queueSettings(settings)
  await commitPendingChanges(page)

  expect(await configValue(...neighbor, 'ipv6-vpn', 'weight')).toBe('10')
  expect(await configValue(...bgpOf(), 'sid', 'vpn', 'per-vrf', 'export')).toBe('auto')
  expect(await configValue(...bgpOf(), 'address-family', 'l2vpn-evpn', 'mac-vrf', 'soo')).toBe('65001:4')
  expect(await show('bgp', 'l2vpn', 'evpn', 'vni')).toMatch(/Advertise All VNI flag: Enabled[^]*(BUM|VXLAN) flooding: Disabled/)
  const live = JSON.parse(await show('bgp', 'neighbors', 'json')) as Record<string, { addressFamilyInfo: object }>
  expect(Object.keys(live['192.0.2.2'].addressFamilyInfo)).toHaveLength(families.length + (hasLinkState ? 1 : 0))

  // Taken back field by field, because VyOS rejects some empty nodes.
  await page.reload()
  for (const name of ['Other ASes', 'Own AS', 'Own routes']) await textField(settings, `${name}, IPv4 multicast`).fill('')
  await textField(settings, 'Labeled IPv4 paths over other ASes').fill('')
  await settings.getByRole('button', { name: 'Remove interface 1' }).click()
  for (const name of ['eth1', 'eth2']) await settings.getByRole('button', { name: `Remove ${name}` }).click()
  await queueSettings(settings)
  await open(page, 'Networks')
  for (const name of ['network 100.64.73.0/24 (labeled)', 'network 2001:db8:73::/48 (multicast)', 'summary 2001:db8::/32 (labeled)', 'summary 100.64.0.0/10 (multicast)']) {
    await page.getByRole('button', { name: `Delete BGP ${name}`, exact: true }).click()
  }
  await choiceField(vpn, 'Locator').fill('')
  await choiceField(vpn, 'SRv6 segment for all routes').fill('')
  await queueSettings(vpn)
  await textField(evpn, 'Site of origin').fill('')
  await choiceField(evpn, 'Broadcasts and unknown addresses').selectOption('')
  await textField(evpn, 'Networks in each announcement').fill('')
  await evpn.getByRole('button', { name: 'Remove 65001:5' }).click()
  await queueSettings(evpn)
  await open(page, 'Neighbors')
  drawer = await openDrawer(page, 'Edit BGP neighbor 192.0.2.2')
  await drawer.getByRole('checkbox', { name: 'Exchange EVPN routes' }).uncheck()
  await drawer.getByRole('checkbox', { name: 'Exchange IPv6 multicast routes' }).uncheck()
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  expect(await configValue(...bgpOf(), 'srv6', 'locator')).toBeUndefined()
  await expect(tableRow(page, '192.0.2.2')).not.toContainText('EVPN')
  await expect(tableRow(page, '192.0.2.2')).toContainText('IPv4 VPN')
})

const RD = [0, 0, ...[0xfd, 0xe9], 0, 0, 0, 7] // 65001:7
const TARGET = [0, 2, ...[0xfd, 0xe9], 0, 0, 0, 7]
const hex = (bytes: number[]) => Buffer.from(bytes).toString('hex')

/**
 * Exchanges the routes of a customer's VRF, a labeled route, a firewall rule and
 * EVPN with a neighbor on this machine, changes them and removes them.
 *
 * Safety: the neighbor announces networks for documentation (RFC 5737), one of
 * them only to the VRF. Its firewall rule drops packets to such a network.
 */
test('exchanges VPN, labeled, flowspec and EVPN routes', async ({ page }) => {
  test.setTimeout(300_000)
  const speaker = await startBgpSpeaker(Object.values(FAMILIES), [
    // 203.0.113.0/25 for the VPN with the target 65001:7 and label 1616.
    route(FAMILIES.ipv4Vpn, [...Array<number>(8).fill(0), 10, 0, 2, 2], [113, 0, 0x65, 1, ...RD, 203, 0, 113, 0], TARGET),
    // 203.0.113.128/25 with label 1600.
    route(FAMILIES.ipv4Labeled, [10, 0, 2, 2], [49, 0, 0x64, 1, 203, 0, 113, 128]),
    // Drop everything to 192.0.2.128/25.
    route(FAMILIES.ipv4Flowspec, [], [6, 1, 25, 192, 0, 2, 128], [0x80, 6, 0, 0, 0, 0, 0, 0]),
  ])
  try {
    await setConfig([
      ['vrf', 'name', CUSTOMER, 'table', '6173'],
      ['interfaces', 'dummy', 'dum70', 'address', '192.0.2.9/32'],
      ['interfaces', 'dummy', 'dum73', 'address', '198.51.100.1/24'],
      ['interfaces', 'dummy', 'dum73', 'vrf', CUSTOMER],
      ['interfaces', 'vxlan', 'vxlan71', 'vni', '6171'],
      ['interfaces', 'vxlan', 'vxlan71', 'source-address', '192.0.2.9'],
      ['interfaces', 'vxlan', 'vxlan71', 'parameters', 'nolearning'],
    ])
    const neighbors = page.getByRole('region', { name: 'Neighbors' })
    const networks = page.getByRole('region', { name: 'Networks' })
    const evpn = settingsForm(page, 'BGP EVPN')

    await login(page)
    await page.goto('/protocols/bgp')
    await switchOn(page, 'BGP', '65001')
    // Older versions can't remove a VPN network, and then no later commit that
    // changes routes works, also those of the specs after this one.
    const { version } = await (await page.request.get('/api/system/info')).json()
    const hasVpnNetwork = version >= '2026.11'
    let drawer = await openDrawer(page, 'Add neighbor')
    await choiceField(drawer, 'Address or interface').fill('10.0.2.2')
    await choiceField(drawer, 'Remote AS').fill('65011')
    for (const name of ['EVPN', 'IPv4 VPN', 'IPv4 labeled', 'IPv4 flowspec']) {
      await choiceField(drawer, 'Add other routes').selectOption(name)
    }
    await drawer.getByRole('button', { name: 'Connection' }).click()
    await textField(drawer, 'Port').fill(String(speaker.port))
    await drawer.getByRole('button', { name: 'Timers, BFD and restart' }).click()
    await textField(drawer, 'Connect again after (seconds)').fill('2')
    await queueDrawer(drawer)

    await open(page, 'Networks')
    if (hasVpnNetwork) {
      drawer = await openDrawer(page, 'Add network')
      await addToList(drawer, 'Prefixes', '100.64.71.0/24')
      await drawer.getByRole('button', { name: 'Another address family' }).click()
      await choiceField(drawer, 'Kind of routes').selectOption('VPN')
      await textField(drawer, 'Route distinguisher').fill('65001:9')
      await textField(drawer, 'MPLS label').fill('100')
      await queueDrawer(drawer)
    }
    drawer = await openDrawer(page, 'Add network')
    await addToList(drawer, 'Prefixes', '100.64.72.0/24')
    await queueDrawer(drawer)

    // It is not in a bridge yet, and then EVPN does nothing.
    await evpn.getByRole('checkbox', { name: 'Announce all VXLAN networks of this router' }).check()
    await expect(evpn.getByText('vxlan71 has to be in a bridge.')).toBeVisible()
    await evpn.getByRole('button', { name: 'Single networks' }).click()
    const network = await addEntry(evpn, 'network')
    await textField(network, 'Network number (VNI)').fill('6171')
    await addToList(network, 'Route targets', '65001:71')
    await queueSettings(evpn)

    await open(page, 'Settings')
    const settings = settingsForm(page, 'BGP')
    await settings.getByRole('button', { name: 'MPLS', exact: true }).click()
    await textField(await addEntry(settings, 'interface'), 'Interface').fill('eth0')
    await queueSettings(settings)

    await chooseVrf(page, CUSTOMER)
    await switchOn(page, `BGP in VRF ${CUSTOMER}`, '65001')
    await open(page, 'Networks')
    drawer = await openDrawer(page, 'Add network')
    await addToList(drawer, 'Prefixes', '198.51.100.0/24')
    await queueDrawer(drawer)
    const vpn = settingsForm(page, `BGP VRF and VPN in VRF ${CUSTOMER}`)
    await vpn.getByRole('button', { name: 'VPNs, IPv4' }).click()
    await vpn.getByRole('checkbox', { name: 'Accept routes from VPNs' }).check()
    await vpn.getByRole('checkbox', { name: 'Announce routes to VPNs' }).check()
    await textField(vpn, 'Route distinguisher').fill('65001:7')
    await textField(vpn, 'Route targets').fill('65001:7')
    await choiceField(vpn, 'MPLS label').fill('auto')
    await queueSettings(vpn)
    const routes = settingsForm(page, `BGP EVPN in VRF ${CUSTOMER}`)
    await routes.getByRole('button', { name: 'Routes of this VRF' }).click()
    await routes.getByRole('checkbox', { name: 'Announce the IPv4 routes of BGP' }).check()
    // Without one, the routes are not announced. With one, the routing service of
    // VyOS can crash when BGP is removed and switched on again, as other specs do.
    await expect(routes.getByText(`VRF ${CUSTOMER} needs a number (VNI) for its routes.`)).toBeVisible()
    await queueSettings(routes)
    await commitPendingChanges(page)

    const received = (pattern: string) =>
      expect.poll(() => speaker.hasReceived(new RegExp(pattern)), { timeout: 60_000 }).toBe(true)
    await received(`${hex(RD)}c63364`)
    // The network with a label of its own, and the normal one with a label.
    if (hasVpnNetwork) await received('0006410000fde900000009644047')
    await received('00010404.{10}30.{6}644048')
    expect(speaker.hasReceived(/0311/)).toBe(false)
    await expect.poll(() => learned(CUSTOMER), { timeout: 30_000 }).toEqual(['203.0.113.0/25'])
    expect(await learned()).toContain('203.0.113.128/25')
    expect(await show('bgp', 'ipv4', 'flowspec')).toContain('to 192.0.2.128/25')

    await expect(async () => {
      await page.goto('/protocols/bgp')
      await expect(tableRow(neighbors, '10.0.2.2')).toContainText('IPv4 VPN: 1 received', { timeout: 8_000 })
    }).toPass({ timeout: 40_000 })
    await expect(tableRow(neighbors, '10.0.2.2')).toContainText('EVPN, IPv4 VPN, IPv4 labeled, IPv4 flowspec')
    await expect(tableRow(neighbors, '10.0.2.2')).toContainText('IPv4 flowspec: 1 received')

    // With the bridge, the network itself is announced too, with its target.
    await setConfig([['interfaces', 'bridge', 'br71', 'member', 'interface', 'vxlan71']])
    await received('0002fde900000047.*0311.{16}0000000020c0000209|0311.{16}0000000020c0000209.*0002fde900000047')

    drawer = await openDrawer(page, 'Edit BGP neighbor 10.0.2.2')
    await drawer.getByRole('checkbox', { name: 'Exchange IPv4 flowspec routes' }).uncheck()
    await expect(drawer.getByText(/restarts the session/)).toBeVisible()
    await queueDrawer(drawer)
    await open(page, 'Networks')
    if (hasVpnNetwork) {
      await expect(tableRow(networks, '100.64.71.0/24')).toContainText('route distinguisher 65001:9, label 100')
      await page.getByRole('button', { name: 'Delete BGP network 100.64.71.0/24 (VPN)' }).click()
    }
    await evpn.getByRole('button', { name: 'Remove network 1' }).click()
    await queueSettings(evpn)
    await open(page, 'Settings')
    await settings.getByRole('button', { name: 'Remove interface 1' }).click()
    await queueSettings(settings)
    speaker.clear()
    await commitPendingChanges(page)

    await received(`${hex(RD)}c63364`)
    await received('0311.{16}0000000020c0000209')
    expect(speaker.hasReceived(/644047/)).toBe(false)
    expect(await show('bgp', 'ipv4', 'flowspec')).not.toContain('192.0.2.128')
  } finally {
    speaker.stop()
  }
})

/**
 * Connects two VRFs and the router, first in one direction and then in both, and
 * takes one VRF out again.
 *
 * Safety: the VRFs only have dummy interfaces and one end of a virtual cable,
 * with addresses for documentation (RFC 5737). The router takes over no default
 * route.
 */
test('connects VRFs with each other and with the router', async ({ page }) => {
  test.setTimeout(240_000)
  await setConfig([
    ['vrf', 'name', RED, 'table', '6171'],
    ['vrf', 'name', BLUE, 'table', '6172'],
    ['interfaces', 'dummy', 'dum71', 'address', '198.51.100.1/25'],
    ['interfaces', 'dummy', 'dum71', 'vrf', RED],
    ['interfaces', 'dummy', 'dum72', 'address', '198.51.100.129/25'],
    ['interfaces', 'dummy', 'dum72', 'vrf', BLUE],
    ['interfaces', 'dummy', 'dum70', 'address', '203.0.113.1/25'],
    ['interfaces', 'virtual-ethernet', 'veth71', 'peer-name', 'veth72'],
    ['interfaces', 'virtual-ethernet', 'veth72', 'peer-name', 'veth71'],
    ['interfaces', 'virtual-ethernet', 'veth71', 'address', '192.0.2.1/30'],
    ['interfaces', 'virtual-ethernet', 'veth72', 'address', '192.0.2.2/30'],
    ['interfaces', 'virtual-ethernet', 'veth72', 'vrf', RED],
  ])
  const neighbors = page.getByRole('region', { name: 'Neighbors' })
  const leaking = (vrf?: string) => settingsForm(page, `BGP VRF and VPN${vrf ? ` in VRF ${vrf}` : ''}`)

  await login(page)
  await page.goto('/protocols/bgp')
  await switchOn(page, 'BGP', '65001')
  await open(page, 'Networks')
  await redistributeConnected(page)
  await addToList(leaking(), 'IPv4 routes from', RED)
  await expect(leaking().getByText(`VRF ${RED} has no BGP yet.`)).toBeVisible()
  await queueSettings(leaking())

  await chooseVrf(page, RED)
  await switchOn(page, `BGP in VRF ${RED}`, '65001')
  await redistributeConnected(page)
  await addToList(leaking(RED), 'IPv4 routes from', 'default', BLUE)
  await queueSettings(leaking(RED))
  await open(page, 'Neighbors')
  let drawer = await openDrawer(page, 'Add neighbor')
  await choiceField(drawer, 'Address or interface').fill('192.0.2.1')
  await choiceField(drawer, 'Remote AS').fill('65001')
  await drawer.getByRole('checkbox', { name: 'Exchange IPv6 routes' }).check()
  await drawer.getByRole('button', { name: 'Timers, BFD and restart' }).click()
  await textField(drawer, 'Connect again after (seconds)').fill('2')
  await queueDrawer(drawer)

  await chooseVrf(page, BLUE)
  await switchOn(page, `BGP in VRF ${BLUE}`, '65002')
  await open(page, 'Networks')
  await redistributeConnected(page)
  await commitPendingChanges(page)

  // The routes of the router are its interfaces.
  await expect.poll(() => learned(RED), { timeout: 60_000 }).toEqual(await withEth3('10.0.2.0/24', '198.51.100.128/25', '203.0.113.0/25'))
  await expect.poll(() => learned(), { timeout: 30_000 }).toContain('198.51.100.0/25')
  expect(await learned(BLUE)).toEqual([])

  // Real packets, there and back.
  await page.goto('/diagnostics/ping')
  await textField(page, 'Target').fill('198.51.100.1')
  await page.getByRole('button', { name: 'Ping', exact: true }).click()
  await expect(
    page.getByText(/3 received, 0% packet loss|This router has no ping for the app/).first(),
  ).toBeVisible({ timeout: 40_000 })

  // Nobody answers yet: the router has no such neighbor.
  await page.goto(`/protocols/bgp/neighbors?vrf=${RED}`)
  await expect(tableRow(neighbors, '192.0.2.1')).toContainText('Connecting')
  await chooseVrf(page, '')
  drawer = await openDrawer(page, 'Add neighbor')
  await choiceField(drawer, 'Address or interface').fill('192.0.2.2')
  await choiceField(drawer, 'Remote AS').fill('internal')
  await drawer.getByRole('checkbox', { name: 'Exchange IPv6 routes' }).check()
  await queueDrawer(drawer)
  await chooseVrf(page, BLUE)
  await open(page, 'Networks')
  await addToList(leaking(BLUE), 'IPv4 routes from', RED)
  await expect(leaking(BLUE).getByText(/reach each other yet/)).toHaveCount(0)
  await queueSettings(leaking(BLUE))
  await commitPendingChanges(page)

  await expect.poll(() => learned(BLUE), { timeout: 60_000 }).toEqual(['192.0.2.0/30', '198.51.100.0/25'])
  for (const [vrf, neighbor] of [[RED, '192.0.2.1'], ['', '192.0.2.2']]) {
    await expect(async () => {
      await page.goto(`/protocols/bgp/neighbors${vrf && `?vrf=${vrf}`}`)
      await expect(tableRow(neighbors, neighbor)).toContainText('Established', { timeout: 8_000 })
    }).toPass({ timeout: 60_000 })
    await expect(page.getByRole('region', { name: 'Other live neighbors' })).toHaveCount(0)
  }

  // Others need the BGP of the VRF as long as they take over its routes.
  await page.goto(`/protocols/bgp/networks?vrf=${BLUE}`)
  await removeService(page, `BGP in VRF ${BLUE}`)
  await expect(page.getByText(`BGP of VRF ${BLUE} has to stay as long as others take over its routes: VRF ${RED}.`)).toBeVisible()
  await chooseVrf(page, RED)
  await leaking(RED).getByRole('button', { name: `Remove ${BLUE}` }).click()
  await queueSettings(leaking(RED))
  // In one commit, the other VRF would lose its other routes too.
  await chooseVrf(page, BLUE)
  await expect(page.getByText('Better use two commits')).toBeVisible()
  await page.getByRole('button', { name: `Restore BGP in VRF ${BLUE}` }).click()
  await commitPendingChanges(page)
  await expect.poll(() => learned(RED), { timeout: 30_000 }).toEqual(await withEth3('10.0.2.0/24', '203.0.113.0/25'))
  await removeService(page, `BGP in VRF ${BLUE}`)
  await expect(page.getByText('Better use two commits')).toHaveCount(0)
  await commitPendingChanges(page)
  expect(await configValue(...bgpOf(BLUE), 'system-as')).toBeUndefined()
  expect(await learned(RED)).toEqual(await withEth3('10.0.2.0/24', '203.0.113.0/25'))
})
