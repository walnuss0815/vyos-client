import { expect, test } from './fixtures'
import {
  addEntry,
  choiceField,
  commitPendingChanges,
  login,
  openDrawer,
  queueDrawer,
  resetConfig,
  setConfig,
  settingsForm,
  queueSettings,
  tableRow,
  textField,
  vyosHas,
} from './helpers'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() =>
  resetConfig([
    ['protocols', 'static', 'route', '198.51.100.0/24'],
    ['protocols', 'static', 'route', '203.0.113.0/24'],
    ['protocols', 'static', 'route6', '2001:db8:a::/48'],
    ['protocols', 'static', 'route-map'],
    ['policy', 'route-map', 'E2ESTATIC'],
    ['protocols', 'bfd', 'profile', 'e2e'],
    ['vrf', 'name', 'e2eleak'],
  ]),
)

/**
 * Creates static routes in one commit, looks for them in the router's live
 * routes, then changes and deletes in a second commit.
 *
 * Safety: only documentation networks (RFC 5737, RFC 3849), so the default
 * route and the network of the REST API stay as they are.
 */
test('creates, changes and deletes static routes through real VyOS commits', async ({ page }) => {
  const discard = ['protocols', 'static', 'route', '198.51.100.0/24', 'blackhole']
  const hasMultiHop = await vyosHas(
    ...['protocols', 'static', 'route', '192.0.2.0/24', 'next-hop', '192.0.2.9'],
    ...['bfd', 'multi-hop', 'source-address'],
  )
  const canDisable = await vyosHas(...discard, 'disable')
  await setConfig([
    ['vrf', 'name', 'e2eleak', 'table', '178'],
    ['protocols', 'bfd', 'profile', 'e2e', 'interval', 'transmit', '500'],
    ['policy', 'route-map', 'E2ESTATIC', 'rule', '10', 'action', 'permit'],
  ])
  await login(page)
  await page.goto('/protocols/static')

  let drawer = await openDrawer(page, 'Add IPv4 route')
  await textField(drawer, 'Destination').fill('203.0.113.0/24')
  await addEntry(drawer, 'next hop')
  const first = drawer.getByRole('group', { name: 'next hop 1' })
  await textField(first, 'Address').fill('192.0.2.1')
  await addEntry(drawer, 'next hop')
  const second = drawer.getByRole('group', { name: 'next hop 2' })
  await textField(second, 'Address').fill('192.0.2.2')
  await textField(second, 'Distance').fill('10')
  await second.getByRole('checkbox', { name: 'Disabled' }).check()
  await first.getByRole('button', { name: 'More options' }).click()
  await first.getByRole('checkbox', { name: 'Watch the next hop with BFD' }).check()
  await choiceField(first, 'BFD profile').fill('e2e')
  if (hasMultiHop) {
    await first.getByRole('checkbox', { name: 'Other routers are in between' }).check()
    await textField(first, 'BFD source address').fill('10.0.2.15')
  } else await expect(first.getByRole('checkbox', { name: 'Other routers are in between' })).toHaveCount(0)
  await choiceField(await addEntry(drawer, 'interface'), 'Interface').fill('eth1')
  const leak = await addEntry(drawer, 'next hop')
  await textField(leak, 'Address').fill('192.0.2.3')
  await choiceField(leak, 'On interface').fill('eth1')
  await leak.getByRole('button', { name: 'More options' }).click()
  await choiceField(leak, 'Through VRF').fill('e2eleak')
  await textField(drawer, 'Description').fill('E2E route')
  await queueDrawer(drawer)

  drawer = await openDrawer(page, 'Add IPv4 route')
  await textField(drawer, 'Destination').fill('198.51.100.0/24')
  await choiceField(drawer, 'Drop').selectOption('blackhole')
  await textField(drawer, 'Distance').fill('200')
  await textField(drawer, 'Tag').fill('7')
  await queueDrawer(drawer)

  drawer = await openDrawer(page, 'Add IPv6 route')
  await textField(drawer, 'Destination').fill('2001:db8:a::/48')
  await textField(await addEntry(drawer, 'next hop'), 'Address').fill('2001:db8::1')
  await textField(await addEntry(drawer, 'next hop'), 'Address').fill('fe80::1')
  await choiceField(drawer.getByRole('group', { name: 'next hop 2' }), 'On interface').fill('eth1')
  await queueDrawer(drawer)
  await choiceField(page, 'Route map').fill('E2ESTATIC')
  await queueSettings(settingsForm(page, 'static routes'))
  await commitPendingChanges(page)

  await page.goto('/protocols/static')
  await expect(choiceField(page, 'Route map')).toHaveValue('E2ESTATIC')
  await expect(tableRow(page, '203.0.113.0/24')).toContainText('E2E route')
  await expect(tableRow(page, '203.0.113.0/24')).toContainText('192.0.2.1 with BFD')
  await expect(tableRow(page, '203.0.113.0/24')).toContainText('192.0.2.3 on eth1 in VRF e2eleak')
  await expect(tableRow(page, '2001:db8:a::/48')).toContainText('fe80::1 on eth1')
  await expect(tableRow(page, '203.0.113.0/24')).toContainText('192.0.2.2 distance 10 (disabled)')
  await expect(tableRow(page, '203.0.113.0/24')).toContainText('eth1')
  await expect(tableRow(page, '198.51.100.0/24')).toContainText('blackhole distance 200 tag 7')
  await expect(tableRow(page, '2001:db8:a::/48')).toContainText('2001:db8::1')

  await page.goto('/protocols/live')
  const live = page.getByRole('region', { name: 'IPv4 routes' })
  await live.getByRole('searchbox', { name: 'Filter' }).fill('198.51.100.')
  await expect(tableRow(live, '198.51.100.0/24')).toContainText('static')
  await expect(tableRow(live, '198.51.100.0/24')).toContainText('200/0')

  await page.goto('/protocols/static')
  drawer = await openDrawer(page, 'Edit static route 203.0.113.0/24')
  const changed = drawer.getByRole('group', { name: 'next hop 2' })
  await textField(changed, 'Distance').fill('20')
  await changed.getByRole('checkbox', { name: 'Disabled' }).uncheck()
  await drawer.getByRole('button', { name: 'Remove next hop 3' }).click()
  const watched = drawer.getByRole('group', { name: 'next hop 1' })
  await watched.getByRole('checkbox', { name: 'Watch the next hop with BFD' }).uncheck()
  await textField(drawer, 'Description').fill('')
  await queueDrawer(drawer)
  await choiceField(page, 'Route map').fill('')
  await queueSettings(settingsForm(page, 'static routes'))
  drawer = await openDrawer(page, 'Edit static route 198.51.100.0/24')
  await choiceField(drawer, 'Drop').selectOption('reject')
  if (canDisable) await drawer.getByRole('checkbox', { name: 'Disabled' }).check()
  else await expect(drawer.getByRole('checkbox', { name: 'Disabled' })).toHaveCount(0)
  await queueDrawer(drawer)
  await page.getByRole('button', { name: 'Delete static route 2001:db8:a::/48' }).click()
  await commitPendingChanges(page)

  await page.goto('/protocols/static')
  await expect(tableRow(page, '203.0.113.0/24')).toContainText('192.0.2.2 distance 20')
  await expect(tableRow(page, '203.0.113.0/24')).not.toContainText('disabled')
  await expect(tableRow(page, '203.0.113.0/24')).toContainText('192.0.2.1')
  await expect(tableRow(page, '203.0.113.0/24')).not.toContainText(/BFD|VRF|E2E route/)
  await expect(tableRow(page, '198.51.100.0/24')).toContainText(`reject distance 200 tag 7${canDisable ? ' (disabled)' : ''}`)
  await expect(tableRow(page, '2001:db8:a::/48')).toHaveCount(0)
})
