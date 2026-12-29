import { expect, test } from './fixtures'
import { configValue, login, openDrawer, queueDrawer, resetConfig, stopTimer, textField } from './helpers'

test.use({ recordOptions: false })

const VRF_NAME = 'E2EKEEP'
const DOMAIN = ['system', 'domain-name']

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  // It would reboot the VM.
  await stopTimer()
  await resetConfig([['vrf', 'name', VRF_NAME], DOMAIN, ['container', 'name', 'e2e-failing']])
})

/**
 * Commits a VRF with Safe apply, reloads the page during the countdown
 * and keeps the change.
 *
 * The bar counts down the time VyOS reports, at least a minute, which is
 * enough for the reload.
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

/**
 * Commits a domain name together with a container that VyOS rejects. VyOS
 * applies the domain name anyway. Newer versions also let the timer run, which
 * the app has to say. Older ones don't, and then it must not say it.
 */
test('offers to stop the reboot after a failed commit if the timer runs', async ({ page }) => {
  await login(page)
  await page.goto('/config-tree')
  for (const [node, value] of [
    [DOMAIN.join(' '), 'failed.example.com'],
    ['container name e2e-failing description', 'without an image'],
  ]) {
    const drawer = await openDrawer(page, 'Add node')
    await textField(drawer, 'Node').fill(node)
    await textField(drawer, 'Value').fill(value)
    await queueDrawer(drawer)
  }
  await page.getByLabel('Safe apply').check()
  await page.getByRole('button', { name: 'Commit', exact: true }).click()
  await expect(page.getByText(/image .* is mandatory/)).toBeVisible({ timeout: 30_000 })

  if (await page.getByText('The commit failed').isVisible()) {
    await expect(page.getByText(/The router will still reboot .*\(\d+s\sleft\)/)).toBeVisible()
    await page.reload()
    await expect(page.getByText('The commit failed')).toBeVisible()
    await page.getByRole('button', { name: 'Stop the reboot' }).click()
    await expect(page.getByText('The commit failed')).toHaveCount(0)
    await expect(page.getByText('No timer is running')).toHaveCount(0)
  }
  expect(await stopTimer()).toBe(false)

  await expect(page.getByText('2 changes queued')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Commit', exact: true })).toBeEnabled()
  expect(await configValue(...DOMAIN)).toBe('failed.example.com')
})
