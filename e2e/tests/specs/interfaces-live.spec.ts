import { expect, test } from './fixtures'
import {
  addEntry,
  addToList,
  choiceField,
  commitPendingChanges,
  login,
  openDrawer,
  queueDrawer,
  resetConfig,
  tableRow,
  textField,
} from './helpers'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() =>
  resetConfig([
    ['interfaces', 'bridge', 'br8'],
    ['interfaces', 'bonding', 'bond8'],
    ['interfaces', 'ethernet', 'eth1', 'vif', '21'],
    ['interfaces', 'ethernet', 'eth1', 'vif', '22'],
  ]),
)

/**
 * The live state of a bond and a bridge without another device, and of a DHCP
 * client that gets no answer and one that does.
 *
 * Safety: the REST API is reached over eth0. Its state is only read, and its
 * drawer is closed without a change.
 */
test('shows the state of bonds, bridges, links and leases on a real router', async ({ page }) => {
  const card = (name: string) => page.getByRole('group', { name, exact: true })

  await login(page)
  await page.goto('/interfaces/ethernet')
  let drawer = await openDrawer(page, 'Add VLAN to eth1')
  await textField(drawer, 'VLAN ID').fill('21')
  await addToList(drawer, 'Addresses', 'dhcp')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add VLAN to eth1')
  await textField(drawer, 'VLAN ID').fill('22')
  await queueDrawer(drawer)

  await page.getByRole('link', { name: 'Bonding' }).click()
  drawer = await openDrawer(page, 'Add bond')
  await textField(drawer, 'Name').fill('bond8')
  await addToList(drawer, 'Members', 'eth2')
  await choiceField(drawer, 'Mode').selectOption('802.3ad')
  await queueDrawer(drawer)

  await page.getByRole('link', { name: 'Bridge' }).click()
  drawer = await openDrawer(page, 'Add bridge')
  await textField(drawer, 'Name').fill('br8')
  await choiceField(await addEntry(drawer, 'member'), 'Interface').fill('eth1.22')
  await drawer.getByRole('checkbox', { name: 'Spanning tree (STP)' }).check()
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  /** For states that take a while: faster than waiting for the refresh. */
  const reloadUntil = (name: string, text: RegExp) =>
    expect(async () => {
      await page.reload()
      await expect(card(name)).toContainText(text, { timeout: 8_000 })
    }).toPass({ timeout: 90_000 })

  // Nothing on eth2 speaks LACP, which the router finds out within seconds.
  await page.goto('/interfaces/bonding')
  await reloadUntil('bond bond8', /No partner.*eth2\s*No partner/)

  await page.goto('/interfaces/bridge')
  await expect(card('bridge br8')).toContainText('This router is the root bridge.')
  // Spanning tree waits for up to 30 seconds before it forwards.
  await reloadUntil('bridge br8', /eth1\.22\s*Forwarding/)

  await page.getByRole('link', { name: 'Ethernet', exact: true }).click()
  drawer = await openDrawer(page, 'Edit VLAN 21 of eth1')
  await expect(drawer).toContainText('No DHCP server has answered yet.')
  await drawer.getByRole('button', { name: 'Cancel' }).click()

  drawer = await openDrawer(page, 'Edit Ethernet port eth0')
  const state = drawer.getByRole('region', { name: 'Live state' })
  await expect(state).toContainText(/\d+ × up, \d+ × down\s*Last: \d{4}-\d\d-\d\d \d\d:\d\d:\d\d, router time/)
  await expect(state).toContainText(/Address\s*10\.0\.2\.15\s*Router\s*10\.0\.2\.2/)
  await expect(state).toContainText(/Lease until\s*\w{3} \w{3} \d\d .* \d{4}\s*Valid for another \d+ h/)
  await drawer.getByRole('button', { name: 'Cancel' }).click()

  await page.getByRole('link', { name: 'Live State' }).click()
  await expect(
    tableRow(page, /^eth0/).getByRole('button', { name: /^Assigned for a limited time, valid for another \d+ h\.$/ }),
  ).toBeVisible()

  await page.getByRole('link', { name: 'Neighbors', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Devices behind bridge ports' })).toContainText('No devices found.')
  await expect(page.getByRole('alert')).toHaveCount(0)
})
