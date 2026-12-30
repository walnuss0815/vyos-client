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
  tableRow,
  textField,
  vyosHas,
} from './helpers'

const GROUP = 'E2E_CT_HOSTS'
const ROUTE_MAP = 'E2E-SYSTEM-IP'
const IPV4_RULE = ['system', 'conntrack', 'ignore', 'ipv4', 'rule', '10']
const TIMEOUT_RULE = ['system', 'conntrack', 'timeout', 'custom', 'ipv4', 'rule', '10']

// Leave nothing behind on the shared VM (see resetConfig), also no empty nodes.
test.afterEach(() =>
  resetConfig([
    ['system', 'conntrack'],
    ['system', 'flow-accounting'],
    ['system', 'sflow'],
    ['system', 'ip'],
    ['system', 'ipv6'],
    ['system', 'frr'],
    ['policy', 'route-map', ROUTE_MAP],
    ['policy'],
    ['firewall', 'group', 'address-group', GROUP],
    ['firewall'],
  ]),
)

const openMore = async (page: Page, name: string) => {
  await page.getByRole('navigation', { name: 'System' }).getByRole('link', { name: 'More', exact: true }).click()
  await page.getByRole('link', { name, exact: true }).click()
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
}

/**
 * Creates, changes and deletes with one commit for each step. The rules match
 * addresses that don't exist, and the collectors never answer, so the
 * connection of the test stays as it is.
 */
test('sets up connection tracking, traffic export and IP options through real VyOS commits', async ({ page }) => {
  test.setTimeout(300_000)
  const hasWatchTimeout = await vyosHas('system', 'frr', 'watchfrr-timeout')
  await setConfig([
    ['firewall', 'group', 'address-group', GROUP, 'address', '192.0.2.5'],
    ['policy', 'route-map', ROUTE_MAP, 'rule', '10', 'action', 'permit'],
  ])
  await login(page)
  await page.goto('/system/more')

  await openMore(page, 'Connection tracking')
  const tracking = settingsForm(page, 'Connection tracking')
  await textField(tracking, 'Connections at most').fill('300000')
  await tracking.getByRole('checkbox', { name: /^Count the traffic/ }).check()
  await tracking.getByRole('checkbox', { name: 'FTP', exact: true }).check()
  await tracking.getByRole('checkbox', { name: 'SIP', exact: true }).check()
  await tracking.getByRole('button', { name: 'Log connections' }).click()
  await tracking.getByRole('group', { name: 'Log new connections' }).getByRole('checkbox', { name: 'ICMP' }).check()
  await tracking.getByRole('checkbox', { name: 'Add start, end and duration' }).check()
  await queueSettings(tracking)

  let drawer = await openDrawer(page, 'Add IPv4 timeout rule')
  await textField(drawer, 'Description').fill('e2e timeouts')
  await drawer.getByRole('button', { name: 'Destination' }).click()
  await textField(drawer, 'Address').fill('192.0.2.0/24')
  await textField(drawer, 'Port').fill('22')
  await textField(drawer, 'Open').fill('86400')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add IPv6 timeout rule')
  await drawer.getByRole('button', { name: 'Source' }).click()
  await textField(drawer, 'Address').fill('2001:db8::/32')
  await drawer.getByRole('radio', { name: 'UDP' }).check()
  await textField(drawer, 'Both directions').fill('600')
  await queueDrawer(drawer)

  drawer = await openDrawer(page, 'Add IPv4 exception')
  await textField(drawer, 'Description').fill('e2e exception')
  await choiceField(drawer, 'Protocol').fill('tcp')
  await drawer.getByRole('button', { name: 'Source' }).click()
  await choiceField(drawer, 'Address group').fill(GROUP)
  await drawer.getByRole('button', { name: 'Destination' }).click()
  await textField(drawer.getByRole('group', { name: 'Destination' }), 'Port').fill('8080')
  await drawer.getByRole('button', { name: 'TCP flags' }).click()
  await drawer.getByRole('group', { name: 'TCP flags that are set' }).getByRole('checkbox', { name: 'syn' }).check()
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add IPv6 exception')
  await drawer.getByRole('button', { name: 'Destination' }).click()
  await textField(drawer, 'Address').fill('2001:db8::5')
  await queueDrawer(drawer)

  await openMore(page, 'Traffic export (NetFlow and sFlow)')
  await serviceSwitch(page, 'NetFlow').getByRole('button', { name: 'Switch on NetFlow' }).click()
  const netflow = settingsForm(page, 'NetFlow')
  const collector = await addEntry(netflow, 'NetFlow collector')
  await textField(collector, 'Address').fill('192.0.2.10')
  await choiceField(collector, 'Source interface').fill('eth1')
  await addToList(netflow, 'Interfaces', 'eth1')
  await netflow.getByRole('button', { name: 'Timing, memory and VRF' }).click()
  await textField(netflow, 'ID of this router (engine ID)').fill('7')
  await netflow.getByRole('button', { name: 'Queue changes' }).click()
  await serviceSwitch(page, 'sFlow').getByRole('button', { name: 'Switch on sFlow' }).click()
  const sflow = settingsForm(page, 'sFlow')
  await textField(await addEntry(sflow, 'sFlow collector'), 'Address').fill('192.0.2.10')
  await addToList(sflow, 'Interfaces', 'eth1')
  await textField(sflow, 'Send counters every (seconds)').fill('60')
  await sflow.getByRole('button', { name: 'Queue changes' }).click()

  await openMore(page, 'IP options')
  const options = settingsForm(page, 'IP options')
  await options.getByRole('checkbox', { name: /^Share IPv4 connections/ }).check()
  await choiceField(options, 'IPv4 devices at most (ARP table)').selectOption('16384')
  await options.getByRole('button', { name: 'TCP connections of the router itself' }).click()
  await choiceField(options, 'Try smaller packets').selectOption('on-icmp-black-hole')
  await options.getByRole('button', { name: 'Routes from routing protocols and other tables' }).click()
  const routeMap = await addEntry(options, 'IPv4 route map')
  await choiceField(routeMap, 'Routes from').selectOption('bgp')
  await choiceField(routeMap, 'Route map').fill(ROUTE_MAP)
  // Shown until the route maps are loaded. The form can't be submitted before.
  await expect(routeMap.getByText(/^There is no route map/)).toHaveCount(0)
  const table = await addEntry(options, 'routing table')
  await textField(table, 'Table').fill('99')
  await textField(table, 'Distance').fill('200')
  await options.getByRole('button', { name: 'Routing service (FRR)' }).click()
  await options.getByRole('checkbox', { name: 'BGP', exact: true }).check()
  if (hasWatchTimeout) await textField(options, 'Restart a process after (seconds)').fill('120')
  else await expect(textField(options, 'Restart a process after (seconds)')).toHaveCount(0)
  await queueSettings(options)
  await commitPendingChanges(page)

  // Everything is there.
  await page.goto('/')
  await expect(page.getByText('of 300,000')).toBeVisible()
  await page.goto('/system/more')
  await expect(tableRow(page, 'Connection tracking')).toContainText('4 rules')
  await expect(tableRow(page, 'Traffic export')).toContainText('NetFlow, sFlow')
  await expect(tableRow(page, 'IP options')).toContainText('In use')
  expect(await configValue(...TIMEOUT_RULE, 'protocol', 'tcp', 'established')).toBe('86400')
  expect(await configValue(...IPV4_RULE, 'source', 'group', 'address-group')).toBe(GROUP)
  expect(await configValue('system', 'flow-accounting', 'netflow', 'engine-id')).toBe('7')
  expect(await configValue('system', 'ip', 'protocol', 'bgp', 'route-map')).toBe(ROUTE_MAP)

  // Change something on each page.
  await openMore(page, 'Connection tracking')
  await expect(tableRow(page, 'e2e exception')).toContainText(`grp:${GROUP}`)
  await textField(tracking, 'Connections at most').fill('')
  await tracking.getByRole('checkbox', { name: 'SIP', exact: true }).uncheck()
  await tracking.getByRole('group', { name: 'Log new connections' }).getByRole('checkbox', { name: 'ICMP' }).uncheck()
  await queueSettings(tracking)
  drawer = await openDrawer(page, 'Edit IPv4 timeout rule 10')
  await drawer.getByRole('radio', { name: 'UDP' }).check()
  await textField(drawer, 'Other').fill('20')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Edit IPv4 exception 10')
  await drawer.getByRole('group', { name: 'TCP flags that are set' }).getByRole('checkbox', { name: 'syn' }).uncheck()
  await textField(drawer.getByRole('group', { name: 'Destination' }), 'Port').fill('')
  await choiceField(drawer, 'Protocol').fill('')
  await queueDrawer(drawer)

  await openMore(page, 'Traffic export (NetFlow and sFlow)')
  await textField(netflow, 'Port').fill('9995')
  await choiceField(netflow, 'Version').selectOption('10')
  await queueSettings(netflow)
  await removeService(page, 'sFlow')

  await openMore(page, 'IP options')
  await options.getByRole('checkbox', { name: /^Share IPv4 connections/ }).uncheck()
  await choiceField(options, 'IPv4 devices at most (ARP table)').selectOption('')
  await choiceField(options, 'Try smaller packets').selectOption('')
  await options.getByRole('button', { name: 'Remove IPv4 route map 1' }).click()
  await textField(options, 'Distance').fill('')
  await options.getByRole('checkbox', { name: 'BGP', exact: true }).uncheck()
  if (hasWatchTimeout) await textField(options, 'Restart a process after (seconds)').fill('')
  await queueSettings(options)
  await commitPendingChanges(page)

  expect(await configValue(...TIMEOUT_RULE, 'protocol', 'udp', 'unreplied')).toBe('20')
  expect(await configValue(...TIMEOUT_RULE, 'protocol', 'tcp', 'established')).toBeUndefined()
  expect(await configValue(...IPV4_RULE, 'destination', 'port')).toBeUndefined()
  expect(await configValue('system', 'flow-accounting', 'netflow', 'server', '192.0.2.10', 'port')).toBe('9995')
  await expect(serviceSwitch(page, 'sFlow')).toHaveCount(0)

  // Delete the rest.
  await openMore(page, 'Connection tracking')
  await tracking.getByRole('checkbox', { name: /^Count the traffic/ }).uncheck()
  await tracking.getByRole('checkbox', { name: 'FTP', exact: true }).uncheck()
  await queueSettings(tracking)
  for (const family of ['IPv4', 'IPv6']) {
    await page.getByRole('button', { name: `Delete ${family} timeout rule 10` }).click()
    await page.getByRole('button', { name: `Delete ${family} exception 10` }).click()
  }
  await openMore(page, 'Traffic export (NetFlow and sFlow)')
  await expect(serviceSwitch(page, 'sFlow')).toContainText('Off')
  await removeService(page, 'NetFlow')
  await openMore(page, 'IP options')
  await options.getByRole('button', { name: 'Remove routing table 1' }).click()
  await queueSettings(options)
  await commitPendingChanges(page)

  await page.goto('/system/more')
  for (const name of ['Connection tracking', 'Traffic export', 'IP options']) {
    await expect(tableRow(page, name)).toContainText('Not used')
  }
})
