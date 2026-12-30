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
  showOutput,
  tableRow,
  textField,
} from './helpers'

const VETH = ['interfaces', 'virtual-ethernet']
const VXLAN = ['interfaces', 'vxlan']
const STATIC = ['protocols', 'static']
const BFD = ['protocols', 'bfd']
const IGMP = ['protocols', 'igmp-proxy']

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  await resetConfig([
    [...STATIC, 'route', '203.0.113.0/24'],
    [...STATIC, 'arp'],
    [...STATIC, 'neighbor-proxy'],
    BFD,
    IGMP,
    [...VXLAN, 'vxlan81'],
    [...VXLAN, 'vxlan82'],
  ])
  await resetConfig(['veth81', 'veth82', 'veth83', 'veth84'].map((name) => [...VETH, name]))
  await resetConfig([
    ['vrf', 'name', 'e2enear'],
    ['vrf', 'name', 'e2efar'],
  ])
})

/** A virtual cable from the router to a VRF of its own. */
const cable = (near: string, far: string, net: string, vrf: string, table: string) => [
  ['vrf', 'name', vrf, 'table', table],
  [...VETH, near, 'peer-name', far],
  [...VETH, near, 'address', `${net}.1/24`],
  [...VETH, far, 'peer-name', near],
  [...VETH, far, 'address', `${net}.2/24`],
  [...VETH, far, 'vrf', vrf],
]

/** Loads the page again until a row is like this. */
async function expectRow(page: Page, address: string, row: string | RegExp, text: string | RegExp) {
  await expect(async () => {
    await page.goto(address)
    await expect(tableRow(page, row).first()).toContainText(text, { timeout: 8000 })
  }).toPass({ timeout: 90_000 })
}

/**
 * A static route goes to a VRF and is watched with BFD: it disappears when the
 * other side stops answering, although the cable is still there.
 *
 * Safety: only documentation and benchmark networks, so the default route and
 * the REST API stay as they are.
 */
test('drops a route when BFD notices a loss, and keeps fixed ARP entries', async ({ page }) => {
  test.setTimeout(300_000)
  await setConfig(cable('veth81', 'veth82', '198.18.81', 'e2efar', '1881'))
  await login(page)

  await page.goto('/protocols/more')
  await expect(tableRow(page, 'BFD')).toContainText('Not used')
  await page.getByRole('link', { name: 'BFD' }).click()
  await expect(page.getByText('No neighbors are watched.')).toBeVisible()
  let drawer = await openDrawer(page, 'Add profile')
  await textField(drawer, 'Name').fill('e2e')
  await textField(drawer, 'Send every (ms)').fill('200')
  await textField(drawer, 'Receive every (ms)').fill('200')
  await textField(drawer, 'Lost packets').fill('5')
  await expect(drawer.getByText(/noticed after 1000 ms/)).toBeVisible()
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add peer')
  await textField(drawer, 'Address').fill('198.18.81.1')
  await choiceField(drawer, 'Profile').fill('e2e')
  await choiceField(drawer, 'On interface').fill('veth82')
  await choiceField(drawer, 'VRF').fill('e2efar')
  await queueDrawer(drawer)

  await page.goto('/protocols/static')
  drawer = await openDrawer(page, 'Add IPv4 route')
  await textField(drawer, 'Destination').fill('203.0.113.0/24')
  const hop = await addEntry(drawer, 'next hop')
  await textField(hop, 'Address').fill('198.18.81.2')
  await hop.getByRole('button', { name: 'More options' }).click()
  await hop.getByRole('checkbox', { name: 'Watch the next hop with BFD' }).check()
  await choiceField(hop, 'BFD profile').fill('e2e')
  await expect(hop.getByRole('link', { name: 'Protocols › More › BFD' })).toBeVisible()
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  const status = page.getByRole('region', { name: 'Live status' })
  await expectRow(page, '/protocols/more/bfd', /^198\.18\.81\.2/, /Up.*route or protocol/)
  await expect(tableRow(status, /^198\.18\.81\.1/)).toContainText(/Up.*VRF e2efar.*peer below/)
  expect(await showOutput('ip', 'route', '203.0.113.0/24')).toContain('via veth81')

  // The other side is still there, but no longer answers BFD.
  await page.getByRole('button', { name: 'Delete BFD peer 198.18.81.1' }).click()
  drawer = await openDrawer(page, 'Add peer')
  await textField(drawer, 'Address').fill('2001:db8:81::2')
  await choiceField(drawer, 'Own address').fill('2001:db8:81::1')
  await drawer.getByRole('checkbox', { name: 'Other routers are in between' }).check()
  await textField(drawer, 'Lost packets').fill('4')
  await drawer.getByRole('button', { name: 'More options' }).click()
  await drawer.getByRole('checkbox', { name: 'Wait for the neighbor to start' }).check()
  await textField(drawer, 'Lowest TTL').fill('250')
  await drawer.getByRole('checkbox', { name: 'Disabled' }).check()
  await queueDrawer(drawer)

  await page.goto('/interfaces/neighbors')
  drawer = await openDrawer(page, 'Make fixed 198.18.81.2 on veth81')
  const mac = await textField(drawer, 'MAC address').inputValue()
  expect(mac).toMatch(/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/)
  await textField(drawer, 'Description').fill('E2E far side')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Make fixed 10.0.2.2 on eth0')
  await expect(drawer.getByText(/gateway of the default route/)).toBeVisible()
  await drawer.getByRole('button', { name: 'Cancel' }).click()
  drawer = await openDrawer(page, 'Add fixed entry')
  await textField(drawer, 'Address').fill('198.18.81.50')
  await choiceField(drawer, 'Interface').fill('veth81')
  await textField(drawer, 'MAC address').fill('02:00:00:00:81:50')
  await queueDrawer(drawer)
  for (const address of ['198.18.81.60', '2001:db8:81::60']) {
    drawer = await openDrawer(page, 'Add address')
    await textField(drawer, 'Address').fill(address)
    await addToList(drawer, 'Answer on', 'veth81')
    await queueDrawer(drawer)
  }
  await commitPendingChanges(page)

  await expectRow(page, '/protocols/more/bfd', /^198\.18\.81\.2/, /Down.*stopped answering/)
  await expect(tableRow(status, '2001:db8:81::2')).toContainText('Disabled')
  expect(await showOutput('ip', 'route', '203.0.113.0/24')).toContain('not in table')

  await expectRow(page, '/interfaces/neighbors', '198.18.81.50', 'Fixed')
  expect(await showOutput('arp')).toMatch(/198\.18\.81\.2 +veth81 +\S+ +PERMANENT/)
  const fixed = page.getByRole('region', { name: 'Fixed ARP entries' })
  await expect(tableRow(fixed, '198.18.81.2')).toContainText('E2E far side')
  await expect(fixed.getByText('Not active')).toHaveCount(0)
  await page.getByRole('button', { name: 'Delete fixed ARP entry 198.18.81.2 on veth81' }).click()
  drawer = await openDrawer(page, 'Edit fixed ARP entry 198.18.81.50 on veth81')
  await textField(drawer, 'MAC address').fill('02:00:00:00:81:51')
  await queueDrawer(drawer)
  await page.getByRole('button', { name: 'Delete neighbor proxy 198.18.81.60' }).click()
  await expect(page.getByRole('dialog')).toContainText('last IPv4 address')
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
  drawer = await openDrawer(page, 'Edit neighbor proxy 2001:db8:81::60')
  await addToList(drawer, 'Answer on', 'eth1')
  await queueDrawer(drawer)

  await page.goto('/protocols/more/bfd')
  drawer = await openDrawer(page, 'Edit BFD peer 2001:db8:81::2')
  await drawer.getByRole('checkbox', { name: 'Other routers are in between' }).uncheck()
  await drawer.getByRole('checkbox', { name: 'Echo mode' }).check()
  await textField(drawer, 'Lost packets').fill('')
  await textField(drawer, 'Echo packets every (ms)').fill('100')
  await queueDrawer(drawer)
  await page.getByRole('button', { name: 'Delete BFD profile e2e' }).click()
  const question = page.getByRole('dialog')
  await expect(question).toContainText('Protocols: Static route 203.0.113.0/24')
  await question.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.goto('/protocols/static')
  await page.getByRole('button', { name: 'Delete static route 203.0.113.0/24' }).click()
  await commitPendingChanges(page)

  const peer = [...BFD, 'peer', '2001:db8:81::2']
  expect(await configValue(...peer, 'source', 'address')).toBe('2001:db8:81::1')
  expect(await configValue(...peer, 'minimum-ttl')).toBeUndefined()
  expect(await configValue(...peer, 'interval', 'echo-interval')).toBe('100')
  await expectRow(page, '/interfaces/neighbors', '198.18.81.50', '02:00:00:00:81:51')
  expect(await showOutput('arp')).not.toMatch(/198\.18\.81\.2 .*PERMANENT/)
  await expect(tableRow(page, '2001:db8:81::60')).toContainText('eth1')
  await page.getByRole('button', { name: 'Delete fixed ARP entry 198.18.81.50 on veth81' }).click()
  await page.getByRole('button', { name: 'Delete neighbor proxy 2001:db8:81::60' }).click()
  await page.goto('/protocols/more/bfd')
  await expect(page.getByText('No profiles yet.')).toBeVisible()
  await expect(tableRow(page.getByRole('region', { name: 'Peers' }), '2001:db8:81::2')).toContainText('echo mode')
  await page.getByRole('button', { name: 'Delete BFD peer 2001:db8:81::2' }).click()
  await commitPendingChanges(page)

  await page.goto('/interfaces/neighbors')
  await expect(page.getByText('No fixed ARP entries yet.')).toBeVisible()
  await expect(page.getByText('The router answers for no other addresses.')).toBeVisible()
  expect(await showOutput('arp')).not.toMatch(/198\.18\.81\.(2|50) .*PERMANENT/)
  await page.goto('/protocols/more/bfd')
  await expect(page.getByText('No peers yet.')).toBeVisible()
})

/**
 * The provider and the living room are VRFs. VXLAN makes them send and request
 * a real multicast group, because it has no other sender or receiver here.
 */
test('forwards multicast from the provider to a network that asks for it', async ({ page }) => {
  test.setTimeout(240_000)
  await setConfig([
    ...cable('veth81', 'veth82', '198.18.81', 'e2efar', '1881'),
    ...cable('veth83', 'veth84', '198.18.83', 'e2enear', '1883'),
  ])
  await login(page)
  await page.goto('/protocols/more/igmp-proxy')
  await page.getByRole('button', { name: 'Switch on IGMP proxy' }).click()
  let form = settingsForm(page, 'IGMP proxy')
  const entry = (n: number) => form.getByRole('group', { name: `interface ${n}`, exact: true })
  await choiceField(entry(1), 'Interface').fill('veth81')
  await addToList(entry(1), 'Senders in other networks', '192.0.2.0/24')
  await choiceField(entry(2), 'Interface').fill('veth83')
  await form.getByRole('button', { name: 'Queue changes' }).click()
  await commitPendingChanges(page)

  const status = page.getByRole('region', { name: 'Live status' })
  await expect(async () => {
    await page.goto('/protocols/more/igmp-proxy')
    await expect(status.getByText('Nobody watches anything now.')).toBeVisible({ timeout: 8000 })
  }).toPass({ timeout: 60_000 })

  const vxlan = (name: string, vni: string, source: string) =>
    [
      ['vni', vni],
      ['mtu', '1400'],
      ['group', '239.81.0.1'],
      ['source-interface', source],
      ['parameters', 'ip', 'ttl', '16'],
    ].map((option) => [...VXLAN, name, ...option])
  await setConfig(vxlan('vxlan82', '82', 'veth84'))
  await expect(async () => {
    await page.goto('/protocols/more/igmp-proxy')
    await expect(status.getByText('239.81.0.1')).toBeVisible({ timeout: 8000 })
  }).toPass({ timeout: 60_000 })
  await setConfig([...vxlan('vxlan81', '81', 'veth82'), [...VXLAN, 'vxlan81', 'address', '198.18.90.1/24']])
  await expectRow(page, '/protocols/more/igmp-proxy', /^veth83/, /nothing.+ in \d+ packets?/)
  await expect(tableRow(status, /^veth81/)).toContainText(/Provider.+ in \d+ packets?.*nothing/)

  form = settingsForm(page, 'IGMP proxy')
  await entry(2).getByRole('button', { name: 'More options' }).click()
  await addToList(entry(2), 'Only these channels', '239.99.0.0/16')
  await textField(entry(2), 'Lowest TTL').fill('2')
  await addToList(entry(2), 'Devices in other networks', '198.51.100.0/24')
  await form.getByRole('checkbox', { name: 'Leave channels slowly' }).check()
  await queueSettings(form)
  await page.getByRole('button', { name: 'Pause IGMP proxy' }).click()
  await commitPendingChanges(page)

  await page.goto('/protocols/more/igmp-proxy')
  await expect(page.getByText('The IGMP proxy is paused.')).toBeVisible()
  await expect(textField(entry(2), 'Lowest TTL')).toHaveValue('2')
  expect(await configValue(...IGMP, 'interface', 'veth83', 'whitelist')).toBe('239.99.0.0/16')
  await page.getByRole('button', { name: 'Resume IGMP proxy' }).click()
  await commitPendingChanges(page)

  // It joins no group that isn't in the list.
  await expect(async () => {
    await page.goto('/protocols/more/igmp-proxy')
    await expect(status.getByText('Nobody watches anything now.')).toBeVisible({ timeout: 8000 })
  }).toPass({ timeout: 60_000 })
  await removeService(page, 'IGMP proxy')
  await commitPendingChanges(page)
  await page.goto('/protocols/more')
  await expect(tableRow(page, 'IGMP proxy')).toContainText('Not used')
})
