import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { commitPendingChanges, login, openDrawer, queueDrawer, resetConfig, showOutput, textField } from './helpers'

test.use({ recordOptions: false })

const HOST = ['system', 'static-host-mapping', 'host-name', 'e2e-tree']
const IMPORTED = ['system', 'static-host-mapping', 'host-name', 'e2e-import']

// Leave nothing behind on the shared VM (see resetConfig). Without a host
// name, VyOS uses "vyos", the default that other specs expect.
test.afterEach(() => resetConfig([['system', 'host-name'], HOST, IMPORTED]))

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function openTree(page: Page, ...nodes: string[]) {
  await page.goto('/config-tree')
  for (const node of nodes) await button(page, node).click()
}

/** Opens the drawer to edit a value and enters another one. */
async function editValue(page: Page, node: string, value: string) {
  const drawer = await openDrawer(page, `Edit ${node}`)
  await textField(drawer, 'Value').fill(value)
  await queueDrawer(drawer)
}

/** Adds a node without unfolding the tree, or a value to a list. */
async function add(page: Page, opener: string, node: string | undefined, value: string) {
  const drawer = await openDrawer(page, opener)
  if (node) await textField(drawer, 'Node').fill(node)
  await textField(drawer, 'Value').fill(value)
  await queueDrawer(drawer)
}

test('adds, changes and deletes in the Config Tree through real VyOS commits', async ({ page }) => {
  const hostname = `e2e-${Date.now()}`
  const host = HOST.join(' ')
  await login(page)

  await openTree(page)
  // Also works if the router has no host name, after a retry. If it has one,
  // VyOS replaces it.
  await add(page, 'Add node', 'system host-name', hostname)
  await add(page, 'Add node', `${host} inet`, '192.0.2.9')
  await add(page, 'Add to system', `${HOST.slice(1).join(' ')} alias`, 'e2e-alias')
  await expect(page.getByText('3 changes queued')).toBeVisible()
  await commitPendingChanges(page)

  // Loaded again from the router.
  await page.goto('/')
  await expect(page.getByRole('complementary').getByText(hostname, { exact: true })).toBeVisible()

  await openTree(page, 'system', 'static-host-mapping', 'host-name', 'e2e-tree')
  // VyOS returns a list with one value like a single value.
  await editValue(page, `${host} inet`, '192.0.2.10')
  await add(page, `Add to ${host}`, 'inet', '192.0.2.11')
  await button(page, `Delete ${host} alias`).click()
  await commitPendingChanges(page)

  await openTree(page, 'system', 'static-host-mapping', 'host-name', 'e2e-tree')
  const addresses = page.getByRole('list', { name: `${host} inet`, exact: true })
  await expect(addresses.getByRole('listitem')).toHaveText(['192.0.2.10', '192.0.2.11'])
  await expect(page.getByText('alias', { exact: true })).toHaveCount(0)

  await button(page, `Delete ${host} inet 192.0.2.10`).click()
  await expect(addresses).toContainText('To be deleted')
  await button(page, `Restore ${host} inet`).click()
  await expect(page.getByText(/changes? queued/)).toHaveCount(0)
})

test('imports a file, keeps it, and refuses a masked one', async ({ page }) => {
  await login(page)
  await page.goto('/config-tree/import')
  const choose = (text: string) =>
    page
      .getByLabel('Configuration file')
      .setInputFiles({ name: 'config.txt', mimeType: 'text/plain', buffer: Buffer.from(text) })

  await choose("set system login user x authentication encrypted-password '••••••••'\n")
  await expect(page.getByText(/Passwords and keys are masked in this file/)).toBeVisible()
  await expect(button(page, 'Import configuration')).toBeDisabled()

  // Without a version, VyOS would convert it from the oldest one, which fails
  // if there are no interfaces. The app adds the running version.
  await choose('system {\n static-host-mapping {\n  host-name e2e-import {\n   inet 192.0.2.12\n  }\n }\n}\n')
  await expect(page.getByText(/This file has no version line/)).toBeVisible()
  await expect(page.getByLabel('Safe apply')).toBeChecked()
  await button(page, 'Import configuration').click()
  await button(page, 'Import now').click()
  await button(page, 'Keep changes').click({ timeout: 60_000 })
  await expect(page.getByText('Configuration imported successfully.')).toBeVisible()

  await openTree(page, 'system', 'static-host-mapping', 'host-name', 'e2e-import')
  await expect(page.getByText('192.0.2.12', { exact: true })).toBeVisible()
})

test('shows a warning of VyOS after "Commit & Save", and still saves', async ({ page }) => {
  const saved = () => showOutput('file', '/config/config.boot')
  const message = page.getByRole('status').filter({ hasText: 'Message from VyOS' })
  await login(page)
  await openTree(page)
  try {
    await add(page, 'Add node', 'protocols bgp system-as', '65000')
    await add(page, 'Add node', 'protocols bgp neighbor 192.0.2.7 remote-as', '65001')
    await button(page, 'Commit & Save').click()
    await expect(message).toContainText('WARNING: BGP neighbor "192.0.2.7" requires address-family!')
    await expect(page.getByText(/changes? (queued|committed)/)).toHaveCount(0)
    expect(await saved()).toContain('192.0.2.7')

    await page.getByRole('link', { name: 'Dashboard' }).click()
    await expect(message).toBeVisible()
    await message.getByRole('button', { name: 'Dismiss' }).click()
    await expect(message).toHaveCount(0)
  } finally {
    // Other specs roll back to the saved configuration.
    await resetConfig([['protocols', 'bgp']])
    await page.goto('/system/power')
    await button(page, 'Save now').click()
    await expect(page.getByText('Configuration saved.')).toBeVisible()
  }
  expect(await saved()).not.toContain('192.0.2.7')
})
