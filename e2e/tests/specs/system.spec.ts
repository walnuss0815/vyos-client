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
  resetConfig,
  settingsForm,
  tableRow,
  textField,
} from './helpers'

const HOST = 'e2e-fileserver'
const SERVER = '192.0.2.20'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() =>
  resetConfig([
    ['system', 'time-zone'],
    ['system', 'domain-search'],
    ['system', 'config-management', 'commit-confirm'],
    ['system', 'static-host-mapping'],
    ['system', 'syslog', 'local', 'facility', 'kern'],
    ['system', 'syslog', 'remote'],
  ]),
)

/** Creates, changes and deletes on the General and the Syslog page, with one
 * commit for both pages in each step. */
test('changes system settings, host names and syslog through real VyOS commits', async ({ page }) => {
  await login(page)
  await page.goto('/system/general')
  const form = settingsForm(page, 'General')
  await choiceField(form, 'Time zone').fill('Europe/Berlin')
  await addToList(form, 'Search domains', 'a.example.com', 'b.example.com')
  await choiceField(form, 'If a change is not confirmed').selectOption('reload')
  await queueSettings(form)

  // VyOS goes by the value that is being committed.
  await page.getByLabel('Safe apply', { exact: true }).check()
  await expect(page.getByText(/restores the previous configuration without a reboot/)).toBeVisible()

  let drawer = await openDrawer(page, 'Add host name')
  await textField(drawer, 'Host name').fill(HOST)
  await addToList(drawer, 'Addresses', '192.0.2.10', '2001:db8::10')
  await addToList(drawer, 'Aliases', 'e2e-files')
  await queueDrawer(drawer)

  await page.getByRole('link', { name: 'Syslog' }).click()
  drawer = await openDrawer(page, 'Add local logging rule')
  await choiceField(drawer, 'Facility').selectOption('kern')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add server')
  await textField(drawer, 'Address').fill(SERVER)
  await textField(drawer, 'Port').fill('1514')
  await addEntry(drawer, 'rule')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/system/syslog')
  await expect(tableRow(page, /^kern/)).toHaveText(/^kern\s*err/)
  await expect(tableRow(page, SERVER)).toHaveText(/udp\s*1514\s*all: err/)
  drawer = await openDrawer(page, `Edit syslog server ${SERVER}`)
  await choiceField(drawer, 'Protocol').selectOption('tcp')
  await textField(drawer, 'Port').fill('')
  await choiceField(drawer, 'Level').selectOption('info')
  await queueDrawer(drawer)
  await page.getByRole('button', { name: 'Delete local logging rule kern' }).click()

  await page.getByRole('link', { name: 'General' }).click()
  await expect(choiceField(form, 'Time zone')).toHaveValue('Europe/Berlin')
  await expect(choiceField(form, 'If a change is not confirmed')).toHaveValue('reload')
  await choiceField(form, 'Time zone').fill('')
  await choiceField(form, 'If a change is not confirmed').selectOption('')
  await form.getByRole('button', { name: 'Remove a.example.com' }).click()
  await queueSettings(form)
  await expect(tableRow(page, HOST)).toContainText('192.0.2.10, 2001:db8::10')
  drawer = await openDrawer(page, `Edit host name ${HOST}`)
  await drawer.getByRole('button', { name: 'Remove 192.0.2.10' }).click()
  await drawer.getByRole('button', { name: 'Remove e2e-files' }).click()
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/system/general')
  await expect(tableRow(page, HOST)).toHaveText(new RegExp(`^${HOST}\\s*2001:db8::10\\s*$`))
  await expect(choiceField(form, 'Time zone')).toHaveValue('')
  await expect(choiceField(form, 'If a change is not confirmed')).toHaveValue('')
  await expect(form.getByRole('button', { name: 'Remove a.example.com' })).toHaveCount(0)
  await expect(form.getByRole('button', { name: 'Remove b.example.com' })).toBeVisible()
  await page.goto('/system/syslog')
  await expect(tableRow(page, SERVER)).toHaveText(/tcp\s*514\s*all: info/)
  await expect(tableRow(page, /^kern/)).toHaveCount(0)
})
