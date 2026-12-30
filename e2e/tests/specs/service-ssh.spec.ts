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
  vyosHas,
} from './helpers'

const SSH = ['service', 'ssh']
const CIPHER = 'aes256-gcm@openssh.com'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() => resetConfig([SSH]))

/** Until 2025.11, the option for the ciphers had another name. */
test('sets and removes a cipher of SSH through real VyOS commits', async ({ page }) => {
  await resetConfig([SSH])
  const cipher = [...SSH, (await vyosHas(...SSH, 'cipher')) ? 'cipher' : 'ciphers']
  const hasSecurityKeys = await vyosHas(...SSH, 'fido', 'pin-required')
  await login(page)
  await page.goto('/service/ssh')
  await page.getByRole('button', { name: 'Switch on SSH' }).click()
  const settings = settingsForm(page, 'SSH')
  await settings.getByRole('button', { name: 'Encryption' }).click()
  await addToList(settings, 'Ciphers', CIPHER)
  await expect(settings.getByRole('checkbox', { name: 'Security keys need their PIN' })).toHaveCount(hasSecurityKeys ? 1 : 0)
  await queueSettings(settings)
  await commitPendingChanges(page)
  expect([await configValue(...cipher)].flat()).toEqual([CIPHER])

  await page.reload()
  await expect(choiceField(settings, 'Ciphers')).toBeVisible()
  await settings.getByRole('button', { name: `Remove ${CIPHER}` }).click()
  await queueSettings(settings)
  await commitPendingChanges(page)
  expect(await configValue(...cipher)).toBeUndefined()
})
