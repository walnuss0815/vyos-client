import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { commitPendingChanges, login, queueSettings, resetConfig, setConfig, settingsForm, textField } from './helpers'

const COMMUNITY = 'e2e-hidden-community'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() =>
  resetConfig([
    ['system', 'domain-name'],
    ['system', 'config-management', 'commit-confirm'],
    ['service', 'snmp'],
  ]),
)

const domainName = (page: Page) => textField(settingsForm(page, 'General'), 'Domain name')

/** Opens the first entry that can be restored, the state before the last
 * commit, and restores it with Safe apply. */
async function restorePrevious(page: Page, ...differences: string[]) {
  await page.goto('/system/history')
  await page.getByRole('button', { name: /^Restore \d/ }).first().click()
  const dialog = page.getByRole('dialog')
  for (const difference of differences) {
    await expect(dialog.getByRole('region', { name: 'Differences' })).toContainText(difference)
  }
  await expect(dialog.getByRole('checkbox', { name: 'Safe apply' })).toBeChecked()
  await dialog.getByLabel('Seconds to confirm').fill('60')
  await dialog.getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(page.getByText('Keep the restored configuration?')).toBeVisible({ timeout: 60_000 })
}

/** Restores the state before a commit and keeps it, then restores the state
 * before that and lets VyOS undo it. */
test('shows, restores and undoes commits of a real router', async ({ page }) => {
  // VyOS needs up to 90 seconds to undo a change.
  test.setTimeout(300_000)
  // Without `reload`, VyOS reboots to undo a change.
  await setConfig([
    ['system', 'config-management', 'commit-confirm', 'action', 'reload'],
    ['system', 'domain-name', 'before.example.com'],
  ])
  await setConfig([['service', 'snmp', 'community', COMMUNITY, 'authorization', 'ro']])

  await login(page)
  await page.goto('/system/general')
  await expect(domainName(page)).toHaveValue('before.example.com')
  await domainName(page).fill('after.example.com')
  await queueSettings(settingsForm(page, 'General'))
  await commitPendingChanges(page)

  await page.goto('/system/history')
  await expect(page.getByRole('row').nth(1)).toHaveText(/Current\s*root\s*API/)
  const showChanges = page.getByRole('button', { name: /^Show changes of/ })
  await showChanges.first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('region', { name: 'Differences' })).toHaveText(
    '- system domain-name before.example.com+ system domain-name after.example.com',
  )
  await dialog.getByRole('button', { name: 'Close' }).last().click()
  await showChanges.nth(1).click()
  await expect(dialog.getByRole('region', { name: 'Differences' })).toHaveText(
    '+ service snmp community (hidden) authorization ro',
  )
  await expect(page.locator('body')).not.toContainText(COMMUNITY)
  await dialog.getByRole('button', { name: 'Close' }).last().click()

  await restorePrevious(page, '- system domain-name after.example.com', '+ system domain-name before.example.com')
  await page.getByRole('button', { name: 'Keep changes' }).click()
  await expect(page.getByText(/committed but not saved/)).toBeVisible()
  await page.goto('/system/general')
  await expect(domainName(page)).toHaveValue('before.example.com')

  await restorePrevious(page, '+ system domain-name after.example.com')
  await page.getByRole('link', { name: 'General' }).click()
  await expect(domainName(page)).toHaveValue('after.example.com')
  await expect(page.getByText('Time is up. VyOS is undoing the change.')).toBeVisible({ timeout: 90_000 })
  // The app loads it again 60 seconds after that.
  await expect(domainName(page)).toHaveValue('before.example.com', { timeout: 90_000 })
})
