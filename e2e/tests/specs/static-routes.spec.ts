import { expect, test } from '@playwright/test'
import {
  addEntry,
  choiceField,
  commitPendingChanges,
  login,
  openDrawer,
  queueDrawer,
  resetConfig,
  tableRow,
  textField,
} from './helpers'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() =>
  resetConfig([
    ['protocols', 'static', 'route', '198.51.100.0/24'],
    ['protocols', 'static', 'route', '203.0.113.0/24'],
    ['protocols', 'static', 'route6', '2001:db8:a::/48'],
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
  await login(page)
  await page.goto('/protocols/static')

  let drawer = await openDrawer(page, 'Add IPv4 route')
  await textField(drawer, 'Destination').fill('203.0.113.0/24')
  const first = await addEntry(drawer, 'next hop')
  await textField(first, 'Address').fill('192.0.2.1')
  const second = await addEntry(drawer, 'next hop')
  await textField(second, 'Address').fill('192.0.2.2')
  await textField(second, 'Distance').fill('10')
  await second.getByRole('checkbox', { name: 'Disabled' }).check()
  await choiceField(await addEntry(drawer, 'interface'), 'Interface').fill('eth1')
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
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/protocols/static')
  await expect(tableRow(page, '203.0.113.0/24')).toContainText('192.0.2.1')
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
  await drawer.getByRole('button', { name: 'Remove next hop 1' }).click()
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Edit static route 198.51.100.0/24')
  await choiceField(drawer, 'Drop').selectOption('reject')
  await queueDrawer(drawer)
  await page.getByRole('button', { name: 'Delete static route 2001:db8:a::/48' }).click()
  await commitPendingChanges(page)

  await page.goto('/protocols/static')
  await expect(tableRow(page, '203.0.113.0/24')).toContainText('192.0.2.2 distance 20')
  await expect(tableRow(page, '203.0.113.0/24')).not.toContainText('disabled')
  await expect(tableRow(page, '203.0.113.0/24')).not.toContainText('192.0.2.1')
  await expect(tableRow(page, '198.51.100.0/24')).toContainText('reject distance 200 tag 7')
  await expect(tableRow(page, '2001:db8:a::/48')).toHaveCount(0)
})
