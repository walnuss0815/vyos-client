import type { Locator } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  addEntry,
  addToList,
  choiceField,
  commitPendingChanges,
  login,
  openDrawer,
  queueDrawer,
  queueSettings,
  removeService,
  resetConfig,
  serviceSwitch,
  settingsForm,
  tableRow,
  textField,
} from './helpers'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() =>
  resetConfig([
    ['protocols', 'ospf'],
    ['protocols', 'ospfv3'],
  ]),
)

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
