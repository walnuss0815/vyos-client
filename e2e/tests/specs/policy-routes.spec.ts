import type { Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  addEntry,
  addToList,
  choiceField as choice,
  commitPendingChanges,
  configValue,
  login,
  openDrawer,
  queueDrawer as queue,
  queueSettings,
  resetConfig,
  settingsForm,
  tableRow,
  textField as text,
} from './helpers'

const NAME = 'E2ELAN'
const GROUP = 'E2E-DEVICES'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() =>
  resetConfig([
    ['policy', 'route', NAME],
    ['policy', 'route6', NAME],
    ['protocols', 'static', 'table', '100'],
    ['protocols', 'static', 'table', '110'],
    ['firewall', 'group', 'address-group', GROUP],
  ]),
)

const open = (scope: Locator, group: string) => scope.getByRole('button', { name: group, exact: true }).click()
const check = (scope: Locator, label: string) => scope.getByRole('checkbox', { name: label, exact: true }).check()
const group = (scope: Locator, name: string) => scope.getByRole('group', { name, exact: true })

async function addPolicy(page: Page, family: string): Promise<void> {
  await page.goto('/policy/routes')
  const form = await openDrawer(page, 'Add policy route')
  await text(form, 'Name').fill(NAME)
  await choice(form, 'Family').selectOption(family)
  await addToList(form, 'Interfaces', 'eth1')
  await queue(form)
}

/**
 * Sends a group of devices through another line: a policy, a rule and a default
 * route in one commit, together with rules that have all kinds of options. Then
 * removes the options, moves a rule and deletes everything.
 *
 * Safety: the policies are for eth1, which nothing is connected to.
 */
test('creates, changes, moves and deletes policy routes and tables through real VyOS commits', async ({ page }) => {
  test.slow()
  await login(page)
  await page.goto('/firewall/groups')
  let form = await openDrawer(page, 'Add group')
  await text(form, 'Name').fill(GROUP)
  await addToList(form, 'Members', '192.0.2.10')
  await queue(form)

  await addPolicy(page, 'IPv4')
  await page.getByRole('link', { name: NAME }).click()
  form = await openDrawer(page, 'Add rule')
  await text(form, 'Description').fill('E2E devices')
  await choice(form, 'Routing table').fill('100')
  await expect(form.getByText('also catches traffic to your other local networks')).toBeVisible()
  await open(form, 'Source')
  await choice(group(form, 'Source'), 'Address group').fill(GROUP)
  await open(form, 'Destination')
  await text(group(form, 'Destination'), 'Address').fill('!192.168.0.0/16')
  await expect(form.getByText('also catches traffic')).toHaveCount(0)
  await queue(form)

  await expect(tableRow(page, 'E2E devices')).toContainText('No routes')
  form = await openDrawer(page, 'Add route to table 100')
  await expect(text(form, 'Destination')).toHaveValue('0.0.0.0/0')
  await choice(await addEntry(form, 'interface'), 'Interface').fill('eth1')
  await choice(form, 'Drop').selectOption('blackhole')
  await text(form, 'Distance').last().fill('254')
  await queue(form)
  await expect(page.getByText('The traffic never takes the normal route')).toBeVisible()

  form = await openDrawer(page, 'Add rule')
  await text(form, 'Description').fill('E2E tcp')
  await choice(form, 'Protocol').fill('tcp')
  await open(form, 'Source')
  await text(group(form, 'Source'), 'Port').fill('80,8000-8010')
  await open(group(form, 'Source'), 'MAC address')
  await text(group(form, 'Source'), 'MAC address').fill('!00:11:22:33:44:55')
  await open(form, 'Connection state')
  await check(form, 'new')
  await check(form, 'established')
  await open(form, 'Limits and time')
  await text(form, 'At most').fill('5/minute')
  await text(form, 'Burst').fill('9')
  await text(form, 'Start time').fill('08:00')
  await text(form, 'End date').fill('2036-12-31')
  await check(form, 'Monday')
  await open(form, 'ICMP and TCP flags')
  await check(group(form, 'TCP flags that are set'), 'syn')
  await check(group(form, 'TCP flags that are not set'), 'ack')
  await text(form, 'TCP segment size (MSS)').fill('1-500')
  await open(form, 'Marks and packet properties')
  await text(form, 'Mark').fill('!5-10')
  await addToList(form, 'Connection marks', '5', '6')
  await addToList(form, 'DSCP', '10', '20-30')
  await addToList(form, 'Not DSCP', '40')
  await addToList(form, 'Packet length (bytes)', '64', '100-200')
  await addToList(form, 'Not packet length', '9')
  await text(form, 'TTL above').fill('5')
  await text(form, 'TTL below').fill('200')
  await choice(form, 'Packet type').selectOption('host')
  await choice(form, 'Fragments').selectOption('no later fragments')
  await open(form, 'IPsec')
  await choice(form, 'Came through IPsec').selectOption('no')
  await open(form, 'Change matching packets')
  await text(form, 'Set mark').fill('1')
  await text(form, 'Set connection mark').fill('2')
  await text(form, 'Set DSCP').fill('3')
  await text(form, 'Set TCP MSS').fill('1400')
  await check(form, 'Log matches')
  await queue(form)

  form = await openDrawer(page, 'Add rule')
  await text(form, 'Description').fill('E2E ping')
  await choice(form, 'Protocol').fill('icmp')
  await choice(form, 'Action').selectOption('drop')
  await open(form, 'ICMP and TCP flags')
  await choice(form, 'ICMP type').fill('echo-request')
  await queue(form)

  await addPolicy(page, 'IPv6')
  await page.goto(`/policy/routes/ipv6/${NAME}`)
  form = await openDrawer(page, 'Add rule')
  await text(form, 'Description').fill('E2E ping 6')
  await choice(form, 'Protocol').fill('icmpv6')
  await open(form, 'ICMP and TCP flags')
  await choice(form, 'ICMPv6 type').fill('echo-request')
  await open(form, 'Marks and packet properties')
  await text(form, 'Hop limit').fill('255')
  await choice(form, 'VRF').fill('default')
  await queue(form)

  await page.goto('/protocols/static')
  form = await openDrawer(page, 'Add table')
  await text(form, 'Number').fill('110')
  await text(form, 'Description').fill('E2E-line')
  await queue(form)
  form = await openDrawer(page, 'Add IPv6 route')
  await text(await addEntry(form, 'next hop'), 'Address').fill('2001:db8::1')
  await queue(form)
  await commitPendingChanges(page)

  // Everything as VyOS has it now.
  await page.goto('/protocols/static/110')
  await expect(choice(page, 'Routing table').locator('option:checked')).toHaveText('110 (E2E-line)')
  await expect(tableRow(page, '::/0')).toContainText('2001:db8::1')
  await page.goto('/policy/routes')
  await expect(tableRow(page, NAME).first()).toContainText('table 100')
  await page.goto(`/policy/routes/ipv6/${NAME}`)
  await expect(tableRow(page, 'E2E ping 6')).toContainText(/VRF default.*ICMP type echo-request, hop limit 255/)
  await page.goto(`/policy/routes/ipv4/${NAME}`)
  await expect(tableRow(page, 'E2E devices')).toContainText(`grp:${GROUP}`)
  await expect(tableRow(page, 'E2E devices')).toContainText('table 100')
  await expect(tableRow(page, '0.0.0.0/0')).toContainText('eth1, blackhole distance 254')
  await expect(tableRow(page, 'E2E tcp')).toContainText('sets mark 1, connection mark 2, DSCP 3, MSS 1400, logged')
  await expect(tableRow(page, 'E2E tcp')).toContainText(
    'state new or established, TCP flags syn !ack, MSS 1-500, at most 5/minute, burst 9, Mon from 08:00 until 2036-12-31, TTL above 5, TTL below 200, length 64 or 100-200, length not 9, DSCP 10 or 20-30, DSCP not 40, packet type host, no later fragments, mark !5-10, connection mark 5 or 6, came without IPsec',
  )
  await expect(tableRow(page, 'E2E ping')).toContainText('drop')
  await expect(page.getByText('other conditions')).toHaveCount(0)

  // Without its options, a rule must not keep empty nodes.
  form = await openDrawer(page, `Edit IPv4 policy route ${NAME} rule 20`)
  for (const label of ['new', 'established', 'Monday', 'Log matches']) {
    await form.getByRole('checkbox', { name: label, exact: true }).uncheck()
  }
  for (const label of ['At most', 'Burst', 'Start time', 'End date', 'TCP segment size (MSS)', 'Set TCP MSS']) {
    await text(form, label).fill('')
  }
  await group(form, 'TCP flags that are set').getByRole('checkbox', { name: 'syn' }).uncheck()
  await group(form, 'TCP flags that are not set').getByRole('checkbox', { name: 'ack' }).uncheck()
  for (const label of ['TTL above', 'TTL below', 'Set mark', 'Set connection mark', 'Set DSCP']) {
    await text(form, label).fill('')
  }
  await choice(form, 'Fragments').selectOption('')
  await choice(form, 'Routing table').fill('main')
  await queue(form)
  form = await openDrawer(page, `Edit IPv4 policy route ${NAME} rule 30`)
  await choice(form, 'ICMP type').fill('')
  await queue(form)
  const settings = settingsForm(page, `IPv4 policy route ${NAME}`)
  await text(settings, 'Description').fill('E2E changed')
  await check(settings, 'Log traffic that no rule matches')
  await queueSettings(settings)
  await commitPendingChanges(page)

  await page.goto(`/policy/routes/ipv4/${NAME}`)
  await expect(text(settings, 'Description')).toHaveValue('E2E changed')
  await expect(tableRow(page, 'E2E tcp')).toContainText('table main')
  await expect(tableRow(page, 'E2E tcp')).not.toContainText('state')
  expect(await configValue('policy', 'route', NAME, 'rule', '20', 'set', 'table')).toBe('main')

  // A move writes the whole rule again.
  await page.getByRole('button', { name: `Move up IPv4 policy route ${NAME} rule 20` }).click()
  await commitPendingChanges(page)
  await page.goto(`/policy/routes/ipv4/${NAME}`)
  await expect(tableRow(page, 'E2E tcp')).toHaveText(/^5/)

  await page.goto('/policy/routes')
  for (const family of ['IPv4', 'IPv6']) {
    await page.getByRole('button', { name: `Delete ${family} policy route ${NAME}` }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  }
  for (const table of ['100', '110']) {
    await page.goto(`/protocols/static/${table}`)
    await page.getByRole('button', { name: `Delete table ${table}`, exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  }
  await commitPendingChanges(page)
  await page.goto('/policy/routes')
  await expect(page.getByText('No policy routes yet.')).toBeVisible()
})
