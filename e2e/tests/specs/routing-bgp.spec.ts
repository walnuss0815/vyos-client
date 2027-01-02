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
  serviceSwitch,
  setConfig,
  settingsForm,
  show,
  tableRow,
  textField,
  vyosHas,
} from './helpers'

const VRF = 'E2EBGP'
const OTHER = ['vrf', 'name', VRF, 'protocols', 'bgp']

// Leave nothing behind on the shared VM (see resetConfig). VyOS 2025.11 can't
// delete a VRF together with its BGP.
test.afterEach(async () => {
  await resetConfig([OTHER])
  await resetConfig([
    ['protocols', 'bgp'],
    ['vrf', 'name', VRF],
    ['interfaces', 'virtual-ethernet', 'veth61'],
    ['interfaces', 'virtual-ethernet', 'veth62'],
    ['interfaces', 'dummy', 'dum61'],
    ['policy', 'prefix-list', 'E2EIN'],
    ['policy', 'prefix-list', 'E2EDUMMY'],
    ['policy', 'route-map', 'E2EMAP'],
  ])
})

/** The second router: a VRF at the other end of a virtual cable. It has two
 * networks. */
const setUpNeighbor = () =>
  setConfig([
    ['vrf', 'name', VRF, 'table', '6161'],
    ['interfaces', 'virtual-ethernet', 'veth61', 'peer-name', 'veth62'],
    ['interfaces', 'virtual-ethernet', 'veth62', 'peer-name', 'veth61'],
    ['interfaces', 'virtual-ethernet', 'veth62', 'vrf', VRF],
    ['interfaces', 'virtual-ethernet', 'veth61', 'address', '192.0.2.1/30'],
    ['interfaces', 'virtual-ethernet', 'veth62', 'address', '192.0.2.2/30'],
    ['interfaces', 'dummy', 'dum61', 'address', '198.51.100.1/25'],
    [...OTHER, 'system-as', '65002'],
    [...OTHER, 'neighbor', '192.0.2.1', 'remote-as', '65001'],
    [...OTHER, 'neighbor', '192.0.2.1', 'password', 'e2etest'],
    [...OTHER, 'neighbor', '192.0.2.1', 'timers', 'connect', '2'],
    [...OTHER, 'neighbor', '192.0.2.1', 'address-family', 'ipv4-unicast'],
    [...OTHER, 'address-family', 'ipv4-unicast', 'network', '203.0.113.0/25'],
    [...OTHER, 'address-family', 'ipv4-unicast', 'network', '203.0.113.128/25'],
    ['policy', 'prefix-list', 'E2EIN', 'rule', '10', 'action', 'permit'],
    ['policy', 'prefix-list', 'E2EIN', 'rule', '10', 'prefix', '203.0.113.0/25'],
    ['policy', 'prefix-list', 'E2EDUMMY', 'rule', '10', 'action', 'permit'],
    ['policy', 'prefix-list', 'E2EDUMMY', 'rule', '10', 'prefix', '198.51.100.0/25'],
    ['policy', 'route-map', 'E2EMAP', 'rule', '10', 'action', 'permit'],
    ['policy', 'route-map', 'E2EMAP', 'rule', '10', 'match', 'ip', 'address', 'prefix-list', 'E2EDUMMY'],
  ])

/** The networks that a router knows from the other one, whose AS number is in
 * their path. */
async function learned(vrf?: string): Promise<string[]> {
  const table = await show('bgp', ...(vrf ? ['vrf', vrf] : []), 'ipv4', 'unicast')
  const lines = table.split('\n').filter((line) => /\s6500[12]\b.*\s[ie?]\s*$/.test(line))
  return lines.flatMap((line) => /\d+(\.\d+){3}\/\d+/.exec(line)?.[0] ?? []).sort()
}

/** The live state of the neighbor. */
async function neighborState(): Promise<Record<string, unknown>> {
  const neighbors = JSON.parse(await show('bgp', 'neighbors', 'json')) as Record<string, Record<string, unknown>>
  return neighbors['192.0.2.2']
}

// Loading the page anew would drop the queued password.
const open = (page: Page, tab: string) =>
  page.getByRole('navigation', { name: 'BGP' }).getByRole('link', { name: tab, exact: true }).click()

/**
 * Sets up BGP in one commit, changes it in a second one and removes it in a
 * third one, with a neighbor that really exchanges routes.
 *
 * Safety: the AS numbers and addresses are for private use and documentation
 * (RFC 6996, RFC 5737, RFC 3849). The only neighbor that answers is a VRF of
 * the same VM, and it doesn't announce a default route.
 */
test('exchanges filtered routes with a neighbor through real VyOS commits', async ({ page }) => {
  test.setTimeout(240_000)
  await setUpNeighbor()
  const hasTables = await vyosHas('protocols', 'bgp', 'address-family', 'ipv4-unicast', 'redistribute', 'table', '61')

  const neighbors = page.getByRole('region', { name: 'Neighbors' })
  const groups = page.getByRole('region', { name: 'Peer groups' })
  const networks = page.getByRole('region', { name: 'Networks' })
  const summaries = page.getByRole('region', { name: 'Summaries' })
  const redistribution = page.getByRole('region', { name: 'IPv4 redistribution' })
  const form = settingsForm(page, 'BGP')

  await login(page)
  await page.goto('/protocols/bgp')
  await page.getByRole('button', { name: 'Switch on BGP' }).click()
  await textField(form, 'System AS').fill('65001')
  await textField(form, 'Router ID').fill('192.0.2.1')
  await queueSettings(form)

  await open(page, 'Peer Groups')
  let drawer = await openDrawer(page, 'Add peer group')
  await textField(drawer, 'Name').fill('E2EGROUP')
  await choiceField(drawer, 'Remote AS').fill('65002')
  await drawer.getByLabel('Password', { exact: true }).fill('e2etest')
  await drawer.getByRole('checkbox', { name: 'Exchange IPv4 routes' }).check()
  await expect(drawer.getByText(/accepts every route/)).toBeVisible()
  await choiceField(drawer, 'Prefix list for receiving').fill('E2EIN')
  await expect(drawer.getByText(/accepts every route/)).toHaveCount(0)
  await drawer.getByRole('button', { name: 'Next hop and AS path, IPv4' }).click()
  await drawer.getByRole('checkbox', { name: 'Next hop self', exact: true }).check()
  await queueDrawer(drawer)

  await open(page, 'Neighbors')
  drawer = await openDrawer(page, 'Add neighbor')
  await choiceField(drawer, 'Address or interface').fill('192.0.2.2')
  await choiceField(drawer, 'Peer group').selectOption('E2EGROUP')
  await drawer.getByRole('button', { name: 'Timers, BFD and restart' }).click()
  await textField(drawer, 'Keepalive interval (seconds)').fill('5')
  await textField(drawer, 'Hold time (seconds)').fill('15')
  await textField(drawer, 'Connect again after (seconds)').fill('2')
  await queueDrawer(drawer)

  // VyOS wants the AS of such a neighbor in another place.
  drawer = await openDrawer(page, 'Add neighbor')
  await choiceField(drawer, 'Address or interface').fill('eth1')
  await choiceField(drawer, 'Remote AS').fill('external')
  await drawer.getByRole('button', { name: 'Connection' }).click()
  await drawer.getByRole('checkbox', { name: 'Shut down' }).check()
  await drawer.getByRole('checkbox', { name: 'Exchange IPv6 routes' }).check()
  await queueDrawer(drawer)

  // Never connects. FRR writes the address in lower case.
  drawer = await openDrawer(page, 'Add neighbor')
  await choiceField(drawer, 'Address or interface').fill('2001:DB8::3')
  await choiceField(drawer, 'Remote AS').fill('65003')
  await drawer.getByLabel('Password', { exact: true }).fill('e2etest')
  await drawer.getByRole('checkbox', { name: 'Exchange IPv6 routes' }).check()
  await queueDrawer(drawer)
  await expect(tableRow(neighbors, '2001:DB8::3')).not.toContainText('Connecting')

  await open(page, 'Networks')
  drawer = await openDrawer(page, 'Add network')
  await addToList(drawer, 'Prefixes', '100.64.61.0/24', '100.64.62.0/24', '2001:db8:a::/48')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add source to IPv4 redistribution')
  const otherTable = choiceField(drawer, 'Source').getByRole('option', { name: 'another routing table' })
  await expect(otherTable).toHaveCount(hasTables ? 1 : 0)
  await choiceField(drawer, 'Source').selectOption('connected')
  await textField(drawer, 'Metric').fill('50')
  await choiceField(drawer, 'Route map').fill('E2EMAP')
  await queueDrawer(drawer)
  if (hasTables) {
    drawer = await openDrawer(page, 'Add source to IPv4 redistribution')
    await choiceField(drawer, 'Source').selectOption('another routing table')
    await textField(drawer, 'Table').fill('61')
    await queueDrawer(drawer)
  }
  drawer = await openDrawer(page, 'Add summary')
  await textField(drawer, 'Prefix').fill('100.64.0.0/16')
  await drawer.getByRole('checkbox', { name: 'Only announce the summary' }).check()
  await queueDrawer(drawer)

  await open(page, 'Settings')
  await form.getByRole('checkbox', { name: 'Log when a session starts or ends' }).check()
  await form.getByRole('checkbox', { name: 'Graceful restart' }).check()
  await textField(form, 'IPv4 paths over other ASes').fill('4')
  await form.getByRole('button', { name: 'Distances' }).click()
  await textField(form, 'Other ASes, IPv4').fill('21')
  await textField(form, 'Own AS, IPv4').fill('201')
  await textField(form, 'Own routes, IPv4').fill('202')
  await form.getByRole('button', { name: 'Neighbors without an entry' }).click()
  const range = await addEntry(form, 'listen range')
  await textField(range, 'Network').fill('192.0.2.128/25')
  await choiceField(range, 'Peer group').selectOption('E2EGROUP')
  await queueSettings(form)
  await commitPendingChanges(page)

  // Only what the filters and the summary let through.
  await expect.poll(() => learned(), { timeout: 60_000 }).toEqual(['203.0.113.0/25'])
  await expect.poll(() => learned(VRF), { timeout: 30_000 }).toEqual(['100.64.0.0/16', '198.51.100.0/25'])
  const state = await neighborState()
  expect(state).toMatchObject({ bgpTimerHoldTimeMsecs: 15_000, bgpTimerKeepAliveIntervalMsecs: 5_000 })
  expect(state.gracefulRestartInfo).toMatchObject({ localGrMode: expect.stringMatching(/^Restart/) })
  expect(await show('ip', 'route', '203.0.113.0/25')).toMatch(/"bgp", distance 21\b/)

  await expect(async () => {
    await page.goto('/protocols/bgp')
    await expect(tableRow(neighbors, '192.0.2.2')).toContainText(/IPv4: 1 received, \d sent/, { timeout: 8_000 })
  }).toPass({ timeout: 40_000 })
  await expect(tableRow(neighbors, '192.0.2.2')).toContainText('65002 (from the group)')
  await expect(tableRow(neighbors, '192.0.2.2')).toContainText('IPv4 in: E2EIN')
  await expect(tableRow(neighbors, '192.0.2.2')).toContainText('Established')
  await expect(tableRow(neighbors, 'eth1')).toContainText('external')
  await expect(tableRow(neighbors, '2001:DB8::3').getByRole('cell').nth(1)).toContainText(/Connecting (Idle|Connect|Active)/)
  await expect(tableRow(neighbors, 'eth1').getByRole('cell').nth(1)).toHaveText(/^Shut down/)
  await expect(page.getByRole('region', { name: 'Other live neighbors' })).toHaveCount(0)

  // Without a filter of its own, the neighbor keeps that of the group.
  drawer = await openDrawer(page, 'Edit BGP neighbor 192.0.2.2')
  await textField(drawer, 'Description').fill('e2e')
  await drawer.getByRole('checkbox', { name: 'Own settings for IPv4 routes' }).check()
  await expect(choiceField(drawer, 'Prefix list for receiving')).toHaveAttribute(
    'placeholder',
    'E2EIN (from the group)',
  )
  await choiceField(drawer, 'Route map for announcing').fill('E2EMAP')
  await textField(drawer, 'Hold time (seconds)').fill('')
  await textField(drawer, 'Keepalive interval (seconds)').fill('')
  await queueDrawer(drawer)
  await page.getByRole('button', { name: 'Delete BGP neighbor eth1' }).click()
  await open(page, 'Peer Groups')
  await expect(tableRow(groups, 'E2EGROUP')).toContainText('IPv4')
  drawer = await openDrawer(page, 'Edit BGP peer group E2EGROUP')
  await drawer.getByRole('checkbox', { name: 'Next hop self', exact: true }).uncheck()
  await choiceField(drawer, 'Prefix list for receiving').fill('')
  await expect(drawer.getByLabel('Password', { exact: true })).toHaveAttribute('placeholder', 'Set, leave blank to keep')
  await queueDrawer(drawer)
  await open(page, 'Networks')
  await expect(tableRow(networks, '2001:db8:a::/48')).toHaveCount(1)
  await expect(tableRow(redistribution, 'connected')).toContainText('E2EMAP')
  drawer = await openDrawer(page, 'Edit BGP IPv4 redistribution of connected')
  await textField(drawer, 'Metric').fill('')
  await queueDrawer(drawer)
  await page.getByRole('button', { name: 'Delete BGP network 100.64.62.0/24' }).click()
  await page.getByRole('button', { name: 'Delete BGP summary 100.64.0.0/16' }).click()
  await open(page, 'Settings')
  await textField(form, 'Router ID').fill('192.0.2.5')
  await expect(form.getByText(/restarts all sessions/)).toBeVisible()
  for (const name of ['Other ASes, IPv4', 'Own AS, IPv4', 'Own routes, IPv4']) await textField(form, name).fill('')
  await form.getByRole('button', { name: 'Remove listen range 1' }).click()
  await queueSettings(form)
  await commitPendingChanges(page)

  await expect.poll(() => learned(), { timeout: 60_000 }).toEqual(['203.0.113.0/25', '203.0.113.128/25'])
  await expect.poll(() => learned(VRF), { timeout: 30_000 }).toEqual(['198.51.100.0/25'])
  await open(page, 'Neighbors')
  await expect(tableRow(neighbors, '192.0.2.2')).toContainText('e2e')
  await expect(tableRow(neighbors, 'eth1')).toHaveCount(0)
  await open(page, 'Networks')
  await expect(tableRow(networks, '100.64.62.0/24')).toHaveCount(0)
  await expect(tableRow(summaries, '100.64.0.0/16')).toHaveCount(0)
  await expect(tableRow(redistribution, 'connected')).toContainText('default')

  await removeService(page, 'BGP')
  await expect(page.getByText(`BGP of the router has to stay as long as a VRF uses BGP: ${VRF}.`)).toBeVisible()
  await resetConfig([OTHER])
  await commitPendingChanges(page)
  await page.goto('/protocols/bgp')
  await expect(serviceSwitch(page, 'BGP')).toContainText('Off')
})

/**
 * Commits every rare option that this release of VyOS has, so that its routing
 * service sees them all, and takes them back.
 *
 * Safety: the only neighbor is shut down.
 */
test('commits the rare options of a neighbor and of BGP', async ({ page }) => {
  test.setTimeout(180_000)
  const parameters = ['protocols', 'bgp', 'parameters']
  const has = {
    delay: await vyosHas(...parameters, 'update-delay', 'max-delay'),
    notation: await vyosHas(...parameters, 'as-notation'),
    queues: await vyosHas(...parameters, 'input-queue-limit'),
    autoRa: await vyosHas(...parameters, 'no-ipv6-auto-ra'),
  }
  const form = settingsForm(page, 'BGP')

  await login(page)
  await page.goto('/protocols/bgp')
  await page.getByRole('button', { name: 'Switch on BGP' }).click()
  await textField(form, 'System AS').fill('65001')
  await queueSettings(form)

  let drawer = await openDrawer(page, 'Add neighbor')
  await choiceField(drawer, 'Address or interface').fill('192.0.2.2')
  await choiceField(drawer, 'Remote AS').fill('65002')
  await drawer.getByRole('checkbox', { name: 'Exchange IPv4 routes' }).check()
  await drawer.getByRole('checkbox', { name: 'Exchange IPv6 routes' }).check()
  await drawer.getByRole('button', { name: 'Limits and preference, IPv4' }).click()
  await textField(drawer, 'Maximum prefixes').fill('100')
  await textField(drawer, 'Weight').fill('10')
  await drawer.getByRole('button', { name: 'Next hop and AS path, IPv6' }).click()
  for (const name of ['Keep the link-local next hop', 'Accept routes with your own AS number', 'Pass on attributes unchanged']) {
    await drawer.getByRole('checkbox', { name }).check()
  }
  await drawer.getByRole('checkbox', { name: 'MED', exact: true }).check()
  await textField(drawer, 'How often it can be in the path').fill('2')
  await drawer.getByRole('button', { name: 'Reflection, communities and more paths, IPv4' }).click()
  await drawer.getByRole('checkbox', { name: 'Announce all paths' }).check()
  await drawer.getByRole('checkbox', { name: "Don't send extended communities" }).check()
  await drawer.getByRole('button', { name: 'Connection' }).click()
  await drawer.getByRole('checkbox', { name: 'Shut down' }).check()
  await textField(drawer, 'Maximum distance in hops').fill('1')
  await textField(drawer, 'Port').fill('1179')
  await drawer.getByRole('button', { name: 'Timers, BFD and restart' }).click()
  await drawer.getByRole('checkbox', { name: 'BFD', exact: true }).check()
  await choiceField(drawer, 'Graceful restart').selectOption('Off')
  await drawer.getByRole('button', { name: 'Own AS number and role' }).click()
  await textField(drawer, 'Own AS number for this neighbor').fill('65009')
  await choiceField(drawer, 'AS path').selectOption('Neighbor only sees the other number')
  await choiceField(drawer, 'Role of this router').selectOption('Customer: the neighbor is my provider')
  await drawer.getByRole('button', { name: 'Capabilities' }).click()
  await drawer.getByRole('checkbox', { name: 'IPv4 routes with an IPv6 next hop' }).check()
  await drawer.getByRole('button', { name: 'Path attributes' }).click()
  await addToList(drawer, 'Drop these attributes', '26', '100')
  await queueDrawer(drawer)

  await open(page, 'Settings')
  await form.getByRole('button', { name: 'Timers' }).click()
  await textField(form, 'Keepalive interval (seconds)').fill('10')
  await textField(form, 'Hold time (seconds)').fill('30')
  await textField(form, 'Shortest accepted hold time (seconds)').fill('9')
  if (has.delay) await textField(form, 'After a start, wait at most (seconds)').fill('5')
  else await expect(textField(form, 'After a start, wait at most (seconds)')).toHaveCount(0)
  await textField(form, 'First after (seconds)').fill('10')
  await textField(form, 'Then every (seconds)').fill('10')
  await textField(form, 'Tries').fill('3')
  await form.getByRole('button', { name: 'Choice of the best path' }).click()
  await textField(form, 'Default local preference').fill('150')
  await form.getByRole('checkbox', { name: 'Compare the MED of each AS on its own' }).check()
  await form.getByRole('checkbox', { name: 'A missing one is the worst' }).check()
  await form.getByRole('checkbox', { name: 'Use external and internal paths at the same time' }).check()
  await form.getByRole('button', { name: 'Accepting and announcing routes' }).click()
  await form.getByRole('checkbox', { name: 'Require a filter for neighbors in another AS' }).check()
  await form.getByRole('checkbox', { name: 'Only announce routes that are in use' }).check()
  await form.getByRole('button', { name: 'Sessions', exact: true }).click()
  await form.getByRole('checkbox', { name: 'Move traffic away before maintenance' }).check()
  if (has.autoRa) await form.getByRole('checkbox', { name: /Don't send router advertisements/ }).check()
  else await expect(form.getByRole('checkbox', { name: /Don't send router advertisements/ })).toHaveCount(0)
  if (has.notation) await choiceField(form, 'Show AS numbers as').selectOption('asdot')
  else await expect(choiceField(form, 'Show AS numbers as')).toHaveCount(0)
  if (has.queues) await textField(form, 'Waiting messages, received').fill('20000')
  else await expect(textField(form, 'Waiting messages, received')).toHaveCount(0)
  await form.getByRole('button', { name: 'Route reflector' }).click()
  await textField(form, 'Cluster ID').fill('192.0.2.3')
  await form.getByRole('button', { name: 'Confederation' }).click()
  await textField(form, 'AS number to the outside').fill('65100')
  await addToList(form, 'Other ASes inside', '65010', '65020')
  await form.getByRole('button', { name: 'Dampening of unstable routes' }).click()
  await textField(form, 'Half-life (minutes)').fill('10')
  await textField(form, 'Ignore above (points)').fill('3000')
  await textField(form, 'Use again below (points)').fill('800')
  await textField(form, 'Ignore at most (minutes)').fill('40')
  await queueSettings(form)
  await commitPendingChanges(page)

  const neighbor = ['protocols', 'bgp', 'neighbor', '192.0.2.2']
  expect(await configValue(...neighbor, 'ttl-security', 'hops')).toBe('1')
  expect(await configValue(...parameters, 'confederation', 'identifier')).toBe('65100')
  const state = await neighborState()
  expect(state).toMatchObject({ localAs: 65009, adminShutDown: true })

  // Empty nodes of these options would make VyOS reject the commit.
  await open(page, 'Neighbors')
  drawer = await openDrawer(page, 'Edit BGP neighbor 192.0.2.2')
  await textField(drawer, 'Maximum distance in hops').fill('')
  await textField(drawer, 'Multihop TTL').fill('2')
  await textField(drawer, 'Own AS number for this neighbor').fill('')
  await drawer.getByRole('checkbox', { name: 'BFD', exact: true }).uncheck()
  await queueDrawer(drawer)
  await open(page, 'Settings')
  for (const name of ['First after (seconds)', 'Then every (seconds)', 'Tries', 'Half-life (minutes)', 'Ignore above (points)']) {
    await textField(form, name).fill('')
  }
  for (const name of ['Use again below (points)', 'Ignore at most (minutes)', 'AS number to the outside']) {
    await textField(form, name).fill('')
  }
  await form.getByRole('checkbox', { name: 'Use external and internal paths at the same time' }).uncheck()
  await queueSettings(form)
  await commitPendingChanges(page)
  expect(await configValue(...neighbor, 'ebgp-multihop')).toBe('2')
  await page.reload()
  await expect(form.getByRole('button', { name: 'Dampening of unstable routes' })).toHaveAttribute('aria-expanded', 'false')
})
