import type { Page } from '@playwright/test'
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
  setConfig,
  settingsForm,
  tableRow,
  textField as text,
} from './helpers'

const RULES = 'E2EPORTS'
const FLOWTABLE = 'E2EFAST'
const GROUP = 'E2E-HOSTS'
const DEVICE = '198.51.110.2'
const UNTRACKED = '198.51.110.3'
const BLOCKED = '198.51.110.4'
const CABLES = ['veth91', 'veth92', 'veth93', 'veth94']

// Leave nothing behind on the shared VM (see resetConfig). In this order: the
// flowtable needs its interfaces, and a VRF can only go without them.
test.afterEach(async () => {
  await resetConfig([
    ['firewall', 'bridge'],
    ['firewall', 'ipv4', 'forward'],
    ['firewall', 'ipv4', 'prerouting'],
    ['firewall', 'ipv4', 'output'],
    ['firewall', 'ipv6', 'forward'],
    ['firewall', 'ipv6', 'prerouting'],
    ['firewall', 'flowtable'],
    ['firewall', 'group'],
  ])
  await resetConfig([['interfaces', 'bridge', 'br9']])
  await resetConfig(CABLES.map((name) => ['interfaces', 'virtual-ethernet', name]))
  await resetConfig([['vrf', 'name', 'E2EDEVICE']])
})

const openRuleset = (page: Page, path: string) => page.goto(`/firewall/rulesets/${path}`)

/** Whether the router reaches the device at this address. */
async function expectAnswer(page: Page, address: string, answers: boolean) {
  await page.goto('/diagnostics/traceroute')
  await text(page, 'Target').fill(address)
  await page.getByRole('button', { name: 'Trace route' }).click()
  if (answers) await expect(tableRow(page, address)).toContainText(/^1.*[\d.]+ ms$/, { timeout: 40_000 })
  else await expect(page.getByText(/^No answer from the target/)).toBeVisible({ timeout: 40_000 })
}

/** How many entries the connection of a traced route has: one of the router, and
 * one of the VRF, whose traffic VyOS always tracks. */
async function expectConnections(page: Page, address: string, count: number) {
  await page.goto('/diagnostics/connections')
  await text(page, 'Address').fill(address)
  await page.getByRole('button', { name: 'Show connections' }).click()
  await expect(tableRow(page, address)).toHaveCount(count, { timeout: 40_000 })
}

async function expectHits(page: Page, description: string) {
  await page.getByRole('button', { name: 'Show hits' }).click()
  await expect(tableRow(page, description)).toContainText(/[1-9]\d* \(\d/)
}

/**
 * The router reaches a device, which is a VRF of its own, through two ports of a
 * bridge. Traced routes and the list of connections show what the rules do.
 *
 * Safety: all rules that drop or don't track are for the addresses of the device,
 * and the bridge doesn't carry eth0.
 */
test('filters bridged and untracked traffic through real VyOS commits', async ({ page }) => {
  test.slow()
  await setConfig([
    ['vrf', 'name', 'E2EDEVICE', 'table', '1009'],
    ['interfaces', 'virtual-ethernet', 'veth91', 'peer-name', 'veth92'],
    ['interfaces', 'virtual-ethernet', 'veth92', 'peer-name', 'veth91'],
    ['interfaces', 'virtual-ethernet', 'veth93', 'peer-name', 'veth94'],
    ['interfaces', 'virtual-ethernet', 'veth94', 'peer-name', 'veth93'],
    ['interfaces', 'virtual-ethernet', 'veth91', 'address', '198.51.110.1/24'],
    ['interfaces', 'virtual-ethernet', 'veth94', 'vrf', 'E2EDEVICE'],
    ...[DEVICE, UNTRACKED, BLOCKED].map((address) => [
      'interfaces',
      'virtual-ethernet',
      'veth94',
      'address',
      `${address}/24`,
    ]),
    ['interfaces', 'bridge', 'br9', 'member', 'interface', 'veth92'],
    ['interfaces', 'bridge', 'br9', 'member', 'interface', 'veth93'],
    ['firewall', 'group', 'ipv6-address-group', GROUP, 'address', '2001:db8::1'],
    ['firewall', 'group', 'mac-group', GROUP, 'mac-address', '02:00:00:12:34:56'],
  ])
  await login(page)

  await page.goto('/firewall/flowtables')
  let form = await openDrawer(page, 'Add flowtable')
  await text(form, 'Name').fill(FLOWTABLE)
  await addToList(form, 'Interfaces', 'veth91', 'eth1')
  await queue(form)
  await expect(page.getByText(`${FLOWTABLE} does nothing yet`)).toBeVisible()
  for (const family of ['ipv4', 'ipv6']) {
    await openRuleset(page, `${family}/base/forward`)
    form = await openDrawer(page, 'Add rule')
    await text(form, 'Description').fill('E2E offload')
    await choice(form, 'Action').selectOption('offload')
    await choice(form, 'Flowtable').fill(FLOWTABLE)
    await form.getByRole('checkbox', { name: 'established' }).check()
    await queue(form)
  }

  for (const chain of ['prerouting', 'output']) {
    await openRuleset(page, `ipv4/raw/${chain}`)
    form = await openDrawer(page, 'Add rule')
    await text(form, 'Description').fill('E2E untracked')
    await choice(form, 'Action').selectOption('notrack')
    await form.getByRole('button', { name: 'Destination' }).click()
    await text(form.getByRole('group', { name: 'Destination' }), 'Address').fill(UNTRACKED)
    await queue(form)
  }
  await openRuleset(page, 'ipv6/raw/prerouting')
  form = await openDrawer(page, 'Add rule')
  await text(form, 'Description').fill('E2E NAT64')
  await choice(form, 'Action').selectOption('drop')
  await choice(form, 'Inbound interface').fill('veth91')
  await form.getByRole('button', { name: 'Destination' }).click()
  await text(form.getByRole('group', { name: 'Destination' }), 'Address').fill('64:ff9b::/96')
  await form.getByRole('button', { name: 'Packet properties' }).click()
  await text(form, 'Hop limit above').fill('1')
  await queue(form)

  await page.goto('/firewall/rulesets')
  await page.getByRole('button', { name: 'Bridge rulesets' }).click()
  form = await openDrawer(page, 'Add bridge ruleset')
  await text(form, 'Name').fill(RULES)
  await choice(form, 'Default action').selectOption('return')
  await queue(form)
  await openRuleset(page, `bridge/custom/${RULES}`)
  form = await openDrawer(page, 'Add rule')
  await text(form, 'Description').fill('E2E frames')
  await choice(form, 'Action').selectOption('drop')
  await choice(form, 'Ethernet type').fill('802.1q')
  await text(form, 'VLAN ID').fill('10-20')
  await text(form, 'VLAN priority').fill('3')
  await choice(form, 'Type inside the VLAN').fill('ipv6')
  await form.getByRole('button', { name: 'Source' }).click()
  const source = form.getByRole('group', { name: 'Source' })
  await choice(source, 'IPv6 address group').fill(GROUP)
  await source.getByRole('button', { name: 'MAC address and masks' }).click()
  await choice(source, 'MAC group').fill(GROUP)
  await form.getByRole('button', { name: 'ICMP and TCP flags' }).click()
  await choice(form, 'ICMPv6 type').fill('echo-request')
  await form.getByRole('button', { name: 'Marks and packet properties' }).click()
  await text(form, 'Hop limit below').fill('5')
  await addToList(form, 'DSCP', '10')
  await queue(form)
  await openRuleset(page, 'bridge/base/forward')
  form = await openDrawer(page, 'Add rule')
  await text(form, 'Description').fill('E2E blocked')
  await choice(form, 'Action').selectOption('drop')
  await choice(form, 'Inbound interface').fill('veth92')
  await choice(form, 'Outbound interface').fill('veth93')
  await form.getByRole('button', { name: 'Destination' }).click()
  await text(form.getByRole('group', { name: 'Destination' }), 'Address').fill(BLOCKED)
  await queue(form)
  form = await openDrawer(page, 'Add rule')
  await text(form, 'Description').fill('E2E jump')
  await choice(form, 'Action').selectOption('jump')
  await choice(form, 'Jump target').fill(RULES)
  await queue(form)
  await commitPendingChanges(page)

  await expectAnswer(page, DEVICE, true)
  await expectConnections(page, DEVICE, 2)
  await expectAnswer(page, UNTRACKED, true)
  await expectConnections(page, UNTRACKED, 1)
  await expectAnswer(page, BLOCKED, false)

  await openRuleset(page, 'bridge/base/forward')
  await expectHits(page, 'E2E blocked')
  await openRuleset(page, `bridge/custom/${RULES}`)
  await expect(tableRow(page, 'E2E frames')).toContainText(
    'Ethernet type 802.1q, VLAN 10-20, VLAN priority 3, in the VLAN ipv6, ICMPv6 echo-request, hop limit below 5, DSCP 10',
  )
  await openRuleset(page, 'ipv6/raw/prerouting')
  await expect(tableRow(page, 'E2E NAT64')).toContainText('from veth91, hop limit above 1')
  await page.goto('/firewall/flowtables')
  await expect(tableRow(page, FLOWTABLE)).toContainText('IPv4 rule 10 of forward, IPv6 rule 10 of forward')
  await page.getByRole('button', { name: `Delete flowtable ${FLOWTABLE}` }).click()
  await expect(page.getByRole('dialog')).toContainText('VyOS rejects the commit until nothing uses the flowtable.')
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()

  // The other way round: the bridge lets everything through, and the device drops
  // what comes in, before any other ruleset.
  form = await openDrawer(page, `Edit flowtable ${FLOWTABLE}`)
  await form.getByRole('button', { name: 'Remove eth1' }).click()
  await choice(form, 'Offload').selectOption('software')
  await queue(form)
  await openRuleset(page, 'ipv6/base/forward')
  form = await openDrawer(page, 'Edit IPv6 ruleset forward rule 10')
  await choice(form, 'Action').selectOption('accept')
  await queue(form)
  await openRuleset(page, 'ipv4/raw/prerouting')
  await expectHits(page, 'E2E untracked')
  form = await openDrawer(page, 'Edit IPv4 raw ruleset prerouting rule 10')
  await choice(form, 'Action').selectOption('drop')
  await choice(form, 'Inbound interface').fill('veth94')
  await queue(form)
  await openRuleset(page, 'bridge/base/forward')
  form = await openDrawer(page, 'Edit Bridge ruleset forward rule 10')
  await choice(form, 'Action').selectOption('accept')
  await choice(form, 'Outbound interface').fill('')
  await queue(form)
  await openRuleset(page, `bridge/custom/${RULES}`)
  form = await openDrawer(page, `Edit Bridge ruleset ${RULES} rule 10`)
  for (const label of ['VLAN ID', 'VLAN priority', 'Hop limit below']) await text(form, label).fill('')
  for (const label of ['Ethernet type', 'Type inside the VLAN', 'IPv6 address group', 'MAC group', 'ICMPv6 type']) {
    await choice(form, label).fill('')
  }
  await form.getByRole('button', { name: 'Remove 10', exact: true }).click()
  await choice(form, 'Action').selectOption('accept')
  await queue(form)
  const settings = settingsForm(page, `Bridge ruleset ${RULES}`)
  await choice(settings, 'Default action').selectOption('drop')
  await queueSettings(settings)
  await commitPendingChanges(page)

  await expectAnswer(page, BLOCKED, true)
  await expectAnswer(page, UNTRACKED, false)
  expect(await configValue('firewall', 'flowtable', FLOWTABLE, 'interface')).toBe('veth91')
  await openRuleset(page, `bridge/custom/${RULES}`)
  await expect(tableRow(page, 'E2E frames')).toHaveText(/10\s*accept\s*E2E frames\s*all\s*any\s*any/)

  await page.goto('/firewall/rulesets')
  await page.getByRole('button', { name: `Delete Bridge ruleset ${RULES}` }).click()
  await expect(page.getByRole('dialog')).toContainText('rule 20 of forward')
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  for (const [path, title, numbers] of [
    ['bridge/base/forward', 'Bridge ruleset forward', ['10', '20']],
    ['ipv4/raw/prerouting', 'IPv4 raw ruleset prerouting', ['10']],
    ['ipv4/raw/output', 'IPv4 raw ruleset output', ['10']],
    ['ipv6/raw/prerouting', 'IPv6 raw ruleset prerouting', ['10']],
    ['ipv4/base/forward', 'IPv4 ruleset forward', ['10']],
    ['ipv6/base/forward', 'IPv6 ruleset forward', ['10']],
  ] as const) {
    await openRuleset(page, path)
    for (const number of numbers) {
      await page.getByRole('button', { name: `Delete ${title} rule ${number}` }).click()
      const dialog = page.getByRole('dialog')
      if (path.includes('raw')) await dialog.getByRole('button', { name: 'Delete' }).click()
    }
  }
  await page.goto('/firewall/flowtables')
  await page.getByRole('button', { name: `Delete flowtable ${FLOWTABLE}` }).click()
  await commitPendingChanges(page)
  await expect(page.getByText('No flowtables yet.')).toBeVisible()
  await expectAnswer(page, UNTRACKED, true)
})
