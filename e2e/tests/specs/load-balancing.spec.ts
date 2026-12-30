import { expect, test } from './fixtures'
import {
  addEntry,
  addToList,
  choiceField,
  commitPendingChanges,
  login,
  openDrawer,
  queueDrawer,
  queueSettings,
  resetConfig,
  settingsForm,
  tableRow,
  textField,
  vyosHas,
} from './helpers'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() => resetConfig([['load-balancing', 'haproxy']]))

/**
 * Sets up HAProxy in one commit, changes it with a second one, and removes it.
 *
 * VyOS only accepts HAProxy with a service and a backend that has a server, so
 * both have to be in the first commit. The servers are in TEST-NET-1 (RFC
 * 5737) and never answer. Port 8443 is not used by anything else on the VM.
 */
test('sets up HAProxy services and backends through real VyOS commits', async ({ page }) => {
  const hasChecksOnly = await vyosHas('load-balancing', 'haproxy', 'backend', 'e2e-app', 'ssl', 'checks-only')
  await login(page)
  await page.goto('/load-balancing/haproxy')
  await expect(page.getByText('HAProxy is not set up on the router.')).toBeVisible()

  let drawer = await openDrawer(page, 'Add backend')
  await textField(drawer, 'Name').fill('e2e-app')
  let entry = await addEntry(drawer, 'server')
  await textField(entry, 'Name').fill('app1')
  await textField(entry, 'Address').fill('192.0.2.1')
  await textField(entry, 'Port').fill('8080')
  await queueDrawer(drawer)
  await expect(page.getByText('HAProxy needs at least one service.')).toBeVisible()

  drawer = await openDrawer(page, 'Add backend')
  await textField(drawer, 'Name').fill('e2e-images')
  entry = await addEntry(drawer, 'server')
  await textField(entry, 'Name').fill('img1')
  await textField(entry, 'Address').fill('192.0.2.2')
  await textField(entry, 'Port').fill('8080')
  await queueDrawer(drawer)

  drawer = await openDrawer(page, 'Add service')
  await textField(drawer, 'Name').fill('e2e-web')
  await textField(drawer, 'Port').fill('8443')
  await addToList(drawer, 'Backends', 'e2e-app')
  await queueDrawer(drawer)
  await expect(page.getByText('VyOS will reject the next commit')).toHaveCount(0)

  // The rest is on the page of the service, also before the commit.
  await page.getByRole('link', { name: 'e2e-web' }).click()
  const service = settingsForm(page, 'HAProxy service e2e-web')
  entry = await addEntry(service, 'rule')
  await addToList(entry, 'Path starts with', '/images')
  await choiceField(entry, 'Backend').selectOption('e2e-images')
  entry = await addEntry(service, 'header')
  await textField(entry, 'Name').fill('X-Frame-Options')
  await textField(entry, 'Value').fill('DENY')
  entry = await addEntry(service, 'log')
  await choiceField(entry, 'Facility').selectOption('local0')
  await queueSettings(service)
  await commitPendingChanges(page)

  await page.goto('/load-balancing/haproxy')
  await expect(tableRow(page, /^e2e-web\s*service/)).toContainText('OPEN')
  await expect(tableRow(page, '/images*')).toHaveText(/e2e-web\s*8443\s*http\s*e2e-app\s*\/images\* → e2e-images/)
  await expect(tableRow(page, 'app1 192.0.2.1:8080')).toContainText('service e2e-web')

  // VyOS fails with an empty log, so it has to go as a whole.
  await page.getByRole('link', { name: 'e2e-web' }).click()
  await service.getByRole('button', { name: 'Remove log 1' }).click()
  await service.getByRole('button', { name: 'Remove rule 1' }).click()
  await textField(service, 'Description').fill('Changed')
  await queueSettings(service)
  await page.getByRole('link', { name: 'HAProxy' }).first().click()
  await page.getByRole('link', { name: 'e2e-app' }).click()
  const backend = settingsForm(page, 'HAProxy backend e2e-app')
  await backend.getByRole('checkbox', { name: 'Check the server' }).check()
  await backend.getByRole('checkbox', { name: 'Send an HTTP request' }).check()
  await textField(backend, 'Path').fill('/health')
  await backend.getByRole('checkbox', { name: 'Encrypt without checking the certificates' }).check()
  if (hasChecksOnly) await backend.getByRole('checkbox', { name: 'Only for the health checks' }).check()
  else await expect(backend.getByRole('checkbox', { name: 'Only for the health checks' })).toHaveCount(0)
  await queueSettings(backend)
  await page.getByRole('link', { name: 'HAProxy' }).first().click()
  await page.getByRole('button', { name: 'Delete HAProxy backend e2e-images' }).click()
  const settings = settingsForm(page, 'HAProxy')
  await choiceField(settings, 'Lowest TLS version').selectOption('1.2')
  await queueSettings(settings)
  await commitPendingChanges(page)

  await page.goto('/load-balancing/haproxy')
  await expect(tableRow(page, 'Changed')).toHaveText(/e2e-web\s*8443\s*http\s*e2e-app\s*Changed/)
  await expect(tableRow(page, 'e2e-images')).toHaveCount(0)
  await expect(choiceField(settings, 'Lowest TLS version')).toHaveValue('1.2')
  await page.getByRole('link', { name: 'e2e-app' }).click()
  await expect(textField(backend, 'Path')).toHaveValue('/health')
  if (hasChecksOnly) await expect(backend.getByRole('checkbox', { name: 'Only for the health checks' })).toBeChecked()
  await expect(backend.getByRole('checkbox', { name: 'Check the server' })).toBeChecked()

  // VyOS doesn't accept HAProxy without services and backends.
  await page.goto('/load-balancing/haproxy')
  await page.getByRole('button', { name: 'Delete HAProxy service e2e-web' }).click()
  await page.getByRole('button', { name: 'Remove HAProxy' }).click()
  await commitPendingChanges(page)
  await expect(page.getByText('HAProxy is not set up on the router.')).toBeVisible()
  await expect(page.getByText('No backends yet.')).toBeVisible()
})
