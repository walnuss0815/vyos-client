import { expect, test } from '@playwright/test'
import {
  addEntry,
  choiceField,
  commitPendingChanges,
  login,
  openDrawer,
  queueDrawer,
  queueSettings,
  resetConfig,
  settingsForm,
  tableRow,
  textField,
} from './helpers'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() => resetConfig([['load-balancing', 'wan']]))

/**
 * Sets up WAN load balancing with checks and rules in one commit, and changes
 * it with a second one.
 *
 * Only on eth1, which nothing is connected to: the tests reach the VM through
 * eth0. Its checks therefore fail, which the live state has to show. The first
 * rule keeps eth0 out in any case.
 */
test('balances traffic over a WAN interface through real VyOS commits', async ({ page }) => {
  await login(page)
  await page.goto('/load-balancing/wan')
  await expect(page.getByText('There are no WAN interfaces on the router.')).toBeVisible()

  let drawer = await openDrawer(page, 'Add WAN interface')
  await choiceField(drawer, 'Interface').fill('eth1')
  await choiceField(drawer, 'Next hop').fill('192.0.2.1')
  let entry = await addEntry(drawer, 'check')
  await textField(entry, 'Target').fill('192.0.2.1')
  entry = await addEntry(drawer, 'check')
  await choiceField(entry, 'Type').selectOption('ttl')
  await textField(entry, 'Target').fill('192.0.2.2')
  await textField(entry, 'Hops').fill('3')
  await queueDrawer(drawer)

  drawer = await openDrawer(page, 'Add WAN rule')
  await textField(drawer, 'Description').fill('Management')
  await choiceField(drawer, 'Inbound interface').fill('eth0')
  await drawer.getByRole('checkbox', { name: 'Exclude from load balancing' }).check()
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add WAN rule')
  await expect(textField(drawer, 'Rule number')).toHaveValue('20')
  await textField(drawer, 'Description').fill('Web')
  await choiceField(drawer, 'Inbound interface').fill('eth1')
  await choiceField(drawer, 'Protocol').fill('tcp')
  entry = await addEntry(drawer, 'interface')
  await choiceField(entry, 'Interface').fill('eth1')
  await textField(entry, 'Weight').fill('5')
  await drawer.getByRole('button', { name: 'Destination' }).click()
  await textField(drawer, 'Port').fill('443')
  await drawer.getByRole('checkbox', { name: 'Limit the rate' }).check()
  await queueDrawer(drawer)

  const settings = settingsForm(page, 'WAN load balancing')
  await settings.getByRole('checkbox', { name: 'Sticky incoming connections' }).check()
  await queueSettings(settings)
  await commitPendingChanges(page)

  await page.goto('/load-balancing/wan')
  await expect(tableRow(page, '0: ping')).toContainText('0: ping 192.0.2.1, 5 s; 1: ttl 192.0.2.2, 3 hops, 5 s')
  await expect(tableRow(page, 'Web')).toHaveText(/20\s*WebRate limit\s*eth1\s*tcp to :443\s*eth1 \(weight 5\)/)
  // The first checks take a few seconds.
  await expect(async () => {
    await page.getByRole('button', { name: 'Refresh' }).click()
    await expect(tableRow(page, 'Failed')).toContainText('eth1', { timeout: 2_000 })
  }).toPass({ timeout: 40_000 })

  drawer = await openDrawer(page, 'Edit WAN interface eth1')
  await textField(drawer, 'Failures').fill('3')
  await drawer.getByRole('button', { name: 'Remove check 2' }).click()
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Edit WAN rule 20')
  await drawer.getByRole('checkbox', { name: 'Limit the rate' }).uncheck()
  await drawer.getByRole('checkbox', { name: 'Failover only' }).check()
  await queueDrawer(drawer)
  await page.getByRole('button', { name: 'Delete WAN rule 10' }).click()
  await settings.getByRole('checkbox', { name: 'Sticky incoming connections' }).uncheck()
  await settings.getByRole('checkbox', { name: 'No source NAT' }).check()
  await queueSettings(settings)
  await commitPendingChanges(page)

  await page.goto('/load-balancing/wan')
  await expect(tableRow(page, '0: ping')).toHaveText(/eth1\s*192\.0\.2\.1\s*0: ping 192\.0\.2\.1, 5 s\s*3 \/ 1 checks/)
  await expect(tableRow(page, 'Web')).toContainText('Failover')
  await expect(tableRow(page, 'Rate limit')).toHaveCount(0)
  await expect(tableRow(page, 'Management')).toHaveCount(0)
  await expect(settings.getByRole('checkbox', { name: 'Sticky incoming connections' })).not.toBeChecked()
  await expect(settings.getByRole('checkbox', { name: 'No source NAT' })).toBeChecked()

  // Not committed: that would be the same as what resetConfig does.
  await page.getByRole('button', { name: 'Delete WAN rule 20' }).click()
  await page.getByRole('button', { name: 'Delete WAN interface eth1' }).click()
  await expect(page.getByText('WAN load balancing needs at least one interface.')).toBeVisible()
  await page.getByRole('button', { name: 'Remove WAN load balancing' }).click()
  await expect(page.getByText('VyOS will reject the next commit')).toHaveCount(0)
})
