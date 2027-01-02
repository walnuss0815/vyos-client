import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test } from './fixtures'
import {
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
} from './helpers'

const OFFERED = '2099.01'
const ISO = 'http://192.0.2.1/vyos.iso'

// The update address, so that the result doesn't depend on the internet.
let updates: Server
let status = 200
test.beforeEach(async () => {
  updates = createServer((_, response) => {
    response.writeHead(status, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify([{ version: OFFERED, url: ISO }]))
  })
  status = 200
  await new Promise<void>((resolve) => updates.listen(0, '127.0.0.1', resolve))
})

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  updates.close()
  await resetConfig([
    ['service', 'lldp'],
    ['service', 'dns', 'forwarding'],
    ['service', 'dns', 'dynamic'],
    ['system', 'update-check'],
  ])
})

/**
 * Shows the live state of services that have no partner here, all set up in
 * one commit, and checks for updates.
 */
test('shows the live state of services on real VyOS', async ({ page }) => {
  await login(page)
  await page.goto('/service/lldp')
  await page.getByRole('button', { name: 'Switch on LLDP' }).click()
  await expect(page.getByRole('heading', { name: 'Neighbors' })).toHaveCount(0)

  await page.goto('/service/dns-forwarding')
  await page.getByRole('button', { name: 'Switch on DNS forwarding' }).click()
  const forwarding = settingsForm(page, 'DNS forwarding')
  await addToList(forwarding, 'Listen addresses', '127.0.0.1')
  await addToList(forwarding, 'Allowed networks', '127.0.0.0/8')
  await queueSettings(forwarding)

  await page.goto('/system/images')
  await expect(page.getByText(/choose an update source below and commit it/)).toBeVisible()
  const updateCheck = settingsForm(page, 'Update check')
  // QEMU's address for the computer that this test runs on.
  const address = `http://10.0.2.2:${(updates.address() as AddressInfo).port}/version.json`
  await choiceField(updateCheck, 'Update source').selectOption('own')
  await textField(updateCheck, 'Update address').fill(address)
  await queueSettings(updateCheck)

  // The last one before the commit: its password is lost with a reload.
  await page.goto('/service/dns-dynamic')
  const drawer = await openDrawer(page, 'Add entry')
  await textField(drawer, 'Name').fill('e2e')
  await addToList(drawer, 'Host names', 'e2e.example.com')
  await choiceField(drawer, 'Protocol').fill('dyndns2')
  await textField(drawer, 'Server').fill('127.0.0.1')
  await textField(drawer, 'User name').fill('e2e')
  await drawer.getByLabel('Password or token').fill('e2e-not-a-secret')
  await choiceField(drawer, 'Interface').fill('eth0')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/system/images')
  const check = page.getByRole('button', { name: 'Check for updates' })
  await check.click()
  await expect(page.getByText(`VyOS offers version ${OFFERED}`)).toBeVisible({ timeout: 40_000 })
  await expect(page.getByText(/^Installed: \d/)).toBeVisible()
  await page.getByRole('button', { name: 'Install this version' }).click()
  await expect(textField(page, 'Address of the ISO file')).toHaveValue(ISO)
  // The test router runs from the ISO, and VyOS only updates an installed one.
  const goBack = page.getByRole('checkbox', { name: /^Go back by itself/ })
  const install = page.getByRole('button', { name: 'Install', exact: true })
  await expect(install).toBeEnabled()
  if (await goBack.isVisible()) await goBack.uncheck()
  await install.click()
  await expect(page.getByText(/A live system can't be updated/)).toBeVisible({ timeout: 40_000 })
  await expect(textField(page, 'Address of the ISO file')).toHaveValue(ISO)
  await page.getByRole('button', { name: 'Cancel' }).click()
  status = 404
  await check.click()
  await expect(page.getByText('There is no file at the update address (HTTP error 404). Check the address, or try again later.')).toBeVisible({ timeout: 40_000 })
  updates.close()
  updates.closeAllConnections()
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText(/could not reach the update address/)).toBeVisible({ timeout: 40_000 })

  await page.goto('/service/lldp')
  await expect(page.getByText('No neighbors found.')).toBeVisible()

  await page.goto('/service/dns-forwarding')
  await expect(page.getByText(/^\d+ of at most 10,000 entries, \d+\.\d+ kbytes$/)).toBeVisible()

  // The first result can take a while.
  await page.goto('/service/dns-dynamic')
  const results = page.getByRole('region', { name: 'Live status' })
  await expect(results.getByText('No results yet.').or(tableRow(results, 'e2e.example.com'))).toBeVisible()

  await page.goto('/service/ntp')
  await expect(page.getByRole('region', { name: 'Live status' }).getByText(/^(In|Not in) sync$/)).toBeVisible()
})
