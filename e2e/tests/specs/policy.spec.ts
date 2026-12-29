import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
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
    ['policy', 'route-map', 'E2E-MAP'],
    ['policy', 'prefix-list', 'E2E-PREFIXES'],
    ['policy', 'as-path-list', 'E2E-PATHS'],
    ['policy', 'community-list', 'E2E-COMMUNITIES'],
  ]),
)

async function addList(page: Page, kind: string, name: string, description = '') {
  const drawer = await openDrawer(page, `Add ${kind}`)
  await textField(drawer, 'Name').fill(name)
  await textField(drawer, 'Description').fill(description)
  await queueDrawer(drawer)
}

async function addRule(page: Page, list: string, action: string, fields: Record<string, string>) {
  const drawer = await openDrawer(page, `Add rule to ${list}`)
  await choiceField(drawer, 'Action').selectOption(action)
  for (const [label, value] of Object.entries(fields)) await textField(drawer, label).fill(value)
  await queueDrawer(drawer)
}

/**
 * Creates lists and a route map that uses them in one commit, then changes
 * and deletes in a second one.
 *
 * Safety: nothing refers to the route map, so it doesn't affect any routes.
 */
test('creates, changes and deletes lists and a route map through real VyOS commits', async ({ page }) => {
  await login(page)
  await page.goto('/policy/prefix-lists')
  const prefixList = page.getByRole('group', { name: 'IPv4 prefix list E2E-PREFIXES' })
  await addList(page, 'IPv4 prefix list', 'E2E-PREFIXES', 'made by a test')
  await addRule(page, 'E2E-PREFIXES', 'permit', {
    Prefix: '203.0.113.0/24',
    'Shortest length (ge)': '25',
    'Longest length (le)': '28',
  })
  await addRule(page, 'E2E-PREFIXES', 'deny', { Prefix: '0.0.0.0/0', 'Longest length (le)': '32' })

  await page.getByRole('link', { name: 'Lists', exact: true }).click()
  await addList(page, 'AS path list', 'E2E-PATHS')
  await addRule(page, 'E2E-PATHS', 'permit', { Expression: '^64512' })
  await addList(page, 'community list', 'E2E-COMMUNITIES')
  await addRule(page, 'E2E-COMMUNITIES', 'permit', { Expression: '64512:100' })

  await page.getByRole('link', { name: 'Route Maps' }).click()
  const routeMap = page.getByRole('group', { name: 'route map E2E-MAP' })
  await addList(page, 'route map', 'E2E-MAP')
  let drawer = await openDrawer(page, 'Add rule to E2E-MAP')
  await choiceField(drawer, 'Action').selectOption('permit')
  await choiceField(drawer, 'IPv4 prefix list').fill('E2E-PREFIXES')
  await choiceField(drawer, 'Community list').fill('E2E-COMMUNITIES')
  await textField(drawer, 'Set metric').fill('+10')
  await drawer.getByRole('button', { name: 'Change communities' }).click()
  await addToList(drawer, 'Add communities', 'no-export', '64512:1')
  await drawer.getByRole('button', { name: 'After a match' }).click()
  await drawer.getByRole('checkbox', { name: 'Continue with the next rule' }).check()
  await queueDrawer(drawer)
  await addRule(page, 'E2E-MAP', 'deny', { Description: 'the rest' })
  await commitPendingChanges(page)

  await page.goto('/policy/route-maps')
  await expect(tableRow(routeMap, 'E2E-PREFIXES')).toHaveText(
    /10\s*permit\s*prefix list E2E-PREFIXES, community list E2E-COMMUNITIES\s*metric \+10, add community .*go on with rule 20/,
  )
  await expect(tableRow(routeMap, 'the rest')).toHaveText(/20\s*deny\s*all routes/)

  // The replaced community has to go, and deny doesn't accept what is left
  // of "After a match".
  drawer = await openDrawer(page, 'Edit route map E2E-MAP rule 10')
  await choiceField(drawer, 'Action').selectOption('deny')
  await drawer.getByRole('checkbox', { name: 'Continue with the next rule' }).uncheck()
  await drawer.getByRole('button', { name: 'Remove 64512:1', exact: true }).click()
  await addToList(drawer, 'Add communities', '64512:2')
  await queueDrawer(drawer)
  await page.getByRole('button', { name: 'Delete route map E2E-MAP rule 20' }).click()

  await page.getByRole('link', { name: 'Prefix Lists' }).click()
  await expect(prefixList).toContainText('made by a test')
  await expect(tableRow(prefixList, '203.0.113.0/24')).toHaveText(/10\s*permit\s*203\.0\.113\.0\/24\s*25 to 28/)
  drawer = await openDrawer(page, 'Edit IPv4 prefix list E2E-PREFIXES rule 10')
  await textField(drawer, 'Shortest length (ge)').fill('')
  await textField(drawer, 'Longest length (le)').fill('')
  await queueDrawer(drawer)
  await page.getByRole('link', { name: 'Lists', exact: true }).click()
  await page.getByRole('button', { name: 'Delete AS path list E2E-PATHS', exact: true }).click()
  await commitPendingChanges(page)

  await page.goto('/policy/route-maps')
  await expect(tableRow(routeMap, 'E2E-PREFIXES')).toContainText('deny')
  await expect(tableRow(routeMap, 'E2E-PREFIXES')).toContainText('64512:2')
  await expect(tableRow(routeMap, 'E2E-PREFIXES')).toContainText('no-export')
  await expect(tableRow(routeMap, 'E2E-PREFIXES')).not.toContainText('64512:1')
  await expect(tableRow(routeMap, 'the rest')).toHaveCount(0)
  await page.goto('/policy/prefix-lists')
  await expect(tableRow(prefixList, '203.0.113.0/24')).toContainText('exact')
  await page.goto('/policy/lists')
  await expect(page.getByRole('group', { name: 'AS path list E2E-PATHS' })).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'community list E2E-COMMUNITIES' })).toBeVisible()
})
