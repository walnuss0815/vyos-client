import type { Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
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
  vyosHas,
} from './helpers'

const GROUP = 'E2E-PORTS'
const RULES = 'E2EOPTIONS'
const TARGET = 'E2EDEFAULT'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() =>
  resetConfig([
    ['firewall', 'ipv4', 'name', RULES],
    ['firewall', 'ipv4', 'name', TARGET],
    ['firewall', 'ipv6', 'forward'],
    ['firewall', 'ipv6', 'name', RULES],
    ['firewall', 'group', 'interface-group', GROUP],
    ['firewall', 'global-options'],
  ]),
)

const open = (scope: Locator, group: string) => scope.getByRole('button', { name: group, exact: true }).click()
const check = (scope: Locator, label: string) => scope.getByRole('checkbox', { name: label, exact: true }).check()
const group = (scope: Locator, name: string) => scope.getByRole('group', { name, exact: true })

async function addRule(page: Page, description: string, action: string, protocol: string): Promise<Locator> {
  const form = await openDrawer(page, 'Add rule')
  await text(form, 'Description').fill(description)
  await choice(form, 'Action').selectOption(action)
  await choice(form, 'Protocol').fill(protocol)
  return form
}

/**
 * Creates rules with all kinds of options in one commit, removes the options
 * again in the next, moves a rule in the third, and deletes everything.
 *
 * Safety: nothing sends traffic to the custom rulesets. The global options are
 * those that don't matter for the only network of the VM.
 */
test('creates, changes, moves and deletes rules with all kinds of options through real VyOS commits', async ({
  page,
}) => {
  test.slow()
  const ipv4 = ['firewall', 'ipv4', 'name', RULES]
  // Options that the oldest supported release doesn't have.
  const hasNewOptions = await vyosHas(...ipv4, 'rule', '10', 'last-used')

  await login(page)
  await page.goto('/firewall/groups')
  let form = await openDrawer(page, 'Add group')
  await choice(form, 'Type').selectOption('Interface group')
  await text(form, 'Name').fill(GROUP)
  await addToList(form, 'Members', 'eth1')
  await queue(form)

  await page.goto('/firewall/rulesets')
  for (const [name, family] of [
    [TARGET, 'IPv4'],
    [RULES, 'IPv4'],
    [RULES, 'IPv6'],
  ]) {
    form = await openDrawer(page, 'Add ruleset')
    await text(form, 'Name').fill(name)
    await choice(form, 'Family').selectOption(family)
    if (name === RULES && family === 'IPv4') {
      await choice(form, 'Default action').selectOption('jump')
      await choice(form, 'Default jump target').fill(TARGET)
      await check(form, 'Log the default action')
    }
    await queue(form)
  }

  await page.goto(`/firewall/rulesets/ipv4/custom/${RULES}`)
  form = await addRule(page, 'E2E tcp', 'drop', 'tcp')
  await check(form, 'new')
  await check(form, 'established')
  await choice(form, 'Inbound interface group').fill(`!${GROUP}`)
  await open(form, 'Destination')
  await text(group(form, 'Destination'), 'Domain name').fill('example.com')
  await open(group(form, 'Destination'), 'MAC address and masks')
  await text(group(form, 'Destination'), 'MAC address').fill('00:11:22:00:00:00')
  if (hasNewOptions) await text(group(form, 'Destination'), 'MAC address mask').fill('ff:ff:ff:00:00:00')
  else await expect(text(form, 'MAC address mask')).toHaveCount(0)
  await open(form, 'Limits and time')
  await text(form, 'At most').fill('5/minute')
  await text(form, 'Burst').fill('9')
  await text(form, 'Address sends more than').fill('4')
  await choice(form, 'In one').selectOption('hour')
  await text(form, 'Start date').fill('2026-12-24')
  await text(form, 'End time').fill('18:00:30')
  await check(form, 'Monday')
  await check(form, 'Sunday')
  await open(form, 'ICMP and TCP flags')
  await check(group(form, 'TCP flags that are set'), 'syn')
  await check(group(form, 'TCP flags that are not set'), 'ack')
  await text(form, 'TCP segment size (MSS)').fill('1-500')
  await check(form, 'Log matches')
  await open(form, 'Log options')
  await choice(form, 'Log level').selectOption('info')
  await text(form, 'Log group').fill('2')
  await text(form, 'Bytes of each packet').fill('100')
  await text(form, 'Packets at once').fill('5')
  if (hasNewOptions) await check(form, 'Remember the last match')
  else await expect(form.getByText('Remember the last match')).toHaveCount(0)
  await queue(form)

  form = await addRule(page, 'E2E icmp', 'accept', 'icmp')
  await open(form, 'ICMP and TCP flags')
  await text(form, 'ICMP type number').fill('3')
  await text(form, 'ICMP code').fill('4')
  await open(form, 'Source')
  await text(group(form, 'Source'), 'Address').fill('0.0.0.11')
  await open(group(form, 'Source'), 'MAC address and masks')
  await text(group(form, 'Source'), 'Address mask').fill('0.0.0.255')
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
  await open(form, 'IPsec, NAT and other matches')
  await choice(form, 'Came through IPsec').selectOption('no')
  await choice(form, 'Leaves through IPsec').selectOption('no')
  await choice(form, 'Translated by NAT').selectOption('destination')
  await check(form, 'ftp')
  await check(form, 'h323')
  if (hasNewOptions) {
    await choice(form, 'Look up a route for').selectOption('source-address')
    await choice(form, 'Route type').fill('!local')
  } else await expect(choice(form, 'Route type')).toHaveCount(0)
  await queue(form)

  form = await addRule(page, 'E2E queue', 'queue', '')
  await text(form, 'Queue number').fill('1-3')
  await check(form, 'Let packets through while no program waits')
  await check(form, 'Spread packets over all queues of the range')
  await queue(form)

  form = await addRule(page, 'E2E synproxy', 'synproxy', 'tcp')
  await text(form, 'Segment size (MSS)').fill('1460')
  await text(form, 'Window scale').fill('7')
  await open(form, 'Destination')
  await text(group(form, 'Destination'), 'Port').fill('8080')
  await queue(form)

  await page.goto(`/firewall/rulesets/ipv6/custom/${RULES}`)
  form = await addRule(page, 'E2E hops', 'accept', 'ipv6-icmp')
  await open(form, 'ICMP and TCP flags')
  await text(form, 'ICMPv6 type number').fill('128')
  await open(form, 'Marks and packet properties')
  await text(form, 'Hop limit').fill('255')
  await open(form, 'Change matching packets')
  await text(form, 'Set hop limit').fill('64')
  await queue(form)

  if (hasNewOptions) {
    await page.goto('/firewall/rulesets/ipv6/base/forward')
    const settings = settingsForm(page, 'IPv6 ruleset forward')
    await check(settings, "Don't track connections")
    await queueSettings(settings)
  }

  await page.goto('/firewall/global-options')
  const options = settingsForm(page, 'global firewall')
  await check(options, 'Log invalid packets')
  await choice(options, 'Log level for invalid packets').selectOption('info')
  await open(options, 'Redirects and source validation')
  await choice(options, 'Send redirects').selectOption('disable')
  await choice(options, 'IPv6 source validation').selectOption('loose')
  await choice(options, 'Accept source-routed IPv6 packets').selectOption('disable')
  await open(options, 'Timeouts of idle connections (seconds)')
  await text(options, 'TCP, open').fill('86400')
  await text(options, 'UDP, other').fill('20')
  await options.getByRole('button', { name: /^Bridges/ }).click()
  await check(options, 'Apply IPv4 rules to bridged traffic')
  await check(options, 'arp')
  await queueSettings(options)

  // Last, because the queue forgets the key when the page is loaded again.
  await page.goto(`/firewall/rulesets/ipv4/custom/${RULES}`)
  form = await addRule(page, 'E2E gre', 'continue', 'gre')
  await open(form, 'GRE')
  await choice(form, 'GRE version').selectOption('gre')
  await choice(form, 'Protocol inside').fill('ip')
  await form.getByLabel('Tunnel key').fill('7')
  await choice(form, 'Checksum').selectOption('no')
  await choice(form, 'Sequence number').selectOption('yes')
  await open(form, 'Change matching packets')
  await text(form, 'Set mark').fill('1')
  await text(form, 'Set connection mark').fill('2')
  await text(form, 'Set DSCP').fill('3')
  await text(form, 'Set TCP MSS').fill('1400')
  await text(form, 'Set TTL').fill('4')
  await queue(form)
  await commitPendingChanges(page)

  // Everything as VyOS has it now.
  await page.goto('/firewall/rulesets')
  await expect(tableRow(page, RULES).first()).toContainText(`jump to ${TARGET}, logged`)
  await page.goto(`/firewall/rulesets/ipv4/custom/${RULES}`)
  const conditions = (description: string) => tableRow(page, description)
  await expect(conditions('E2E tcp')).toContainText('logged as info to group 2')
  await expect(conditions('E2E tcp')).toContainText(
    `from grp:!${GROUP}, TCP flags syn !ack, MSS 1-500, at most 5/minute, burst 9, over 4/hour from the same address, Mon Sun from 2026-12-24 until 18:00:30`,
  )
  await expect(conditions('E2E icmp')).toContainText('0.0.0.11 mask 0.0.0.255')
  await expect(conditions('E2E icmp')).toContainText(
    'ICMP type 3 code 4, TTL above 5, TTL below 200, length 64 or 100-200, length not 9, DSCP 10 or 20-30, DSCP not 40, packet type host, no later fragments, mark !5-10, connection mark 5 or 6, came without IPsec, leaves without IPsec, destination NAT, helper ftp or h323',
  )
  await expect(conditions('E2E queue')).toContainText('to queue 1-3, bypass, fanout')
  await expect(conditions('E2E synproxy')).toContainText('MSS 1460, window scale 7')
  await expect(conditions('E2E gre')).toContainText('sets mark 1, connection mark 2, DSCP 3, MSS 1400, TTL 4')
  await expect(conditions('E2E gre')).toContainText('GRE version gre with ip key no checksum sequence')
  await expect(page.getByText('other conditions')).toHaveCount(0)
  if (hasNewOptions) {
    await expect(conditions('E2E tcp')).toContainText('last use recorded')
    await expect(conditions('E2E icmp')).toContainText('source address is not local')
  }
  expect(await configValue(...ipv4, 'rule', '50', 'gre', 'key')).toBe('7')
  await page.getByRole('button', { name: 'Show hits' }).click()
  await expect(tableRow(page, 'E2E queue')).toContainText('0 (0')

  // Without its options, a rule must not keep empty nodes: VyOS refuses them.
  form = await openDrawer(page, `Edit IPv4 ruleset ${RULES} rule 10`)
  for (const label of ['new', 'established', 'Monday', 'Sunday', 'Log matches']) {
    await form.getByRole('checkbox', { name: label, exact: true }).uncheck()
  }
  await choice(form, 'Inbound interface group').fill('')
  if (hasNewOptions) await text(form, 'MAC address mask').fill('')
  for (const label of ['Domain name', 'MAC address']) await text(form, label).fill('')
  for (const label of ['At most', 'Burst', 'Address sends more than', 'Start date', 'End time']) {
    await text(form, label).fill('')
  }
  await choice(form, 'In one').selectOption('')
  await group(form, 'TCP flags that are set').getByRole('checkbox', { name: 'syn' }).uncheck()
  await group(form, 'TCP flags that are not set').getByRole('checkbox', { name: 'ack' }).uncheck()
  await text(form, 'TCP segment size (MSS)').fill('')
  await queue(form)
  form = await openDrawer(page, `Edit IPv4 ruleset ${RULES} rule 30`)
  await choice(form, 'Action').selectOption('drop')
  await queue(form)
  form = await openDrawer(page, `Edit IPv4 ruleset ${RULES} rule 40`)
  await choice(form, 'Action').selectOption('accept')
  await queue(form)
  form = await openDrawer(page, `Edit IPv4 ruleset ${RULES} rule 50`)
  await form.getByRole('button', { name: 'Remove Tunnel key' }).click()
  await choice(form, 'Checksum').selectOption('yes')
  await choice(form, 'Sequence number').selectOption('')
  await queue(form)
  const settings = settingsForm(page, `IPv4 ruleset ${RULES}`)
  await choice(settings, 'Default action').selectOption('continue')
  await queueSettings(settings)
  await page.goto('/firewall/global-options')
  await choice(options, 'IPv6 source validation').selectOption('')
  await text(options, 'TCP, open').fill('')
  await options.getByRole('checkbox', { name: 'Log invalid packets' }).uncheck()
  await choice(options, 'Log level for invalid packets').selectOption('')
  await queueSettings(options)
  await commitPendingChanges(page)

  await page.goto(`/firewall/rulesets/ipv4/custom/${RULES}`)
  await expect(choice(settings, 'Default action')).toHaveValue('continue')
  await expect(conditions('E2E tcp')).toHaveText(
    hasNewOptions
      ? /10\s*drop\s*last use recorded\s*(Description: )?E2E tcp\s*(Protocol: )?tcp\s*(Source: )?any\s*(Destination: )?any\s*$/
      : /10\s*drop\s*(Description: )?E2E tcp\s*(Protocol: )?tcp\s*(Source: )?any\s*(Destination: )?any\s*$/,
  )
  await expect(conditions('E2E queue')).toHaveText(/30\s*drop\s*(Description: )?E2E queue\s*(Protocol: )?all/)
  await expect(conditions('E2E synproxy')).toHaveText(
    /40\s*accept\s*(Description: )?E2E synproxy\s*(Protocol: )?tcp\s*(Source: )?any\s*(Destination: )?:8080/,
  )
  await expect(conditions('E2E gre')).toContainText('GRE version gre with ip checksum')

  // A move writes the whole rule again.
  const before = await conditions('E2E icmp').innerText()
  await page.getByRole('button', { name: `Move up IPv4 ruleset ${RULES} rule 20` }).click()
  await commitPendingChanges(page)
  await page.goto(`/firewall/rulesets/ipv4/custom/${RULES}`)
  await expect(conditions('E2E icmp')).toHaveText(/^5/)
  expect((await conditions('E2E icmp').innerText()).replace(/^5/, '20')).toBe(before)

  await page.goto('/firewall/rulesets')
  for (const [name, family] of [
    [RULES, 'IPv4'],
    [RULES, 'IPv6'],
    [TARGET, 'IPv4'],
  ]) {
    await page.getByRole('button', { name: `Delete ${family} ruleset ${name}` }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  }
  await page.goto('/firewall/groups')
  await page.getByRole('button', { name: `Delete interface group ${GROUP}` }).click()
  await commitPendingChanges(page)
  await page.goto('/firewall/rulesets')
  await expect(page.getByText('No custom rulesets yet.')).toBeVisible()
})
