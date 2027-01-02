import { expect, test } from './fixtures'
import {
  addEntry,
  addToList,
  choiceField,
  clickAndConfirm,
  commitPendingChanges,
  configValue,
  login,
  openDrawer,
  queueDrawer,
  resetConfig,
  setConfig,
  tableRow,
  textField,
  vyosHas,
} from './helpers'

// Leave nothing behind on the shared VM (see resetConfig). In this order: a
// VRF can only go without its interfaces. eth1 and eth2 keep their nodes,
// because 2025.11 doesn't put a port without one into a bond.
test.afterEach(async () => {
  await resetConfig([
    ['interfaces', 'bridge', 'br8'],
    ['interfaces', 'bonding', 'bond8'],
    ['interfaces', 'ethernet', 'eth1', 'vif', '80'],
    ...['offload', 'ring-buffer', 'interrupt-coalescing', 'mirror', 'redirect', 'ip', 'evpn', 'disable-link-detect'].map((node) => [
      'interfaces',
      'ethernet',
      'eth1',
      node,
    ]),
  ])
  await resetConfig([['interfaces', 'virtual-ethernet', 'veth81'], ['interfaces', 'virtual-ethernet', 'veth82']])
  await resetConfig([['vrf', 'name', 'E2EPORT']])
})

/**
 * A VLAN-aware bridge with a port to a device, which is a VRF of the same router
 * behind a pair of virtual cables. A traced route shows whether the VLAN passes.
 *
 * Safety: the REST API is reached over eth0, which stays as it is.
 */
test('carries the VLANs of bridge ports through real VyOS commits', async ({ page }) => {
  await setConfig([
    ['vrf', 'name', 'E2EPORT', 'table', '1008'],
    ['interfaces', 'virtual-ethernet', 'veth81', 'peer-name', 'veth82'],
    ['interfaces', 'virtual-ethernet', 'veth82', 'peer-name', 'veth81'],
    ['interfaces', 'virtual-ethernet', 'veth82', 'vrf', 'E2EPORT'],
    ['interfaces', 'virtual-ethernet', 'veth82', 'address', '198.51.108.2/24'],
  ])
  const card = page.getByRole('group', { name: 'bridge br8', exact: true })
  const hasNoLearning = await vyosHas('interfaces', 'bridge', 'br8', 'member', 'interface', 'eth1', 'disable-learning')

  /** Whether the bridge reaches the device from its own address. */
  async function expectAnswer(answers: boolean) {
    await page.goto('/diagnostics/traceroute')
    await textField(page, 'Target').fill('198.51.108.2')
    await page.getByRole('button', { name: 'Trace route' }).click()
    if (answers) await expect(tableRow(page, '198.51.108.2')).toContainText(/^1.*[\d.]+ ms$/, { timeout: 40_000 })
    else await expect(page.getByText(/^No answer from the target/)).toBeVisible({ timeout: 40_000 })
  }

  await login(page)
  await page.goto('/interfaces/bridge')
  let drawer = await openDrawer(page, 'Add bridge')
  await textField(drawer, 'Name').fill('br8')
  await addToList(drawer, 'Addresses', '198.51.108.1/24')
  let member = await addEntry(drawer, 'member')
  await choiceField(member, 'Interface').fill('veth81')
  await drawer.getByRole('checkbox', { name: 'VLAN-aware' }).check()
  await expect(textField(member, 'Untagged VLAN')).toHaveValue('1')
  await addToList(member, 'Tagged VLANs', '80', '90-95')
  await member.getByRole('checkbox', { name: 'Isolated' }).check()

  member = await addEntry(drawer, 'member')
  await choiceField(member, 'Interface').fill('eth1')
  await textField(member, 'Untagged VLAN').fill('80')
  if (hasNoLearning) await member.getByRole('checkbox', { name: "Don't learn addresses" }).check()
  else await expect(member.getByRole('checkbox', { name: "Don't learn addresses" })).toHaveCount(0)
  await drawer.getByRole('checkbox', { name: 'Spanning tree (STP)' }).check()
  await textField(member, 'STP priority').fill('10')
  await choiceField(member, 'STP guard').selectOption('BPDU')
  await drawer.getByRole('button', { name: 'Spanning tree options' }).click()
  await textField(drawer, 'Priority of the bridge').fill('4096')
  await textField(drawer, 'Hello interval (seconds)').fill('1')
  await textField(drawer, 'Forwarding delay (seconds)').fill('2')
  await textField(drawer, 'Maximum age (seconds)').fill('6')
  await drawer.getByRole('button', { name: 'Multicast (IGMP and MLD)' }).click()
  await drawer.getByRole('checkbox', { name: /snooping/ }).check()
  await drawer.getByRole('checkbox', { name: /querier/ }).check()
  await drawer.getByRole('button', { name: 'Other bridge options' }).click()
  await textField(drawer, 'Forget devices after (seconds)').fill('600')
  await queueDrawer(drawer)

  drawer = await openDrawer(page, 'Add VLAN to br8')
  await textField(drawer, 'VLAN ID').fill('80')
  await addToList(drawer, 'Addresses', '198.51.109.1/24')
  await drawer.getByRole('button', { name: 'VLAN priorities (QoS)' }).click()
  await textField(drawer, 'Incoming').fill('0:1 1:6')
  await textField(drawer, 'Outgoing').fill('1:6')
  await queueDrawer(drawer)
  await commitPendingChanges(page)
  // With STP, a new port waits before it forwards.
  await page.goto('/interfaces/bridge')
  await expect(card).toContainText(/veth81\s*Forwarding/, { timeout: 40_000 })
  await expectAnswer(true)

  await page.goto('/interfaces/bridge')
  await expect(card).toContainText('198.51.108.1/24 · STP · VLAN-aware')
  await expect(tableRow(card, /^veth81/)).toContainText(/Trunk\s*1\s*80, 90-95\s*isolated/)
  await expect(tableRow(card, /^eth1/)).toContainText(/Access port\s*80\s*priority 10, BPDU guard/)
  await expect(card).not.toContainText('No member carries')
  drawer = await openDrawer(page, 'Edit bridge br8')
  member = drawer.getByRole('group', { name: /^member/ }).filter({ hasText: '90-95' })
  await textField(member, 'Untagged VLAN').fill('90')
  await expect(drawer.getByRole('alert')).toContainText('The addresses of the bridge itself are in VLAN 1.')
  await member.getByRole('checkbox', { name: 'Isolated' }).uncheck()
  await member.getByRole('button', { name: 'Remove 90-95' }).click()
  await textField(drawer, 'Forwarding delay (seconds)').fill('')
  await queueDrawer(drawer)
  await commitPendingChanges(page)
  await expectAnswer(false)

  // Without VLANs, everything passes again.
  await page.goto('/interfaces/bridge')
  await clickAndConfirm(page, 'Delete VLAN 80 of br8')
  drawer = await openDrawer(page, 'Edit bridge br8')
  await drawer.getByRole('checkbox', { name: 'VLAN-aware' }).uncheck()
  await drawer.getByRole('checkbox', { name: 'Spanning tree (STP)' }).uncheck()
  await queueDrawer(drawer)
  await commitPendingChanges(page)
  await expectAnswer(true)
  await page.goto('/interfaces/bridge')
  await expect(card).toContainText(/members eth1 \(.*\), veth81/)
  await clickAndConfirm(page, 'Delete bridge br8')
  await commitPendingChanges(page)
  await expect(page.getByText('No bridges yet.')).toBeVisible()
})

/** eth1 has a virtual card, which can't do much. */
test('changes the options of a port and a bond through real VyOS commits', async ({ page }) => {
  const port = page.getByRole('group', { name: 'Ethernet port eth1', exact: true })
  const hasInterrupts = await vyosHas('interfaces', 'ethernet', 'eth1', 'interrupt-coalescing')

  await login(page)
  await page.goto('/interfaces/ethernet')
  let drawer = await openDrawer(page, 'Edit Ethernet port eth1')
  await drawer.getByRole('button', { name: 'Speed and flow control' }).click()
  await expect(drawer.getByRole('button', { name: /VyOS can't fix the speed of this card \(virtio_net\)/ })).toBeVisible()
  await expect(choiceField(drawer, 'Speed').getByRole('option')).toHaveText([/^Automatic/])
  await drawer.getByRole('button', { name: 'Offloading' }).click()
  await drawer.getByRole('checkbox', { name: /\(LRO\)/ }).check()
  await expect(drawer.getByText(/This card can't change .*LRO/)).toBeVisible()
  await drawer.getByRole('checkbox', { name: /\(LRO\)/ }).uncheck()
  await drawer.getByRole('checkbox', { name: /\(GRO\)/ }).check()
  await drawer.getByRole('checkbox', { name: /\(RPS\)/ }).check()
  await drawer.getByRole('button', { name: 'Ring buffers' }).click()
  await textField(drawer, 'Incoming packets').fill('257')
  await expect(drawer.getByText('Enter a number from 80 to 256.')).toBeVisible()
  await textField(drawer, 'Incoming packets').fill('128')
  if (hasInterrupts) {
    await drawer.getByRole('button', { name: 'Interrupts (coalescing)' }).click()
    await textField(drawer, 'Incoming: packets').fill('1')
  } else await expect(drawer.getByText('Interrupts (coalescing)')).toHaveCount(0)
  await drawer.getByRole('button', { name: 'EVPN multihoming' }).click()
  await drawer.getByRole('checkbox', { name: /uplink/ }).check()
  await drawer.getByRole('button', { name: 'IPv4 options' }).click()
  await choiceField(drawer, 'Check the IPv4 sender').selectOption('strict')
  await drawer.getByRole('checkbox', { name: 'Answer ARP for other networks' }).check()
  await drawer.getByRole('checkbox', { name: "Don't route IPv4" }).check()
  await drawer.getByRole('checkbox', { name: 'Ignore changes of the link' }).check()
  await drawer.getByRole('button', { name: 'Copy or redirect traffic' }).click()
  await choiceField(drawer, 'Copy incoming traffic to').fill('eth0')
  await queueDrawer(drawer)

  drawer = await openDrawer(page, 'Add VLAN to eth1')
  await textField(drawer, 'VLAN ID').fill('80')
  await drawer.getByRole('button', { name: 'IPv6 options' }).click()
  await choiceField(drawer, 'Check the IPv6 sender').selectOption('loose')
  await textField(drawer, 'Duplicate checks').fill('2')
  await drawer.getByRole('button', { name: 'VLAN priorities (QoS)' }).click()
  await textField(drawer, 'Outgoing').fill('0:1 1:6')
  await queueDrawer(drawer)

  await page.getByRole('link', { name: 'Bonding' }).click()
  drawer = await openDrawer(page, 'Add bond')
  await textField(drawer, 'Name').fill('bond8')
  await choiceField(drawer, 'Mode').selectOption('active-backup')
  await addToList(drawer, 'Members', 'eth2')
  await drawer.getByRole('button', { name: 'Check of the members' }).click()
  await textField(drawer, 'Ask with ARP every (ms)').fill('500')
  await addToList(drawer, 'Addresses to ask', '10.0.2.2')
  await expect(drawer.getByRole('alert')).toContainText('Set the check of the link to 0.')
  await textField(drawer, 'Check the link every (ms)').fill('0')
  await drawer.getByRole('button', { name: 'EVPN multihoming' }).click()
  await textField(drawer, 'Segment ID').fill('8')
  await textField(drawer, 'Segment system MAC').fill('02:00:00:00:08:08')
  await textField(drawer, 'Preference').fill('200')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/interfaces/ethernet')
  await expect(port).toContainText('IPv4 not routed · copied to eth0')
  expect(await configValue('interfaces', 'ethernet', 'eth1', 'ring-buffer', 'rx')).toBe('128')
  drawer = await openDrawer(page, 'Edit Ethernet port eth1')
  await expect(drawer.getByRole('checkbox', { name: /\(GRO\)/ })).toBeChecked()
  await textField(drawer, 'Incoming packets').fill('')
  await drawer.getByRole('checkbox', { name: /\(GRO\)/ }).uncheck()
  await drawer.getByRole('checkbox', { name: /\(RPS\)/ }).uncheck()
  if (hasInterrupts) await textField(drawer, 'Incoming: packets').fill('')
  await choiceField(drawer, 'Copy incoming traffic to').fill('')
  await choiceField(drawer, 'Redirect incoming traffic to').fill('eth2')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Edit VLAN 80 of eth1')
  await textField(drawer, 'Outgoing').fill('')
  await queueDrawer(drawer)
  await page.getByRole('link', { name: 'Bonding' }).click()
  drawer = await openDrawer(page, 'Edit bond bond8')
  await choiceField(drawer, 'Mode').selectOption('')
  await expect(drawer.getByText(/Not possible with 802.3ad/)).toBeVisible()
  await textField(drawer, 'Ask with ARP every (ms)').fill('')
  await drawer.getByRole('button', { name: 'Remove 10.0.2.2' }).click()
  await textField(drawer, 'Check the link every (ms)').fill('')
  await drawer.getByRole('button', { name: 'Other LACP options' }).click()
  await textField(drawer, 'System MAC').fill('02:00:00:00:08:01')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/interfaces/ethernet')
  await expect(port).toContainText('redirected to eth2')
  await expect(port).not.toContainText('copied to')
  for (const node of ['offload', 'ring-buffer', 'interrupt-coalescing']) {
    expect(await configValue('interfaces', 'ethernet', 'eth1', node)).toBeUndefined()
  }
  expect(await configValue('interfaces', 'bonding', 'bond8', 'system-mac')).toBe('02:00:00:00:08:01')
})
