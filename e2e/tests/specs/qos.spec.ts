import { expect, test } from './fixtures'
import {
  addEntry,
  addToList,
  choiceField,
  commitPendingChanges,
  configTree,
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
test.afterEach(() => resetConfig([['qos']]))

/**
 * Gives eth1 a policy of each of the types without classes in turn,
 * and looks at the live status of CAKE.
 */
test('delays, queues and drops packets with the simple types of policies', async ({ page }) => {
  await login(page)
  await page.goto('/qos/policies')
  const add = async (type: string, name: string) => {
    const drawer = await openDrawer(page, 'Add policy')
    await choiceField(drawer, 'Type').selectOption(type)
    await textField(drawer, 'Name').fill(name)
    return drawer
  }
  let drawer = await add('network-emulator', 'E2E-BAD')
  await textField(drawer, 'Bandwidth').fill('5mbit')
  await textField(drawer, 'Delay (ms)').fill('20')
  await textField(drawer, 'Lost packets (%)').fill('1')
  await textField(drawer, 'Packets sent twice (%)').fill('1')
  await textField(drawer, 'Damaged packets (%)').fill('1')
  await textField(drawer, 'Out of order (%)').fill('5')
  await queueDrawer(drawer)
  drawer = await add('random-detect', 'E2E-RED')
  await textField(drawer, 'Bandwidth').fill('100mbit')
  const precedence = await addEntry(drawer, 'precedence')
  await textField(precedence, 'Drop from (packets)').fill('10')
  await textField(precedence, 'Drop most at (packets)').fill('40')
  await textField(precedence, 'Queue length (packets)').fill('80')
  await queueDrawer(drawer)
  drawer = await add('fair-queue', 'E2E-SFQ')
  await textField(drawer, 'Mix again after (seconds)').fill('10')
  await textField(drawer, 'Queue length (packets)').fill('100')
  await queueDrawer(drawer)
  drawer = await add('drop-tail', 'E2E-FIFO')
  await textField(drawer, 'Queue length (packets)').fill('50')
  await queueDrawer(drawer)
  await queueDrawer(await add('cake', 'E2E-CAKE'))

  await page.goto('/qos/interfaces')
  drawer = await openDrawer(page, 'Add QoS interface')
  await choiceField(drawer, 'Interface').fill('eth1')
  await choiceField(drawer, 'Outgoing traffic').selectOption('E2E-RED')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  for (const [name, status] of [['E2E-BAD'], ['E2E-SFQ'], ['E2E-FIFO'], ['E2E-CAKE', 'Best Effort']]) {
    await page.goto('/qos/interfaces')
    drawer = await openDrawer(page, 'Edit QoS interface eth1')
    await choiceField(drawer, 'Outgoing traffic').selectOption(name)
    await queueDrawer(drawer)
    await commitPendingChanges(page)
    if (status) {
      await page.goto('/qos/policies')
      await expect(tableRow(page, status)).toHaveText(/eth1\s*Best Effort\s*cake/)
    }
  }

  await page.goto('/qos/policies')
  drawer = await openDrawer(page, 'Edit QoS policy E2E-RED')
  await expect(textField(drawer, 'Drop most at (packets)')).toHaveValue('40')
  await drawer.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Delete QoS policy E2E-BAD' }).click()
  await commitPendingChanges(page)
  await expect(tableRow(page, 'E2E-BAD')).toHaveCount(0)
})

/** VyOS had the fairness of CAKE as a node with an option for each choice, and has
 * it as a value now. The form is the same for both. */
test('changes the fairness of CAKE as this version of VyOS has it', async ({ page }) => {
  const HOME = ['qos', 'policy', 'cake', 'E2E-FAIR']
  const isValue = await vyosHas(...HOME, 'flow-isolation-nat')
  await login(page)
  await page.goto('/qos/policies')
  let drawer = await openDrawer(page, 'Add policy')
  await choiceField(drawer, 'Type').selectOption('cake')
  await textField(drawer, 'Name').fill('E2E-FAIR')
  await textField(drawer, 'Bandwidth').fill('50mbit')
  await choiceField(drawer, 'Fairness between').selectOption('dual-src-host')
  await drawer.getByRole('checkbox', { name: 'Look behind NAT' }).check()
  await queueDrawer(drawer)
  await page.goto('/qos/interfaces')
  drawer = await openDrawer(page, 'Add QoS interface')
  await choiceField(drawer, 'Interface').fill('eth1')
  await choiceField(drawer, 'Outgoing traffic').selectOption('E2E-FAIR')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  const change = async (from: string, to: string, nat: boolean) => {
    await page.goto('/qos/policies')
    drawer = await openDrawer(page, 'Edit QoS policy E2E-FAIR')
    await expect(choiceField(drawer, 'Fairness between')).toHaveValue(from)
    const checkbox = drawer.getByRole('checkbox', { name: 'Look behind NAT' })
    await expect(checkbox).toBeChecked()
    await choiceField(drawer, 'Fairness between').selectOption(to)
    await checkbox.setChecked(nat)
    await queueDrawer(drawer)
    await commitPendingChanges(page)
  }
  await change('dual-src-host', 'flow', true)
  expect(await configTree(...HOME)).toEqual({
    bandwidth: '50mbit',
    ...(isValue ? { 'flow-isolation': 'flow', 'flow-isolation-nat': {} } : { 'flow-isolation': { flow: {}, nat: {} } }),
  })
  await change('flow', '', false)
  expect(await configTree(...HOME)).toEqual({ bandwidth: '50mbit' })
})

/**
 * Sets up policies with classes, matches and a match group, and assigns them
 * to an interface, all in one commit. Then changes them with a second one.
 *
 * VyOS checks and applies the policies only while an interface uses one. That
 * is always eth1, which nothing is connected to: a policy on eth0 could cut
 * the tests off from the VM.
 */
test('shapes and limits the traffic of an interface through real VyOS commits', async ({ page }) => {
  const hasAckFilter = await vyosHas('qos', 'policy', 'cake', 'E2E-CAKE', 'ack-filter')
  await login(page)

  await page.goto('/qos/match-groups')
  let drawer = await openDrawer(page, 'Add match group')
  await textField(drawer, 'Name').fill('E2E-VOICE')
  let match = await addEntry(drawer, 'match')
  await textField(match, 'Name').fill('ef')
  await match.getByRole('button', { name: 'IPv4' }).click()
  await choiceField(match, 'DSCP').fill('EF')
  await queueDrawer(drawer)

  await page.getByRole('link', { name: 'Policies' }).click()
  drawer = await openDrawer(page, 'Add policy')
  await textField(drawer, 'Name').fill('E2E-OUT')
  await textField(drawer, 'Bandwidth').first().fill('100mbit')
  await textField(drawer, 'Bandwidth').last().fill('50%')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add policy')
  await choiceField(drawer, 'Type').selectOption('limiter')
  await textField(drawer, 'Name').fill('E2E-IN')
  await textField(drawer, 'Bandwidth').fill('80mbit')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add policy')
  await choiceField(drawer, 'Type').selectOption('cake')
  await textField(drawer, 'Name').fill('E2E-CAKE')
  if (hasAckFilter) await drawer.getByRole('checkbox', { name: 'Drop needless ACKs' }).check()
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add policy')
  await choiceField(drawer, 'Type').selectOption('shaper-hfsc')
  await textField(drawer, 'Name').fill('E2E-HFSC')
  await textField(drawer.getByRole('group', { name: 'Share' }), 'Rate').fill('10mbit')
  await queueDrawer(drawer)

  // The classes are on the page of the policy, also before the commit.
  await page.getByRole('link', { name: 'E2E-OUT' }).click()
  drawer = await openDrawer(page, 'Add class')
  await textField(drawer, 'Bandwidth').fill('10mbit')
  await choiceField(drawer, 'Set DSCP').fill('EF')
  await addToList(drawer, 'Match groups', 'E2E-VOICE')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add class')
  await expect(textField(drawer, 'Class number')).toHaveValue('20')
  await textField(drawer, 'Bandwidth').fill('20%')
  await textField(drawer, 'Up to').fill('60mbit')
  await choiceField(drawer, 'Queue').selectOption('random-detect')
  await textField(drawer, 'Drop most at (packets)').fill('40')
  match = await addEntry(drawer, 'match')
  await textField(match, 'Name').fill('syn')
  await match.getByRole('button', { name: 'IPv6' }).click()
  await choiceField(match, 'Protocol').fill('tcp')
  await match.getByRole('checkbox', { name: 'Only TCP packets with SYN' }).check()
  match = await addEntry(drawer, 'match')
  // Before VyOS T9134, the first matches of all classes had to be for the same
  // protocol. They are ordered by name.
  await textField(match, 'Name').fill('zz-arp')
  await match.getByRole('button', { name: 'Ethernet' }).click()
  await choiceField(match, 'Ethernet protocol').fill('arp')
  await queueDrawer(drawer)

  await page.getByRole('link', { name: 'Interfaces' }).last().click()
  drawer = await openDrawer(page, 'Add QoS interface')
  await choiceField(drawer, 'Interface').fill('eth1')
  await choiceField(drawer, 'Outgoing traffic').selectOption('E2E-OUT')
  await choiceField(drawer, 'Incoming traffic').selectOption('E2E-IN')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/qos/interfaces')
  await expect(tableRow(page, 'eth1')).toHaveText(/eth1\s*E2E-IN\s*E2E-OUT/)
  await page.goto('/qos/policies')
  await expect(tableRow(page, /^eth1\s*10/)).toContainText('10.000 Mb')
  await expect(tableRow(page, /^eth1\s*20/)).toContainText('red')
  await expect(tableRow(page, 'E2E-OUT')).toHaveText(/E2E-OUT\s*Shaper\s*100mbit\s*2\s*eth1/)
  await expect(tableRow(page, 'E2E-HFSC')).toContainText('nothing')

  // Switches the ACK filter off again, and gives a used class other matches.
  drawer = await openDrawer(page, 'Edit QoS policy E2E-CAKE')
  if (hasAckFilter) await drawer.getByRole('checkbox', { name: 'Drop needless ACKs' }).uncheck()
  await textField(drawer, 'Bandwidth').fill('30mbit')
  await queueDrawer(drawer)
  await page.getByRole('button', { name: 'Delete QoS policy E2E-HFSC' }).click()
  await page.getByRole('link', { name: 'E2E-OUT' }).click()
  await expect(tableRow(page, 'E2E-VOICE')).toBeVisible()
  await expect(tableRow(page, 'random-detect')).toHaveText(/20\s*IPv6 tcp, SYN; Ethernet arp\s*random-detect\s*20%, up to 60mbit/)
  await page.getByRole('button', { name: 'Delete class 10' }).click()
  drawer = await openDrawer(page, 'Edit class 20')
  await expect(textField(drawer, 'Drop most at (packets)')).toHaveValue('40')
  match = drawer.getByRole('group', { name: 'match 1' })
  const ipv6 = match.getByRole('group', { name: 'IPv6' })
  await choiceField(ipv6, 'Protocol').fill('')
  await ipv6.getByRole('checkbox', { name: 'Only TCP packets with SYN' }).uncheck()
  await match.getByRole('button', { name: 'IPv4' }).click()
  await textField(match.getByRole('group', { name: 'IPv4' }), 'Destination port').fill('53')
  await queueDrawer(drawer)
  const settings = settingsForm(page, 'QoS policy E2E-OUT')
  await textField(settings, 'Description').fill('Uplink')
  await queueSettings(settings)

  await page.getByRole('link', { name: 'Match Groups' }).click()
  await page.getByRole('button', { name: 'Delete QoS match group E2E-VOICE' }).click()
  await page.getByRole('link', { name: 'Interfaces' }).last().click()
  drawer = await openDrawer(page, 'Edit QoS interface eth1')
  await choiceField(drawer, 'Incoming traffic').selectOption('')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/qos/interfaces')
  await expect(tableRow(page, 'eth1')).toHaveText(/eth1\s*none\s*E2E-OUT/)
  await page.goto('/qos/match-groups')
  await expect(page.getByText(/No match groups yet/)).toBeVisible()
  await page.goto('/qos/policies')
  await expect(tableRow(page, 'E2E-CAKE')).toContainText('30mbit')
  await expect(tableRow(page, 'E2E-HFSC')).toHaveCount(0)
  await expect(tableRow(page, 'Uplink')).toHaveText(/E2E-OUT\s*Shaper\s*100mbit\s*1\s*eth1\s*Uplink/)
  drawer = await openDrawer(page, 'Edit QoS policy E2E-CAKE')
  const ackFilter = drawer.getByRole('checkbox', { name: 'Drop needless ACKs' })
  if (hasAckFilter) await expect(ackFilter).not.toBeChecked()
  else await expect(ackFilter).toHaveCount(0)
  await drawer.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('link', { name: 'E2E-OUT' }).click()
  await expect(tableRow(page, 'random-detect')).toContainText('to :53; Ethernet arp')

  // VyOS would reject this, so the page has to say so.
  await page.getByRole('button', { name: 'Delete QoS policy E2E-OUT' }).click()
  await expect(page.getByRole('dialog')).toContainText('Still used by eth1.')
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('There is no policy E2E-OUT, but eth1 uses it.')).toBeVisible()
})
