import { expect, test } from '@playwright/test'
import { login, resetConfig, setConfig, tableRow } from './helpers'

const SUBNET = ['service', 'dhcp-server', 'shared-network-name', 'E2E-SEARCH', 'subnet', '192.0.2.0/24']
const RESERVATION = [...SUBNET, 'static-mapping', 'searched-host']
const NAMESPACE = ['netns', 'name', 'e2e-search']
const RULE = ['firewall', 'ipv4', 'name', 'E2E-SEARCH', 'rule', '40']

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() =>
  resetConfig([
    ['service', 'dhcp-server'],
    ['firewall', 'ipv4', 'name', 'E2E-SEARCH'],
    ['interfaces', 'dummy', 'dum77'],
    NAMESPACE,
  ]),
)

test('finds a rule, an interface and a reservation, and opens them', async ({ page }) => {
  // VyOS needs an interface with an address in one of the subnets.
  await setConfig([
    ['interfaces', 'dummy', 'dum77', 'address', '192.0.2.1/24'],
    [...NAMESPACE, 'description', 'Search target'],
    [...RULE, 'action', 'accept'],
    [...RULE, 'description', 'Media server for guests'],
    [...SUBNET, 'subnet-id', '1'],
    [...RESERVATION, 'mac', '02:00:00:00:00:77'],
    [...RESERVATION, 'ip-address', '192.0.2.77'],
  ])
  await login(page)

  const field = page.getByRole('combobox', { name: 'Search', exact: true })
  const option = page.getByRole('dialog').getByRole('option')
  async function search(query: string) {
    await page.keyboard.press('Control+k')
    await field.fill(query)
  }

  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await field.fill('guests MEDIA')
  await expect(option).toHaveText([/^IPv4 E2E-SEARCH rule 40\s*Media server for guests$/])
  await field.press('Enter')
  await expect(page).toHaveURL(/\/firewall\/rulesets\/ipv4\/custom\/E2E-SEARCH$/)
  await expect(tableRow(page, 'Media server for guests')).toBeVisible()

  await search('eth1')
  await option.filter({ hasText: 'Ethernet port eth1' }).click()
  await expect(page).toHaveURL(/\/interfaces\/ethernet$/)
  await expect(page.getByRole('group', { name: 'Ethernet port eth1' })).toBeVisible()

  await search('192.0.2.77')
  await expect(option).toHaveText([/^E2E-SEARCH reservation searched-host\s*ip-address 192\.0\.2\.77$/])
  await field.press('Enter')
  await expect(page).toHaveURL(/\/service\/dhcp-server\/networks\/E2E-SEARCH$/)
  await expect(page.getByText('192.0.2.0/24').first()).toBeVisible()

  // Without a page of its own.
  await search('e2e-search target')
  await field.press('Enter')
  await expect(page.getByRole('button', { name: 'e2e-search', expanded: true })).toBeInViewport()
  await expect(page.getByText('Search target')).toBeVisible()

  // The key of the API is in the configuration.
  await search(process.env.E2E_VYOS_API_KEY!)
  await expect(page.getByText(/^Nothing found/)).toBeVisible()
  await expect(option).toHaveCount(0)
})
