import { expect, test } from '@playwright/test'
import {
  addEntry,
  commitPendingChanges,
  login,
  openDrawer,
  queueDrawer,
  resetConfig,
  tableRow,
  textField,
} from './helpers'

const NAME = 'e2etestuser'
const PASSWORD = 'E2eTest-Password-123!'
const KEY = 'AAAAC3NzaC1lZDI1NTE5AAAAIIsPLBQ5PJ5RRrSrLNr3hNvF0Qv8xWm3zwTzWQ0b1f5R'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() => resetConfig([['system', 'login', 'user', NAME]]))

/**
 * Creates a user with a password and an SSH key, then changes it, with one
 * commit for each step. The password must never be shown again, neither on
 * the page nor in the Config Tree. The users of the suite itself are left
 * alone: every other spec signs in with them.
 */
test('creates and changes a user through real VyOS commits, without exposing the password', async ({ page }) => {
  await login(page)
  await page.goto('/system/users')
  const drawer = await openDrawer(page, 'Add user')
  await textField(drawer, 'Name').fill(NAME)
  await textField(drawer, 'Full name').fill('E2E Test User')
  await drawer.getByLabel('Password', { exact: true }).fill(PASSWORD)
  const key = await addEntry(drawer, 'SSH key')
  await textField(key, 'Key name').fill('e2e@laptop')
  await textField(key, 'Public key').fill(KEY)
  // VyOS rejects quotes, so the app has to write them in another way.
  await textField(key, 'Options').fill('from="192.0.2.0/24"')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/system/users')
  await expect(tableRow(page, NAME)).toHaveText(new RegExp(`^${NAME}\\s*E2E Test User\\s*set\\s*e2e@laptop`))
  await expect(page.getByText(PASSWORD)).toHaveCount(0)

  // VyOS has replaced the password with its hash, which stays masked.
  await page.goto('/config-tree/set-commands')
  const commands = page.locator('pre')
  await expect(commands).toContainText(
    `system login user ${NAME} authentication encrypted-password '••••••••'`,
  )
  await expect(commands).not.toContainText(PASSWORD)

  await page.goto('/system/users')
  const edit = await openDrawer(page, `Edit user ${NAME}`)
  await expect(textField(edit, 'Options')).toHaveValue('from="192.0.2.0/24"')
  await textField(edit, 'Full name').fill('')
  await edit.getByRole('button', { name: 'Remove Password' }).click()
  await edit.getByRole('checkbox', { name: 'Disable this user' }).check()
  await edit.getByRole('button', { name: 'Remove SSH key 1' }).click()
  await queueDrawer(edit)
  await commitPendingChanges(page)

  await page.goto('/system/users')
  await expect(tableRow(page, NAME)).toHaveText(new RegExp(`^${NAME}\\s*Disabled\\s*none\\s*none`))

  // Not committed: that would be the same as what resetConfig does.
  await page.getByRole('button', { name: `Delete user ${NAME}` }).click()
  await expect(tableRow(page, NAME)).toContainText('To be deleted')
})

test('asks before it deletes the user who is signed in', async ({ page }) => {
  await login(page)
  await page.goto('/system/users')
  await tableRow(page, 'You').getByRole('button', { name: /^Delete user/ }).click()
  await expect(page.getByRole('dialog')).toContainText("can't sign in with it any more")
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByText(/changes? queued/)).toHaveCount(0)
})
