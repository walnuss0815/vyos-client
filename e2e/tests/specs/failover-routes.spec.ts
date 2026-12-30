import type { Page } from '@playwright/test'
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
  setConfig,
  tableRow,
  textField,
} from './helpers'

const VETH = ['interfaces', 'virtual-ethernet']
const DUMMY = ['interfaces', 'dummy']
const VRF = ['vrf', 'name', 'e2efo']
const HOME = ['protocols', 'failover', 'route', '198.51.100.0/24']

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  // VyOS 2025.11 can't delete a VRF together with its static routes.
  await resetConfig([
    ['protocols', 'failover'],
    [...VRF, 'protocols', 'failover'],
    [...VRF, 'protocols', 'static'],
  ])
  await resetConfig([
    ...['veth71', 'veth72', 'veth73', 'veth74'].map((name) => [...VETH, name]),
    [...DUMMY, 'dum71'],
    [...DUMMY, 'dum72'],
  ])
  await resetConfig([VRF, ['vrf', 'name', 'e2eisp1'], ['vrf', 'name', 'e2eisp2']])
})

/** Loads the page again until the gateways of the default route are like this. */
async function expectGateways(page: Page, text: RegExp) {
  await expect(async () => {
    await page.goto('/protocols/failover?vrf=e2efo')
    await expect(tableRow(page, '0.0.0.0/0')).toContainText(text, { timeout: 8000 })
  }).toPass({ timeout: 90_000 })
}

/**
 * A VRF has two lines to the internet, over virtual cables to a VRF for each
 * provider. The first line fails behind its gateway, which still answers.
 *
 * Safety: outside of the VRF, there is only a route to a documentation network,
 * so the default route and the REST API stay as they are.
 */
test('changes to the second line, and creates, changes and deletes routes of a VRF', async ({ page }) => {
  test.setTimeout(300_000)
  await setConfig([
    [...VRF, 'table', '1810'],
    ...['1', '2'].flatMap((n) => {
      const [near, far] = n === '1' ? ['veth71', 'veth72'] : ['veth73', 'veth74']
      return [
        ['vrf', 'name', `e2eisp${n}`, 'table', `181${n}`],
        [...VETH, near, 'peer-name', far],
        [...VETH, near, 'address', `198.18.${n}.2/24`],
        [...VETH, near, 'vrf', 'e2efo'],
        [...VETH, far, 'peer-name', near],
        [...VETH, far, 'address', `198.18.${n}.1/24`],
        [...VETH, far, 'vrf', `e2eisp${n}`],
        [...DUMMY, `dum7${n}`, 'address', `203.0.113.${n}/32`],
        [...DUMMY, `dum7${n}`, 'vrf', `e2eisp${n}`],
      ]
    }),
  ])
  await login(page)

  await page.goto('/protocols/failover')
  let drawer = await openDrawer(page, 'Add failover route')
  await textField(drawer, 'Destination').fill('198.51.100.0/24')
  await drawer.getByRole('button', { name: 'Remove gateway 2' }).click()
  await choiceField(drawer, 'Gateway').selectOption('dhcp-interface')
  await choiceField(drawer, 'Interface with DHCP').fill('eth0')
  await addToList(drawer, 'Addresses to check', '10.0.2.2')
  await choiceField(drawer, 'Check with').selectOption('arp')
  await queueDrawer(drawer)

  await choiceField(page, 'VRF').selectOption('e2efo')
  drawer = await openDrawer(page, 'Add failover route')
  await expect(textField(drawer, 'Destination')).toHaveValue('0.0.0.0/0')
  for (const n of [1, 2]) {
    const gateway = drawer.getByRole('group', { name: `gateway ${n}`, exact: true })
    await textField(gateway, 'Address').fill(`198.18.${n}.1`)
    await choiceField(gateway, 'On interface').fill(n === 1 ? 'veth71' : 'veth73')
    await addToList(gateway, 'Addresses to check', `203.0.113.${n}`)
    await gateway.getByRole('button', { name: 'More options' }).click()
    await textField(gateway, 'Pause (seconds)').fill('2')
  }
  await expect(drawer.getByRole('checkbox', { name: 'Also add static routes to 203.0.113.1, 203.0.113.2' })).toBeChecked()
  await queueDrawer(drawer)

  await page.getByRole('link', { name: 'Static Routes' }).click()
  await expect(choiceField(page, 'VRF')).toHaveValue('e2efo')
  await expect(tableRow(page, '203.0.113.1/32')).toContainText('198.18.1.1 on veth71')
  drawer = await openDrawer(page, 'Add IPv6 route')
  await textField(drawer, 'Destination').fill('2001:db8:71::/48')
  await choiceField(drawer, 'Drop').selectOption('blackhole')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await expectGateways(page, /In use198\.18\.1\.1 on veth71, ping 203\.0\.113\.1Ready198\.18\.2\.1 on veth73/)
  await page.getByRole('link', { name: 'Live Routes' }).click()
  await expect(choiceField(page, 'VRF')).toHaveValue('e2efo')
  await expect(tableRow(page, '0.0.0.0/0 *')).toContainText('198.18.1.1 via veth71')
  await expect(tableRow(page, '2001:db8:71::/48')).toContainText('static')
  await page.goto('/protocols/failover')
  await expect(tableRow(page, '198.51.100.0/24')).toContainText('In useDHCP gateway on eth0, ARP 10.0.2.2')

  await resetConfig([[...DUMMY, 'dum71', 'address']])
  await expectGateways(page, /Not available198\.18\.1\.1 on veth71.*In use198\.18\.2\.1 on veth73/)

  drawer = await openDrawer(page, 'Edit failover route 0.0.0.0/0 in VRF e2efo')
  await drawer.getByRole('button', { name: 'Remove gateway 1' }).click()
  await textField(drawer, 'Order').fill('5')
  await choiceField(drawer, 'Check with').selectOption('arp')
  await choiceField(drawer, 'Succeeds if').selectOption('all-available')
  await drawer.getByRole('button', { name: 'Remove 203.0.113.2' }).click()
  await addToList(drawer, 'Addresses to check', '198.18.2.1')
  await queueDrawer(drawer)
  await page.getByRole('link', { name: 'Static Routes' }).click()
  await page.getByRole('button', { name: 'Delete static route 203.0.113.1/32 in VRF e2efo' }).click()
  await page.getByRole('button', { name: 'Delete static route 2001:db8:71::/48 in VRF e2efo' }).click()
  await page.getByRole('link', { name: 'Failover' }).click()
  // The choice of the last page would cancel the way to this one.
  await expect(page.getByRole('button', { name: 'Edit failover route 0.0.0.0/0 in VRF e2efo' })).toBeVisible()
  await choiceField(page, 'VRF').selectOption('')
  await page.getByRole('button', { name: 'Delete failover route 198.51.100.0/24' }).click()
  await commitPendingChanges(page)

  await expectGateways(page, /^0\.0\.0\.0\/0Default routeIn use198\.18\.2\.1 on veth73, ARP 198\.18\.2\.1no default route/)
  const gateway = [...VRF, 'protocols', 'failover', 'route', '0.0.0.0/0', 'next-hop', '198.18.2.1']
  expect(await configValue(...gateway, 'metric')).toBe('5')
  expect(await configValue(...gateway, 'check', 'policy')).toBe('all-available')
  await page.getByRole('link', { name: 'Static Routes' }).click()
  await expect(tableRow(page, '203.0.113.2/32')).toBeVisible()
  await expect(tableRow(page, '203.0.113.1/32')).toHaveCount(0)
  await expect(page.getByText('No IPv6 static routes yet.')).toBeVisible()

  await page.getByRole('link', { name: 'Failover' }).click()
  await page.getByRole('button', { name: 'Delete failover route 0.0.0.0/0 in VRF e2efo' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('link', { name: 'Static Routes' }).click()
  await page.getByRole('button', { name: 'Delete static route 203.0.113.2/32 in VRF e2efo' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await commitPendingChanges(page, 60_000)
  await page.goto('/protocols/failover?vrf=e2efo')
  await expect(page.getByText('No failover routes yet.')).toBeVisible()
  await page.goto('/protocols/static?vrf=e2efo')
  await expect(page.getByText('No IPv4 static routes yet.')).toBeVisible()
  await page.goto('/protocols/failover')
  await expect(page.getByText('No failover routes yet.')).toBeVisible()
  expect(await configValue(...HOME, 'dhcp-interface')).toBeUndefined()
})
