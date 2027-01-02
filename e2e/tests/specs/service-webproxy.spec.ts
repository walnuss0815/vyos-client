import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  addEntry,
  addToList,
  choiceField,
  commitPendingChanges,
  configValue,
  login,
  openDrawer,
  queueDrawer,
  queueSettings,
  resetConfig,
  serviceSwitch,
  setConfig,
  settingsForm,
  tableRow,
  textField,
  vyosHas,
} from './helpers'

const WEBPROXY = ['service', 'webproxy']
const FILTER = [...WEBPROXY, 'url-filtering', 'squidguard']
const STUNNEL = ['service', 'stunnel']
const DUMMY = ['interfaces', 'dummy', 'dum178']
const HOST = ['system', 'static-host-mapping', 'host-name', 'e2e-proxy.test']
const GROUPS = ['E2E-PROXY-OPEN', 'E2E-PROXY-BLOCKED'].map((name) => ['firewall', 'group', 'remote-group', name])
const ADDRESS = '198.51.100.178'
const KEY = '00112233445566778899aabbccddeeff'

// Stands in for a website, to see what gets through the proxy.
let website: Server
let requests: string[]
test.beforeEach(async () => {
  requests = []
  website = createServer((request, response) => {
    requests.push(request.url ?? '')
    response.end('192.0.2.178\n')
  })
  await new Promise<void>((resolve) => website.listen(0, '127.0.0.1', resolve))
})

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  website.close()
  await resetConfig([['firewall'], STUNNEL, WEBPROXY, ['system', 'static-host-mapping'], DUMMY])
})

const proxySettings = (page: Page) => settingsForm(page, 'Web proxy')
const filterSettings = (page: Page) => settingsForm(page, 'URL filter')

async function addListenAddress(page: Page) {
  await page.getByRole('button', { name: 'Switch on Web proxy' }).click()
  const address = await addEntry(proxySettings(page), 'address')
  await choiceField(address, 'Address').fill(ADDRESS)
}

/**
 * Sets up the web proxy with a login, another proxy and a URL filter with a group,
 * a rule and a time, changes and partly removes them, then removes all, in three
 * commits.
 */
test('configures the web proxy through real VyOS commits', async ({ page }) => {
  test.setTimeout(180_000)
  await setConfig([[...DUMMY, 'address', `${ADDRESS}/32`]])
  await login(page)
  await page.goto('/service/webproxy/settings')
  await addListenAddress(page)
  const settings = proxySettings(page)
  await settings.getByRole('button', { name: 'Login' }).click()
  await choiceField(settings, 'Check user names with').selectOption('ldap')
  await textField(settings, 'LDAP server').fill('192.0.2.10')
  await textField(settings, 'Base DN').fill('dc=e2e,dc=test')
  await textField(settings, 'Search as (bind DN)').fill('cn=e2e,dc=test')
  await settings.getByLabel(/^Password/).fill('e2e-ldap-password')
  await settings.getByRole('checkbox', { name: 'Encrypt the connection to the LDAP server' }).check()
  await settings.getByRole('button', { name: 'Block and allow' }).click()
  await addToList(settings, 'Blocked domains', '.e2e-blocked.test')
  await addToList(settings, 'Blocked kinds of files', 'application/zip')
  await addToList(settings, 'More ports for encrypted websites', '8443')
  await settings.getByRole('button', { name: 'Cache', exact: true }).click()
  await textField(settings, 'On the disk (MB)').fill('0')
  await settings.getByRole('button', { name: 'Other proxies' }).click()
  const peer = await addEntry(settings, 'proxy')
  await textField(peer, 'Name').fill('e2e-peer')
  await textField(peer, 'Address').fill('192.0.2.11')
  await textField(settings, 'Domain for short names').fill('.e2e.test')
  await queueSettings(settings)

  await page.getByRole('link', { name: 'URL Filter', exact: true }).click()
  await page.getByRole('button', { name: 'Switch on URL filter' }).click()
  const filter = filterSettings(page)
  await addToList(filter, 'Blocked domains', 'e2e-bad.test')
  await addToList(filter, 'Blocked words', 'e2e-word')
  await textField(filter, 'Page for blocked websites').fill('192.0.2.12/blocked.html')
  await filter.getByRole('checkbox', { name: 'Log what is blocked' }).check()
  await queueSettings(filter)
  let drawer = await openDrawer(page, 'Add group')
  await textField(drawer, 'Name').fill('kidse2e')
  await addToList(drawer, 'Addresses', '192.0.2.20-192.0.2.29')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add time')
  await textField(drawer, 'Name').fill('school')
  const day = await addEntry(drawer, 'day')
  await choiceField(day, 'Day').selectOption('weekdays')
  await textField(day, 'From and to').fill('08:00-13:00')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add rule')
  await choiceField(drawer, 'Group of devices').selectOption('kidse2e')
  await addToList(drawer, 'Blocked domains', 'e2e-games.test')
  await choiceField(drawer, 'Everything else').selectOption('block')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/config-tree/set-commands')
  await expect(page.locator('pre')).toContainText('service webproxy authentication ldap password')
  await expect(page.locator('pre')).not.toContainText('e2e-ldap-password')

  await page.goto('/service/webproxy/url-filter')
  await expect(filter.getByText('Not downloaded')).toBeVisible()
  await expect(tableRow(page, 'kidse2e').filter({ hasText: '1 domain' })).toContainText('blocked')
  await page.getByRole('button', { name: 'Edit URL filter rule 10' }).click()
  drawer = page.getByRole('dialog')
  await choiceField(drawer, 'Everything else').selectOption('')
  await addToList(drawer, 'Allowed domains', 'e2e-good.test')
  await queueDrawer(drawer)
  await page.getByRole('button', { name: 'Delete URL filter time school' }).click()
  await filter.getByRole('checkbox', { name: 'Log what is blocked' }).uncheck()
  await queueSettings(filter)
  await page.getByRole('link', { name: 'Settings', exact: true }).click()
  await expect(textField(settings, 'LDAP server')).toHaveValue('192.0.2.10')
  await choiceField(settings, 'Check user names with').selectOption('')
  await settings.getByRole('button', { name: 'Remove proxy 1' }).click()
  await textField(settings, 'On the disk (MB)').fill('')
  await settings.getByRole('checkbox', { name: 'Transparent' }).check()
  await expect(settings.getByText(/with a redirect to port 3128/)).toBeVisible()
  await queueSettings(settings)
  await commitPendingChanges(page)

  await page.goto('/service/webproxy/settings')
  await expect(settings.getByRole('checkbox', { name: 'Transparent' })).toBeChecked()
  await expect(settings.getByText('Everyone can use the proxy')).toBeVisible()
  await expect(settings.getByText('.e2e-blocked.test')).toBeVisible()
  expect(await configValue(...WEBPROXY, 'cache-size')).toBeUndefined()
  expect(await configValue(...FILTER, 'rule', '10', 'local-ok')).toBe('e2e-good.test')
  await page.goto('/service/webproxy/url-filter')
  await expect(page.getByText('No times yet.')).toBeVisible()
  await page.getByRole('link', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Remove Web proxy', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('about half a minute')
  await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click()
  await commitPendingChanges(page, 60_000)
  await page.goto('/service/webproxy/settings')
  await expect(serviceSwitch(page, 'Web proxy')).toContainText('Off')
})

/**
 * Sends requests of the router on a round trip: a stunnel client asks the web
 * proxy for a connection to the stunnel server, which passes them on to the
 * stand-in for a website. Then the URL filter blocks the name of the server. Three
 * commits in the app.
 */
test('passes real requests through the web proxy and stunnel', async ({ page }) => {
  test.setTimeout(180_000)
  test.skip(!(await vyosHas(...STUNNEL, 'log')), 'This version of VyOS has no stunnel.')
  await setConfig([
    [...DUMMY, 'address', `${ADDRESS}/32`],
    [...HOST, 'inet', ADDRESS],
  ])
  await login(page)
  await page.goto('/service/webproxy/settings')
  await addListenAddress(page)
  await proxySettings(page).getByRole('button', { name: 'Block and allow' }).click()
  await addToList(proxySettings(page), 'More ports for encrypted websites', '9443')
  await queueSettings(proxySettings(page))
  await page.getByRole('link', { name: 'URL Filter', exact: true }).click()
  await page.getByRole('button', { name: 'Switch on URL filter' }).click()
  const filter = filterSettings(page)
  await addToList(filter, 'Allowed domains', 'e2e-proxy.test')
  await choiceField(filter, 'Everything else').selectOption('block')
  await queueSettings(filter)

  await page.goto('/service/stunnel')
  let drawer = await openDrawer(page, 'Add server')
  const addKey = async () => {
    const key = await addEntry(drawer, 'key')
    await textField(key, 'Name').fill('e2e')
    await textField(key, 'ID').fill('e2e')
    await key.getByLabel(/^Key/).fill(KEY)
  }
  await textField(drawer, 'Name').fill('e2e-server')
  await choiceField(drawer, 'Listen address').fill(ADDRESS)
  await textField(drawer, 'Listen port').fill('9443')
  await textField(drawer, 'Target address').fill('10.0.2.2')
  await textField(drawer, 'Target port').fill(String((website.address() as AddressInfo).port))
  await addKey()
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add client')
  await textField(drawer, 'Name').fill('e2e-client')
  await choiceField(drawer, 'Listen address').fill('127.0.0.1')
  await textField(drawer, 'Listen port').fill('9080')
  await textField(drawer, 'Target address').fill(ADDRESS)
  await textField(drawer, 'Target port').fill('3128')
  await choiceField(drawer, 'Protocol').selectOption('connect')
  await textField(drawer, 'Final address').fill('e2e-proxy.test')
  await textField(drawer, 'Final port').fill('9443')
  await drawer.getByLabel(/^User name/).fill('e2e-user')
  await drawer.getByLabel(/^Password/).fill('e2e-proxy-password')
  await addKey()
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/config-tree/set-commands')
  await expect(page.locator('pre')).toContainText('service stunnel client e2e-client options username')
  await expect(page.locator('pre')).not.toContainText(new RegExp(`e2e-user|e2e-proxy-password|${KEY}`))

  // The router loads a list of addresses through all of them.
  await setConfig([[...GROUPS[0], 'url', 'http://127.0.0.1:9080/open']])
  await expect.poll(() => requests, { timeout: 60_000 }).toContain('/open')

  await page.goto('/service/webproxy/url-filter')
  await filter.getByRole('button', { name: 'Remove e2e-proxy.test' }).click()
  await queueSettings(filter)
  await page.goto('/service/stunnel')
  await expect(tableRow(page, 'e2e-server')).toContainText('only with a key')
  await page.getByRole('button', { name: 'Edit Stunnel client e2e-client' }).click()
  drawer = page.getByRole('dialog')
  await drawer.getByRole('button', { name: 'Remove User name' }).click()
  await drawer.getByRole('button', { name: 'Remove Password' }).click()
  await queueDrawer(drawer)
  await choiceField(settingsForm(page, 'Stunnel'), 'Log level').selectOption('info')
  await queueSettings(settingsForm(page, 'Stunnel'))
  await commitPendingChanges(page)
  await setConfig([[...GROUPS[1], 'url', 'http://127.0.0.1:9080/blocked']])
  await expect(async () => {
    await page.goto('/files/var/log/squid/access.log')
    await expect(page.locator('pre')).toContainText('TCP_REDIRECT/302', { timeout: 8_000 })
  }).toPass({ timeout: 90_000 })
  expect(requests).not.toContain('/blocked')

  await page.goto('/service/stunnel')
  await page.getByRole('button', { name: 'Delete Stunnel client e2e-client' }).click()
  await page.getByRole('button', { name: 'Delete Stunnel server e2e-server' }).click()
  await commitPendingChanges(page)
  await page.goto('/service/stunnel')
  await expect(page.getByText('No clients yet.')).toBeVisible()
  expect(await configValue(...STUNNEL, 'log', 'level')).toBe('info')
})
