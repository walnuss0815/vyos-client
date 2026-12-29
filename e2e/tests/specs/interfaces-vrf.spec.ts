import { expect, test } from './fixtures'
import {
  addEntry,
  choiceField,
  commitPendingChanges,
  login,
  openDrawer,
  queueDrawer,
  queueSettings,
  resetConfig,
  setConfig,
  settingsForm,
  textField,
} from './helpers'

const VRF_NAME = 'E2EVRF'
const TABLE_ID = '1000'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() =>
  resetConfig([
    ['vrf', 'name', VRF_NAME],
    ['vrf', 'bind-to-all'],
    ['policy', 'route-map', 'E2EVRF'],
  ]),
)

/**
 * Creates a VRF, changes its options and deletes it again, reloading after each commit to
 * read the list back from the real VM.
 *
 * Safety: no interface is assigned to the VRF, so the REST API stays
 * reachable over eth0.
 */
test('creates, changes and deletes a VRF through real VyOS commits', async ({ page }) => {
  await setConfig([['policy', 'route-map', 'E2EVRF', 'rule', '10', 'action', 'permit']])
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

  let form = await openDrawer(page, `Edit VRF ${VRF_NAME}`)
  await textField(form, 'Description').fill('E2E VRF')
  await form.getByRole('checkbox', { name: 'Disabled' }).check()
  for (const [family, protocol] of [['IPv4', 'static'], ['IPv6', 'any']]) {
    await form.getByRole('button', { name: family, exact: true }).click()
    await form.getByRole('checkbox', { name: `Don't forward ${family}` }).check()
    await form.getByRole('checkbox', { name: `${family}: don't look for next hops` }).check()
    const map = await addEntry(form, `${family} route map`)
    await choiceField(map, 'Routes from').selectOption(protocol)
    await choiceField(map, 'Route map').fill('E2EVRF')
    // Shown until the route maps are loaded. The form can't be submitted before.
    await expect(map.getByText(/^There is no route map/)).toHaveCount(0)
  }
  await form.getByRole('button', { name: 'Overlay network' }).click()
  await textField(form, 'VNI').fill('5000')
  await queueDrawer(form)
  await page.getByRole('checkbox', { name: 'Reachable from every VRF' }).check()
  await queueSettings(settingsForm(page, 'VRF services'))
  await commitPendingChanges(page)

  await page.goto('/interfaces/vrfs')
  await expect(row).toContainText(/Disabled\s*1000\s*E2E VRF/)
  form = await openDrawer(page, `Edit VRF ${VRF_NAME}`)
  await expect(textField(form, 'VNI')).toHaveValue('5000')
  await form.getByRole('checkbox', { name: 'Disabled' }).uncheck()
  await form.getByRole('checkbox', { name: "Don't forward IPv4" }).uncheck()
  await form.getByRole('button', { name: 'Remove IPv4 route map 1' }).click()
  await form.getByRole('button', { name: 'Remove IPv6 route map 1' }).click()
  await textField(form, 'VNI').fill('')
  await queueDrawer(form)
  await page.getByRole('checkbox', { name: 'Reachable from every VRF' }).uncheck()
  await queueSettings(settingsForm(page, 'VRF services'))
  await commitPendingChanges(page)

  await page.goto('/interfaces/vrfs')
  await expect(row).not.toContainText('Disabled')
  await row.getByRole('button', { name: `Delete VRF ${VRF_NAME}` }).click()
  await commitPendingChanges(page)

  await page.goto('/interfaces/vrfs')
  await expect(page.getByText('No VRFs yet.')).toBeVisible()
})
