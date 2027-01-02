import { expect, test } from './fixtures'
import {
  addToList,
  choiceField,
  commitPendingChanges,
  configValue,
  login,
  queueSettings,
  resetConfig,
  settingsForm,
  textField,
  vyosHas,
} from './helpers'

const SURICATA = ['service', 'suricata']

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  if (await vyosHas('service', 'suricata', 'interface', 'eth9')) await resetConfig([SURICATA])
})

/**
 * Switches Suricata on with the usual groups, then changes them and the log, in
 * two commits. The task that downloads the rules is only queued.
 */
test('watches an interface with Suricata through real VyOS commits', async ({ page }) => {
  test.skip(!(await vyosHas(...SURICATA, 'interface')), 'This version of VyOS has no Suricata.')
  await login(page)
  await page.goto('/service/suricata')
  await page.getByRole('button', { name: 'Switch on Suricata' }).click()
  const settings = settingsForm(page, 'Suricata')
  await addToList(settings, 'Interfaces', 'eth1')
  await settings.getByRole('button', { name: 'Remove 172.16.0.0/12' }).click()
  await queueSettings(settings)
  await commitPendingChanges(page)

  await page.goto('/service/suricata')
  await expect(page.getByText('Without downloaded rules, Suricata finds almost nothing.')).toBeVisible()
  await expect(settings.getByRole('button', { name: 'Groups for the rules' })).toBeVisible()
  await expect(settings.getByText('10.0.0.0/8')).toBeVisible()

  await page.getByRole('button', { name: 'Download every night' }).click()
  await expect(page.getByRole('link', { name: 'scheduled task suricata-rules' })).toBeVisible()
  await page.getByRole('button', { name: 'Discard all' }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Discard/ })
    .click()
  await expect(page.getByRole('button', { name: 'Download every night' })).toBeVisible()

  await page.getByRole('link', { name: 'Open the results' }).click()
  await expect(page).toHaveURL(/\/files\/var\/log\/suricata\/eve\.json$/)
  await expect(page.getByText(/Failed|not found/i)).toHaveCount(0)

  await page.goto('/service/suricata')
  await settings.getByRole('button', { name: 'Groups for the rules' }).click()
  await settings.getByRole('button', { name: 'Remove network group 1' }).click()
  const group = settings.getByRole('group', { name: /^port group 1$/ })
  await addToList(group, 'Ports', '8000-8010')
  await choiceField(settings, 'Log').selectOption('syslog')
  await addToList(settings, 'What to log', 'alert', 'dns')
  await queueSettings(settings)
  await commitPendingChanges(page)

  await page.goto('/service/suricata')
  await expect(page.getByRole('link', { name: 'Open the results' })).toHaveAttribute('href', '/logs')
  await expect(settings.getByText('Missing of the usual ones: dns-servers.')).toBeVisible()
  await expect(group.getByText('8000-8010')).toBeVisible()
  await expect(textField(settings, 'File')).toHaveCount(0)
  expect(await configValue(...SURICATA, 'log', 'eve', 'filetype')).toBe('syslog')
})
