import type { Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  addToList,
  choiceField,
  commitPendingChanges,
  configValue,
  login,
  openDrawer,
  queueDrawer,
  resetConfig,
  showOutput,
  tableRow,
  textField,
  vyosHas,
} from './helpers'

const MAP = ['policy', 'route-map', 'E2E-RARE']

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() =>
  resetConfig([
    MAP,
    ['policy', 'route-map', 'E2E-CALLED'],
    ['policy', 'access-list', '10'],
    ['policy', 'access-list', '110'],
    ['policy', 'access-list6', 'E2E-V6'],
  ]),
)

async function addList(page: Page, kind: string, label: string, name: string) {
  const drawer = await openDrawer(page, `Add ${kind}`)
  await textField(drawer, label).fill(name)
  await queueDrawer(drawer)
}

async function addAccessRule(page: Page, list: string, action: string, fill: (drawer: Locator) => Promise<void>) {
  const drawer = await openDrawer(page, `Add rule to ${list}`)
  await choiceField(drawer, 'Action').selectOption(action)
  await fill(drawer)
  await queueDrawer(drawer)
}

const matches = (drawer: Locator, legend: string) =>
  choiceField(drawer.getByRole('group', { name: legend }), 'Matches')
const SOURCE = 'Network of the route (source)'

/**
 * Creates access lists and a route map that uses them, reads them from the
 * routing service, then changes, moves and deletes.
 *
 * Safety: nothing uses the route map or the lists, so they don't affect any
 * routes.
 */
test('creates, changes, moves and deletes access lists and a route map with rare options', async ({ page }) => {
  test.setTimeout(240_000)
  const hasSourceVrf = await vyosHas(...MAP, 'rule', '10', 'match', 'source-vrf')
  await login(page)
  await page.goto('/policy/lists')

  await addList(page, 'IPv4 access list', 'Number', '10')
  await addAccessRule(page, '10', 'deny', async (drawer) => {
    await matches(drawer, SOURCE).selectOption('host')
    await textField(drawer, 'Address').fill('198.51.100.1')
  })
  await addAccessRule(page, '10', 'permit', async (drawer) => {
    await matches(drawer, SOURCE).selectOption('network')
    await textField(drawer, 'Network').fill('192.0.2.0/24')
    await expect(drawer.getByText(/^This is 192\.0\.2\.0\/24\./)).toBeVisible()
  })
  await addList(page, 'IPv4 access list', 'Number', '110')
  await addAccessRule(page, '110', 'permit', async (drawer) => {
    await matches(drawer, SOURCE).selectOption('any')
    await matches(drawer, 'Netmask of the route (destination)').selectOption('host')
    await textField(drawer, 'Netmask').fill('255.255.255.0')
  })
  await addList(page, 'IPv6 access list', 'Name', 'E2E-V6')
  await addAccessRule(page, 'E2E-V6', 'permit', async (drawer) => {
    await matches(drawer, SOURCE).selectOption('network')
    await textField(drawer, 'Network').fill('2001:db8::/32')
    await drawer.getByRole('checkbox', { name: 'Only this network, not the smaller ones inside' }).check()
  })

  await page.getByRole('link', { name: 'Route Maps' }).click()
  await addList(page, 'route map', 'Name', 'E2E-CALLED')
  await addList(page, 'route map', 'Name', 'E2E-RARE')
  let drawer = await openDrawer(page, 'Add rule to E2E-RARE')
  await choiceField(drawer, 'Action').selectOption('permit')
  await drawer.getByRole('button', { name: 'Match by access list or length' }).click()
  await choiceField(drawer, 'IPv4 access list').fill('10')
  await drawer.getByRole('button', { name: 'Match by neighbor, interface or VRF' }).click()
  await textField(drawer, 'BGP neighbor').fill('192.0.2.9')
  if (hasSourceVrf) await choiceField(drawer, 'From VRF').fill('default')
  else await expect(choiceField(drawer, 'From VRF')).toHaveCount(0)
  await textField(drawer, 'Set metric').fill('50')
  await drawer.getByRole('button', { name: 'Change the next hop' }).click()
  await choiceField(drawer, 'Set IPv4 next hop').fill('192.0.2.77')
  await drawer.getByRole('button', { name: 'Change large communities' }).click()
  await addToList(drawer, 'Add large communities', '64512:1:1', '64512:1:2')
  await drawer.getByRole('button', { name: 'Change extended communities' }).click()
  await addToList(drawer, 'Set route targets', '64512:100')
  await drawer.getByRole('button', { name: 'After a match' }).click()
  await choiceField(drawer, 'Also check route map').fill('E2E-CALLED')
  await textField(drawer, 'Continue with rule').fill('20')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add rule to E2E-RARE')
  await choiceField(drawer, 'Action').selectOption('permit')
  await textField(drawer, 'Description').fill('the rest')
  await queueDrawer(drawer)
  await commitPendingChanges(page, 60_000)

  await page.goto('/policy/route-maps')
  const routeMap = page.getByRole('group', { name: 'route map E2E-RARE' })
  await expect(tableRow(routeMap, 'access list 10')).toContainText('next hop 192.0.2.77')
  await expect(tableRow(routeMap, 'access list 10')).toContainText('go on with rule 20')

  // The routing service has them as they were meant.
  const accessLists = await showOutput('ip', 'access-list', '10')
  expect(accessLists).toMatch(/seq 10 deny +198\.51\.100\.1\n/)
  expect(accessLists).toMatch(/seq 20 permit 192\.0\.2\.0, wildcard bits 0\.0\.0\.255/)
  expect(await showOutput('ip', 'access-list', '110')).toMatch(/permit ip any host 255\.255\.255\.0/)
  expect(await showOutput('ipv6', 'access-list', 'E2E-V6')).toMatch(/permit 2001:db8::\/32 exact-match/)
  const bgp = (await showOutput('route-map', 'E2E-RARE')).split(/^(?=[A-Z0-9_]+:$)/m).find((part) => part.startsWith('BGP:'))
  for (const line of [
    'ip address 10',
    'peer 192.0.2.9',
    'metric 50',
    'ip next-hop 192.0.2.77',
    'large-community 64512:1:1 64512:1:2 additive',
    'extcommunity rt 64512:100',
    'Call E2E-CALLED',
    'Goto 20',
  ]) {
    expect(bgp).toContain(line)
  }

  // A rule that others go on with can't be moved.
  await page.getByRole('button', { name: 'Move up route map E2E-RARE rule 20' }).click()
  await expect(routeMap.getByText(/goes on with rule 20/)).toBeVisible()
  drawer = await openDrawer(page, 'Edit route map E2E-RARE rule 10')
  await textField(drawer, 'Continue with rule').fill('')
  await choiceField(drawer, 'Set IPv4 next hop').fill('peer-address')
  await drawer.getByRole('button', { name: 'Remove 64512:1:1', exact: true }).click()
  await queueDrawer(drawer)

  // Its uses are named before a list is deleted.
  await page.getByRole('link', { name: 'Lists', exact: true }).click()
  await page.getByRole('button', { name: 'Delete IPv4 access list 10', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Policy: Route map E2E-RARE rule 10')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Delete IPv4 access list 110', exact: true }).click()
  await page.getByRole('button', { name: 'Move down IPv4 access list 10 rule 10', exact: true }).click()
  await commitPendingChanges(page, 60_000)

  await page.goto('/policy/lists')
  const list = page.getByRole('group', { name: 'IPv4 access list 10' })
  await expect(tableRow(list, '192.0.2.0/24')).toBeVisible()
  expect(await configValue('policy', 'access-list', '10', 'rule', '30', 'source', 'host')).toBe('198.51.100.1')
  await expect(page.getByRole('group', { name: 'IPv4 access list 110' })).toHaveCount(0)
  const changed = await showOutput('route-map', 'E2E-RARE')
  expect(changed).toContain('ip next-hop peer-address')
  expect(changed).not.toContain('Goto')
  expect(changed).not.toContain('64512:1:1 ')

  await page.getByRole('link', { name: 'Route Maps' }).click()
  await page.getByRole('button', { name: 'Delete route map E2E-RARE', exact: true }).click()
  await commitPendingChanges(page, 60_000)
  await page.goto('/policy/route-maps')
  await expect(page.getByRole('group', { name: 'route map E2E-CALLED' })).toBeVisible()
  await expect(routeMap).toHaveCount(0)
})
