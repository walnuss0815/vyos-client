import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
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

const VETH = ['interfaces', 'virtual-ethernet']
const STATIC = ['protocols', 'static']
const PIM = ['protocols', 'pim']
const PIM6 = ['protocols', 'pim6']
const TASK = ['system', 'task-scheduler', 'task', 'e2e-multicast']
const MORE = '/protocols/more'
const SENDERS = '198.18.85.0/24'

/**
 * A second router with a sender behind it, and a receiver at this router, each
 * in a network namespace of the same VM:
 *
 *   sender -- second router -- veth82 | veth81 -- VyOS -- veth83 | veth84 -- receiver
 *
 * VyOS runs the script as a scheduled task. The receiver asks for a group from
 * everyone and one from this sender only, for IPv4 and IPv6. The script reports
 * how many packets have arrived in the last two seconds until it is told to
 * stop, and then removes everything.
 */
const network = (address: string) => `
[ -e /run/e2epim ] && exit
mkdir -p /run/e2epim; cd /run/e2epim
PATH=$PATH:/sbin:/usr/sbin
N=e2efar; IN="ip netns exec $N"
install -d -o frr -g frr /run/frr/$N /etc/frr/$N /var/lib/frr/$N
for n in $N e2esnd e2ercv; do ip netns add $n; ip -n $n link set lo up; done
ip link set veth82 netns $N; ip link set veth84 netns e2ercv
ip -n $N link add s0 type veth peer name s1; ip -n $N link set s1 netns e2esnd
$IN sysctl -qw net.ipv4.ip_forward=1 net.ipv6.conf.all.forwarding=1
up() {
  ip -n $1 link set $2 up; ip -n $1 addr add 198.18.$3/24 dev $2; ip -n $1 addr add 2001:db8:$4/64 dev $2 nodad
}
up $N veth82 81.2 81::2; up $N s0 85.1 85::1; up e2esnd s1 85.2 85::2; up e2ercv veth84 83.2 83::2
ip -n e2esnd route add default via 198.18.85.1; ip -n e2esnd -6 route add default via 2001:db8:85::1
cat > /etc/frr/$N/frr.conf <<X
ip route 198.18.83.0/24 198.18.81.1
ipv6 route 2001:db8:83::/64 2001:db8:81::1
interface veth82
 ip pim
 ipv6 pim
exit
interface s0
 ip pim
 ip pim passive
 ipv6 pim
 ipv6 pim passive
exit
router pim
 rp 198.18.81.1 239.0.0.0/8
exit
router pim6
 rp 2001:db8:81::1 ff00::/8
exit
X
# Under other names: VyOS starts and stops the service that is called pimd.
i=0; for d in mgmtd zebra staticd pimd pim6d; do
  i=$((i+1)); ln -s /usr/lib/frr/$d far$i; $IN ./far$i -N $N --daemon -A 127.0.0.1
done
sleep 2
$IN vtysh -N $N -f /etc/frr/$N/frr.conf
cat > hosts.py <<'X'
import socket, struct, sys, time
GROUPS = [('239.1.1.1', None), ('232.1.1.1', '198.18.85.2'), ('ff15::1', None), ('ff35::1', '2001:db8:85::2')]
def udp(group):
    ipv6 = ':' in group
    return socket.socket(socket.AF_INET6 if ipv6 else socket.AF_INET, socket.SOCK_DGRAM), 41 if ipv6 else 0
def packed(address):
    if ':' in address:
        return struct.pack('HHI16s', socket.AF_INET6, 0, 0, socket.inet_pton(socket.AF_INET6, address)).ljust(128, b'\\0')
    return struct.pack('HH4s', socket.AF_INET, 0, socket.inet_aton(address)).ljust(128, b'\\0')
sockets = []
if sys.argv[1] == 'send':
    for group, _ in GROUPS:
        s, level = udp(group)
        s.setsockopt(level, 18 if level else 33, 16)
        sockets.append((s, group))
    while True:
        for s, group in sockets: s.sendto(b'x', (group, 5000))
        time.sleep(0.2)
for group, source in GROUPS:
    s, level = udp(group)
    s.bind((group, 5000))
    request = struct.pack('I4x', socket.if_nametoindex('veth84')) + packed(group)
    s.setsockopt(level, 46 if source else 42, request + (packed(source) if source else b''))
    s.setblocking(False)
    sockets.append((s, group))
while True:
    time.sleep(2)
    report = ''
    for s, group in sockets:
        count = 0
        try:
            while s.recv(9): count += 1
        except BlockingIOError: pass
        report += f'{group}={"yes" if count else "no"} '
    with open('report', 'w') as f: f.write(report)
X
ip netns exec e2esnd python3 hosts.py send & ip netns exec e2ercv python3 hosts.py receive &
sleep 3
while curl -sf --data-binary @report ${address}; do sleep 2; done
kill $(jobs -p); pkill -f -- "-N $N "
sleep 1
ip -n $N link set veth82 netns 1; ip -n e2ercv link set veth84 netns 1
for n in $N e2esnd e2ercv; do ip netns del $n; done
find /run/frr/$N /etc/frr/$N /var/lib/frr/$N /run/e2epim -delete
curl -s ${address}/gone
`

let server: Server
let received: string
let isStopping: boolean
let isGone: boolean
const address = () => `http://10.0.2.2:${(server.address() as AddressInfo).port}`

test.beforeEach(async () => {
  received = ''
  isStopping = false
  isGone = false
  server = createServer((request, response) => {
    if (request.url === '/gone') isGone = true
    // QEMU's address for the computer that this test runs on.
    if (request.method === 'GET') return void response.end(isStopping ? '' : network(address()))
    let body = ''
    request.on('data', (chunk) => (body += chunk))
    request.on('end', () => {
      received = body
      response.writeHead(isStopping ? 410 : 200).end()
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
})

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  test.setTimeout(480_000)
  isStopping = true
  if (received) await expect.poll(() => isGone, { timeout: 30_000 }).toBe(true)
  server.close()
  await resetConfig([PIM, PIM6, [...STATIC, 'mroute'], [...STATIC, 'route', SENDERS], [...STATIC, 'route6', '2001:db8:85::/64'], TASK])
  await resetConfig([
    ...['veth81', 'veth82', 'veth83', 'veth84'].map((name) => [...VETH, name]),
    ['policy', 'prefix-list', 'E2E-NONE'],
  ])
})

/** Opens a group of fields. Hints can contain its name too. */
const unfold = (form: Locator, group: string) => form.getByRole('button', { name: group, exact: true }).click()

/** Closes the suggestions too: they cover the checkbox below. */
async function fillInterface(drawer: Locator, name: string) {
  await choiceField(drawer, 'Interface').fill(name)
  await choiceField(drawer, 'Interface').press('Tab')
}

const expectReceived = (pattern: RegExp) => expect.poll(() => received, { timeout: 200_000 }).toMatch(pattern)

/** Loads the page again until its live status has this row. */
async function expectStatus(page: Page, path: string, row: RegExp) {
  await expect(async () => {
    await page.goto(path)
    await expect(tableRow(page.getByRole('region', { name: 'Live status' }), row)).toBeVisible({ timeout: 8000 })
  }).toPass({ timeout: 90_000 })
}

/** Safety: only documentation and benchmark networks, and no firewall, so the
 * REST API stays reachable. */
test('routes multicast from a sender behind another router, over IPv4 and IPv6', async ({ page }) => {
  test.setTimeout(480_000)
  await setConfig([
    ...[1, 3].flatMap((n) => [
      [...VETH, `veth8${n}`, 'peer-name', `veth8${n + 1}`],
      [...VETH, `veth8${n}`, 'address', `198.18.8${n}.1/24`],
      [...VETH, `veth8${n}`, 'address', `2001:db8:8${n}::1/64`],
      [...VETH, `veth8${n + 1}`, 'peer-name', `veth8${n}`],
    ]),
    [...STATIC, 'route', SENDERS, 'next-hop', '198.18.81.2'],
    [...STATIC, 'route6', '2001:db8:85::/64', 'next-hop', '2001:db8:81::2'],
    ['policy', 'prefix-list', 'E2E-NONE', 'rule', '10', 'action', 'deny'],
    ['policy', 'prefix-list', 'E2E-NONE', 'rule', '10', 'prefix', '0.0.0.0/0'],
    ['policy', 'prefix-list', 'E2E-NONE', 'rule', '10', 'le', '32'],
    [...TASK, 'interval', '1m'],
    [...TASK, 'executable', 'path', '/usr/bin/curl'],
    [...TASK, 'executable', 'arguments', `-s ${address()} | bash`],
  ])
  await login(page)
  await page.goto(MORE)

  for (const [name, point, groups] of [
    ['PIM', '198.18.81.1', '239.0.0.0/8'],
    ['PIM for IPv6', '2001:db8:81::1', 'ff00::/8'],
  ]) {
    await expect(tableRow(page, new RegExp(`^${name}.*Not used`)).first()).toBeVisible()
    await page.getByRole('link', { name, exact: true }).click()
    await page.getByRole('button', { name: `Switch on ${name}`, exact: true }).click()
    let drawer = page.getByRole('dialog')
    await fillInterface(drawer, 'veth81')
    await drawer.getByRole('checkbox', { name: /^Devices here/ }).uncheck()
    await unfold(drawer, 'Other routers')
    await textField(drawer, 'Priority').fill('7')
    await textField(drawer, 'Hello every (seconds)').fill('5')
    await queueDrawer(drawer)
    drawer = await openDrawer(page, 'Add interface')
    await fillInterface(drawer, 'veth83')
    await drawer.getByRole('checkbox', { name: /passive/ }).check()
    await queueDrawer(drawer)
    await expect(page.getByText(/There is no rendezvous point/)).toBeVisible()
    if (name !== 'PIM') {
      const form = settingsForm(page, name)
      const entry = await addEntry(form, 'rendezvous point')
      await textField(entry, 'Address').fill(point)
      await expect(entry.getByText(groups)).toBeVisible()
      await queueSettings(form)
      await expect(page.getByText(/There is no rendezvous point/)).toHaveCount(0)
    }
    await page.getByRole('main').getByRole('link', { name: 'More', exact: true }).last().click()
  }
  await commitPendingChanges(page)

  // Without a rendezvous point, only the group from a certain sender arrives.
  await expectReceived(/239\.1\.1\.1=no 232\.1\.1\.1=yes ff15::1=yes ff35::1=yes/)
  await expectStatus(page, `${MORE}/pim6`, /^fe80::.*veth81/)
  await expectStatus(page, `${MORE}/pim6`, /^2001:db8:81::1.*ff00::\/8.*This router/)
  await expect(page.getByText(/^Devices here want now:/)).toContainText('ff15::1')
  await expectStatus(page, `${MORE}/pim`, /^198\.18\.81\.2.*veth81/)
  await expect(page.getByText(/There is no rendezvous point/)).toBeVisible()

  let form = settingsForm(page, 'PIM')
  const entry = await addEntry(form, 'rendezvous point')
  await textField(entry, 'Address').fill('198.18.81.1')
  await entry.getByRole('button', { name: 'Remove 224.0.0.0/4' }).click()
  await addToList(entry, 'For the groups', '239.0.0.0/8')
  await unfold(form, 'Timers')
  await textField(form, 'Repeat requests every (seconds)').fill('30')
  await textField(form, 'As rendezvous point, forget after (seconds)').fill('300')
  await unfold(form, 'Paths')
  await form.getByRole('checkbox', { name: /ECMP/ }).check()
  await form.getByRole('checkbox', { name: /^Also move running streams/ }).check()
  await queueSettings(form)
  // The way to the sender only for multicast.
  await page.goto('/protocols/static')
  await page.getByRole('button', { name: `Delete static route ${SENDERS}` }).click()
  await page.goto(`${MORE}/pim`)
  let drawer = await openDrawer(page, 'Add multicast route')
  await textField(drawer, 'Address range of the senders').fill(SENDERS)
  await choiceField(drawer, 'Router or interface').fill('198.18.81.2')
  await textField(drawer, 'Distance').fill('5')
  await queueDrawer(drawer)
  await commitPendingChanges(page)
  // This release has the option, but its PIM ignores the route.
  if ((await showOutput('version')).includes('2025.11')) {
    await setConfig([[...STATIC, 'route', SENDERS, 'next-hop', '198.18.81.2']])
  }

  await expectReceived(/239\.1\.1\.1=yes 232\.1\.1\.1=yes/)
  await expectStatus(page, `${MORE}/pim`, /^198\.18\.81\.1.*239\.0\.0\.0\/8.*This router/)
  await expect(page.getByText(/^Devices here want now:/)).toContainText('232.1.1.1, 239.1.1.1')
  expect(await configValue(...PIM, 'interface', 'veth81', 'igmp', 'version')).toBeUndefined()

  // Devices can't ask anymore, and only the router itself wants a group.
  drawer = await openDrawer(page, 'Edit PIM interface veth83')
  await drawer.getByRole('checkbox', { name: /^Devices here/ }).uncheck()
  await queueDrawer(drawer)
  form = settingsForm(page, 'PIM')
  await form.getByRole('checkbox', { name: /ECMP/ }).uncheck()
  await form.getByRole('button', { name: 'Remove rendezvous point 1' }).click()
  await unfold(form, 'Filters')
  await choiceField(form, 'Senders allowed here').fill('E2E-NONE')
  await queueSettings(form)
  await page.getByRole('button', { name: `Delete multicast route ${SENDERS}` }).click()
  await page.goto(`${MORE}/pim6`)
  drawer = await openDrawer(page, 'Edit PIM for IPv6 interface veth83')
  const group = await addEntry(drawer, 'group')
  await textField(group, 'Group').fill('ff18::9')
  await addToList(group, 'Only from', '2001:db8:85::9')
  await unfold(drawer, 'MLD options')
  await textField(drawer, 'Ask devices every (seconds)').fill('60')
  await textField(drawer, 'Questions before a group ends').fill('3')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await expectReceived(/239\.1\.1\.1=no 232\.1\.1\.1=no ff15::1=yes ff35::1=yes/)
  expect(await configValue(...PIM, 'register-accept-list', 'prefix-list')).toBe('E2E-NONE')
  expect(await configValue(...PIM, 'join-prune-interval')).toBe('30')
  expect(await configValue(...PIM6, 'interface', 'veth83', 'mld', 'interval')).toBe('60')
  await expectStatus(page, `${MORE}/pim6`, /^2001:db8:81::1/)
  await expect(page.getByText(/^Devices here want now:/)).toContainText('ff18::9')

  await page.getByRole('button', { name: 'Delete PIM for IPv6 interface veth83' }).click()
  await page.goto(`${MORE}/pim`)
  await expect(page.getByRole('region', { name: 'Static multicast routes' }).getByText('No multicast routes yet.')).toBeVisible()
  await removeService(page, 'PIM')
  await commitPendingChanges(page)
  await expectReceived(/ff15::1=no ff35::1=no/)
  await page.goto(`${MORE}/pim6`)
  await removeService(page, 'PIM for IPv6')
  await commitPendingChanges(page)
  await page.goto(MORE)
  await expect(tableRow(page, 'Not used').filter({ has: page.getByRole('link', { name: /^PIM/ }) })).toHaveCount(2)
})
