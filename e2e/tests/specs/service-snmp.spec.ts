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
  setConfig,
  serviceSwitch,
  settingsForm,
  tableRow,
  textField,
} from './helpers'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() => resetConfig([['service', 'snmp'], ['vrf', 'name', 'e2esnmp']]))

/**
 * Switches SNMP on with communities and everything that version 3 needs, in
 * one commit, then changes it with a second one, and queues its removal.
 *
 * VyOS replaces the passwords of version 3 with hashes at the commit. The
 * second commit replaces these with new passwords, for another type.
 */
test('sets up SNMP versions 2c and 3 through real VyOS commits', async ({ page }) => {
  await setConfig([['vrf', 'name', 'e2esnmp', 'table', '179']])
  await login(page)
  await page.goto('/service/snmp')
  const state = serviceSwitch(page, 'SNMP')
  const settings = settingsForm(page, 'SNMP')

  await expect(state).toContainText('Off')
  await state.getByRole('button', { name: 'Switch on SNMP' }).click()
  await textField(settings, 'Contact').fill('noc@example.com')
  const target = await addEntry(settings, 'trap target')
  await textField(target, 'Address').fill('192.0.2.10')
  await target.getByLabel('Community').fill('e2e-traps')
  await choiceField(settings, 'VRF').fill('e2esnmp')
  await settings.getByRole('button', { name: 'What can be read' }).click()
  await settings.getByRole('checkbox', { name: 'ip-forward' }).check()
  await settings.getByRole('checkbox', { name: 'eth', exact: true }).check()
  await textField(settings, 'At most this many interfaces').fill('50')
  await addToList(settings, 'SMUX peers', '.1.3.6.1.4.1.44641.99')
  await settings.getByRole('button', { name: 'Own values from programs' }).click()
  const program = await addEntry(settings, 'program')
  await textField(program, 'Name').fill('release')
  await textField(program, 'Program').fill('/config/user-data/release.sh')
  await queueSettings(settings)

  let drawer = await openDrawer(page, 'Add community')
  await drawer.getByLabel('Community').fill('public')
  await queueDrawer(drawer)

  drawer = await openDrawer(page, 'Add view')
  await textField(drawer, 'Name').fill('everything')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add group')
  await textField(drawer, 'Name').fill('monitoring')
  await choiceField(drawer, 'View').selectOption('everything')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add user')
  await textField(drawer, 'Name').fill('e2euser')
  await choiceField(drawer, 'Group').selectOption('monitoring')
  await drawer.getByLabel('Login password').fill('e2e-login-1')
  await drawer.getByLabel('Encryption password').fill('e2e-crypt-1')
  const engineId = await textField(drawer, 'Engine ID').inputValue()
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add v3 target')
  await textField(drawer, 'Address').fill('192.0.2.11')
  await choiceField(drawer, 'User').fill('e2euser')
  await drawer.getByLabel('Login password').fill('e2e-login-1')
  await drawer.getByLabel('Encryption password').fill('e2e-crypt-1')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/service/snmp')
  await expect(textField(settings, 'Contact')).toHaveValue('noc@example.com')
  await expect(settings.getByLabel('Community')).toHaveAttribute('placeholder', 'Set, leave blank to keep')
  await expect(textField(settingsForm(page, 'SNMPv3'), 'Engine ID')).toHaveValue(engineId)
  await expect(page.getByText('public', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Show names' }).click()
  await expect(tableRow(page, 'public')).toHaveText(/^public\s*read\s*everyone/)
  await expect(tableRow(page, 'e2euser').first()).toHaveText(/e2euser\s*monitoring\s*read\s*md5, des/)

  // Another type of login needs both passwords again.
  drawer = await openDrawer(page, 'Edit SNMP user e2euser')
  await choiceField(drawer, 'Login type').selectOption('sha')
  await choiceField(drawer, 'Encryption type').selectOption('aes')
  await drawer.getByLabel('Login password').fill('e2e-login-2')
  await drawer.getByLabel('Encryption password').fill('e2e-crypt-2')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Edit SNMP community 1')
  await addToList(drawer, 'Allowed networks', '192.0.2.0/24')
  await queueDrawer(drawer)
  await page.getByRole('button', { name: 'Delete SNMPv3 trap target 192.0.2.11' }).click()
  await textField(settings, 'Contact').fill('')
  await expect(textField(program, 'Program')).toHaveValue('/config/user-data/release.sh')
  await settings.getByRole('button', { name: 'Remove program 1' }).click()
  await choiceField(settings, 'VRF').fill('')
  await settings.getByRole('checkbox', { name: 'ip-forward' }).uncheck()
  await settings.getByRole('checkbox', { name: 'eth', exact: true }).uncheck()
  await textField(settings, 'At most this many interfaces').fill('')
  await settings.getByRole('button', { name: 'Remove .1.3.6.1.4.1.44641.99' }).click()
  await queueSettings(settings)
  await commitPendingChanges(page)

  await page.goto('/service/snmp')
  await expect(tableRow(page, 'e2euser')).toHaveText(/e2euser\s*monitoring\s*read\s*sha, aes/)
  await expect(tableRow(page, '192.0.2.0/24')).toBeVisible()
  await expect(tableRow(page, '192.0.2.11')).toHaveCount(0)
  await expect(textField(settings, 'Contact')).toHaveValue('')
  await expect(choiceField(settings, 'VRF')).toHaveValue('')

  // Not committed: that would be the same as what resetConfig does.
  await removeService(page, 'SNMP')
  await expect(state).toHaveText(/Off\s*To be deleted\s*Restore$/)
})
