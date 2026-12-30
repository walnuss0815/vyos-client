import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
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
  vyosHas,
  vyosVersion,
} from './helpers'

const VETH = ['interfaces', 'virtual-ethernet']
const DUMMY = ['interfaces', 'dummy', 'dum87']
const TASK = ['system', 'task-scheduler', 'task', 'e2e-far']
const OSPF = ['protocols', 'ospf']
const PASSWORD = 'e2e-ldp-secret'
const MORE = '/protocols/more'

const portOf = (server: Server) => (server.address() as AddressInfo).port

/**
 * A second router in a network namespace of the same VM, at the other end of a
 * virtual cable, because VyOS runs LDP only once and outside of VRFs. VyOS runs
 * the script as a scheduled task. It asks from time to time whether it should
 * stop, and then removes everything.
 */
const farRouter = (address: string) => `
N=e2emp; IN="ip netns exec $N"
[ -e /run/frr/$N ] && exit
install -d -o frr -g frr /run/frr/$N /etc/frr/$N /var/lib/frr/$N
ip netns add $N; ip link set veth872 netns $N
$IN ip link set lo up; $IN ip link set veth872 up
$IN ip addr add 198.18.87.2/24 dev veth872
$IN ip addr add 10.255.87.2/32 dev lo; $IN ip addr add 203.0.113.87/32 dev lo
cat > /etc/frr/$N/frr.conf <<X
interface veth872
 ip ospf network point-to-point
 ip ospf hello-interval 1
 ip ospf dead-interval 4
exit
router ospf
 ospf router-id 10.255.87.2
 network 0.0.0.0/0 area 0
exit
mpls ldp
 router-id 10.255.87.2
 neighbor 10.255.87.1 password ${PASSWORD}
 address-family ipv4
  discovery transport-address 10.255.87.2
  label local allocate host-routes
  interface veth872
  exit
 exit-address-family
exit
X
for d in mgmtd zebra staticd ospfd ldpd; do $IN /usr/lib/frr/$d -N $N --daemon -A 127.0.0.1; done
sleep 2
$IN vtysh -N $N -f /etc/frr/$N/frr.conf
while curl -sf ${address}/running; do sleep 2; done
pkill -f -- "-N $N "
sleep 1
$IN ip link set veth872 netns 1
ip netns del $N
find /run/frr/$N /etc/frr/$N /var/lib/frr/$N -delete
curl -s ${address}/gone
`

let far: Server
let isRunning: boolean
let isStopping: boolean
let isGone: boolean

test.beforeEach(async () => {
  isRunning = false
  isStopping = false
  isGone = false
  far = createServer((request, response) => {
    if (request.url === '/gone') isGone = true
    if (request.url === '/running') {
      isRunning = true
      return void response.writeHead(isStopping ? 410 : 200).end()
    }
    // QEMU's address for the computer that this test runs on.
    response.end(isStopping ? '' : farRouter(`http://10.0.2.2:${portOf(far)}`))
  })
  await new Promise<void>((resolve) => far.listen(0, '127.0.0.1', () => resolve()))
})

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  test.setTimeout(400_000)
  isStopping = true
  if (isRunning) await expect.poll(() => isGone, { timeout: 30_000 }).toBe(true)
  far.close()
  await resetConfig([
    ['protocols', 'mpls'],
    ['protocols', 'segment-routing'],
    ['protocols', 'traffic-engineering'],
    OSPF,
    TASK,
  ])
  await resetConfig([[...VETH, 'veth871'], [...VETH, 'veth872'], DUMMY, ['policy', 'access-list', '87']])
})

/** Loads the page again until its live status is like this. */
async function expectNeighbor(page: Page, text: RegExp) {
  await expect(async () => {
    await page.goto(`${MORE}/mpls`)
    const status = page.getByRole('region', { name: 'Live status' })
    await expect(tableRow(status, text)).toBeVisible({ timeout: 8000 })
  }).toPass({ timeout: 120_000 })
}

/** Safety: only documentation and benchmark networks, and OSPF learns no default
 * route, so the REST API stays reachable. */
test('exchanges labels with another router over LDP', async ({ page }) => {
  test.setTimeout(420_000)
  await setConfig([
    [...VETH, 'veth871', 'peer-name', 'veth872'],
    [...VETH, 'veth871', 'address', '198.18.87.1/24'],
    [...VETH, 'veth872', 'peer-name', 'veth871'],
    [...DUMMY, 'address', '10.255.87.1/32'],
    [...OSPF, 'parameters', 'router-id', '10.255.87.1'],
    [...OSPF, 'interface', 'dum87', 'area', '0'],
    ...[
      ['area', '0'],
      ['network', 'point-to-point'],
      ['hello-interval', '1'],
      ['dead-interval', '4'],
    ].map((option) => [...OSPF, 'interface', 'veth871', ...option]),
    ['policy', 'access-list', '87', 'rule', '10', 'action', 'permit'],
    ['policy', 'access-list', '87', 'rule', '10', 'source', 'host', '10.255.87.2'],
    [...TASK, 'interval', '1m'],
    [...TASK, 'executable', 'path', '/usr/bin/curl'],
    [...TASK, 'executable', 'arguments', `-s http://10.0.2.2:${portOf(far)} | bash`],
  ])
  await login(page)

  await page.goto(MORE)
  await expect(tableRow(page, /^MPLS/)).toContainText('Not used')
  await page.getByRole('link', { name: 'MPLS', exact: true }).click()
  await page.getByRole('button', { name: 'Switch on LDP' }).click()
  let form = settingsForm(page, 'LDP')
  await textField(form, 'Router ID').fill('10.255.87.1')
  await choiceField(form, 'Transport address').fill('10.255.87.1')
  await addToList(form, 'Interfaces', 'veth871')
  await form.getByRole('button', { name: 'Queue changes' }).click()
  let drawer = await openDrawer(page, 'Add neighbor')
  await textField(drawer, 'Router ID').fill('10.255.87.2')
  await drawer.getByLabel(/^Password/).fill(PASSWORD)
  await textField(drawer, 'Lost after (seconds)').fill('60')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await expectNeighbor(page, /^10\.255\.87\.2Connected.*veth871/)
  await expect
    .poll(() => showOutput('mpls', 'table'), { timeout: 60_000 })
    .toMatch(/\d+ +LDP +198\.18\.87\.2 +implicit-null/)
  await page.getByRole('button', { name: 'Count the labels in use' }).click()
  await expect(page.getByText(/^2 labels from LDP in use$/)).toBeVisible()
  expect(await configValue('protocols', 'mpls', 'interface')).toBe('veth871')
  await page.goto('/config-tree/set-commands')
  const password = page.getByText(/protocols mpls ldp neighbor 10\.255\.87\.2 password/)
  await expect(password).toContainText('••••••••')
  await expect(password).not.toContainText(PASSWORD)

  // Another password: the neighbor is heard, but not connected.
  await page.goto(`${MORE}/mpls`)
  drawer = await openDrawer(page, 'Edit LDP neighbor 10.255.87.2')
  await drawer.getByLabel(/^Password/).fill('another')
  await queueDrawer(drawer)
  await commitPendingChanges(page)
  await expectNeighbor(page, /^10\.255\.87\.2Not connected.*veth871/)

  // The right one again, and only labels for one of the two addresses.
  drawer = await openDrawer(page, 'Edit LDP neighbor 10.255.87.2')
  await drawer.getByLabel(/^Password/).fill(PASSWORD)
  await queueDrawer(drawer)
  form = settingsForm(page, 'LDP')
  await form.getByRole('button', { name: 'Filters for IPv4', exact: true }).click()
  await choiceField(form, 'Accept labels for').fill('87')
  await form.getByRole('button', { name: 'Times for IPv4', exact: true }).click()
  await textField(form, 'Hello every (seconds)').fill('2')
  await textField(form, 'Not heard after (seconds)').fill('6')
  await form.getByRole('button', { name: 'Neighbors behind other routers, IPv4', exact: true }).click()
  await addToList(form, 'Connect to', '10.255.87.9')
  await form.getByRole('button', { name: 'More options', exact: true }).click()
  await form.getByRole('checkbox', { name: 'Only announce labels for complete paths' }).check()
  await queueSettings(form)
  form = settingsForm(page, 'MPLS')
  await textField(form, 'TTL of new labels').fill('99')
  await queueSettings(form)
  await commitPendingChanges(page)
  await expectNeighbor(page, /^10\.255\.87\.2Connected/)
  await expect
    .poll(() => showOutput('mpls', 'ldp', 'binding'), { timeout: 60_000 })
    .toMatch(/10\.255\.87\.2\/32 +10\.255\.87\.2 +\S+ +imp-null/)
  expect(await showOutput('mpls', 'ldp', 'binding')).toMatch(/203\.0\.113\.87\/32 +0\.0\.0\.0 +\S+ +- /)

  await page.getByRole('button', { name: 'Delete LDP neighbor 10.255.87.2' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /^Delete/ }).click()
  form = settingsForm(page, 'LDP')
  await choiceField(form, 'Accept labels for').fill('')
  await form.getByRole('button', { name: 'Remove 10.255.87.9' }).click()
  await queueSettings(form)
  await commitPendingChanges(page)
  expect(await configValue('protocols', 'mpls', 'ldp', 'discovery', 'hello-ipv4-interval')).toBe('2')

  await page.goto(`${MORE}/mpls`)
  await removeService(page, 'LDP')
  form = settingsForm(page, 'MPLS')
  await form.getByRole('button', { name: 'Remove veth871' }).click()
  await textField(form, 'TTL of new labels').fill('')
  await queueSettings(form)
  await commitPendingChanges(page)
  await page.goto(MORE)
  await expect(tableRow(page, /^MPLS/)).toContainText('Not used')
})

test('has SRv6 locators, segment lists and data for traffic engineering', async ({ page }) => {
  test.setTimeout(240_000)
  await setConfig([
    [...VETH, 'veth871', 'peer-name', 'veth872'],
    [...VETH, 'veth871', 'address', '198.18.87.1/24'],
    [...VETH, 'veth872', 'peer-name', 'veth871'],
  ])
  const sr = (...path: string[]) => ['protocols', 'segment-routing', ...path]
  const hasFormat = await vyosHas(...sr('srv6', 'locator', 'E2E', 'format'))
  const hasSource = await vyosHas(...sr('srv6', 'encapsulation', 'source-address'))
  const hasLists = await vyosHas(...sr('traffic-engineering', 'segment-list'))
  const hasLinks = await vyosHas('protocols', 'traffic-engineering', 'interface')
  await login(page)

  if (hasLinks) {
    await page.goto(`${MORE}/traffic-engineering`)
    let drawer = await openDrawer(page, 'Add admin group')
    await textField(drawer, 'Name').fill('E2E-SLOW')
    await textField(drawer, 'Bit').fill('3')
    await queueDrawer(drawer)
    drawer = await openDrawer(page, 'Add interface')
    await choiceField(drawer, 'Interface').fill('veth871')
    await textField(drawer, 'Cost').fill('20')
    await textField(drawer, 'Bandwidth (Mbit/s)').fill('1000')
    await textField(drawer, 'Can be reserved (Mbit/s)').fill('500')
    await addToList(drawer, 'Admin groups', 'E2E-SLOW')
    await queueDrawer(drawer)
    await expect(page.getByText(/Nobody hears about these links yet/)).toBeVisible()
  }

  await page.goto(`${MORE}/segment-routing`)
  let drawer = await openDrawer(page, 'Add locator')
  await textField(drawer, 'Name').fill('E2E')
  await textField(drawer, 'Prefix').fill('2001:db8:87::/48')
  await drawer.getByRole('button', { name: 'Use 32 and 16' }).click()
  await drawer.getByRole('checkbox', { name: 'Short segments (uSID)' }).check()
  if (hasFormat) await choiceField(drawer, 'Format').selectOption('usid-f3216')
  else await expect(choiceField(drawer, 'Format')).toHaveCount(0)
  await queueDrawer(drawer)
  await expect(page.getByText(/SRv6 needs at least one interface/)).toBeVisible()
  drawer = await openDrawer(page, 'Add interface')
  await choiceField(drawer, 'Interface').fill('veth871')
  await choiceField(drawer, 'Signature (HMAC)').selectOption('drop')
  await queueDrawer(drawer)
  await expect(page.getByText(/SRv6 needs at least one interface/)).toHaveCount(0)
  if (hasLists) {
    drawer = await openDrawer(page, 'Add segment list')
    await textField(drawer, 'Name').fill('E2E-WAY')
    let segment = await addEntry(drawer, 'segment')
    await textField(segment, 'Label').fill('16010')
    segment = await addEntry(drawer, 'segment')
    await choiceField(segment, 'Leads to').selectOption('adjacency')
    await textField(segment, 'From address').fill('198.18.87.1')
    await textField(segment, 'To address').fill('198.18.87.2')
    segment = await addEntry(drawer, 'segment')
    await choiceField(segment, 'Leads to').selectOption('prefix')
    await textField(segment, 'Its prefix').fill('10.255.87.2/32')
    await queueDrawer(drawer)
  } else {
    await expect(page.getByRole('region', { name: 'Segment lists' })).toHaveCount(0)
  }
  if (hasSource || hasLists) {
    const form = settingsForm(page, 'Segment routing')
    if (hasSource) await choiceField(form, 'Source address of SRv6 packets').fill('2001:db8:87::1')
    else await expect(choiceField(form, 'Source address of SRv6 packets')).toHaveCount(0)
    if (hasLists) await choiceField(form, 'Topology for segment lists').selectOption('OSPF')
    else await expect(choiceField(form, 'Topology for segment lists')).toHaveCount(0)
    await queueSettings(form)
  } else {
    await expect(settingsForm(page, 'Segment routing')).toHaveCount(0)
  }
  await commitPendingChanges(page)

  await expect(async () => {
    await page.goto(`${MORE}/segment-routing`)
    await expect(tableRow(page, /^E2E(?!-)/)).toContainText('Up', { timeout: 8000 })
  }).toPass({ timeout: 60_000 })
  // Only the oldest release can't change anything else as long as there is a locator.
  await expect(page.getByText(/rejects every later commit/)).toHaveCount((await vyosVersion(page)) === '2025.11' ? 1 : 0)
  if (hasLists) await expect(tableRow(page, 'E2E-WAY')).toContainText('16010, 198.18.87.1 → 198.18.87.2, 10.255.87.2/32')

  if (hasLists) {
    drawer = await openDrawer(page, 'Edit segment list E2E-WAY')
    await drawer.getByRole('button', { name: 'Remove segment 2' }).click()
    await textField(drawer, 'Label').first().fill('16011')
    await queueDrawer(drawer)
  }
  if (hasSource) {
    const form = settingsForm(page, 'Segment routing')
    await choiceField(form, 'Source address of SRv6 packets').fill('')
    await queueSettings(form)
  }
  await page.getByRole('button', { name: 'Delete SRv6 locator E2E' }).click()
  // VyOS keeps the required signature after the deletion, so the app asks for another commit first.
  const deleteInterface = page.getByRole('button', { name: 'Delete SRv6 interface veth871' })
  await deleteInterface.click()
  const question = page.getByRole('dialog')
  await expect(question.getByText(/keeps dropping packets with segments on veth871/)).toBeVisible()
  await question.getByRole('button', { name: 'Cancel' }).click()
  drawer = await openDrawer(page, 'Edit SRv6 interface veth871')
  await choiceField(drawer, 'Signature (HMAC)').selectOption('ignore')
  await queueDrawer(drawer)
  await expect(page.getByText(/SRv6 needs at least one interface/)).toHaveCount(0)
  if (hasLinks) {
    await page.goto(`${MORE}/traffic-engineering`)
    await page.getByRole('button', { name: 'Delete Traffic engineering interface veth871' }).click()
    await page.getByRole('button', { name: 'Delete admin group E2E-SLOW' }).click()
  }
  await commitPendingChanges(page)
  expect(await showOutput('segment-routing', 'srv6', 'locator')).not.toContain('E2E')

  await page.goto(`${MORE}/segment-routing`)
  await deleteInterface.click()
  await commitPendingChanges(page)
  expect(await configValue(...sr('interface', 'veth871'))).toBeUndefined()
  if (hasLists) {
    const list = sr('traffic-engineering', 'segment-list', 'E2E-WAY', 'index')
    expect(await configValue(...list, '10', 'mpls', 'label')).toBe('16011')
  }
})
