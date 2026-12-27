import { expect, test } from '@playwright/test'
import { commitPendingChanges, login, resetConfig } from './helpers'

const VRF_NAME = 'E2EVRF'
const TABLE_ID = '1000'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() => resetConfig([['vrf', 'name', VRF_NAME]]))

/**
 * Creates a VRF and deletes it again, reloading after both commits to
 * read the list back from the real VM.
 *
 * Safety: no interface is assigned to the VRF, so the REST API stays
 * reachable over eth0.
 */
test('creates and deletes a VRF through real VyOS commits', async ({ page }) => {
  await login(page)

  await page.goto('/interfaces/vrfs')
  // Without any VRF, the empty table has a second one.
  await page.getByRole('button', { name: 'Add VRF' }).first().click()
  const drawer = page.getByRole('dialog', { name: 'Add VRF' })
  await drawer.getByRole('textbox', { name: 'Name' }).fill(VRF_NAME)
  await drawer.getByRole('textbox', { name: 'Routing table ID' }).fill(TABLE_ID)
  await drawer.getByRole('button', { name: 'Queue changes' }).click()
  await expect(drawer).toHaveCount(0)
  await commitPendingChanges(page)

  const row = page.getByRole('row').filter({ hasText: VRF_NAME })
  await page.goto('/interfaces/vrfs')
  await expect(row).toContainText(TABLE_ID)

  await row.getByRole('button', { name: `Delete VRF ${VRF_NAME}` }).click()
  await commitPendingChanges(page)

  await page.goto('/interfaces/vrfs')
  await expect(page.getByText('No VRFs yet.')).toBeVisible()
})
