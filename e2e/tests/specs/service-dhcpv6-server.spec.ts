import { expect, test } from '@playwright/test'
import {
  addEntry,
  addToList,
  choiceField,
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

const NAME = 'DHCPv6 server'
const SUBNET = '2001:db8:66::/64'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() =>
  resetConfig([
    ['service', 'dhcpv6-server'],
    ['interfaces', 'ethernet', 'eth1', 'address', '2001:db8:66::1/64'],
  ]),
)

/**
 * Switches the DHCPv6 server on with a network and its subnet, then changes
 * them on the page of the network, with one commit for each step.
 *
 * VyOS needs an interface with an address in one of the subnets, so eth1 gets
 * one in the first commit.
 */
test('switches the DHCPv6 server on and changes a subnet through real VyOS commits', async ({ page }) => {
  await login(page)
  await page.goto('/interfaces/ethernet')
  let drawer = await openDrawer(page, 'Edit Ethernet port eth1')
  await addToList(drawer, 'Addresses', '2001:db8:66::1/64')
  await queueDrawer(drawer)

  await page.goto('/service/dhcpv6-server')
  await page.getByRole('button', { name: `Switch on ${NAME}` }).click()
  drawer = page.getByRole('dialog')
  await textField(drawer, 'Name').fill('E2E')
  await textField(drawer, 'Subnet').fill(SUBNET)
  await expect(textField(drawer, 'ID')).toHaveValue('1')
  await textField(drawer, 'First address').fill('2001:db8:66::100')
  await textField(drawer, 'Last address').fill('2001:db8:66::1ff')
  const reservation = await addEntry(drawer, 'reservation')
  await textField(reservation, 'Host name').fill('printer')
  await textField(reservation, 'MAC address').fill('02:00:00:00:00:01')
  await addToList(reservation, 'Addresses', '2001:db8:66::10')
  await reservation.getByRole('button', { name: 'Settings for this device' }).click()
  await addToList(reservation, 'Name servers', '2001:db8:66::2')
  await drawer.getByRole('button', { name: 'IP phones' }).last().click()
  await addToList(drawer, 'TFTP servers for Cisco phones', '2001:db8:66::69')
  const prefix = await addEntry(drawer, 'prefix')
  await textField(prefix, 'Prefix').fill('2001:db8:6600::')
  await textField(prefix, 'Length').fill('48')
  await textField(prefix, 'Length for each router').fill('56')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/service/dhcpv6-server')
  await expect(serviceSwitch(page, NAME)).toHaveText(/On\s*PauseRemove/)
  await expect(tableRow(page, SUBNET)).toHaveText(/0 of 256 leased \(0%\)/)
  await page.getByRole('link', { name: 'Leases' }).click()
  await expect(page.getByText('No leases yet.')).toBeVisible()
  await page.getByRole('link', { name: 'Networks' }).click()
  await page.getByRole('link', { name: 'E2E' }).click()
  await expect(tableRow(page, SUBNET)).toHaveText(
    /64\s*1\s*2001:db8:66::100 - 2001:db8:66::1ff\s*printer\s*2001:db8:6600::\/48/,
  )

  // Removing the last prefix or phone server must not leave a node that VyOS rejects.
  drawer = await openDrawer(page, `Edit subnet ${SUBNET}`)
  await drawer.getByRole('button', { name: 'Remove prefix 1' }).click()
  await drawer.getByRole('button', { name: 'Remove 2001:db8:66::69' }).click()
  await textField(drawer, 'MAC address').fill('')
  await textField(drawer, 'DUID').fill('00:01:00:01:12:34')
  const range = await addEntry(drawer, 'range')
  await expect(textField(range, 'Range name')).toHaveValue('2')
  await textField(range, 'Or a prefix').fill('2001:db8:66::1000/116')
  await queueDrawer(drawer)
  const form = settingsForm(page, 'DHCPv6 network E2E')
  await textField(form, 'Description').fill('E2E network')
  await form.getByRole('button', { name: 'Settings for the devices' }).click()
  await choiceField(form, 'Name servers').fill('2001:db8:66::1')
  await form.getByRole('button', { name: 'Login page and access points' }).click()
  await textField(form, 'Captive portal').fill('https://portal.example.com/api')
  await queueSettings(form)
  await commitPendingChanges(page)

  await page.goto('/service/dhcpv6-server/networks/E2E')
  await expect(tableRow(page, SUBNET)).toHaveText(/1ff, 2001:db8:66::1000\/116\s*printer\s*$/)
  await expect(textField(form, 'Description')).toHaveValue('E2E network')
  await expect(form.getByRole('button', { name: 'Remove 2001:db8:66::1' })).toBeVisible()

  // Not committed: that would be the same as what resetConfig does.
  await page.goto('/service/dhcpv6-server')
  await removeService(page, NAME)
  await expect(serviceSwitch(page, NAME)).toHaveText(/Off\s*To be deleted\s*Restore$/)
})
