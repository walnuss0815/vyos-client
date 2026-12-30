import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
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

const NAME = 'E2EGROUPS'
const PASSWORD = 'e2e-not-a-secret'

// The web server of the remote group.
let lists: Server
const logins: (string | undefined)[] = []
test.beforeEach(async () => {
  logins.length = 0
  lists = createServer((incoming, response) => {
    logins.push(incoming.headers.authorization)
    response.end('# E2E\n192.0.2.0/24\n2001:db8::/32\n')
  })
  await new Promise<void>((resolve) => lists.listen(0, '127.0.0.1', resolve))
})

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  lists.close()
  await resetConfig([
    ['firewall', 'ipv4', 'name', NAME],
    ['firewall', 'ipv6', 'name', NAME],
    ['policy', 'route', NAME],
    ['firewall', 'global-options'],
    ['firewall', 'group'],
  ])
})

const open = (scope: Locator, group: string) => scope.getByRole('button', { name: group, exact: true }).click()
const group = (scope: Locator, name: string) => scope.getByRole('group', { name, exact: true })

async function addGroup(page: Page, type: string, name: string): Promise<Locator> {
  const form = await openDrawer(page, 'Add group')
  await choice(form, 'Type').selectOption(type)
  await text(form, 'Name').fill(name)
  return form
}

async function addRule(page: Page, description: string, action: string): Promise<Locator> {
  const form = await openDrawer(page, 'Add rule')
  await text(form, 'Description').fill(description)
  await choice(form, 'Action').selectOption(action)
  return form
}

async function chooseCountries(form: Locator, side: string, ...names: string[]): Promise<Locator> {
  await open(form, side)
  const fields = group(form, side)
  await open(fields, 'Countries (GeoIP)')
  for (const name of names) {
    await choice(fields, 'Countries').fill(name)
    await choice(fields, 'Countries').press('Enter')
  }
  return fields
}

/**
 * Creates nested, remote and dynamic groups, and rules that use them or match
 * countries, in one commit. Then changes all of them, and deletes everything.
 *
 * Safety: nothing sends traffic to the custom rulesets, and the policy is for
 * eth1, which nothing is connected to.
 */
test('creates, changes and deletes groups of all kinds and rules with countries through real VyOS commits', async ({
  page,
}) => {
  test.slow()
  const hasInterval = await vyosHas('firewall', 'group', 'remote-group', NAME, 'interval')
  const hasAsNumbers = await vyosHas('firewall', 'ipv4', 'name', NAME, 'rule', '10', 'source', 'geoip', 'asn')
  const hasProviders = await vyosHas('firewall', 'global-options', 'geoip')
  const hasSource = await vyosHas('firewall', 'global-options', 'geoip', 'source-address')

  await login(page)
  await page.goto('/firewall/groups')
  let form = await addGroup(page, 'Network group', 'E2E-INNER')
  await addToList(form, 'Members', '192.0.2.0/25')
  await queue(form)
  form = await addGroup(page, 'Network group', 'E2E-OUTER')
  await addToList(form, 'Members of other groups', 'E2E-INNER')
  await queue(form)
  await queue(await addGroup(page, 'Dynamic group', 'E2E-SEEN'))
  await queue(await addGroup(page, 'Dynamic IPv6 group', 'E2E-SEEN6'))

  await page.goto('/firewall/rulesets')
  for (const family of ['IPv4', 'IPv6']) {
    form = await openDrawer(page, 'Add ruleset')
    await text(form, 'Name').fill(NAME)
    await choice(form, 'Family').selectOption(family)
    await queue(form)
  }
  await page.goto(`/firewall/rulesets/ipv4/custom/${NAME}`)
  form = await addRule(page, 'E2E countries', 'drop')
  await chooseCountries(form, 'Source', 'DE', 'austria')
  await form.getByRole('checkbox', { name: 'Match everything except these' }).check()
  await expect(form.getByText(/^Private addresses/)).toBeVisible()
  await expect(form.getByText(/no country database/)).toHaveCount(0)
  await queue(form)
  form = await addRule(page, 'E2E remember', 'continue')
  await open(form, 'Remember addresses in a dynamic group')
  await choice(form, 'Add source to').fill('E2E-SEEN')
  await text(form, 'Remove source after').fill('1h')
  await queue(form)
  form = await addRule(page, 'E2E seen', 'drop')
  await open(form, 'Source')
  await choice(form, 'Dynamic group').fill('E2E-SEEN')
  await open(form, 'Destination')
  await choice(group(form, 'Destination'), 'Network group').fill('!E2E-OUTER')
  await queue(form)
  form = await addRule(page, 'E2E list', 'drop')
  await open(form, 'Source')
  await choice(form, 'Remote group').fill('E2E-LIST')
  await queue(form)
  await expect(page.getByText("IPv4 rule 40 of E2EGROUPS uses the remote group E2E-LIST, which doesn't exist.")).toBeVisible()

  await page.goto(`/firewall/rulesets/ipv6/custom/${NAME}`)
  form = await addRule(page, 'E2E provider', 'drop')
  if (hasAsNumbers) {
    await open(form, 'Source')
    await open(form, 'Countries (GeoIP)')
    await addToList(form, 'AS numbers', '13335')
  } else {
    await chooseCountries(form, 'Source', 'FR')
    await expect(choice(form, 'AS numbers')).toHaveCount(0)
  }
  await open(form, 'Remember addresses in a dynamic group')
  await choice(form, 'Add source to').fill('E2E-SEEN6')
  await queue(form)

  await page.goto('/policy/routes')
  form = await openDrawer(page, 'Add policy route')
  await text(form, 'Name').fill(NAME)
  await addToList(form, 'Interfaces', 'eth1')
  await queue(form)
  await page.goto(`/policy/routes/ipv4/${NAME}`)
  form = await openDrawer(page, 'Add rule')
  await text(form, 'Description').fill('E2E abroad')
  await choice(form, 'Routing table').fill('100')
  await expect(form.getByText('also catches traffic')).toBeVisible()
  await chooseCountries(form, 'Destination', 'GB')
  await expect(form.getByText('also catches traffic')).toHaveCount(0)
  await queue(form)

  // Last, because the queue forgets passwords when the page is loaded again.
  await page.goto('/firewall/global-options')
  await expect(page.getByRole('region', { name: 'Country database' })).toContainText(/AvailableLast changed: \w{3} \d+/)
  const options = settingsForm(page, 'global firewall')
  await open(options, 'Domain names and remote groups')
  await text(options, 'Look up every (seconds)').fill('600')
  await options.getByRole('checkbox', { name: 'Keep the last addresses if a lookup fails' }).check()
  if (hasProviders) {
    await open(options, 'Source of the country database (GeoIP)')
    await choice(options, 'Provider').selectOption('MaxMind')
    await options.getByLabel('MaxMind account ID').fill('123')
    await options.getByLabel('MaxMind license key').fill(PASSWORD)
    await options.getByRole('checkbox', { name: 'Use the free database (GeoLite)' }).check()
    if (hasSource) await text(options, 'Download from address').fill('192.0.2.1')
    else await expect(text(options, 'Download from address')).toHaveCount(0)
  } else await expect(options.getByText('Source of the country database (GeoIP)')).toHaveCount(0)
  await queueSettings(options)
  await page.getByRole('link', { name: 'Groups', exact: true }).click()
  form = await addGroup(page, 'Remote group', 'E2E-LIST')
  // QEMU's address for the computer that this test runs on.
  const list = `10.0.2.2:${(lists.address() as AddressInfo).port}/list.txt`
  await text(form, 'Address of the list').fill(`http://e2e:${PASSWORD}@${list}`)
  if (hasInterval) await text(form, 'Load every').fill('12h')
  else await expect(text(form, 'Load every')).toHaveCount(0)
  await queue(form)
  await commitPendingChanges(page)

  // Everything as VyOS has it now.
  await page.goto('/firewall/groups')
  await expect(tableRow(page, /^E2E-OUTER/)).toContainText('all of E2E-INNER')
  await expect(tableRow(page, /^E2E-INNER/)).toContainText('group E2E-OUTER')
  await expect(tableRow(page, /^E2E-LIST/)).toContainText(`http://••••••••@${list}`)
  if (hasInterval) await expect(tableRow(page, /^E2E-LIST/)).toContainText('12h')
  else await expect(page.getByRole('columnheader', { name: 'Interval' })).toHaveCount(0)
  await expect(tableRow(page, /^E2E-SEENIPv4/)).toContainText(`IPv4 rule 20 of ${NAME}IPv4 rule 30 of ${NAME}`)
  await expect(tableRow(page, /^E2E-SEEN6IPv6/)).toContainText(`IPv6 rule 10 of ${NAME}`)
  await expect.poll(() => logins.at(-1), { timeout: 30_000 }).toBe(`Basic ${btoa(`e2e:${PASSWORD}`)}`)
  await page.goto(`/firewall/rulesets/ipv4/custom/${NAME}`)
  await expect(tableRow(page, 'E2E countries')).toContainText('all but Germany, Austria')
  await expect(tableRow(page, 'E2E remember')).toContainText('adds source to E2E-SEEN for 1h')
  await expect(tableRow(page, 'E2E list')).toContainText('grp:E2E-LIST')
  await expect(page.getByText('other conditions')).toHaveCount(0)
  await page.goto(`/firewall/rulesets/ipv6/custom/${NAME}`)
  await expect(tableRow(page, 'E2E provider')).toContainText(hasAsNumbers ? 'AS13335' : 'France')
  await page.goto(`/policy/routes/ipv4/${NAME}`)
  await expect(tableRow(page, 'E2E abroad')).toContainText('United Kingdom')
  await page.goto('/config-tree/set-commands')
  await expect(page.locator('pre')).toContainText(`remote-group E2E-LIST url 'http://••••••••@${list}'`)
  await expect(page.locator('pre')).not.toContainText(PASSWORD)

  // The other settings of a remote group can change without its login.
  await page.goto('/firewall/groups')
  form = await openDrawer(page, 'Edit remote group E2E-LIST')
  await text(form, 'Description').fill('E2E list')
  if (hasInterval) await text(form, 'Load every').fill('')
  await queue(form)
  form = await openDrawer(page, 'Edit network group E2E-OUTER')
  await form.getByRole('button', { name: 'Remove E2E-INNER' }).click()
  await addToList(form, 'Members', '198.51.100.0/24')
  await queue(form)
  form = await openDrawer(page, 'Edit dynamic group E2E-SEEN')
  await text(form, 'Description').fill('E2E seen')
  await queue(form)
  await page.goto(`/firewall/rulesets/ipv4/custom/${NAME}`)
  // Without its options, a rule must not keep empty nodes: VyOS refuses them.
  form = await openDrawer(page, `Edit IPv4 ruleset ${NAME} rule 10`)
  await form.getByRole('button', { name: 'Remove Germany (DE)' }).click()
  await form.getByRole('button', { name: 'Remove Austria (AT)' }).click()
  await queue(form)
  form = await openDrawer(page, `Edit IPv4 ruleset ${NAME} rule 20`)
  await choice(form, 'Add source to').fill('')
  await text(form, 'Remove source after').fill('')
  await queue(form)
  await page.goto('/firewall/global-options')
  await text(options, 'Look up every (seconds)').fill('')
  await options.getByRole('checkbox', { name: 'Keep the last addresses if a lookup fails' }).uncheck()
  if (hasProviders) {
    await choice(options, 'Provider').selectOption('')
    await options.getByRole('button', { name: 'Remove MaxMind license key' }).click()
    await options.getByLabel('MaxMind account ID').fill('')
  }
  await queueSettings(options)
  await commitPendingChanges(page)

  expect(await configValue('firewall', 'group', 'remote-group', 'E2E-LIST', 'url')).toBe(`http://e2e:${PASSWORD}@${list}`)
  await page.goto('/firewall/groups')
  await expect(tableRow(page, /^E2E-OUTER/)).toContainText('198.51.100.0/24')
  await expect(tableRow(page, /^E2E-LIST/)).toContainText('E2E list')
  await expect(tableRow(page, /^E2E-SEENIPv4/)).toContainText(/nothing.*E2E seen/)
  await page.goto(`/firewall/rulesets/ipv4/custom/${NAME}`)
  await expect(tableRow(page, 'E2E countries')).toHaveText(/10\s*drop\s*E2E countries\s*all\s*any\s*any\s*$/)
  await expect(tableRow(page, 'E2E remember')).toHaveText(/20\s*continue\s*E2E remember\s*all/)

  // A group that is still used can't be deleted, so the rules have to go too.
  await page.goto('/firewall/groups')
  for (const [name, warned] of [
    ['remote group E2E-LIST', true],
    ['dynamic group E2E-SEEN', true],
    ['dynamic IPv6 group E2E-SEEN6', true],
    ['network group E2E-OUTER', true],
    ['network group E2E-INNER', false],
  ] as const) {
    await page.getByRole('button', { name: `Delete ${name}`, exact: true }).click()
    if (!warned) continue
    await expect(page.getByRole('dialog')).toContainText('Still used by')
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  }
  await expect(page.getByText('Still in use')).toHaveCount(4)
  await page.goto('/firewall/rulesets')
  for (const family of ['IPv4', 'IPv6']) {
    await page.getByRole('button', { name: `Delete ${family} ruleset ${NAME}` }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  }
  await page.goto('/policy/routes')
  await page.getByRole('button', { name: `Delete IPv4 policy route ${NAME}` }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await page.goto('/firewall/groups')
  await expect(page.getByText('Still in use')).toHaveCount(0)
  await commitPendingChanges(page)
  await page.goto('/firewall/groups')
  await expect(page.getByText('No groups yet.')).toBeVisible()
})
