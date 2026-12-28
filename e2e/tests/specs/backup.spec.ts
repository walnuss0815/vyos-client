import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { configValue, login, resetConfig, setConfig } from './helpers'

const PSK = ['vpn', 'ipsec', 'authentication', 'psk', 'E2EBACKUP']
const DOMAIN = ['system', 'domain-name']
// With what a configuration file could misread.
const SECRET = 'e2e-x\\y $HOME `z` {a} } /* b */ // é \\n #'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() => resetConfig([DOMAIN, PSK, ['system', 'config-management', 'commit-confirm']]))

/** Downloads a backup, changes and deletes something and restores the file. */
test('downloads a backup of a real router and restores it', async ({ page }) => {
  await setConfig([
    // Without `reload`, VyOS would reboot if the test fails before "Keep changes".
    ['system', 'config-management', 'commit-confirm', 'action', 'reload'],
    [...DOMAIN, 'before.example.com'],
    [...PSK, 'secret', SECRET],
    [...PSK, 'id', '192.0.2.1'],
  ])

  await login(page)
  await page.goto('/system/backup')
  const password = page.getByLabel('Your login password')
  const downloadButton = page.getByRole('button', { name: 'Download backup' })
  await password.fill('wrong')
  await downloadButton.click()
  await expect(page.getByText('Wrong password.')).toBeVisible()
  await expect(password).toHaveValue('')

  await password.fill(process.env.E2E_UI_ADMIN_PASSWORD ?? 'admin')
  const [download] = await Promise.all([page.waitForEvent('download'), downloadButton.click()])
  expect(download.suggestedFilename()).toMatch(/^vyos-\d{4}-\d\d-\d\dT[\d-]+\.boot$/)
  const buffer = await readFile(await download.path())
  await download.delete()
  // Not as a matcher on the content, which would print it.
  expect(buffer.includes(`secret "${SECRET}"`)).toBe(true)

  await resetConfig([PSK])
  await setConfig([[...DOMAIN, 'after.example.com']])

  await page.getByLabel('Configuration file').setInputFiles({ name: 'vyos.boot', mimeType: 'text/plain', buffer })
  await expect(page.getByRole('checkbox', { name: 'Safe apply' })).toBeChecked()
  await expect(page.getByText('The backup is from another version of VyOS')).toHaveCount(0)
  await page.getByRole('checkbox', { name: /^I understand that this replaces everything/ }).check()
  await page.getByRole('button', { name: 'Restore backup' }).click()
  await expect(page.getByText('Keep the restored configuration?')).toBeVisible({ timeout: 60_000 })
  // Nothing in VyOS's history is the running configuration now.
  await password.fill('x')
  await expect(downloadButton).toBeDisabled()
  await page.getByRole('button', { name: 'Keep changes' }).click()
  await expect(page.getByText(/committed but not saved/)).toBeVisible()

  expect(await configValue(...DOMAIN)).toBe('before.example.com')
  expect((await configValue(...PSK, 'secret')) === SECRET).toBe(true)
})
