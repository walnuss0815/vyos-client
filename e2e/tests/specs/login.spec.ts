import { expect, test } from '@playwright/test'
import { login } from './helpers'

test('logs in and shows real data from the VyOS VM on the Dashboard', async ({ page }) => {
  const loginUser = process.env.E2E_UI_ADMIN_USER ?? 'e2elogin'
  await login(page, loginUser)

  // The live-ISO default hostname, and the VyOS version card showing
  // some real value fetched live from the VM (not the '…' loading
  // placeholder DashboardPage.tsx falls back to) - a real
  // round-trip through vyos.Client.Info against the actual VM, not a
  // mock. Scoped to <main> (the Dashboard's Hostname card) since the
  // sidebar header also shows the hostname - both are correct, but
  // asserting on the whole page would be an ambiguous match.
  //
  // Deliberately not asserting the exact version *string* here (this
  // used to check for a literal "rolling" substring): this suite runs
  // against multiple VyOS channels/releases - the current rolling
  // build and the last 4 VyOS Stream releases (see e2e/README.md's
  // "Which VyOS builds are tested") - each reporting a differently
  // formatted version string, and this test has no reason to know or
  // care which one is currently pinned.
  await expect(page.getByRole('main').getByText('vyos', { exact: true })).toBeVisible()
  const versionCard = page.getByRole('main').getByText('VyOS version').locator('..')
  await expect(versionCard).not.toContainText('…')

  // AUTH_MODE=vyos-users specific: the session's identity should be
  // the real `system login user` account bootstrap.exp created (see
  // helpers.ts), not some hardcoded/static value - proving the whole
  // real-hash-verification pipeline actually determined *who* logged
  // in, not just *that* someone did. Scoped to the sidebar
  // (role=complementary, the <aside>) which is the only place that
  // renders it.
  await expect(page.getByRole('complementary').getByText(loginUser, { exact: true })).toBeVisible()
})

test('shows the state of the router on the Dashboard', async ({ page }) => {
  const requested: string[] = []
  page.on('request', (request) => requested.push(new URL(request.url()).pathname))
  await login(page)

  const main = page.getByRole('main')
  const fact = (label: string) => main.locator('dl > div').filter({ has: page.getByText(label, { exact: true }) })
  await expect(fact('Uptime')).toContainText(/\d+[smhdwy].*Load \d+% \/ \d+% \/ \d+%/)
  await expect(fact('CPU')).toContainText(/[1-9]\d* cores?/)
  await expect(fact('Memory')).toContainText(/[\d.]+ [MG]B \/ [\d.]+ [MG]B\d+% used/)
  await expect(fact('Storage')).not.toContainText(/…|—/)
  await expect(fact('Connections')).toContainText(/\d+of 262,144 possible/)

  // A rate needs two polls.
  for (const name of [/CPU load: latest \d+%/, /Memory used: latest \d+%/, /^eth0, .*Download: latest .*B\/s/]) {
    await expect(main.getByRole('img', { name })).toBeVisible({ timeout: 20_000 })
  }
  await expect(main.getByRole('region', { name: 'Interfaces' }).getByRole('row', { name: /^eth0 / })).toBeVisible()
  await expect(main.getByRole('alert')).toHaveCount(0)
  // Only the content scrolls, never the menu next to it.
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0)

  expect(requested).toContain('/api/interfaces')
  expect(requested).not.toContain('/api/routes')
})

test('rejects a wrong password', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Username').fill(process.env.E2E_UI_ADMIN_USER ?? 'e2elogin')
  await page.getByLabel('Password').fill('definitely-not-the-password')
  await page.getByRole('button', { name: 'Sign in' }).click()

  await expect(page.getByRole('alert')).toContainText(/invalid username or password/i)
  // Still on the login page - never redirected to the Dashboard.
  await expect(page).toHaveURL(/\/login$/)
})
