import type { Locator, Page } from '@playwright/test'
import { farRouter } from './farRouter'
import { expect, test } from './fixtures'
import {
  addEntry,
  addToList,
  choiceField,
  commitPendingChanges,
  configTree,
  login,
  openDrawer,
  queueDrawer,
  queueSettings,
  removeService,
  resetConfig,
  serviceSwitch,
  setConfig,
  settingsForm,
  showOutput,
  tableRow,
  textField,
  vyosHas,
} from './helpers'

const ISIS = '/protocols/isis'
const OPENFABRIC = '/protocols/openfabric'
const NET = 'Address of this router (NET)'
const VETH = ['interfaces', 'virtual-ethernet']

let far: Awaited<ReturnType<typeof farRouter>> | undefined

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  test.setTimeout(400_000)
  await resetConfig([
    ['protocols', 'isis'],
    ['protocols', 'openfabric'],
    ['vrf', 'name', 'E2EISIS', 'protocols'],
  ])
  await far?.stop()
  far = undefined
  await resetConfig([['protocols', 'static', 'route', '198.18.1.0/24'], ['protocols', 'static', 'route', '198.18.2.0/24'], ['vrf'], VETH, ['policy']])
})

const unfold = (scope: Page | Locator, legend: string) =>
  scope.getByRole('button', { name: legend, exact: true }).click()
const check = (scope: Locator, name: string) => scope.getByRole('checkbox', { name, exact: true }).check()
const secret = (scope: Locator, label = 'Password') => scope.getByLabel(new RegExp(`^${label}\\b`)).and(scope.locator('input[type="password"]'))

/** Loads the page again until its live status is like this. */
async function expectNeighbor(page: Page, address: string, text: RegExp, isThere = true) {
  await expect(async () => {
    await page.goto(address)
    const live = page.getByRole('region', { name: 'Live status' })
    await expect(live.getByRole('table')).toBeVisible({ timeout: 8000 })
    await expect(tableRow(live, text)).toHaveCount(isThere ? 1 : 0, { timeout: 2000 })
  }).toPass({ timeout: 90_000 })
}

/** Takes the NET that the page suggests, and checks that it is made from an address of the router. */
async function useSuggestedNet(page: Page, address?: string) {
  const button = page.getByRole('button', { name: /^Use 49\.0001\.[\d.]+, made from \d+\.\d+\.\d+\.\d+$/ })
  const [, net, from] = (await button.textContent())!.match(/^Use (\S+), made from (\S+)$/)!
  const digits = from.split('.').map((octet) => octet.padStart(3, '0')).join('')
  expect(net).toBe(`49.0001.${digits.slice(0, 4)}.${digits.slice(4, 8)}.${digits.slice(8)}.00`)
  if (address) expect(from).toBe(address)
  await button.click()
}

/**
 * Two IS-IS routers in one: the router itself and a VRF, over a pair of virtual
 * Ethernet interfaces.
 *
 * Safety: only networks for documentation and benchmarks, and the REST API uses
 * eth0, which has no part in it.
 */
test('connects the router and a VRF with passwords, and announces a filtered route', async ({ page }) => {
  test.setTimeout(360_000)
  await setConfig([
    ['vrf', 'name', 'E2EISIS', 'table', '1650'],
    [...VETH, 'veth61', 'peer-name', 'veth62'],
    [...VETH, 'veth61', 'address', '192.0.2.1/24'],
    [...VETH, 'veth62', 'peer-name', 'veth61'],
    [...VETH, 'veth62', 'address', '192.0.2.2/24'],
    [...VETH, 'veth62', 'vrf', 'E2EISIS'],
    ['policy', 'prefix-list', 'E2EISIS', 'rule', '10', 'action', 'permit'],
    ['policy', 'prefix-list', 'E2EISIS', 'rule', '10', 'prefix', '198.18.1.0/24'],
    ['policy', 'route-map', 'E2EISIS', 'rule', '10', 'action', 'permit'],
    ['policy', 'route-map', 'E2EISIS', 'rule', '10', 'match', 'ip', 'address', 'prefix-list', 'E2EISIS'],
    ['protocols', 'static', 'route', '198.18.1.0/24', 'blackhole'],
    ['protocols', 'static', 'route', '198.18.2.0/24', 'blackhole'],
  ])

  /** `address` is the one that the suggestion is made from, if it is known: in the default VRF, the first
   * address of the router counts, which can be one on eth3 (dev-vm.sh gives it one). */
  async function setUp(name: string, iface: string, address?: string) {
    await page.getByRole('button', { name: `Switch on ${name}`, exact: true }).click()
    await useSuggestedNet(page, address)
    await choiceField(page, 'First interface').fill(iface)
    await queueSettings(settingsForm(page, name))
    const drawer = await openDrawer(page, `Edit ${name} interface ${iface}`)
    await check(drawer, 'Point-to-point')
    await check(drawer, 'BFD')
    await choiceField(drawer, 'Protection').selectOption('md5')
    await secret(drawer).fill('e2e-link')
    await unfold(drawer, 'Timers')
    await textField(drawer, 'Hello every (seconds)').fill('1')
    await queueDrawer(drawer)
    const form = settingsForm(page, name)
    await choiceField(form, 'Level').selectOption('level-2')
    await choiceField(form, 'Protection of level 2').selectOption('plaintext-password')
    await secret(form, 'Password of level 2').fill('e2e-domain')
    await queueSettings(form)
  }

  await login(page)
  await page.goto(ISIS)
  await setUp('IS-IS', 'veth61')
  let drawer = await openDrawer(page, 'Add source to IPv4 redistribution')
  await choiceField(drawer, 'Source').selectOption('static')
  await check(drawer, 'Announce in level 2')
  await choiceField(drawer, 'Route map, level 2').fill('E2EISIS')
  await queueDrawer(drawer)
  await choiceField(page, 'VRF').selectOption('E2EISIS')
  await setUp('IS-IS in VRF E2EISIS', 'veth62', '192.0.2.2')
  await expect(page.getByText('VyOS will reject the next commit')).toHaveCount(0)
  await commitPendingChanges(page, 60_000)

  await expectNeighbor(page, ISIS, /veth61Level 2Up/)
  await expectNeighbor(page, `${ISIS}?vrf=E2EISIS`, /veth62Level 2Up/)
  const routes = () => showOutput('ip', 'route', 'vrf', 'E2EISIS', 'isis')
  await expect.poll(routes, { timeout: 60_000 }).toContain('198.18.1.0/24')
  expect(await routes()).not.toContain('198.18.2.0/24')
  await page.goto('/config-tree/set-commands')
  const commands = page.getByRole('region', { name: 'Set commands' })
  for (const place of ['protocols', 'vrf name E2EISIS protocols']) {
    await expect(commands).toContainText(`set ${place} isis domain-password plaintext-password '••••••••'`)
    await expect(commands).toContainText(new RegExp(`set ${place} isis interface veth6\\d password md5 '••••••••'`))
  }
  for (const password of ['e2e-link', 'e2e-domain']) await expect(commands).not.toContainText(password)

  // Another password on one side, and everything instead of the filtered route.
  await page.goto(ISIS)
  drawer = await openDrawer(page, 'Edit IS-IS, IPv4 redistribution of static')
  await choiceField(drawer, 'Route map, level 2').fill('')
  await textField(drawer, 'Metric, level 2').fill('7')
  await queueDrawer(drawer)
  await commitPendingChanges(page, 60_000)
  await expect.poll(routes, { timeout: 60_000 }).toContain('198.18.2.0/24')
  await page.goto(ISIS)
  drawer = await openDrawer(page, 'Edit IS-IS interface veth61')
  await secret(drawer).fill('another')
  await queueDrawer(drawer)
  await commitPendingChanges(page, 60_000)
  await expectNeighbor(page, ISIS, /veth61/, false)
  await expect.poll(routes, { timeout: 60_000 }).not.toContain('198.18.1.0/24')

  await page.goto(`${ISIS}?vrf=E2EISIS`)
  await removeService(page, 'IS-IS in VRF E2EISIS')
  await choiceField(page, 'VRF').selectOption('')
  await removeService(page, 'IS-IS')
  await commitPendingChanges(page, 60_000)
  expect(await configTree('protocols', 'isis')).toBeUndefined()
  expect(await configTree('vrf', 'name', 'E2EISIS', 'protocols', 'isis')).toBeUndefined()
  await page.goto(ISIS)
  await expect(serviceSwitch(page, 'IS-IS')).toContainText('Off')
})

/** The rarer options, all in one commit: VyOS and its routing service have to
 * accept them, and what is cleared has to go again. */
test('sets and removes the rarer options of IS-IS', async ({ page }) => {
  test.setTimeout(240_000)
  const hasSrv6 = await vyosHas('protocols', 'isis', 'segment-routing', 'srv6', 'interface')
  const hasExport = await vyosHas('protocols', 'isis', 'traffic-engineering', 'export')
  await setConfig([
    ['policy', 'prefix-list', 'E2EISIS', 'rule', '10', 'action', 'permit'],
    ['policy', 'prefix-list', 'E2EISIS', 'rule', '10', 'prefix', '198.18.1.0/24'],
    ['protocols', 'isis', 'net', '49.0001.1920.0000.2001.00'],
    ['protocols', 'isis', 'interface', 'eth1'],
  ])
  const form = settingsForm(page, 'IS-IS')
  await login(page)
  await page.goto(ISIS)
  const drawer = await openDrawer(page, 'Edit IS-IS interface eth1')
  await textField(drawer, 'Metric').fill('20')
  await unfold(drawer, 'Backup routes')
  await choiceField(drawer, 'If this link fails, level 1').selectOption({ label: 'Another neighbor takes over (LFA)' })
  await addToList(drawer, 'Never over, level 1', 'eth2')
  await check(drawer, 'Also through a tunnel to a farther router, level 1')
  await choiceField(drawer, 'If this link fails, level 2').selectOption({ label: 'Any other way, with labels (TI-LFA)' })
  await check(drawer, 'Avoid the whole neighbor, level 2')
  await unfold(drawer, 'More options')
  await textField(drawer, 'Priority').fill('100')
  await textField(drawer, 'Wait for LDP (seconds)').fill('20')
  await queueDrawer(drawer)

  await unfold(form, 'Default route')
  const route = await addEntry(form, 'default route')
  await choiceField(route, 'For').selectOption('ipv6 level-2')
  await check(route, 'Even without one of its own')
  await unfold(form, 'Keep traffic away from this router')
  await check(form, 'Send no traffic through this router')
  await unfold(form, 'Timers')
  await textField(form, 'What this router announces is valid for (seconds)').fill('1300')
  await textField(form, 'Send it again after (seconds)').fill('1000')
  await unfold(form, 'Wait before a calculation')
  const delays = ['After the first change (ms)', 'After further changes (ms)', 'If changes go on (ms)', 'Quiet again after (ms)', 'Further changes for (ms)']
  for (const [i, delay] of delays.entries()) await textField(form, delay).fill(String((i + 1) * 100))
  await unfold(form, 'Backup routes')
  await choiceField(form, 'Use only one of several backup routes').selectOption('both')
  await choiceField(form, 'Only for prefixes, level 1').selectOption('high')
  const rule = await addEntry(form, 'rule')
  await choiceField(rule, 'Prefer the way').selectOption('lowest-backup-metric')
  await choiceField(form, 'Far routers for tunnels').fill('E2EISIS')
  await unfold(form, 'Segment routing (MPLS)')
  await textField(form, 'First label for all routers').fill('17000')
  await textField(form, 'Last label for all routers').fill('18000')
  await textField(form, 'First label only for this router').fill('19000')
  await textField(form, 'Last label only for this router').fill('19100')
  for (const [prefix, kind, number] of [
    ['198.51.100.1/32', '', '5'],
    ['2001:db8::1/128', 'absolute', '17006'],
  ]) {
    const segment = await addEntry(form, 'prefix')
    await textField(segment, 'Prefix').fill(prefix)
    await choiceField(segment, 'Label').selectOption(kind)
    await textField(segment, 'Number').fill(number)
    await choiceField(segment, 'Label on the last hop').selectOption('Stays on the packet')
  }
  await unfold(form, 'Segment routing (IPv6)')
  if (hasSrv6) {
    await choiceField(form, 'Interface for the segments').fill('lo')
    await textField(form, 'Segments left, at most').fill('4')
  } else await expect(choiceField(form, 'Interface for the segments')).toHaveCount(0)
  await unfold(form, 'Traffic engineering and LDP (MPLS)')
  await check(form, 'Announce data for traffic engineering')
  await textField(form, 'Address of this router for it').fill('192.0.2.1')
  if (hasExport) await check(form, 'Collect the data of all routers')
  else await expect(form.getByRole('checkbox', { name: 'Collect the data of all routers' })).toHaveCount(0)
  await check(form, 'Avoid links until LDP is ready')
  await unfold(form, 'More options')
  await choiceField(form, 'Metric style').selectOption('wide')
  await choiceField(form, 'Topology').selectOption('ipv6-unicast')
  await textField(form, 'Largest announcement (bytes)').fill('1400')
  await check(form, 'Announce only the networks of passive interfaces')
  await check(form, 'Say who withdraws an announcement')
  await unfold(form, 'Logging')
  await check(form, 'Log when neighbors come and go')
  await queueSettings(form)
  await commitPendingChanges(page, 60_000)

  const set = {}
  expect(await configTree('protocols', 'isis')).toMatchObject({
    'default-information': { originate: { ipv6: { 'level-2': { always: set } } } },
    'fast-reroute': {
      lfa: {
        local: {
          'load-sharing': { disable: set },
          'priority-limit': { high: { 'level-1': set } },
          tiebreaker: { 'lowest-backup-metric': { index: { '10': { 'level-1': set, 'level-2': set } } } },
        },
        remote: { 'prefix-list': { E2EISIS: set } },
      },
    },
    interface: {
      eth1: {
        'fast-reroute': {
          lfa: { 'level-1': { enable: set, exclude: { interface: 'eth2' } } },
          'remote-lfa': { 'level-1': { tunnel: { 'mpls-ldp': set } } },
          'ti-lfa': { 'level-2': { 'node-protection': set } },
        },
        'ldp-sync': { holddown: '20' },
      },
    },
    'segment-routing': {
      prefix: { '198.51.100.1/32': { index: { value: '5', 'no-php-flag': set } }, '2001:db8::1/128': { absolute: { value: '17006' } } },
      ...(hasSrv6 && { srv6: { interface: 'lo', 'node-msd': { 'max-segs-left': '4' } } }),
    },
    'spf-delay-ietf': { 'init-delay': '100', 'time-to-learn': '500' },
    topology: 'ipv6-unicast',
  })
  // The routing service took all of it: otherwise it would ignore everything.
  const segments = await showOutput('isis', 'segment-routing', 'node')
  expect(segments).toMatch(/17000 - 18000/)

  await page.goto(ISIS)
  await form.getByRole('button', { name: 'Remove prefix 1' }).click()
  await textField(form, 'First label for all routers').fill('16000')
  await textField(form, 'Last label for all routers').fill('23999')
  await textField(form, 'First label only for this router').fill('')
  await textField(form, 'Last label only for this router').fill('')
  await form.getByRole('checkbox', { name: 'Avoid links until LDP is ready' }).uncheck()
  await form.getByRole('checkbox', { name: 'Send no traffic through this router' }).uncheck()
  await form.getByRole('button', { name: 'Remove rule 1' }).click()
  if (hasSrv6) await textField(form, 'Segments left, at most').fill('')
  for (const delay of delays) await textField(form, delay).fill('')
  await queueSettings(form)
  await commitPendingChanges(page, 60_000)
  const changed = (await configTree('protocols', 'isis')) as Record<string, Record<string, unknown>>
  for (const node of ['spf-delay-ietf', 'ldp-sync', 'set-overload-bit']) expect(changed).not.toHaveProperty(node)
  expect(changed['segment-routing']).not.toHaveProperty('local-block')
  expect(Object.keys(changed['segment-routing'].prefix as object)).toEqual(['2001:db8::1/128'])

  await page.goto(ISIS)
  await removeService(page, 'IS-IS')
  await commitPendingChanges(page, 60_000)
  expect(await configTree('protocols', 'isis')).toBeUndefined()
})

test('exchanges routes with another router over OpenFabric', async ({ page }) => {
  test.setTimeout(420_000)
  far = await farRouter({
    daemons: ['fabricd'],
    config: `interface lo
 ip address 203.0.113.1/32
 ip router openfabric 1
 openfabric passive
exit
interface veth82
 ip router openfabric 1
 ipv6 router openfabric 1
 openfabric password clear e2e-link
 openfabric hello-interval 1
exit
router openfabric 1
 net 49.0001.1980.1808.1002.00
 domain-password clear e2e-domain
exit`,
  })
  await setConfig(far.config)

  await login(page)
  await page.goto(OPENFABRIC)
  await page.getByRole('button', { name: 'Switch on OpenFabric' }).click()
  await textField(page, NET).fill('49.0001.1980.1808.1001.00')
  await textField(page, 'Domain').fill('E2E')
  await choiceField(page, 'First interface').fill('veth81')
  // Closes the suggestions, which cover the button.
  await choiceField(page, 'First interface').press('Tab')
  await queueSettings(settingsForm(page, 'OpenFabric'))
  let drawer = await openDrawer(page, 'Edit OpenFabric interface veth81')
  await choiceField(drawer, 'Protection').selectOption('plaintext-password')
  await secret(drawer).fill('e2e-link')
  await unfold(drawer, 'Timers')
  await textField(drawer, 'Hello every (seconds)').fill('1')
  await textField(drawer, 'Compare every (seconds)').fill('5')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Edit OpenFabric domain E2E')
  await choiceField(drawer, 'Protection').selectOption('plaintext-password')
  await secret(drawer).fill('e2e-domain')
  await unfold(drawer, 'More options')
  await textField(drawer, 'Tier').fill('0')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add domain')
  await textField(drawer, 'Name').fill('SECOND')
  await queueDrawer(drawer)
  await expect(page.getByText('Domain SECOND needs at least one interface.')).toBeVisible()
  drawer = await openDrawer(page, 'Add interface to SECOND')
  await choiceField(drawer, 'Interface').fill('eth1')
  await queueDrawer(drawer)
  await commitPendingChanges(page, 60_000)

  await expect.poll(far.routes, { timeout: 120_000 }).toContain('198.18.81.0/24')
  await expectNeighbor(page, OPENFABRIC, /veth81E2EUp/)
  await expect.poll(() => showOutput('ip', 'route', 'openfabric'), { timeout: 60_000 }).toContain('203.0.113.1/32')

  await page.goto(OPENFABRIC)
  drawer = await openDrawer(page, 'Edit OpenFabric interface veth81')
  await check(drawer, 'Passive')
  await queueDrawer(drawer)
  await page.getByRole('button', { name: 'Delete OpenFabric domain SECOND' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await commitPendingChanges(page, 60_000)
  await expectNeighbor(page, OPENFABRIC, /veth81/, false)
  expect(await showOutput('ip', 'route', 'openfabric')).not.toContain('203.0.113.1/32')
  const left = (await configTree('protocols', 'openfabric')) as { domain: object }
  expect(left.domain).toMatchObject({ E2E: { 'fabric-tier': '0' } })
  expect(left.domain).not.toHaveProperty('SECOND')

  await page.goto(OPENFABRIC)
  await removeService(page, 'OpenFabric')
  await commitPendingChanges(page, 60_000)
  expect(await configTree('protocols', 'openfabric')).toBeUndefined()
})
