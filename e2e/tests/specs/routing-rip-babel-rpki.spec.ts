import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { createServer as createTcpServer, type AddressInfo, type Server as TcpServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Locator, Page } from '@playwright/test'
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
import { pemBody } from './vpnKeys'

const VETH = ['interfaces', 'virtual-ethernet']
const TASK = ['system', 'task-scheduler', 'task', 'e2e-far']
const KEY = 'e2e-rip-secret'
const MORE = '/protocols/more'

const portOf = (server: Server | TcpServer) => (server.address() as AddressInfo).port
const listen = (server: Server | TcpServer) =>
  new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))

/**
 * A second router in a network namespace of the same VM, at the other end of a
 * virtual cable: VyOS runs RIP and Babel only once and outside of VRFs, so the
 * script starts the routing service again. VyOS runs it as a scheduled task.
 * It reports the routes that it has learned until it is told to stop, and then
 * removes everything.
 */
const farRouter = (address: string) => `
N=e2efar; IN="ip netns exec $N"
[ -e /run/frr/$N ] && exit
install -d -o frr -g frr /run/frr/$N /etc/frr/$N /var/lib/frr/$N
ip netns add $N; ip link set veth82 netns $N
$IN ip link set lo up; $IN ip link set veth82 up
$IN ip addr add 198.18.81.2/24 dev veth82; $IN ip addr add 2001:db8:81::2/64 dev veth82 nodad
cat > /etc/frr/$N/frr.conf <<X
key chain k
 key 7
  key-string ${KEY}
 exit
exit
ip route 203.0.113.0/25 blackhole
ip route 203.0.113.128/25 blackhole
ipv6 route 2001:db8:113::/48 blackhole
ipv6 route 2001:db8:114::/48 blackhole
interface veth82
 ip rip authentication mode md5
 ip rip authentication key-chain k
exit
router rip
 network veth82
 redistribute static
 timers basic 5 15 10
exit
router ripng
 network veth82
 redistribute static
 timers basic 5 15 10
exit
router babel
 network veth82
 redistribute ipv4 static
 redistribute ipv6 static
exit
X
for d in mgmtd zebra staticd ripd ripngd babeld; do $IN /usr/lib/frr/$d -N $N --daemon -A 127.0.0.1; done
sleep 2
$IN vtysh -N $N -f /etc/frr/$N/frr.conf
while { $IN vtysh -N $N -c "show ip route"; $IN vtysh -N $N -c "show ipv6 route"; } | curl -sf --data-binary @- ${address}; do sleep 2; done
pkill -f -- "-N $N "
sleep 1
$IN ip link set veth82 netns 1
ip netns del $N
find /run/frr/$N /etc/frr/$N /var/lib/frr/$N -delete
curl -s ${address}/gone
`

let far: Server
let farRoutes: string
let isStopping: boolean
let isGone: boolean

test.beforeEach(async () => {
  farRoutes = ''
  isStopping = false
  isGone = false
  far = createServer((request, response) => {
    if (request.url === '/gone') isGone = true
    // QEMU's address for the computer that this test runs on.
    if (request.method === 'GET') return void response.end(isStopping ? '' : farRouter(`http://10.0.2.2:${portOf(far)}`))
    let body = ''
    request.on('data', (chunk) => (body += chunk))
    request.on('end', () => {
      farRoutes = body
      response.writeHead(isStopping ? 410 : 200).end()
    })
  })
  await listen(far)
})

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  test.setTimeout(400_000)
  isStopping = true
  if (farRoutes) await expect.poll(() => isGone, { timeout: 30_000 }).toBe(true)
  far.close()
  await resetConfig([['protocols', 'rip'], ['protocols', 'ripng'], ['protocols', 'babel'], ['protocols', 'rpki'], TASK])
  await resetConfig([
    [...VETH, 'veth81'],
    [...VETH, 'veth82'],
    ['policy', 'prefix-list', 'E2E-FAR'],
    ['policy', 'prefix-list', 'E2E-SECOND'],
    ['policy', 'prefix-list6', 'E2E-FAR6'],
    ['policy', 'route-map', 'E2E-RPKI'],
    ['vrf', 'name', 'e2efar'],
    ['pki', 'openssh', 'e2e-cache'],
  ])
})

const prefixList = (node: string, name: string, prefix: string) => [
  ['policy', node, name, 'rule', '10', 'action', 'permit'],
  ['policy', node, name, 'rule', '10', 'prefix', prefix],
]

/** Loads the page again until its live status is like this. */
async function expectNeighbor(page: Page, address: string, text: RegExp) {
  await expect(async () => {
    await page.goto(address)
    const status = page.getByRole('region', { name: 'Live status' })
    await expect(tableRow(status, text)).toBeVisible({ timeout: 8000 })
  }).toPass({ timeout: 90_000 })
}

/** Opens a group of fields. Hints can contain its name too. */
const unfold = (form: Locator, group: string) => form.getByRole('button', { name: group, exact: true }).click()

/** Goes to another page below More without loading the app again, which would
 * drop queued passwords. */
async function openMore(page: Page, name: string) {
  await page.getByRole('main').getByRole('link', { name: 'More', exact: true }).last().click()
  await page.getByRole('link', { name, exact: true }).click()
}

const expectRoute = (path: string[], text: string, isThere = true) =>
  expect.poll(async () => (await showOutput(...path)).includes(text), { timeout: 60_000 }).toBe(isThere)

/** Safety: only documentation and benchmark networks, and nothing announces a
 * default route to the router, so the REST API stays reachable. */
test('exchanges filtered routes with another router over RIP, RIPng and Babel', async ({ page }) => {
  test.setTimeout(420_000)
  await setConfig([
    [...VETH, 'veth81', 'peer-name', 'veth82'],
    [...VETH, 'veth81', 'address', '198.18.81.1/24'],
    [...VETH, 'veth81', 'address', '2001:db8:81::1/64'],
    [...VETH, 'veth82', 'peer-name', 'veth81'],
    ...prefixList('prefix-list', 'E2E-FAR', '203.0.113.0/25'),
    ...prefixList('prefix-list', 'E2E-SECOND', '203.0.113.128/25'),
    ...prefixList('prefix-list6', 'E2E-FAR6', '2001:db8:113::/48'),
    [...TASK, 'interval', '1m'],
    [...TASK, 'executable', 'path', '/usr/bin/curl'],
    [...TASK, 'executable', 'arguments', `-s http://10.0.2.2:${portOf(far)} | bash`],
  ])
  await login(page)

  await page.goto(MORE)
  await expect(tableRow(page, /^RIP(?!ng)/)).toContainText('Not used')
  await page.getByRole('link', { name: 'RIP', exact: true }).click()
  await page.getByRole('button', { name: 'Switch on RIP' }).click()
  let drawer = await openDrawer(page, 'Add interface')
  await choiceField(drawer, 'Interface').fill('veth81')
  await choiceField(drawer, 'Method').selectOption('md5')
  const key = await addEntry(drawer, 'key')
  await textField(key, 'Key ID').fill('7')
  await key.getByLabel(/^Key(?! ID)/).fill(KEY)
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add source to Redistribution')
  await choiceField(drawer, 'Source').selectOption('connected')
  await textField(drawer, 'Metric').fill('4')
  await queueDrawer(drawer)
  let form = settingsForm(page, 'RIP')
  await unfold(form, 'Filters')
  let filter = await addEntry(form, 'interface')
  await choiceField(filter, 'Interface').fill('veth81')
  await choiceField(filter, 'Prefix list, accepted routes').fill('E2E-FAR')
  await unfold(form, 'Networks and neighbors')
  await addToList(form, 'Announce always', '198.51.100.0/24')
  await unfold(form, 'Distance')
  const distance = await addEntry(form, 'network')
  await textField(distance, 'Neighbors in').fill('198.18.81.0/24')
  await textField(distance, 'Distance').fill('140')
  await unfold(form, 'Timers')
  await textField(form, 'Announce every (seconds)').fill('5')
  await textField(form, 'Route lost after (seconds)').fill('15')
  await queueSettings(form)

  await openMore(page, 'RIPng')
  await page.getByRole('button', { name: 'Switch on RIPng' }).click()
  drawer = await openDrawer(page, 'Add interface')
  await choiceField(drawer, 'Interface').fill('veth81')
  await queueDrawer(drawer)
  form = settingsForm(page, 'RIPng')
  await unfold(form, 'Filters')
  filter = await addEntry(form, 'interface')
  await choiceField(filter, 'Interface').fill('veth81')
  await choiceField(filter, 'Prefix list, accepted routes').fill('E2E-FAR6')
  await unfold(form, 'Networks')
  await addToList(form, 'Announce always', '2001:db8:201::/48')
  await addToList(form, 'Summaries', '2001:db8:200::/40')
  await queueSettings(form)
  await commitPendingChanges(page)

  await expect.poll(() => farRoutes, { timeout: 120_000 }).toContain('203.0.113.0/25')
  await expectRoute(['ip', 'route', 'rip'], '203.0.113.0/25 [140/2] via 198.18.81.2')
  await expectRoute(['ipv6', 'route', 'ripng'], '2001:db8:113::/48')
  expect(await showOutput('ip', 'route', 'rip')).not.toContain('203.0.113.128/25')
  expect(await showOutput('ipv6', 'route', 'ripng')).not.toContain('2001:db8:114::/48')
  await expect.poll(() => farRoutes, { timeout: 60_000 }).toMatch(/R>\* 10\.0\.2\.0\/24 \[120\/5\][^]*R>\* 198\.51\.100\.0\/24/)
  await expect.poll(() => farRoutes, { timeout: 60_000 }).toContain('2001:db8:200::/40')
  expect(farRoutes).not.toContain('2001:db8:201::/48')
  await expectNeighbor(page, `${MORE}/rip`, /^198\.18\.81\.2.*ago/)
  await expectNeighbor(page, `${MORE}/ripng`, /^fe80::.*ago/)

  // Another key: the neighbor is refused and its route is gone.
  await page.goto(`${MORE}/rip`)
  drawer = await openDrawer(page, 'Edit RIP interface veth81')
  await drawer.getByLabel(/^Key(?! ID)/).fill('another')
  await choiceField(drawer, 'Receive version').selectOption('2')
  await queueDrawer(drawer)
  form = settingsForm(page, 'RIP')
  await addToList(form, 'Interfaces', 'eth1')
  await queueSettings(form)
  await openMore(page, 'Babel')
  await page.getByRole('button', { name: 'Switch on Babel' }).click()
  drawer = await openDrawer(page, 'Add interface')
  await choiceField(drawer, 'Interface').fill('veth81')
  await choiceField(drawer, 'Type').selectOption('wired')
  await textField(drawer, 'Cost').fill('120')
  await unfold(drawer, 'Times and split horizon')
  await textField(drawer, 'Hello every (ms)').fill('1000')
  await unfold(drawer, 'Delay')
  await drawer.getByRole('checkbox', { name: 'Measure the delay' }).check()
  await unfold(drawer, 'Radio channel')
  await choiceField(drawer, 'Channel').fill('7')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add source to IPv4 redistribution')
  await choiceField(drawer, 'Source').selectOption('connected')
  await queueDrawer(drawer)
  form = settingsForm(page, 'Babel')
  await unfold(form, 'Filters for IPv4')
  await choiceField(form, 'Prefix list, accepted routes').fill('E2E-SECOND')
  await queueSettings(form)
  await commitPendingChanges(page)

  await expectRoute(['ip', 'route', 'babel'], '203.0.113.128/25')
  await expectRoute(['ip', 'route', 'rip'], '203.0.113.0/25', false)
  expect(await showOutput('ip', 'route', 'babel')).not.toContain('203.0.113.0/25')
  await expectNeighbor(page, `${MORE}/rip`, /^198\.18\.81\.2.*ago[1-9]/)
  await expectNeighbor(page, `${MORE}/babel`, /^fe80::.*veth81Connected/)
  await expect.poll(() => farRoutes, { timeout: 60_000 }).toMatch(/A>\* 10\.0\.2\.0\/24/)
  expect(await configValue('protocols', 'rip', 'interface', 'veth81', 'authentication', 'md5', '7', 'password')).toBe('another')
  await page.goto('/config-tree/set-commands')
  await expect(page.getByText(/protocols rip interface veth81 authentication md5 7 password/)).toContainText('••••••••')
  await expect(page.getByText(/protocols rip interface veth81 authentication md5 7 password/)).not.toContainText('another')

  await page.goto(`${MORE}/rip`)
  drawer = await openDrawer(page, 'Edit RIP interface veth81')
  await choiceField(drawer, 'Method').selectOption('')
  await queueDrawer(drawer)
  form = settingsForm(page, 'RIP')
  await form.getByRole('button', { name: 'Remove network 1' }).click()
  await form.getByRole('button', { name: 'Remove interface 1' }).click()
  await queueSettings(form)
  await page.goto(`${MORE}/ripng`)
  await removeService(page, 'RIPng')
  await page.goto(`${MORE}/babel`)
  await page.getByRole('button', { name: 'Delete Babel, IPv4 redistribution of connected' }).click()
  await page.getByRole('button', { name: 'Delete Babel interface veth81' }).click()
  await commitPendingChanges(page)
  expect(await showOutput('ip', 'route', 'babel')).not.toContain('203.0.113.128/25')
  expect(await configValue('protocols', 'rip', 'interface', 'veth81', 'receive', 'version')).toBe('2')
  expect(await configValue('protocols', 'rip', 'passive-interface')).toBe('eth1')
  await page.goto(MORE)
  await expect(tableRow(page, 'RIPng')).toContainText('Not used')
  await expect(tableRow(page, /^RIP(?!ng)/)).toContainText('1 interface')
})

/** The part of an RPKI cache that the router talks to (RFC 8210), with one
 * entry: 203.0.113.0/24 may only be announced by AS 64500. */
function rpkiCache(): TcpServer {
  const message = (version: number, type: number, session: number, ...words: number[]) => {
    const data = Buffer.alloc(8 + words.length * 4)
    data.set([version, type])
    data.writeUInt16BE(session, 2)
    data.writeUInt32BE(data.length, 4)
    words.forEach((word, i) => data.writeUInt32BE(word, 8 + i * 4))
    return data
  }
  return createTcpServer((socket) => {
    socket.on('error', () => {})
    socket.on('data', (query) => {
      const version = Math.min(query[0], 1)
      const end = version === 1 ? [1, 300, 60, 7200] : [1]
      const isReset = query[1] === 2
      socket.write(message(version, 3, 7))
      if (isReset) socket.write(message(version, 4, 0, 0x01181800, 0xcb007100, 64500))
      socket.write(message(version, 7, 7, ...end))
    })
  })
}

/** A key pair for SSH as VyOS stores it. Created for each run, so that none is
 * in the repository. */
function sshKeys() {
  const dir = mkdtempSync(join(tmpdir(), 'vyos-client-rpki-'))
  try {
    execFileSync('ssh-keygen', ['-q', '-t', 'rsa', '-b', '2048', '-N', '', '-f', join(dir, 'key')])
    return {
      publicKey: readFileSync(join(dir, 'key.pub'), 'utf8').split(' ')[1],
      privateKey: pemBody(readFileSync(join(dir, 'key'), 'utf8')),
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('gets RPKI data from a cache, and shows caches that are not connected', async ({ page }) => {
  test.setTimeout(240_000)
  const cache = rpkiCache()
  await listen(cache)
  try {
    await setConfig([['vrf', 'name', 'e2efar', 'table', '1881']])
    await login(page)
    await page.goto(MORE)
    await page.getByRole('link', { name: 'RPKI', exact: true }).click()
    await page.getByRole('button', { name: 'Switch on RPKI' }).click()
    let drawer = await openDrawer(page, 'Add cache')
    await textField(drawer, 'Address or name').fill('10.0.2.2')
    await textField(drawer, 'Port').fill(String(portOf(cache)))
    await queueDrawer(drawer)
    drawer = await openDrawer(page, 'Add cache')
    await textField(drawer, 'Address or name').fill('192.0.2.99')
    await textField(drawer, 'Port').fill('323')
    await expect(textField(drawer, 'Preference')).toHaveValue('2')
    await textField(drawer, 'Preference').fill('1')
    await expect(drawer.getByText('10.0.2.2 has it already.')).toBeVisible()
    await textField(drawer, 'Preference').fill('2')
    await queueDrawer(drawer)
    await expect(page.getByText(/the caches change nothing yet/)).toBeVisible()
    const form = settingsForm(page, 'RPKI')
    await textField(form, 'Ask for changes every (seconds)').fill('10000')
    await expect(form.getByText(/at least as long/)).toBeVisible()
    await textField(form, 'Forget data after (seconds)').fill('20000')
    await queueSettings(form)

    await choiceField(page, 'VRF').selectOption('e2efar')
    await page.getByRole('button', { name: 'Switch on VRF e2efar RPKI' }).click()
    drawer = await openDrawer(page, 'Add cache')
    await textField(drawer, 'Address or name').fill('192.0.2.98')
    await textField(drawer, 'Port').fill('323')
    await queueDrawer(drawer)
    await commitPendingChanges(page)

    await expect(async () => {
      await page.goto(`${MORE}/rpki`)
      await expect(tableRow(page, /^10\.0\.2\.2/)).toContainText('Connected', { timeout: 8000 })
    }).toPass({ timeout: 90_000 })
    await expect(tableRow(page, /^192\.0\.2\.99/)).toContainText('Standby')
    expect(await showOutput('rpki', 'prefix-table')).toMatch(/203\.0\.113\.0 +24 - +24 +64500/)
    await page.goto(`${MORE}/rpki?vrf=e2efar`)
    await expect(tableRow(page, /^192\.0\.2\.98/)).toContainText('Not connected')

    const { publicKey, privateKey } = sshKeys()
    // Shortens both intervals again, and puts a cache over SSH first.
    await setConfig([
      ['pki', 'openssh', 'e2e-cache', 'public', 'type', 'ssh-rsa'],
      ['pki', 'openssh', 'e2e-cache', 'public', 'key', publicKey],
      ['pki', 'openssh', 'e2e-cache', 'private', 'key', privateKey],
      ['policy', 'route-map', 'E2E-RPKI', 'rule', '10', 'action', 'deny'],
      ['policy', 'route-map', 'E2E-RPKI', 'rule', '10', 'match', 'rpki', 'invalid'],
    ])
    await page.goto(`${MORE}/rpki`)
    await expect(tableRow(page, /^192\.0\.2\.99/)).toBeVisible()
    await expect(page.getByText(/the caches change nothing yet/)).toHaveCount(0)
    await textField(form, 'Ask for changes every (seconds)').fill('')
    await textField(form, 'Forget data after (seconds)').fill('')
    await queueSettings(form)
    drawer = await openDrawer(page, 'Edit RPKI cache 192.0.2.99')
    await choiceField(drawer, 'Connection').selectOption('ssh')
    await textField(drawer, 'User name').fill('rpki')
    await choiceField(drawer, 'Key').fill('e2e-cache')
    await queueDrawer(drawer)
    await page.goto(`${MORE}/rpki?vrf=e2efar`)
    await removeService(page, 'VRF e2efar RPKI')
    await commitPendingChanges(page)
    await page.goto(`${MORE}/rpki`)
    await expect(tableRow(page, /^192\.0\.2\.99/)).toContainText('SSH')
    // Its name is no secret.
    await openDrawer(page, 'Edit RPKI cache 192.0.2.99')
    await expect(choiceField(page, 'Key')).toHaveValue('e2e-cache')
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()

    await page.getByRole('button', { name: 'Delete RPKI cache 192.0.2.99' }).click()
    await commitPendingChanges(page)
    await expect(async () => {
      await page.goto(`${MORE}/rpki`)
      await expect(tableRow(page, /^10\.0\.2\.2/)).toContainText('Connected', { timeout: 8000 })
    }).toPass({ timeout: 90_000 })
    await removeService(page, 'RPKI')
    await commitPendingChanges(page)
    await page.goto(MORE)
    await expect(tableRow(page, 'RPKI')).toContainText('Not used')
  } finally {
    cache.close()
  }
})
