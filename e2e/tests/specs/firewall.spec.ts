import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  addToList,
  choiceField as choice,
  commitPendingChanges,
  login,
  openDrawer,
  queueDrawer as queue,
  queueSettings,
  resetConfig,
  settingsForm,
  tableRow,
  textField as text,
} from './helpers'

const GROUPS = 'E2E-HOSTS'
const CHAIN = 'E2ECHAIN'
const TARGET = 'E2ETARGET'

// Leave nothing behind on the shared VM (see resetConfig). In one commit:
// VyOS refuses to delete a ruleset or a group that is still used.
test.afterEach(() =>
  resetConfig([
    ['firewall', 'ipv4', 'forward'],
    ['firewall', 'ipv4', 'input'],
    ['firewall', 'ipv4', 'name', CHAIN],
    ['firewall', 'ipv4', 'name', TARGET],
    ['firewall', 'ipv6', 'name', CHAIN],
    ['firewall', 'group', 'ipv6-address-group', GROUPS],
    ['firewall', 'global-options'],
  ]),
)

const openRuleset = (page: Page, path: string) => page.goto(`/firewall/rulesets/${path}`)
const ruleNumbers = (page: Page) =>
  page.getByRole('region', { name: 'Rules', exact: true }).locator('tbody tr td:first-child').allInnerTexts()

/**
 * Creates two IPv4 rulesets, an IPv6 one with a group, and global options in
 * one commit, changes and moves rules in the next two, and deletes
 * everything in the last one.
 *
 * Safety: nothing here applies to traffic for the router itself. The custom
 * rulesets are only reached from the forward ruleset, which accepts by
 * default and only sees traffic that passes through the router.
 */
test('creates, changes, moves and deletes rulesets, rules, a group and options through real VyOS commits', async ({
  page,
}) => {
  await login(page)

  await page.goto('/firewall/groups')
  let form = await openDrawer(page, 'Add group')
  await choice(form, 'Type').selectOption('IPv6 address group')
  await text(form, 'Name').fill(GROUPS)
  await addToList(form, 'Members', '2001:db8::1', '2001:db8::10-2001:db8::20')
  await queue(form)

  await page.goto('/firewall/rulesets')
  for (const [name, family] of [
    [CHAIN, 'IPv4'],
    [TARGET, 'IPv4'],
    [CHAIN, 'IPv6'],
  ]) {
    form = await openDrawer(page, 'Add ruleset')
    await text(form, 'Name').fill(name)
    await choice(form, 'Family').selectOption(family)
    await text(form, 'Description').fill(`E2E ${family}`)
    await queue(form)
  }

  await openRuleset(page, `ipv6/custom/${CHAIN}`)
  form = await openDrawer(page, 'Add rule')
  await text(form, 'Description').fill('E2E hosts')
  await choice(form, 'Action').selectOption('accept')
  await choice(form, 'Protocol').fill('ipv6-icmp')
  await form.getByRole('button', { name: 'Source' }).click()
  await choice(form, 'Address group').fill(GROUPS)
  await form.getByRole('button', { name: 'ICMP and TCP flags' }).click()
  await choice(form, 'ICMPv6 type').fill('echo-request')
  await queue(form)

  await openRuleset(page, `ipv4/custom/${CHAIN}`)
  form = await openDrawer(page, 'Add rule')
  await text(form, 'Description').fill('E2E web')
  await choice(form, 'Action').selectOption('accept')
  await choice(form, 'Protocol').fill('tcp')
  await form.getByRole('button', { name: 'Source' }).click()
  await text(form.getByRole('group', { name: 'Source' }), 'Address').fill('!198.51.100.1-198.51.100.9')
  await form.getByRole('button', { name: 'Destination' }).click()
  await text(form.getByRole('group', { name: 'Destination' }), 'Port').fill('80,443')
  await choice(form, 'Inbound interface').fill('eth1')
  await form.getByRole('checkbox', { name: 'Log matches' }).check()
  await queue(form)
  for (const description of ['E2E second', 'E2E third']) {
    form = await openDrawer(page, 'Add rule')
    await text(form, 'Description').fill(description)
    await choice(form, 'Action').selectOption('drop')
    await queue(form)
  }

  // A base ruleset without any configuration.
  await openRuleset(page, 'ipv4/base/forward')
  form = await openDrawer(page, 'Add rule')
  await text(form, 'Description').fill('E2E jump')
  await choice(form, 'Action').selectOption('jump')
  await choice(form, 'Jump target').fill(CHAIN)
  await queue(form)
  form = await openDrawer(page, 'Add rule')
  await text(form, 'Description').fill('E2E other jump')
  await choice(form, 'Action').selectOption('jump')
  await choice(form, 'Jump target').fill(TARGET)
  await queue(form)

  await page.goto('/firewall/global-options')
  const options = settingsForm(page, 'global firewall')
  await choice(options, 'TCP SYN cookies').selectOption('disable')
  await choice(options, 'Related connections').selectOption('accept')
  await queueSettings(options)
  await commitPendingChanges(page)

  await page.goto('/firewall/groups')
  await expect(tableRow(page, GROUPS)).toContainText('2001:db8::1, 2001:db8::10-2001:db8::20')
  await openRuleset(page, `ipv6/custom/${CHAIN}`)
  await expect(tableRow(page, 'E2E hosts')).toHaveText(
    /10\s*accept\s*E2E hosts\s*ipv6-icmp\s*grp:E2E-HOSTS\s*any\s*ICMP echo-request/,
  )
  await openRuleset(page, 'ipv4/base/forward')
  await expect(tableRow(page, 'E2E jump')).toContainText(CHAIN)
  await openRuleset(page, `ipv4/custom/${CHAIN}`)
  await expect(tableRow(page, 'E2E web')).toHaveText(
    /10\s*accept\s*logged\s*E2E web\s*tcp\s*!198\.51\.100\.1-198\.51\.100\.9\s*:80,443\s*from eth1/,
  )
  await expect(choice(settingsForm(page, `IPv4 ruleset ${CHAIN}`), 'Default action')).toHaveValue('drop')
  expect(await ruleNumbers(page)).toEqual(['10', '20', '30'])

  // VyOS refuses nodes that are left empty, and a jump target without a jump.
  form = await openDrawer(page, `Edit IPv4 ruleset ${CHAIN} rule 10`)
  await text(form.getByRole('group', { name: 'Source' }), 'Address').fill('')
  await text(form.getByRole('group', { name: 'Destination' }), 'Port').fill('')
  await choice(form, 'Inbound interface').fill('')
  await queue(form)
  const settings = settingsForm(page, `IPv4 ruleset ${CHAIN}`)
  await choice(settings, 'Default action').selectOption('return')
  await text(settings, 'Description').fill('E2E changed')
  await queueSettings(settings)
  await openRuleset(page, 'ipv4/base/forward')
  form = await openDrawer(page, 'Edit IPv4 ruleset forward rule 20')
  await choice(form, 'Action').selectOption('accept')
  await queue(form)
  await page.goto('/firewall/groups')
  form = await openDrawer(page, `Edit IPv6 address group ${GROUPS}`)
  await text(form, 'Description').fill('E2E group')
  await form.getByRole('button', { name: 'Remove 2001:db8::1', exact: true }).click()
  await queue(form)
  await page.goto('/firewall/global-options')
  await choice(options, 'TCP SYN cookies').selectOption('')
  await choice(options, 'Related connections').selectOption('')
  await queueSettings(options)
  await commitPendingChanges(page)

  await page.goto('/firewall/global-options')
  await expect(choice(options, 'TCP SYN cookies')).toHaveValue('')
  await expect(choice(options, 'Related connections')).toHaveValue('')
  await page.goto('/firewall/groups')
  await expect(tableRow(page, GROUPS)).toHaveText(
    /E2E-HOSTS\s*IPv6 address\s*2001:db8::10-2001:db8::20\s*IPv6 rule 10 of E2ECHAIN\s*E2E group/,
  )
  await openRuleset(page, 'ipv4/base/forward')
  await expect(tableRow(page, 'E2E other jump')).toHaveText(/20\s*accept\s*E2E other jump/)
  await openRuleset(page, `ipv4/custom/${CHAIN}`)
  await expect(tableRow(page, 'E2E web')).toHaveText(/10\s*accept\s*logged\s*E2E web\s*tcp\s*any\s*any/)
  await expect(choice(settings, 'Default action')).toHaveValue('return')
  await expect(text(settings, 'Description')).toHaveValue('E2E changed')

  await page.getByRole('button', { name: `Move down IPv4 ruleset ${CHAIN} rule 10` }).click()
  expect(await ruleNumbers(page)).toEqual(['20', '25', '30'])
  await expect(page.getByText(/^The rules have new numbers/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add rule' })).toBeDisabled()
  await commitPendingChanges(page)

  await openRuleset(page, `ipv4/custom/${CHAIN}`)
  await expect(tableRow(page, 'E2E web')).toHaveText(/25\s*accept\s*logged\s*E2E web\s*tcp/)
  expect(await ruleNumbers(page)).toEqual(['20', '25', '30'])

  await page.getByRole('button', { name: `Delete IPv4 ruleset ${CHAIN}`, exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('rule 10 of forward')
  await dialog.getByRole('button', { name: 'Delete' }).click()
  await openRuleset(page, 'ipv4/base/forward')
  for (const number of ['10', '20']) {
    await page.getByRole('button', { name: `Delete IPv4 ruleset forward rule ${number}` }).click()
  }
  await page.goto('/firewall/rulesets')
  for (const [name, family] of [
    [TARGET, 'IPv4'],
    [CHAIN, 'IPv6'],
  ]) {
    await page.getByRole('button', { name: `Delete ${family} ruleset ${name}` }).click()
    await expect(dialog).toContainText('Nothing uses this ruleset.')
    await dialog.getByRole('button', { name: 'Delete' }).click()
  }
  await page.goto('/firewall/groups')
  await page.getByRole('button', { name: `Delete IPv6 address group ${GROUPS}` }).click()
  await commitPendingChanges(page)

  await page.goto('/firewall/rulesets')
  await expect(page.getByText('No custom rulesets yet.')).toBeVisible()
  await page.goto('/firewall/groups')
  await expect(page.getByText('No groups yet.')).toBeVisible()
})

/**
 * Safety: the rule lets everything in, and so does the default action of the
 * input ruleset. The requests of the app itself are what it counts.
 */
test('shows how often a rule of the input ruleset was hit', async ({ page }) => {
  await login(page)
  await openRuleset(page, 'ipv4/base/input')
  await expect(page.getByText(/^No rules yet/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Show hits' })).toHaveCount(0)
  for (const [description, action] of [
    ['E2E everything', 'accept'],
    ['E2E disabled', 'accept'],
  ]) {
    const form = await openDrawer(page, 'Add rule')
    await text(form, 'Description').fill(description)
    await choice(form, 'Action').selectOption(action)
    if (description === 'E2E disabled') await form.getByRole('checkbox', { name: 'Disable this rule' }).check()
    await queue(form)
  }
  await commitPendingChanges(page)

  await page.getByRole('button', { name: 'Show hits' }).click()
  await expect(page.getByRole('button', { name: /^Counted since the last firewall change/ })).toBeVisible()
  const hits = (row: string) => tableRow(page, row).getByRole('cell').nth(7)
  await expect(hits('E2E everything')).toHaveText(/^[1-9][\d,]* \([\d.]+\s[KM]?B\)$/)
  await expect(hits('E2E disabled')).toHaveText('')
  await expect(hits('default')).toHaveText(/^\d+ \(/)

  const before = await hits('E2E everything').innerText()
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(hits('E2E everything')).not.toHaveText(before)
})
