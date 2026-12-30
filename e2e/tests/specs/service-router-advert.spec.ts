import { expect, test } from './fixtures'
import {
  addEntry,
  addToList,
  commitPendingChanges,
  login,
  openDrawer,
  queueDrawer,
  queueSettings,
  resetConfig,
  settingsForm,
  tableRow,
  textField,
  choiceField,
  vyosHas,
} from './helpers'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() => resetConfig([['service', 'router-advert']]))

/**
 * Adds router advertisements for an interface, changes them on the page of
 * the interface, with one commit for each step, and queues their deletion.
 */
test('creates and changes router advertisements through real VyOS commits', async ({ page }) => {
  const hasPortal = await vyosHas('service', 'router-advert', 'interface', 'eth1', 'captive-portal')
  const canStay = await vyosHas('service', 'router-advert', 'interface', 'eth1', 'no-remove-on-exit')
  await login(page)
  await page.goto('/service/router-advert')

  const drawer = await openDrawer(page, 'Add interface')
  await choiceField(drawer, 'Interface').fill('eth1')
  const prefix = await addEntry(drawer, 'prefix')
  await textField(prefix, 'Prefix').fill('2001:db8:66::/64')
  await textField(prefix, 'Valid for (seconds)').fill('infinity')
  await textField(prefix, 'Preferred for (seconds)').fill('infinity')
  await addToList(drawer, 'Name servers', '2001:db8:66::53')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/service/router-advert')
  await expect(tableRow(page, 'eth1')).toHaveText(/eth1\s*2001:db8:66::\/64\s*2001:db8:66::53/)
  await page.getByRole('link', { name: 'eth1' }).click()
  const form = settingsForm(page, 'router advertisements on eth1')
  await expect(textField(form, 'Valid for (seconds)')).toHaveValue('infinity')

  // VyOS compares it with the default of the lifetime that is left empty.
  await textField(form, 'Valid for (seconds)').fill('3600')
  await textField(form, 'Preferred for (seconds)').fill('1800')
  const route = await addEntry(form, 'route')
  await textField(route, 'Destination').fill('2001:db8:67::/48')
  await choiceField(route, 'Preference').selectOption('high')
  await textField(form, 'Use them for (seconds)').fill('600')
  await form.getByRole('checkbox', { name: "Don't send advertisements" }).check()
  await form.getByRole('button', { name: 'IPv4 through NAT64' }).click()
  await textField(await addEntry(form, 'NAT64 prefix'), 'Prefix').fill('64:ff9b::/96')
  if (hasPortal) await textField(form, 'Captive portal').fill('https://portal.example.com/api')
  else await expect(textField(form, 'Captive portal')).toHaveCount(0)
  if (canStay) {
    await form.getByRole('button', { name: 'When the router stops' }).click()
    await form.getByRole('checkbox', { name: 'Stay the default router' }).check()
    await form.getByRole('checkbox', { name: 'Keep the name servers' }).check()
    await form.getByRole('checkbox', { name: 'Keep the search domains' }).check()
  } else await expect(form.getByRole('button', { name: 'When the router stops' })).toHaveCount(0)
  await queueSettings(form)
  await commitPendingChanges(page)

  await page.goto('/service/router-advert/eth1')
  await expect(page.getByText('Not sending')).toBeVisible()
  await expect(textField(form, 'Preferred for (seconds)')).toHaveValue('1800')
  await expect(textField(form, 'Destination')).toHaveValue('2001:db8:67::/48')
  await expect(textField(form.getByRole('group', { name: 'NAT64 prefix 1' }), 'Prefix')).toHaveValue('64:ff9b::/96')
  if (hasPortal) await expect(textField(form, 'Captive portal')).toHaveValue('https://portal.example.com/api')
  if (canStay) await expect(form.getByRole('checkbox', { name: 'Keep the name servers' })).toBeChecked()
  await expect(textField(form, 'Use them for (seconds)')).toHaveValue('600')

  // Not committed: that would be the same as what resetConfig does.
  await page.getByRole('button', { name: 'Delete interface eth1' }).click()
  await expect(tableRow(page, 'eth1')).toContainText('To be deleted')
})
