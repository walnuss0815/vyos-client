import { expect, test } from '@playwright/test'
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

const CONNTRACK_SYNC = 'Conntrack-sync'

// Leave nothing behind on the shared VM (see resetConfig). VRRP keeps running
// without a configuration if VyOS deletes both in the same commit.
test.afterEach(async () => {
  await resetConfig([['service', 'conntrack-sync']])
  await resetConfig([['high-availability']])
})

/**
 * Creates VRRP groups, a sync group and conntrack-sync in one commit, then
 * changes and removes them in a second one.
 *
 * Safety: the virtual addresses are documentation addresses (RFC 5737) on
 * eth1, so eth0, which the REST API uses, keeps its own. Conntrack-sync only
 * sends to such an address over eth0: eth1 has no IPv4 address, which it needs.
 */
test('sets up VRRP and conntrack-sync through real VyOS commits', async ({ page }) => {
  await login(page)
  await page.goto('/high-availability/vrrp')
  const groups = page.getByRole('region', { name: 'Groups', exact: true })
  const syncGroups = page.getByRole('region', { name: 'Sync groups' })
  const status = page.getByRole('region', { name: 'Live status' })
  await expect(status).toContainText('Not running')

  let drawer = await openDrawer(page, 'Add group')
  await textField(drawer, 'Name').fill('E2ETEST')
  await choiceField(drawer, 'Interface').fill('eth1')
  await textField(drawer, 'Virtual router ID').fill('1')
  const address = await addEntry(drawer, 'virtual address')
  await textField(address, 'Address').fill('192.0.2.1/24')
  await drawer.getByRole('button', { name: 'Authentication' }).click()
  await choiceField(drawer, 'Type').selectOption('plaintext-password')
  await drawer.getByLabel('Password', { exact: true }).fill('e2etest')
  await queueDrawer(drawer)

  drawer = await openDrawer(page, 'Add group')
  await textField(drawer, 'Name').fill('E2ESPARE')
  await choiceField(drawer, 'Interface').fill('eth1')
  await textField(drawer, 'Virtual router ID').fill('2')
  await textField(await addEntry(drawer, 'virtual address'), 'Address').fill('198.51.100.1')
  await queueDrawer(drawer)

  drawer = await openDrawer(page, 'Add sync group')
  await textField(drawer, 'Name').fill('E2ESYNC')
  await addToList(drawer, 'Members', 'E2ETEST')
  await queueDrawer(drawer)

  await page.getByRole('link', { name: CONNTRACK_SYNC }).click()
  const service = serviceSwitch(page, CONNTRACK_SYNC)
  const form = settingsForm(page, CONNTRACK_SYNC)
  await service.getByRole('button', { name: `Switch on ${CONNTRACK_SYNC}` }).click()
  await choiceField(form, 'VRRP sync group').selectOption('E2ESYNC')
  const syncInterface = await addEntry(form, 'interface')
  await choiceField(syncInterface, 'Interface').fill('eth0')
  await textField(syncInterface, 'Peer address').fill('203.0.113.2')
  await addToList(form, 'Protocols', 'tcp', 'udp')
  await queueSettings(form)
  await commitPendingChanges(page)

  await page.goto('/high-availability/conntrack-sync')
  await expect(service).toContainText('On')
  await expect(choiceField(form, 'VRRP sync group')).toHaveValue('E2ESYNC')
  await expect(textField(form, 'Peer address')).toHaveValue('203.0.113.2')
  await expect(status).toContainText('vrrp, sync group E2ESYNC')

  await page.goto('/high-availability/vrrp')
  await expect(tableRow(groups, 'E2ETEST')).toContainText('192.0.2.1/24')
  await expect(tableRow(syncGroups, 'E2ESYNC')).toContainText('E2ETEST')
  await expect(async () => {
    await status.getByRole('button', { name: 'Refresh' }).click()
    await expect(tableRow(status, 'E2ETEST')).toContainText(/MASTER|BACKUP|FAULT/, { timeout: 1000 })
  }).toPass({ timeout: 20_000 })

  // Removes the whole authentication and one of the groups.
  drawer = await openDrawer(page, 'Edit VRRP group E2ETEST')
  await textField(drawer, 'Priority').fill('150')
  await textField(await addEntry(drawer, 'virtual address'), 'Address').fill('192.0.2.2/24')
  await choiceField(drawer, 'Type').selectOption('')
  await drawer.getByRole('button', { name: 'Remove Password' }).click()
  await queueDrawer(drawer)
  await page.getByRole('button', { name: 'Delete VRRP group E2ESPARE' }).click()
  const settings = settingsForm(page, 'VRRP')
  await textField(settings, 'Interval (seconds)').fill('0.5')
  await queueSettings(settings)
  await page.getByRole('link', { name: CONNTRACK_SYNC }).click()
  await removeService(page, CONNTRACK_SYNC)
  await commitPendingChanges(page)

  await page.goto('/high-availability/conntrack-sync')
  await expect(service).toContainText('Off')
  await expect(status).toContainText('Not running')
  await page.goto('/high-availability/vrrp')
  await expect(tableRow(groups, 'E2ETEST')).toContainText(/150\s*192\.0\.2\.1\/24, 192\.0\.2\.2\/24/)
  await expect(tableRow(groups, 'E2ESPARE')).toHaveCount(0)
  await expect(textField(settings, 'Interval (seconds)')).toHaveValue('0.5')
})
