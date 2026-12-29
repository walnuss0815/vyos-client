import { expect, test } from './fixtures'
import {
  choiceField,
  commitPendingChanges,
  login,
  openDrawer,
  queueDrawer,
  queueSettings,
  removeService,
  resetConfig,
  settingsForm,
  tableRow,
  textField,
} from './helpers'

const CONTAINER = 'e2e-hint'
const NEIGHBOR = '192.0.2.2'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() =>
  resetConfig([
    ['container', 'name', CONTAINER],
    ['protocols', 'bgp'],
  ]),
)

/**
 * Creates two problems in one commit and removes them in a second one.
 *
 * Safety: nobody answers at the address of the neighbor (RFC 5737), and the
 * container never starts, because its image doesn't exist.
 */
test('shows below every page what needs attention, until it is solved', async ({ page }) => {
  const dashboard = page.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name: 'Dashboard' })
  const hints = page.getByRole('button', { name: /need(s)? attention/ })
  const containerHint = page.getByRole('link', { name: `Container ${CONTAINER} is not running` })
  const neighborHint = page.getByRole('link', { name: `BGP neighbor ${NEIGHBOR} is not connected` })
  const uptime = page.getByRole('main').getByText('Uptime', { exact: true })

  await login(page)
  await choiceField(page, 'Auto-refresh interval').selectOption('15s')
  await page.goto('/protocols/bgp')
  await page.getByRole('button', { name: 'Switch on BGP' }).click()
  const form = settingsForm(page, 'BGP')
  await textField(form, 'System AS').fill('65001')
  await queueSettings(form)
  let drawer = await openDrawer(page, 'Add neighbor')
  await choiceField(drawer, 'Address or interface').fill(NEIGHBOR)
  await choiceField(drawer, 'Remote AS').fill('65003')
  await drawer.getByRole('checkbox', { name: 'Exchange IPv4 routes' }).check()
  await queueDrawer(drawer)
  await page.goto('/container/containers')
  drawer = await openDrawer(page, 'Add container')
  await textField(drawer, 'Name').fill(CONTAINER)
  await choiceField(drawer, 'Image').fill('localhost/e2e/none:1.0')
  await drawer.getByRole('checkbox', { name: "Share the router's network" }).check()
  await queueDrawer(drawer)

  await dashboard.click()
  await commitPendingChanges(page)
  // Both could still be starting.
  await expect(uptime).toBeVisible()
  await expect(hints).toHaveCount(0)
  await expect(hints).toContainText('2 problems', { timeout: 60_000 })
  await hints.click()
  await expect(containerHint).toBeVisible()
  await expect(neighborHint).toBeVisible()
  await expect(page.getByText(/could not be checked/)).toHaveCount(0)

  await containerHint.click()
  await expect(page).toHaveURL(`/container/containers/${CONTAINER}`)
  await expect(page.getByRole('main').getByText('Not running', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: `Delete container ${CONTAINER}` }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()

  // It is still a problem until the commit, and shown on every page.
  await hints.click()
  await expect(containerHint).toBeVisible()
  await neighborHint.click()
  await expect(page).toHaveURL('/protocols/bgp/neighbors')
  await expect(tableRow(page, NEIGHBOR)).toContainText('Connecting')
  await removeService(page, 'BGP')

  await dashboard.click()
  await expect(hints).toBeVisible()
  await commitPendingChanges(page)
  await expect(hints).toHaveCount(0)
  await expect(uptime).toBeVisible()
})
