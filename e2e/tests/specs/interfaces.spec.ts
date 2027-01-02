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
    ['interfaces', 'bridge', 'br7'],
    ['interfaces', 'bonding', 'bond7'],
    ['interfaces', 'ethernet', 'eth1', 'vif', '20'],
    ['interfaces', 'ethernet', 'eth0', 'description'],
    ['vrf', 'name', 'E2EIF'],
  ]),
)

/**
 * Creates VLANs, a bond and a bridge in one commit, then changes and deletes
 * in a second one.
 *
 * Safety: the REST API is reached over eth0, so only its description
 * changes. The bond gets eth2 and the bridge a VLAN of eth1, which has no
 * address, because a member can't have any.
 */
test('creates, changes and deletes interfaces through real VyOS commits', async ({ page }) => {
  const card = (name: string) => page.getByRole('group', { name, exact: true })

  await login(page)
  await page.goto('/interfaces/vrfs')
  let drawer = await openDrawer(page, 'Add VRF')
  await textField(drawer, 'Name').fill('E2EIF')
  await textField(drawer, 'Routing table ID').fill('1007')
  await queueDrawer(drawer)

  await page.getByRole('link', { name: 'Ethernet', exact: true }).click()
  drawer = await openDrawer(page, 'Edit Ethernet port eth0')
  await textField(drawer, 'Description').fill('e2e management')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add VLAN to eth1')
  await textField(drawer, 'VLAN ID').fill('20')
  await textField(drawer, 'MTU').fill('1400')
  await queueDrawer(drawer)

  await page.getByRole('link', { name: 'Bonding' }).click()
  drawer = await openDrawer(page, 'Add bond')
  await textField(drawer, 'Name').fill('bond7')
  await addToList(drawer, 'Members', 'eth2')
  await choiceField(drawer, 'Mode').selectOption('active-backup')
  await choiceField(drawer, 'Primary member').selectOption('eth2')
  await addToList(drawer, 'Addresses', '198.51.100.1/24', '2001:db8:7::1/64')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add VLAN to bond7')
  await textField(drawer, 'VLAN ID').fill('30')
  await addToList(drawer, 'Addresses', '198.51.101.1/24')
  await choiceField(drawer, 'VRF').fill('E2EIF')
  await queueDrawer(drawer)

  await page.getByRole('link', { name: 'Bridge' }).click()
  drawer = await openDrawer(page, 'Add bridge')
  await textField(drawer, 'Name').fill('br7')
  const member = await addEntry(drawer, 'member')
  await choiceField(member, 'Interface').fill('eth1.20')
  await drawer.getByRole('checkbox', { name: 'Spanning tree (STP)' }).check()
  await textField(member, 'STP priority').fill('10')
  await drawer.getByRole('checkbox', { name: 'VLAN-aware' }).check()
  await addToList(member, 'Tagged VLANs', '40')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add VLAN to br7')
  await textField(drawer, 'VLAN ID').fill('40')
  await textField(drawer, 'Description').fill('on the bridge')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/interfaces/bridge')
  await expect(card('bridge br7')).toContainText('No addresses · STP · VLAN-aware')
  await expect(tableRow(card('bridge br7'), 'eth1.20')).toContainText(/Trunk\s*1\s*40\s*priority 10/)
  await expect(tableRow(card('bridge br7'), 'on the bridge')).toContainText('40')
  drawer = await openDrawer(page, 'Edit bridge br7')
  await textField(drawer.getByRole('group', { name: 'member 1' }), 'STP priority').fill('')
  await textField(drawer.getByRole('group', { name: 'member 1' }), 'STP cost').fill('50')
  await queueDrawer(drawer)
  await page.getByRole('button', { name: 'Delete VLAN 40 of br7' }).click()

  await page.getByRole('link', { name: 'Bonding' }).click()
  await expect(card('bond bond7')).toContainText(
    '198.51.100.1/24, 2001:db8:7::1/64 · members eth2 · active-backup · primary eth2',
  )
  await expect(card('bond bond7')).toContainText(/Working.*eth2\s*Active/)
  await expect(tableRow(card('bond bond7'), '198.51.101.1/24')).toContainText('E2EIF')
  await page.getByRole('button', { name: 'Delete bond bond7' }).click()

  await page.getByRole('link', { name: 'Ethernet', exact: true }).click()
  await expect(card('Ethernet port eth0')).toContainText('e2e management')
  await expect(tableRow(card('Ethernet port eth1'), '1400')).toContainText('20')
  await expect(card('Ethernet port eth2')).toBeVisible()
  drawer = await openDrawer(page, 'Edit VLAN 20 of eth1')
  await textField(drawer, 'MTU').fill('')
  await drawer.getByRole('checkbox', { name: 'Disabled' }).check()
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/interfaces/ethernet')
  await expect(tableRow(card('Ethernet port eth1'), 'Disabled')).toContainText('20')
  await expect(tableRow(card('Ethernet port eth1'), '1400')).toHaveCount(0)
  await page.goto('/interfaces/bridge')
  await expect(tableRow(card('bridge br7'), 'eth1.20')).toContainText('cost 50')
  await expect(tableRow(card('bridge br7'), 'on the bridge')).toHaveCount(0)
  await page.goto('/interfaces/bonding')
  await expect(page.getByText('No bonds yet.')).toBeVisible()

  const answer = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/interfaces')
  await page.goto('/interfaces/live')
  const { interfaces } = await (await answer).json()
  expect(interfaces.find(({ name }: { name: string }) => name === 'eth0')).toMatchObject({
    rxErrors: expect.any(Number),
    txErrors: expect.any(Number),
    rxDropped: expect.any(Number),
    txDropped: expect.any(Number),
  })
  await expect(tableRow(page, /^eth0/)).toContainText('Up')
  await expect(tableRow(page, 'br7')).toBeVisible()
  await expect(tableRow(page, 'bond7')).toHaveCount(0)

  await page.getByRole('link', { name: 'Neighbors' }).click()
  await expect(tableRow(page, /^10\.0\.2\.2\s*eth0/)).toContainText(/([0-9a-f]{2}:){5}[0-9a-f]{2}\s*Private address\s*(Reachable|Idle|Checking)/)
  await expect(page.getByRole('alert')).toHaveCount(0)
})
