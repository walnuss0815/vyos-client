import { expect, test } from '@playwright/test'
import { login, resetConfig } from './helpers'

const VRF_NAME = 'E2EKEEP'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() => resetConfig([['vrf', 'name', VRF_NAME]]))

/**
 * Commits a VRF with Safe apply, reloads the page during the countdown
 * and keeps the change.
 *
 * The bar counts down the time VyOS reports, at least a minute, which is
 * enough for the reload. If the test fails before "Keep changes", VyOS
 * reboots the VM and later specs fail too.
 */
test('goes on with the Safe apply countdown after a page reload', async ({ page }) => {
  await login(page)
  await page.goto('/interfaces/vrfs')
  await page.getByRole('button', { name: 'Add VRF' }).first().click()
  const drawer = page.getByRole('dialog', { name: 'Add VRF' })
  await drawer.getByRole('textbox', { name: 'Name' }).fill(VRF_NAME)
  await drawer.getByRole('textbox', { name: 'Routing table ID' }).fill('1001')
  await drawer.getByRole('button', { name: 'Queue changes' }).click()
  const row = page.getByRole('row').filter({ hasText: VRF_NAME })
  await expect(row).toContainText('New')

  await page.getByLabel('Safe apply').check()
  await page.getByRole('button', { name: 'Commit', exact: true }).click()
  const keep = page.getByRole('button', { name: 'Keep changes' })
  await expect(keep).toBeVisible({ timeout: 30_000 })

  await page.reload()
  await expect(page.getByText(/\(\d+s\sleft\)/)).toBeVisible()
  await keep.click()

  await expect(page.getByText(/committed but not saved/)).toBeVisible()
  await expect(page.getByText(/changes? queued/)).toHaveCount(0)
  await expect(row).toContainText('1001')
  await expect(row).not.toContainText('New')
})
