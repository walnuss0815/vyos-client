import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  addEntry,
  addToList,
  choiceField,
  commitPendingChanges,
  configValue,
  login,
  openDrawer,
  queueDrawer,
  queueSettings,
  removeService,
  resetConfig,
  setConfig,
  settingsForm,
  tableRow,
  textField,
} from './helpers'

const VETH = ['interfaces', 'virtual-ethernet']
const CGNAT = ['nat', 'cgnat']
const SOURCE_RULE = ['nat', 'source', 'rule', '9990']
const SYSLOG = ['system', 'syslog', 'remote', '100.64.30.200']
const CUSTOMER = '100.64.30.1'
const SERVER = '100.64.30.200'

// Leave nothing behind on the shared VM (see resetConfig). An empty `nat` node would
// change how tunnels work.
test.afterEach(async () => {
  await resetConfig([['nat'], SYSLOG])
  await resetConfig(['veth68', 'veth69'].map((name) => [...VETH, name]))
  await resetConfig([['vrf', 'name', 'e2e-cgnat']])
})

/** The connections of the customer to the server that come from this public address. */
async function connections(page: Page, publicAddress: string, protocol: string) {
  await page.goto('/diagnostics/connections')
  await textField(page, 'Address').fill(CUSTOMER)
  await page.getByRole('button', { name: 'Show connections' }).click()
  const rows = tableRow(page, SERVER).filter({ hasText: publicAddress }).filter({ hasText: protocol })
  await expect(rows.first()).toBeVisible({ timeout: 15_000 })
  return rows
}

/** Checks that the server sees this address, and that its answers arrive. */
async function expectAnswersTo(page: Page, publicAddress: string) {
  await page.goto('/diagnostics/traceroute')
  await textField(page, 'Target').fill(SERVER)
  await page.getByRole('button', { name: 'Trace route' }).click()
  await expect(tableRow(page, SERVER)).toContainText(/^1.*[\d.]+ ms$/, { timeout: 40_000 })
  await connections(page, publicAddress, 'icmp')
}

/** Checks the port that the log messages to the server come from. */
async function expectPort(page: Page, publicAddress: string, first: number, last: number) {
  await expect(async () => {
    const row = (await connections(page, publicAddress, 'udp')).first()
    const port = Number((await row.textContent())?.split(`${publicAddress}:`)[1].match(/^\d+/)?.[0])
    expect(port).toBeGreaterThanOrEqual(first)
    expect(port).toBeLessThanOrEqual(last)
  }).toPass({ timeout: 90_000 })
}

/**
 * The router is a customer itself, with an address of its own, and a VRF at the end
 * of a virtual cable is a server on the internet that only knows public addresses.
 *
 * Safety: only addresses that nothing else uses are translated.
 */
test('gives each customer a range of ports', async ({ page }) => {
  test.slow()
  await setConfig([
    ['vrf', 'name', 'e2e-cgnat', 'table', '1720'],
    [...VETH, 'veth68', 'peer-name', 'veth69'],
    [...VETH, 'veth69', 'peer-name', 'veth68'],
    [...VETH, 'veth68', 'address', `${CUSTOMER}/24`],
    [...VETH, 'veth69', 'address', `${SERVER}/24`],
    [...VETH, 'veth69', 'vrf', 'e2e-cgnat'],
    ['vrf', 'name', 'e2e-cgnat', 'protocols', 'static', 'route', '192.0.2.32/28', 'next-hop', CUSTOMER],
  ])

  await login(page)
  await page.goto('/nat/cgnat')
  let drawer = await openDrawer(page, 'Switch on CGNAT')
  await addToList(drawer, 'Addresses of the customers', '100.64.30.0/26')
  await addToList(drawer, 'Public addresses', '192.0.2.33/32')
  await expect(drawer.getByText('Too many customers: 64 need 2 public addresses, and there is 1.')).toBeVisible()
  await textField(drawer, 'Ports for each customer').fill('1000')
  await expect(drawer.getByText('Room for 64 customers')).toBeVisible()
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  // The second customer has the second thousand after 1024.
  await expectAnswersTo(page, '192.0.2.33')
  // Only now: VyOS doesn't translate connections that are older than CGNAT.
  await setConfig([[...SYSLOG, 'facility', 'all', 'level', 'debug']])
  await expectPort(page, '192.0.2.33', 2024, 3023)

  await page.goto('/nat/cgnat')
  drawer = await openDrawer(page, 'Edit CGNAT public pool public')
  await textField(drawer, 'Ports to give out').fill('10000-19999')
  await textField(drawer, 'Ports for each customer').fill('500')
  const range = await addEntry(drawer, 'range')
  await textField(range, 'Network or range').fill('192.0.2.40-192.0.2.43')
  await textField(range, 'Order').fill('1')
  await expect(drawer.getByText('Room for 100 customers: 20 on each of 5 addresses')).toBeVisible()
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add customer pool')
  await textField(drawer, 'Name').fill('guests')
  await addToList(drawer, 'Addresses of the customers', '100.64.31.0/30')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add public pool')
  await textField(drawer, 'Name').fill('guests')
  await textField(await addEntry(drawer, 'range'), 'Network or range').fill('192.0.2.33/32')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add CGNAT rule')
  await choiceField(drawer, 'Customers').selectOption('guests')
  await choiceField(drawer, 'Public addresses').selectOption('guests')
  await queueDrawer(drawer)
  await expect(page.getByText(/192\.0\.2\.33\/32 of pool \w+ and 192\.0\.2\.33\/32 of pool \w+ overlap/)).toBeVisible()
  drawer = await openDrawer(page, 'Edit CGNAT public pool guests')
  await textField(drawer, 'Ports to give out').fill('20000-60000')
  await queueDrawer(drawer)
  await expect(page.getByText('VyOS will reject the next commit')).toHaveCount(0)
  const form = settingsForm(page, 'CGNAT')
  await form.getByRole('checkbox', { name: 'Log the addresses and ports of all customers' }).check()
  await queueSettings(form)
  await commitPendingChanges(page)
  await expectAnswersTo(page, '192.0.2.40')
  await expectPort(page, '192.0.2.40', 10500, 10999)
  expect(await configValue(...CGNAT, 'rule', '20', 'source', 'pool')).toBe('guests')

  // Whichever was changed last wins, so the page warns until the rule is gone.
  await setConfig([
    [...SOURCE_RULE, 'outbound-interface', 'name', 'veth68'],
    [...SOURCE_RULE, 'translation', 'address', '192.0.2.45'],
  ])
  await expectAnswersTo(page, '192.0.2.45')
  await page.goto('/nat/cgnat')
  await expect(page.getByText(/^Source rule 9990 can also translate these customers/)).toBeVisible()
  await resetConfig([SOURCE_RULE])

  await page.goto('/nat/cgnat')
  await removeService(page, 'CGNAT')
  await commitPendingChanges(page)
  await page.goto('/nat/cgnat')
  await expect(page.getByRole('button', { name: 'Switch on CGNAT' })).toBeVisible()
})
