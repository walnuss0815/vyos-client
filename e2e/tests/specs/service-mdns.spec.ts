import { expect, test } from '@playwright/test'
import {
  addToList,
  choiceField,
  commitPendingChanges,
  login,
  queueSettings,
  removeService,
  resetConfig,
  serviceSwitch,
  settingsForm,
  textField,
} from './helpers'

const NAME = 'mDNS repeater'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() => resetConfig([['service', 'mdns']]))

/**
 * Switches the mDNS repeater on, then changes and pauses it, with one commit
 * for each step, and queues its removal.
 *
 * VyOS checks that both interfaces have an address of the chosen IP version,
 * so IPv6 is used: eth1 has no address except its link-local one.
 */
test('switches the mDNS repeater on and pauses it through real VyOS commits', async ({ page }) => {
  await login(page)
  await page.goto('/service/mdns')
  const state = serviceSwitch(page, NAME)
  const form = settingsForm(page, NAME)

  await expect(state).toContainText('Off')
  await state.getByRole('button', { name: `Switch on ${NAME}` }).click()
  await addToList(form, 'Interfaces', 'eth0', 'eth1')
  await choiceField(form, 'IP version').selectOption('ipv6')
  await textField(form, 'Cache entries').fill('100')
  await addToList(form, 'Allowed services', '_ipp._tcp', '_http._tcp')
  await form.getByRole('checkbox', { name: 'Only on the active VRRP router' }).check()
  await queueSettings(form)
  await expect(state).toContainText('New')
  await commitPendingChanges(page)

  await page.goto('/service/mdns')
  await expect(state).toHaveText(/On\s*PauseRemove/)
  await expect(form.getByRole('button', { name: 'Remove eth0' })).toBeVisible()
  await expect(form.getByRole('button', { name: 'Remove eth1' })).toBeVisible()
  await expect(choiceField(form, 'IP version')).toHaveValue('ipv6')
  await expect(textField(form, 'Cache entries')).toHaveValue('100')

  // VyOS accepts a paused repeater with a single interface.
  await state.getByRole('button', { name: `Pause ${NAME}` }).click()
  await form.getByRole('button', { name: 'Remove eth1' }).click()
  await form.getByRole('button', { name: 'Remove _http._tcp' }).click()
  // Typed, but not added with Enter.
  await choiceField(form, 'Additional domains').fill('example.com')
  await textField(form, 'Cache entries').fill('')
  await queueSettings(form)
  await commitPendingChanges(page)

  await page.goto('/service/mdns')
  await expect(state).toContainText('Paused')
  await expect(form.getByRole('button', { name: 'Remove eth0' })).toBeVisible()
  await expect(form.getByRole('button', { name: 'Remove eth1' })).toHaveCount(0)
  await expect(form.getByRole('button', { name: 'Remove _ipp._tcp' })).toBeVisible()
  await expect(form.getByRole('button', { name: 'Remove _http._tcp' })).toHaveCount(0)
  await expect(form.getByRole('button', { name: 'Remove example.com' })).toBeVisible()
  await expect(textField(form, 'Cache entries')).toHaveValue('')

  // Not committed: that would be the same as what resetConfig does.
  await removeService(page, NAME)
  await expect(state).toHaveText(/Off\s*To be deleted\s*Restore$/)
})
