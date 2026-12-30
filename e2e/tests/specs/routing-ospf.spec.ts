import type { Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  addEntry,
  addToList,
  choiceField,
  commitPendingChanges,
  configTree,
  login,
  openDrawer,
  queueDrawer,
  queueSettings,
  removeService,
  resetConfig,
  serviceSwitch,
  setConfig,
  settingsForm,
  showOutput,
  tableRow,
  textField,
  vyosHas,
} from './helpers'

// Leave nothing behind on the shared VM (see resetConfig). The VRF goes last:
// VyOS deletes it before it tells the routing service, which crashes if a
// virtual link in the VRF sends something in between. Deleting OSPF of the VRF
// alone, here or on the page, only reaches it with the commit after that.
test.afterEach(async () => {
  await resetConfig([['vrf', 'name', 'E2EOSPF', 'protocols', 'ospf']])
  await resetConfig([
    ['protocols', 'ospf'],
    ['protocols', 'ospfv3'],
  ])
  await resetConfig([
    ['protocols', 'bfd'],
    ['protocols', 'static', 'route', '198.18.1.0/24'],
    ['protocols', 'static', 'route', '198.18.2.0/24'],
    ['vrf'],
    ['interfaces', 'virtual-ethernet'],
    ['policy'],
  ])
})

/** Opens a group of rare options. */
const unfold = (scope: Page | Locator, legend: string) =>
  scope.getByRole('button', { name: legend, exact: true }).click()

/**
 * Sets up OSPF and OSPFv3 in one commit, changes them in a second one and
 * removes them in a third one.
 *
 * Safety: only eth1 takes part, which is connected to nothing. No interface
 * has an address in the networks of the areas, which are for documentation
 * (RFC 5737), so OSPF never runs on eth0, which the REST API uses.
 */
test('sets up, changes and removes OSPF and OSPFv3 through real VyOS commits', async ({ page }) => {
  const live = page.getByRole('region', { name: 'Live status' })
  const areas = page.getByRole('region', { name: 'Areas' })
  const interfaces = page.getByRole('region', { name: 'Interfaces' })
  const redistribution = page.getByRole('region', { name: 'Redistribution' })
  const defaultRoute = page.getByRole('checkbox', { name: 'Announce a default route' })
  const secret = (scope: Locator) => scope.locator('input[type="password"]')

  await login(page)
  await page.goto('/protocols/ospf')
  await page.getByRole('button', { name: 'Switch on OSPF' }).click()
  let drawer = await openDrawer(page, 'Add area')
  await expect(textField(drawer, 'Area')).toHaveValue('0')
  await addToList(drawer, 'Networks', '192.0.2.0/24', '198.51.100.0/24')
  await choiceField(drawer, 'Authentication').selectOption('md5')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add area')
  await textField(drawer, 'Area').fill('0.0.0.1')
  await choiceField(drawer, 'Area type').selectOption('nssa')
  await drawer.getByRole('checkbox', { name: 'No summary' }).check()
  await choiceField(drawer, 'Translate external routes').selectOption('always')
  const range = await addEntry(drawer, 'range')
  await textField(range, 'Prefix').fill('203.0.113.0/24')
  await textField(range, 'Cost').fill('7')
  await queueDrawer(drawer)

  drawer = await openDrawer(page, 'Add interface')
  await choiceField(drawer, 'Interface').fill('eth1')
  await textField(drawer, 'Cost').fill('10')
  await choiceField(drawer, 'Method').selectOption('md5')
  await secret(await addEntry(drawer, 'key')).fill('e2efirst')
  await secret(await addEntry(drawer, 'key')).fill('e2esecond')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add source to Redistribution')
  await choiceField(drawer, 'Source').selectOption('static')
  await choiceField(drawer, 'Metric type').selectOption('1')
  await queueDrawer(drawer)
  await defaultRoute.check()
  await unfold(settingsForm(page, 'OSPF'), 'Distance')
  await textField(settingsForm(page, 'OSPF'), 'External').fill('120')
  await queueSettings(settingsForm(page, 'OSPF'))

  await page.getByRole('link', { name: 'OSPFv3' }).click()
  await page.getByRole('button', { name: 'Switch on OSPFv3' }).click()
  drawer = await openDrawer(page, 'Add area')
  await choiceField(drawer, 'Area type').selectOption('stub')
  await textField(drawer, 'Area').fill('1')
  await textField(await addEntry(drawer, 'range'), 'Prefix').fill('2001:db8::/32')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add interface')
  await choiceField(drawer, 'Interface').fill('eth1')
  await choiceField(drawer, 'Area').fill('1')
  await drawer.getByRole('checkbox', { name: 'Passive' }).check()
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/protocols/ospfv3')
  await expect(live).toContainText('No OSPFv3 neighbors found.')
  await expect(tableRow(areas, '2001:db8::/32')).toContainText('stub')
  await expect(tableRow(interfaces, 'eth1')).toContainText('Passive')
  await page.goto('/protocols/ospf')
  await expect(live).toContainText('No OSPF neighbors found.')
  await expect(tableRow(areas, '192.0.2.0/24, 198.51.100.0/24')).toContainText('md5')
  await expect(tableRow(areas, '0.0.0.1')).toContainText('nssa, no summary')
  await expect(tableRow(areas, '0.0.0.1')).toContainText('203.0.113.0/24 cost 7')
  await expect(tableRow(interfaces, 'eth1')).toContainText('md5, key 1, 2')
  await expect(tableRow(redistribution, 'static')).toContainText('1')
  await expect(defaultRoute).toBeChecked()

  // One of the keys goes, and the other one stays without being typed again.
  drawer = await openDrawer(page, 'Edit OSPF interface eth1')
  await drawer.getByRole('button', { name: 'Remove key 1' }).click()
  await textField(await addEntry(drawer, 'key'), 'Key ID').fill('3')
  await secret(drawer.getByRole('group', { name: 'key 2' })).fill('e2ethird')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Edit OSPF area 0.0.0.1')
  await choiceField(drawer, 'Area type').selectOption('stub')
  await drawer.getByRole('button', { name: 'Remove range 1' }).click()
  await queueDrawer(drawer)
  // VyOS keeps empty nodes, and both of them would mean something.
  await defaultRoute.uncheck()
  await textField(settingsForm(page, 'OSPF'), 'External').fill('')
  await queueSettings(settingsForm(page, 'OSPF'))
  await page.getByRole('button', { name: 'Delete OSPF redistribution of static' }).click()
  await commitPendingChanges(page)

  await page.goto('/protocols/ospf')
  await expect(tableRow(interfaces, 'eth1')).toContainText('md5, key 2, 3')
  await expect(tableRow(areas, '0.0.0.1')).toContainText('stub, no summary')
  await expect(tableRow(areas, '0.0.0.1')).not.toContainText('203.0.113.0/24')
  await expect(tableRow(redistribution, 'static')).toHaveCount(0)
  await expect(defaultRoute).not.toBeChecked()

  await removeService(page, 'OSPF')
  await page.getByRole('link', { name: 'OSPFv3' }).click()
  await removeService(page, 'OSPFv3')
  await commitPendingChanges(page)
  await page.goto('/protocols/ospf')
  await expect(serviceSwitch(page, 'OSPF')).toContainText('Off')
  await page.goto('/protocols/ospfv3')
  await expect(serviceSwitch(page, 'OSPFv3')).toContainText('Off')
})

/** The rarer options, all in one commit: VyOS and its routing service have to
 * accept them, and the settings that are switched off have to go again. */
test('sets and removes the rarer options', async ({ page }) => {
  const hasCompatible = await vyosHas('protocols', 'ospf', 'compatible', 'rfc1583')
  await setConfig([
    ['policy', 'access-list', '10', 'rule', '10', 'action', 'permit'],
    ['policy', 'access-list', '10', 'rule', '10', 'source', 'any'],
    ['policy', 'access-list6', 'E2E6', 'rule', '10', 'action', 'permit'],
    ['policy', 'access-list6', 'E2E6', 'rule', '10', 'source', 'any'],
    ['protocols', 'ospf', 'area', '1', 'network', '192.0.2.0/24'],
    ['protocols', 'ospf', 'interface', 'eth1', 'cost', '10'],
    ['protocols', 'ospfv3', 'area', '1'],
    ['protocols', 'ospfv3', 'interface', 'eth1', 'area', '1'],
  ])
  const form = settingsForm(page, 'OSPF')
  const check = (scope: Locator, name: string) => scope.getByRole('checkbox', { name, exact: true }).check()

  await login(page)
  await page.goto('/protocols/ospf')
  let drawer = await openDrawer(page, 'Edit OSPF area 1')
  await unfold(drawer, 'Filters between areas')
  await choiceField(drawer, 'Networks from other areas').fill('10')
  await unfold(drawer, 'Shortcut')
  await choiceField(drawer, 'Direct routes through this area').selectOption('enable')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Edit OSPF interface eth1')
  await check(drawer, 'Never passive')
  await unfold(drawer, 'More timers')
  await textField(drawer, 'Hellos per second').fill('4')
  await textField(drawer, 'Retransmit interval (seconds)').fill('6')
  await textField(drawer, 'Transmit delay (seconds)').fill('2')
  await unfold(drawer, 'More options')
  await textField(drawer, 'Bandwidth (Mbit/s)').fill('100')
  await check(drawer, "Don't wait for LDP")
  await queueDrawer(drawer)

  await textField(form, 'Paths at the same time').fill('4')
  await check(form, 'Passive on all interfaces')
  await unfold(form, 'Filters for redistributed routes')
  const filter = await addEntry(form, 'filter')
  await choiceField(filter, 'Access list').fill('10')
  await check(filter, 'static')
  await unfold(form, 'Keep traffic away from this router')
  await textField(form, 'After a start (seconds)').fill('60')
  await unfold(form, 'Timers')
  await textField(form, 'Calculate after a change (ms)').fill('100')
  await textField(form, 'Check for renewal every (seconds)').fill('100')
  await unfold(form, 'Neighbors with a fixed address')
  const neighbor = await addEntry(form, 'neighbor')
  await textField(neighbor, 'Address').fill('192.0.2.9')
  await textField(neighbor, 'Priority').fill('1')
  await unfold(form, 'Segment routing (MPLS)')
  await check(form, 'Announce labels with OSPF')
  await textField(form, 'First label for all routers').fill('16000')
  await textField(form, 'Last label for all routers').fill('23999')
  const segment = await addEntry(form, 'prefix')
  await textField(segment, 'Prefix').fill('198.51.100.1/32')
  await textField(segment, 'Index').fill('5')
  await unfold(form, 'Traffic engineering and LDP (MPLS)')
  await check(form, 'Avoid links until LDP is ready')
  await unfold(form, 'Compatibility')
  await choiceField(form, 'Type for border routers').selectOption('shortcut')
  await check(form, 'Opaque LSAs')
  await check(form, 'Choose external routes like old routers (RFC 1583)')
  await unfold(form, 'Logging')
  await check(form, 'Log when neighbors come and go')
  await check(form, 'All steps in between too')
  await queueSettings(form)

  await page.goto('/protocols/ospfv3')
  drawer = await openDrawer(page, 'Edit OSPFv3 area 1')
  await unfold(drawer, 'Filters between areas')
  await choiceField(drawer, 'Networks for other areas').fill('E2E6')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Edit OSPFv3 interface eth1')
  await unfold(drawer, 'More options')
  await textField(drawer, 'Instance ID').fill('3')
  await textField(drawer, 'MTU for OSPFv3').fill('1400')
  await queueDrawer(drawer)
  const form6 = settingsForm(page, 'OSPFv3')
  await unfold(form6, 'Graceful restart')
  await check(form6, 'Keep the routes during a restart of OSPF')
  await check(form6, 'Help neighbors that restart')
  await addToList(form6, 'Only these neighbors', '192.0.2.9')
  await check(form6, 'Also while the network changes')
  await queueSettings(form6)
  await commitPendingChanges(page, 60_000)

  const ospf = (await configTree('protocols', 'ospf')) as Record<string, unknown>
  expect(ospf).toMatchObject({
    'access-list': { '10': { export: 'static' } },
    area: { '1': { 'import-list': '10', shortcut: 'enable' } },
    capability: { opaque: {} },
    interface: { eth1: { 'hello-multiplier': '4', 'ldp-sync': { disable: {} }, passive: { disable: {} } } },
    'log-adjacency-changes': { detail: {} },
    'passive-interface': 'default',
    'segment-routing': { prefix: { '198.51.100.1/32': { index: { value: '5' } } } },
  })
  // Older versions have another name for it.
  if (hasCompatible) expect(ospf).toHaveProperty('compatible', { rfc1583: {} })
  else expect(ospf).toMatchObject({ parameters: { 'rfc1583-compatibility': {} } })
  expect(await configTree('protocols', 'ospfv3', 'graceful-restart', 'helper')).toEqual({
    enable: { 'router-id': '192.0.2.9' },
    'lsa-check-disable': {},
  })

  await page.goto('/protocols/ospf')
  await form.getByRole('checkbox', { name: 'Announce labels with OSPF' }).uncheck()
  await form.getByRole('checkbox', { name: 'Avoid links until LDP is ready' }).uncheck()
  await form.getByRole('checkbox', { name: 'Log when neighbors come and go' }).uncheck()
  await form.getByRole('button', { name: 'Remove filter 1' }).click()
  await queueSettings(form)
  await commitPendingChanges(page, 60_000)
  const changed = (await configTree('protocols', 'ospf')) as Record<string, unknown>
  for (const node of ['segment-routing', 'ldp-sync', 'log-adjacency-changes']) expect(changed).not.toHaveProperty(node)
  expect(changed['access-list'] ?? {}).toEqual({})
})

/**
 * Two OSPF routers in one: the router itself and a VRF, over two pairs of
 * virtual Ethernet interfaces in area 0 and area 1. What one of them announces
 * has to arrive at the other.
 */
test('connects the router and a VRF, with a virtual link, a route map and a summary', async ({ page }) => {
  const sides = [
    { base: [], id: '192.0.2.101', own: '1', other: '2', digit: '1' },
    { base: ['vrf', 'name', 'E2EOSPF'], id: '192.0.2.102', own: '2', other: '1', digit: '2' },
  ]
  await setConfig([
    ['vrf', 'name', 'E2EOSPF', 'table', '1660'],
    ...sides.flatMap(({ base, own, other, digit }) =>
      [
        ['6', '192.0.2'],
        ['7', '198.51.100'],
      ].flatMap(([pair, network]) => {
        const veth = ['interfaces', 'virtual-ethernet', `veth${pair}${own}`]
        return [
          [...veth, 'peer-name', `veth${pair}${other}`],
          [...veth, 'address', `${network}.${digit}/24`],
          ...(base.length > 0 ? [[...veth, 'vrf', 'E2EOSPF']] : []),
        ]
      }),
    ),
    ['policy', 'access-list', '11', 'rule', '10', 'action', 'permit'],
    ['policy', 'access-list', '11', 'rule', '10', 'source', 'network', '198.18.0.0'],
    ['policy', 'access-list', '11', 'rule', '10', 'source', 'inverse-mask', '0.0.1.255'],
    ['policy', 'route-map', 'E2EOSPF', 'rule', '10', 'action', 'permit'],
    ['policy', 'route-map', 'E2EOSPF', 'rule', '10', 'match', 'ip', 'address', 'access-list', '11'],
    ['protocols', 'static', 'route', '198.18.1.0/24', 'blackhole'],
    ['protocols', 'static', 'route', '198.18.2.0/24', 'blackhole'],
  ])
  await setConfig(
    sides.flatMap(({ base, id, own }) => {
      const ospf = [...base, 'protocols', 'ospf']
      return [
        [...ospf, 'parameters', 'router-id', id],
        [...ospf, 'area', '0', 'authentication', 'md5'],
        [...ospf, 'area', '1'],
        [...ospf, 'interface', `veth6${own}`, 'authentication', 'md5', 'key-id', '1', 'md5-key', 'e2ekey'],
        ...['0', '1'].flatMap((area) => {
          const iface = [...ospf, 'interface', `veth${area === '0' ? '6' : '7'}${own}`]
          return [
            [...iface, 'area', area],
            [...iface, 'hello-interval', '1'],
            [...iface, 'dead-interval', '4'],
          ]
        }),
      ]
    }),
  )

  async function addVirtualLink(place: string, router: string) {
    const drawer = await openDrawer(page, `Edit OSPF area 1${place}`)
    await unfold(drawer, 'Virtual links')
    const link = await addEntry(drawer, 'virtual link')
    await textField(link, 'Router ID').fill(router)
    await choiceField(link, 'Method').selectOption('md5')
    await (await addEntry(link, 'key')).locator('input[type="password"]').fill('e2elink')
    await unfold(link, 'Timers')
    await textField(link, 'Hello interval (seconds)').fill('1')
    await textField(link, 'Dead interval (seconds)').fill('4')
    await queueDrawer(drawer)
  }

  const live = page.getByRole('region', { name: 'Live status' })
  const form = settingsForm(page, 'OSPF')
  await login(page)
  await page.goto('/protocols/ospf')
  await addVirtualLink('', '192.0.2.102')
  let drawer = await openDrawer(page, 'Edit OSPF interface veth61')
  await drawer.getByRole('checkbox', { name: 'BFD', exact: true }).check()
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add source to Redistribution')
  await choiceField(drawer, 'Source').selectOption('static')
  await choiceField(drawer, 'Route map').fill('E2EOSPF')
  await queueDrawer(drawer)
  await unfold(form, 'Graceful restart')
  await form.getByRole('checkbox', { name: 'Keep the routes during a restart of OSPF' }).check()
  await form.getByRole('checkbox', { name: 'Help neighbors that restart' }).check()
  await queueSettings(form)

  await choiceField(page, 'VRF').selectOption('E2EOSPF')
  await addVirtualLink(' in VRF E2EOSPF', '192.0.2.101')
  drawer = await openDrawer(page, 'Edit OSPF interface veth62 in VRF E2EOSPF')
  await drawer.getByRole('checkbox', { name: 'BFD', exact: true }).check()
  await queueDrawer(drawer)
  await commitPendingChanges(page, 60_000)

  // Of the same router over both links and over the virtual one.
  await expect(async () => {
    await page.goto('/protocols/ospf?vrf=E2EOSPF')
    for (const iface of ['veth62', 'veth72', 'VLINK']) {
      await expect(tableRow(live, iface)).toContainText('192.0.2.101', { timeout: 8_000 })
      await expect(tableRow(live, iface)).toContainText('Full')
    }
  }).toPass({ timeout: 90_000 })
  const routes = () => showOutput('ip', 'route', 'vrf', 'E2EOSPF', 'ospf')
  await expect.poll(routes, { timeout: 30_000 }).toContain('198.18.1.0/24')
  expect(await routes()).not.toContain('198.18.2.0/24')

  // Without the route map, one summary replaces both routes.
  await page.goto('/protocols/ospf')
  drawer = await openDrawer(page, 'Edit OSPF redistribution of static')
  await choiceField(drawer, 'Route map').fill('')
  await queueDrawer(drawer)
  await unfold(form, 'Summaries of redistributed routes')
  const summary = await addEntry(form, 'summary')
  await textField(summary, 'Prefix').fill('198.18.0.0/16')
  await textField(summary, 'Tag').fill('7')
  await queueSettings(form)
  drawer = await openDrawer(page, 'Edit OSPF area 1')
  await drawer.getByRole('button', { name: 'Remove virtual link 1' }).click()
  await queueDrawer(drawer)
  await commitPendingChanges(page, 60_000)
  await expect.poll(routes, { timeout: 60_000 }).toContain('198.18.0.0/16')
  await expect.poll(routes, { timeout: 30_000 }).not.toContain('198.18.1.0/24')
  await expect(async () => {
    await page.goto('/protocols/ospf')
    await expect(tableRow(live, 'veth61')).toContainText('Full', { timeout: 8_000 })
    await expect(tableRow(live, 'VLINK')).toHaveCount(0)
  }).toPass({ timeout: 60_000 })

  await page.goto('/protocols/ospf?vrf=E2EOSPF')
  await removeService(page, 'OSPF in VRF E2EOSPF')
  await commitPendingChanges(page, 60_000)
  expect(await configTree('vrf', 'name', 'E2EOSPF', 'protocols', 'ospf')).toBeUndefined()
})
