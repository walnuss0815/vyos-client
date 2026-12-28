import { expect, test } from '@playwright/test'
import {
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
test.afterEach(() => resetConfig([['protocols', 'bgp']]))

/**
 * Sets up BGP in one commit, changes it in a second one and removes it in a
 * third one.
 *
 * Safety: the AS numbers and addresses are for private use and documentation
 * (RFC 6996, RFC 5737, RFC 3849). All neighbors but one are shut down, and
 * nobody answers at the address of that one. Without a session, nothing is
 * announced.
 */
test('sets up, changes and removes BGP through real VyOS commits', async ({ page }) => {
  const neighbors = page.getByRole('region', { name: 'Neighbors' })
  const groups = page.getByRole('region', { name: 'Peer groups' })
  const networks = page.getByRole('region', { name: 'Networks' })
  const redistribution = page.getByRole('region', { name: 'Redistribution, IPv4' })
  const form = settingsForm(page, 'BGP')

  await login(page)
  await page.goto('/protocols/bgp')
  await page.getByRole('button', { name: 'Switch on BGP' }).click()
  await textField(form, 'System AS').fill('65001')
  await textField(form, 'Router ID').fill('192.0.2.1')
  await queueSettings(form)

  let drawer = await openDrawer(page, 'Add peer group')
  await textField(drawer, 'Name').fill('E2EGROUP')
  await choiceField(drawer, 'Remote AS').fill('65002')
  await drawer.getByRole('checkbox', { name: 'Exchange IPv4 routes' }).check()
  await drawer.getByRole('checkbox', { name: 'Next hop self' }).check()
  await queueDrawer(drawer)

  drawer = await openDrawer(page, 'Add neighbor')
  await choiceField(drawer, 'Address or interface').fill('192.0.2.2')
  await choiceField(drawer, 'Peer group').selectOption('E2EGROUP')
  await drawer.getByLabel('Password', { exact: true }).fill('e2etest')
  await drawer.getByRole('checkbox', { name: 'Shut down' }).check()
  await queueDrawer(drawer)

  // VyOS wants the AS of such a neighbor in another place.
  drawer = await openDrawer(page, 'Add neighbor')
  await choiceField(drawer, 'Address or interface').fill('eth1')
  await choiceField(drawer, 'Remote AS').fill('external')
  await drawer.getByRole('checkbox', { name: 'Shut down' }).check()
  await drawer.getByRole('checkbox', { name: 'Exchange IPv6 routes' }).check()
  await queueDrawer(drawer)

  // Never connects. FRR writes the address in lower case.
  drawer = await openDrawer(page, 'Add neighbor')
  await choiceField(drawer, 'Address or interface').fill('2001:DB8::3')
  await choiceField(drawer, 'Remote AS').fill('65003')
  await drawer.getByRole('checkbox', { name: 'Exchange IPv6 routes' }).check()
  await queueDrawer(drawer)
  await expect(tableRow(neighbors, '2001:DB8::3')).not.toContainText('Connecting')

  drawer = await openDrawer(page, 'Add networks')
  await addToList(drawer, 'Prefixes', '198.51.100.0/24', '2001:db8:a::/48')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add source to Redistribution, IPv4')
  await choiceField(drawer, 'Source').selectOption('connected')
  await textField(drawer, 'Metric').fill('50')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/protocols/bgp')
  await expect(textField(form, 'System AS')).toHaveValue('65001')
  await expect(tableRow(neighbors, '192.0.2.2')).toContainText('65002 (from the group)')
  await expect(tableRow(neighbors, 'eth1')).toContainText('external')
  await expect(tableRow(neighbors, '2001:DB8::3').getByRole('cell').nth(1)).toContainText(/Connecting (Idle|Connect|Active)/)
  await expect(tableRow(neighbors, '192.0.2.2').getByRole('cell').nth(1)).toHaveText(/^Shut down/)
  await expect(tableRow(neighbors, 'eth1').getByRole('cell').nth(1)).toHaveText(/^Shut down/)
  await expect(page.getByRole('region', { name: 'Other live neighbors' })).toHaveCount(0)
  await expect(tableRow(groups, 'E2EGROUP')).toContainText('IPv4')
  await expect(tableRow(networks, '2001:db8:a::/48')).toHaveCount(1)
  await expect(tableRow(redistribution, 'connected')).toContainText('50')

  // The neighbor has no remote AS of its own, and its password stays.
  drawer = await openDrawer(page, 'Edit BGP neighbor 192.0.2.2')
  await textField(drawer, 'Description').fill('e2e')
  await textField(drawer, 'Multihop TTL').fill('2')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Edit BGP peer group E2EGROUP')
  await drawer.getByRole('checkbox', { name: 'Next hop self' }).uncheck()
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Edit BGP IPv4 redistribution of connected')
  await textField(drawer, 'Metric').fill('')
  await queueDrawer(drawer)
  await page.getByRole('button', { name: 'Delete BGP neighbor eth1' }).click()
  await page.getByRole('button', { name: 'Delete BGP network 198.51.100.0/24' }).click()
  await commitPendingChanges(page)

  await page.goto('/protocols/bgp')
  await expect(tableRow(neighbors, '192.0.2.2')).toContainText('e2e')
  await expect(tableRow(neighbors, 'eth1')).toHaveCount(0)
  await expect(tableRow(groups, 'E2EGROUP')).toContainText('IPv4')
  await expect(tableRow(networks, '198.51.100.0/24')).toHaveCount(0)
  await expect(tableRow(redistribution, 'connected')).toContainText('default')
  drawer = await openDrawer(page, 'Edit BGP neighbor 192.0.2.2')
  await expect(drawer.getByLabel('Password', { exact: true })).toHaveAttribute('placeholder', 'Set, leave blank to keep')
  await drawer.getByRole('button', { name: 'Cancel' }).click()

  await removeService(page, 'BGP')
  await commitPendingChanges(page)
  await page.goto('/protocols/bgp')
  await expect(serviceSwitch(page, 'BGP')).toContainText('Off')
})
