import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  commitPendingChanges,
  configTree,
  configValue,
  login,
  openDrawer,
  queueDrawer as queue,
  resetConfig,
  setConfig,
  tableRow,
  textField as text,
  vyosHas,
} from './helpers'

const RULES = 'E2ENUMBERS'
const TARGET = 'E2ETARGET'
const IPV4 = ['firewall', 'ipv4', 'name', RULES, 'rule']

// New numbers write all options of a rule again, and no field has set these.
test.use({ recordOptions: false })

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() =>
  resetConfig([
    ['nat'],
    ['nat66'],
    ['nat64'],
    ['firewall', 'ipv4', 'input'],
    ['firewall', 'ipv4', 'name', RULES],
    ['firewall', 'ipv4', 'name', TARGET],
    ['firewall', 'ipv6', 'name', RULES],
    ['firewall', 'bridge', 'name', RULES],
    ['firewall', 'group'],
  ]),
)

/** The commands for a rule, each written as `path to option=value`. */
const ruleAt = (path: string[], number: string, ...options: string[]) =>
  options.map((option) => {
    const [words, ...value] = option.split('=')
    return [...path, number, ...words.split(' '), ...value]
  })

/** The numbers of the rules and, in the same order, all they have. */
async function rulesAt(path: string[]) {
  const { rule } = (await configTree(...path.slice(0, -1))) as { rule: Record<string, unknown> }
  return { numbers: Object.keys(rule), options: Object.values(rule) }
}

async function renumber(page: Page, url: string, button: string, first: string, step: string) {
  await page.goto(url)
  const form = await openDrawer(page, button)
  await text(form, 'First number').fill(first)
  await text(form, 'Step').fill(step)
  const confirm = form.getByRole('checkbox', { name: 'Renumber the rules anyway' })
  if ((await confirm.count()) > 0) await confirm.check()
  await queue(form)
  await expect(page.getByText(/^The rules have new numbers/).first()).toBeVisible()
  await expect(page.getByRole('button', { name: button })).toHaveAttribute('aria-disabled', 'true')
}

/**
 * Renumbers rulesets and the rules of all kinds of NAT, with as many options as
 * possible, in one commit, and compares everything except for the numbers.
 *
 * Safety: nothing sends traffic to the custom rulesets. The input rule accepts,
 * and the NAT rules are for eth1 and documentation addresses.
 */
test('gives firewall and NAT rules new numbers and keeps everything else', async ({ page }) => {
  test.slow()
  // Options that the oldest supported release doesn't have.
  const hasNewOptions = await vyosHas(...IPV4, '10', 'last-used')
  const ipv6 = ['firewall', 'ipv6', 'name', RULES, 'rule']
  const bridge = ['firewall', 'bridge', 'name', RULES, 'rule']
  const input = ['firewall', 'ipv4', 'input', 'filter', 'rule']
  const source = ['nat', 'source', 'rule']
  const destination = ['nat', 'destination', 'rule']
  const fixed = ['nat', 'static', 'rule']
  const source66 = ['nat66', 'source', 'rule']
  const destination66 = ['nat66', 'destination', 'rule']
  const nat64 = ['nat64', 'source', 'rule']

  await setConfig([
    ['firewall', 'group', 'interface-group', 'E2E-PORTS', 'interface', 'eth1'],
    ['firewall', 'group', 'address-group', 'E2E-HOSTS', 'address', '192.0.2.5'],
    ['firewall', 'group', 'mac-group', 'E2E-MACS', 'mac-address', '02:00:00:12:34:56'],
    ['firewall', 'group', 'dynamic-group', 'address-group', 'E2E-SEEN'],
    ['firewall', 'ipv4', 'name', TARGET, 'default-action', 'return'],
    ['firewall', 'ipv4', 'name', RULES, 'default-action', 'drop'],
    ...ruleAt(
      IPV4,
      '3',
      'action=drop',
      'description=E2E two words, 100 % \\ (x)',
      'protocol=tcp',
      'state=new',
      'state=established',
      'inbound-interface group=!E2E-PORTS',
      'destination fqdn=example.com',
      'destination mac-address=00:11:22:00:00:00',
      'limit rate=5/minute',
      'limit burst=9',
      'recent count=4',
      'recent time=hour',
      'time startdate=2026-12-24',
      'time stoptime=18:00:30',
      'time weekdays=Monday,Sunday',
      'tcp flags syn',
      'tcp flags not ack',
      'tcp mss=1-500',
      'log',
      'log-options level=info',
      'log-options group=2',
      'log-options snapshot-length=100',
      'log-options queue-threshold=5',
      ...(hasNewOptions ? ['destination mac-address-mask=ff:ff:ff:00:00:00', 'last-used'] : []),
    ),
    // The numbers below are also new ones of other rules.
    ...ruleAt(
      IPV4,
      '10',
      'action=accept',
      'description=',
      'protocol=icmp',
      'icmp type=3',
      'icmp code=4',
      'source address=0.0.0.11',
      'source address-mask=0.0.0.255',
      'mark=!5-10',
      'connection-mark=5',
      'connection-mark=6',
      'dscp=10',
      'dscp=20-30',
      'dscp-exclude=40',
      'packet-length=64',
      'packet-length=100-200',
      'packet-length-exclude=9',
      'ttl gt=5',
      'packet-type=host',
      'fragment match-non-frag',
      'ipsec match-none-in',
      'ipsec match-none-out',
      'connection-status nat=destination',
      'conntrack-helper=ftp',
      'conntrack-helper=h323',
      ...(hasNewOptions ? ['fib lookup=source-address', 'fib match route-type=!local'] : []),
    ),
    ...ruleAt(IPV4, '11', 'action=queue', 'queue=1-3', 'queue-options=bypass', 'queue-options=fanout', 'disable'),
    ...ruleAt(
      IPV4,
      '20',
      'action=synproxy',
      'protocol=tcp',
      'destination port=8080,http,9000-9010',
      'synproxy tcp mss=1460',
      'synproxy tcp window-scale=7',
    ),
    ...ruleAt(IPV4, '21', `jump-target=${TARGET}`, 'action=jump', 'source group address-group=!E2E-HOSTS'),
    ...ruleAt(
      IPV4,
      '40',
      'action=continue',
      'protocol=gre',
      'gre version=gre',
      'gre inner-proto=ip',
      'gre key=7',
      'gre flags checksum unset',
      'gre flags sequence',
      'set mark=1',
      'set connection-mark=2',
      'set dscp=3',
      'set tcp-mss=1400',
      'set ttl=4',
    ),
    ...ruleAt(
      IPV4,
      '500',
      'action=accept',
      'source group mac-group=E2E-MACS',
      'add-address-to-group source-address address-group=E2E-SEEN',
      'add-address-to-group source-address timeout=1h',
    ),
    ...ruleAt(ipv6, '7', 'action=accept', 'protocol=ipv6-icmp', 'icmpv6 type=128', 'hop-limit eq=255', 'set hop-limit=64'),
    ...ruleAt(bridge, '7', 'action=accept', 'vlan id=5', 'vlan priority=1', 'destination mac-address=00:11:22:33:44:55'),
    ...ruleAt(input, '5', 'action=accept', 'inbound-interface name=eth1'),
    ...ruleAt(
      source,
      '9',
      'description=E2E excluded',
      'exclude',
      'disable',
      'log',
      'outbound-interface name=eth1',
      'source group address-group=E2E-HOSTS',
      'destination address=!198.51.100.0/24',
    ),
    ...ruleAt(
      source,
      '100',
      'description=E2E mapped',
      'outbound-interface name=eth1',
      'packet-type=host',
      'protocol=tcp',
      'source address=192.0.2.0/24',
      'translation address=203.0.113.5-203.0.113.9',
      'translation port=1024-2000',
      'translation options address-mapping=persistent',
      'translation options port-mapping=random',
    ),
    ...ruleAt(
      destination,
      '30',
      'description=E2E balanced',
      'inbound-interface group=E2E-PORTS',
      'protocol=udp',
      'destination address=198.51.100.10',
      'destination port=5000',
      'load-balance hash=source-address',
      'load-balance hash=destination-address',
      'load-balance backend 203.0.113.11 weight=60',
      'load-balance backend 203.0.113.12 weight=40',
    ),
    ...ruleAt(
      destination,
      '31',
      'inbound-interface name=eth1',
      'protocol=tcp',
      'destination port=8080',
      'translation redirect port=80',
    ),
    ...[
      ['5', '192.0.2.77', '198.51.100.77'],
      ['6', '192.0.2.0/24', '198.51.100.0/24'],
    ].flatMap(([number, outside, inside]) =>
      ruleAt(
        fixed,
        number,
        'inbound-interface=eth1',
        'log',
        `destination address=${outside}`,
        `translation address=${inside}`,
      ),
    ),
    ...ruleAt(
      source66,
      '4',
      'outbound-interface name=eth1',
      'source prefix=fd00:1::/64',
      'destination prefix=!fd00::/8',
      'translation address=2001:db8:1::/64',
    ),
    ...ruleAt(source66, '5', 'outbound-interface name=eth1', 'protocol=tcp', 'translation address=masquerade', 'log'),
    ...ruleAt(
      destination66,
      '4',
      'inbound-interface name=eth1',
      'protocol=tcp_udp',
      'destination address=2001:db8:1::80',
      'destination port=8080',
      'translation address=fd00:1::80',
      'translation port=80',
    ),
    ...ruleAt(
      nat64,
      '4',
      'description=E2E nat64',
      'source prefix=64:ff9b::/96',
      'match mark=5',
      'translation pool 1 address=203.0.113.10',
      'translation pool 1 port=1024-32767',
      'translation pool 1 protocol tcp',
      'translation pool 2 address=203.0.113.16/28',
      'translation pool 2 port=61001-65535',
      'translation pool 2 disable',
    ),
  ])

  const lists: [path: string[], url: string, button: string, first: string, step: string, numbers: string[]][] = [
    [IPV4, `/firewall/rulesets/ipv4/custom/${RULES}`, 'Renumber rules', '10', '10', ['10', '20', '30', '40', '50', '60', '70']],
    [ipv6, `/firewall/rulesets/ipv6/custom/${RULES}`, 'Renumber rules', '10', '10', ['10']],
    [bridge, `/firewall/rulesets/bridge/custom/${RULES}`, 'Renumber rules', '10', '10', ['10']],
    [input, '/firewall/rulesets/ipv4/base/input', 'Renumber rules', '999999', '1', ['999999']],
    [source, '/nat/source', 'Renumber rules', '100', '100', ['100', '200']],
    [destination, '/nat/destination', 'Renumber rules', '1', '30', ['1', '31']],
    [fixed, '/nat/static', 'Renumber rules', '6', '1', ['6', '7']],
    [source66, '/nat/nat66', 'Renumber source rules', '5', '5', ['5', '10']],
    [destination66, '/nat/nat66', 'Renumber destination rules', '10', '10', ['10']],
    [nat64, '/nat/nat64', 'Renumber rules', '10', '10', ['10']],
  ]

  await login(page)
  // The app doesn't know the key of the tunnel, so it can't write it again.
  await page.goto(lists[0][1])
  const refused = await openDrawer(page, 'Renumber rules')
  await refused.getByRole('button', { name: 'Queue changes' }).click()
  await expect(refused.getByText(/^Rule 40 has a hidden value/)).toBeVisible()
  await refused.getByRole('button', { name: 'Cancel' }).click()
  await resetConfig([[...IPV4, '40', 'gre', 'key']])

  const before = await Promise.all(lists.map(([path]) => rulesAt(path)))
  for (const [, url, button, first, step] of lists) await renumber(page, url, button, first, step)
  await commitPendingChanges(page, 90_000)

  for (const [index, [path, , , , , numbers]] of lists.entries()) {
    const after = await rulesAt(path)
    expect(after.numbers, path.join(' ')).toEqual(numbers)
    expect(after.options, path.join(' ')).toEqual(before[index].options)
  }
  expect(await configValue('firewall', 'ipv4', 'name', RULES, 'default-action')).toBe('drop')

  await page.goto('/nat/source')
  await expect(tableRow(page, 'E2E mapped')).toHaveText(/^200/)
  const form = await openDrawer(page, 'Renumber rules')
  await text(form, 'First number').fill('100')
  await text(form, 'Step').fill('100')
  await expect(form.getByText('All rules already have these numbers.')).toBeVisible()
  await queue(form)
  await expect(page.getByText(/changes? queued/)).toHaveCount(0)
})
