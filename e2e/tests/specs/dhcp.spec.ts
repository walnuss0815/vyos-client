import { expect, test } from '@playwright/test'
import {
  addEntry,
  addToList,
  commitPendingChanges,
  login,
  openDrawer,
  queueDrawer,
  queueSettings,
  removeService,
  resetConfig,
  serviceSwitch,
  settingsForm,
  tableRow,
  textField,
} from './helpers'

const NAME = 'DHCP server'
// For documentation and tests (RFC 5737), so it can't overlap with the
// addresses of eth0, which the tests reach the router by.
const SUBNET = '192.0.2.0/24'
const LAB_SUBNET = '198.51.100.0/24'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() =>
  resetConfig([
    ['service', 'dhcp-server'],
    ['interfaces', 'ethernet', 'eth1', 'address', '192.0.2.1/24'],
  ]),
)

/**
 * Switches the DHCP server on with two networks, then changes one, deletes the
 * other and pauses the server, with one commit for each step.
 *
 * VyOS needs an interface with an address in one of the subnets, so eth1 gets
 * one in the first commit. The server only answers in the networks of its
 * subnets, so it never does on eth0.
 */
test('switches the DHCP server on, changes and pauses it through real VyOS commits', async ({ page }) => {
  await login(page)
  await page.goto('/interfaces/ethernet')
  let drawer = await openDrawer(page, 'Edit Ethernet port eth1')
  await addToList(drawer, 'Addresses', '192.0.2.1/24')
  await queueDrawer(drawer)

  // From the list of services, as a user finds it.
  await page.goto('/service')
  await expect(tableRow(page, NAME)).toHaveText(/DHCP server\s*Off/)
  await page.getByRole('link', { name: NAME }).click()
  await page.getByRole('button', { name: `Switch on ${NAME}` }).click()
  drawer = page.getByRole('dialog')
  await textField(drawer, 'Name').fill('E2E')
  await textField(drawer, 'Subnet').fill(SUBNET)
  await expect(textField(drawer, 'ID')).toHaveValue('1')
  await textField(drawer, 'First address').fill('192.0.2.10')
  await textField(drawer, 'Last address').fill('192.0.2.20')
  const range = await addEntry(drawer, 'range')
  await textField(range, 'First address').fill('192.0.2.30')
  await textField(range, 'Last address').fill('192.0.2.39')
  await addToList(drawer, 'Excluded addresses', '192.0.2.15')
  await textField(drawer, 'Default router').fill('192.0.2.1')
  await queueDrawer(drawer)

  // A subnet that only has a reservation.
  drawer = await openDrawer(page, 'Add network')
  await textField(drawer, 'Name').fill('E2E-LAB')
  await textField(drawer, 'Subnet').fill(LAB_SUBNET)
  await expect(textField(drawer, 'ID')).toHaveValue('2')
  await drawer.getByRole('button', { name: 'Remove range 1' }).click()
  const reservation = await addEntry(drawer, 'reservation')
  await textField(reservation, 'Host name').fill('testbed')
  await textField(reservation, 'Address').fill('198.51.100.10')
  await textField(reservation, 'MAC address').fill('02:00:00:00:00:01')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/dhcp/networks')
  await expect(page).toHaveURL('/service/dhcp-server/networks')
  await expect(serviceSwitch(page, NAME)).toHaveText(/On\s*PauseRemove/)
  await expect(tableRow(page, 'E2E-LAB')).toHaveText(/198.51.100.0\/24\s*no ranges/)
  await expect(tableRow(page, SUBNET)).toHaveText(/0 of 21 leased \(0%\)/)
  await page.getByRole('link', { name: 'Leases' }).click()
  await expect(page.getByText('No leases yet.')).toBeVisible()

  // Removes all ranges, which must not leave a node that VyOS rejects.
  await page.goto('/service/dhcp-server/networks/E2E')
  await expect(tableRow(page, SUBNET)).toHaveText(
    /24\s*1\s*192.0.2.10 - 192.0.2.20, 192.0.2.30 - 192.0.2.39\s*192.0.2.1\s*86400 s/,
  )
  drawer = await openDrawer(page, `Edit subnet ${SUBNET}`)
  await drawer.getByRole('button', { name: 'Remove range 2' }).click()
  await drawer.getByRole('button', { name: 'Remove range 1' }).click()
  await drawer.getByRole('button', { name: 'Remove 192.0.2.15' }).click()
  await textField(drawer, 'Default router').fill('')
  await textField(drawer, 'Lease time (seconds)').fill('3600')
  const printer = await addEntry(drawer, 'reservation')
  await textField(printer, 'Host name').fill('printer.example.com')
  await textField(printer, 'Address').fill('192.0.2.100')
  await textField(printer, 'DUID').fill('00:01:00:01:12:34')
  await queueDrawer(drawer)
  const form = settingsForm(page, 'DHCP network E2E')
  await textField(form, 'Default router').fill('192.0.2.1')
  await textField(form, 'Domain').fill('example.com')
  await addToList(form, 'Name servers', '192.0.2.1', '192.0.2.2')
  await addToList(form, 'Search domains', 'example.com')
  await addToList(form, 'Time servers', '192.0.2.1')
  await form.getByLabel('Authoritative', { exact: true }).check()
  await queueSettings(form)
  await page.getByRole('link', { name: 'Networks' }).first().click()
  await page.getByRole('button', { name: 'Delete DHCP network E2E-LAB' }).click()
  await commitPendingChanges(page)

  await page.goto('/service/dhcp-server/networks/E2E')
  await expect(tableRow(page, SUBNET)).toHaveText(/24\s*1\s*3600 s\s*printer.example.com/)
  await expect(textField(form, 'Domain')).toHaveValue('example.com')
  await expect(form.getByLabel('Authoritative', { exact: true })).toBeChecked()
  await page.goto('/service/dhcp-server/networks')
  await expect(tableRow(page, 'E2E-LAB')).toHaveCount(0)

  await page.getByRole('button', { name: `Pause ${NAME}` }).click()
  await commitPendingChanges(page)
  await page.goto('/service/dhcp-server/leases')
  await expect(page.getByText('The DHCP server is not running.')).toBeVisible()
  await page.goto('/service')
  await expect(tableRow(page, NAME)).toHaveText(/Paused\s*1 network/)

  // Not committed: that would be the same as what resetConfig does.
  await page.goto('/service/dhcp-server/networks')
  await removeService(page, NAME)
  await expect(serviceSwitch(page, NAME)).toHaveText(/Off\s*To be deleted\s*Restore$/)
})
