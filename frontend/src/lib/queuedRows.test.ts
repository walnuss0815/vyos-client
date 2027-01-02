import { describe, expect, it } from 'vitest'
import type { PendingChange } from '../store/pendingChanges'
import { bgpPeerPath, parseBgpPeers } from './bgpForm'
import { containerNamePath, parseContainers } from './containerParse'
import { parseRulesets, rulePath, type RulesetRef } from './firewallParse'
import { reorderRuleOps } from './firewallRuleForm'
import { parseVrfs, vrfPath } from './interfaceParse'
import { natRulePath, parseNATConfig } from './natParse'
import { applyChanges, changesAt, changesBelow, changesDeleting, queuedConfig, queuedRows } from './queuedRows'
import { newRuleNumbers, renumberOps } from './ruleOrder'
import { dhcpReservationPath, parseDhcpNetworks } from './serviceDhcpServerForm'
import { mdnsRepeaterPath, parseMdnsRepeaterConfig } from './serviceMdnsParse'
import type { ConfigOp } from './vyosApi'

let id = 0
/** One user action. */
function action(...ops: ConfigOp[]): PendingChange[] {
  const group = `g${++id}`
  return ops.map((op) => ({ id: `c${++id}`, group, op, label: '' }))
}
const set = (path: string[], value?: string): ConfigOp => ({ op: 'set', path, value })
const addTo = (path: string[], value: string): ConfigOp => ({ op: 'set', path, value, additive: true })
const del = (path: string[], value?: string): ConfigOp => ({ op: 'delete', path, value })

const VRFS = { name: { mgmt: { table: '100' }, red: { table: '200' } } }

function vrfs(changes: PendingChange[], tree: unknown = VRFS) {
  return queuedRows({ root: ['vrf'], tree, changes, parse: parseVrfs, path: (vrf) => vrfPath(vrf.name) })
}

describe('queuedRows', () => {
  it('returns the committed rows when nothing is queued for them', () => {
    expect(vrfs(action(set(['system', 'host-name'], 'r1')))).toEqual(parseVrfs(VRFS))
  })

  it('marks new, changed and deleted rows and keeps the order of the parser', () => {
    const changes = action(
      set(vrfPath('guest', 'table'), '300'),
      set(vrfPath('red', 'table'), '201'),
      del(vrfPath('mgmt')),
    )
    expect(vrfs(changes)).toEqual([
      { name: 'guest', table: '300', queued: 'new' },
      { name: 'mgmt', table: '100', queued: 'deleted' },
      { name: 'red', table: '201', queued: 'changed' },
    ])
  })

  it.each([null, {}])('shows new rows when the committed tree is %s', (tree) => {
    expect(vrfs(action(set(vrfPath('guest', 'table'), '300')), tree)).toEqual([
      { name: 'guest', table: '300', queued: 'new' },
    ])
  })

  it('does not mark a row that ends up as it was', () => {
    const changes = action(set(vrfPath('red', 'table'), '201'), set(vrfPath('red', 'table'), '200'))
    expect(vrfs(changes)).toEqual(parseVrfs(VRFS))
  })

  it('does not show a row that was created and deleted again', () => {
    const changes = [...action(set(vrfPath('guest', 'table'), '300')), ...action(del(vrfPath('guest')))]
    expect(vrfs(changes)).toEqual(parseVrfs(VRFS))
  })

  it('ignores the deletion of something that is not there', () => {
    expect(vrfs(action(del(vrfPath('guest', 'table'))))).toEqual(parseVrfs(VRFS))
  })

  it('shows a row that is deleted and created again as changed', () => {
    const changes = [...action(del(vrfPath('red'))), ...action(set(vrfPath('red', 'table'), '900'))]
    expect(vrfs(changes)).toContainEqual({ name: 'red', table: '900', queued: 'changed' })
  })

  it.each([
    ['the whole root', del(['vrf'])],
    ['all rows', del(['vrf', 'name'])],
  ])('marks every row when %s is deleted', (_, op) => {
    expect(vrfs(action(op)).map((v) => v.queued)).toEqual(['deleted', 'deleted'])
  })

  it('understands a name that is given as the value', () => {
    expect(vrfs(action(set(['vrf', 'name'], 'guest'), del(['vrf', 'name'], 'mgmt')))).toMatchObject([
      { name: 'guest', queued: 'new' },
      { name: 'mgmt', queued: 'deleted' },
      { name: 'red' },
    ])
  })

  it.each(['constructor', '__proto__', 'a.b/c d', '10.0.0.0/8'])('handles the name %s', (name) => {
    expect(vrfs(action(set(vrfPath(name, 'table'), '300')))).toContainEqual({ name, table: '300', queued: 'new' })
    const tree = { name: Object.fromEntries([[name, { table: '1' }]]) }
    expect(vrfs(action(del(vrfPath(name))), tree)).toEqual([{ name, table: '1', queued: 'deleted' }])
  })

  it('does not change the committed tree', () => {
    const tree = structuredClone(VRFS)
    vrfs(action(set(vrfPath('red', 'table'), '1'), del(vrfPath('mgmt'))), tree)
    expect(tree).toEqual(VRFS)
  })

  it('reads the same again after rows that are deleted were shown', () => {
    const config = queuedConfig({ root: ['vrf'], tree: VRFS, changes: action(del(vrfPath('mgmt'))) })
    const names = () => config.node((tree) => ({ names: parseVrfs(tree).map(({ name }) => name) }), ['vrf']).names
    expect(names()).toEqual(['red'])
    expect(config.rows(parseVrfs, ({ name }) => vrfPath(name))).toHaveLength(2)
    expect(names()).toEqual(['red'])
  })

  // It took 20 seconds when each change copied the whole list.
  it('copes with new numbers for 2,000 rules', () => {
    const rule = Object.fromEntries(Array.from({ length: 2000 }, (_, i) => [String(i + 1), { protocol: 'tcp', log: {} }]))
    const rules = Object.entries(rule).map(([number, raw]) => ({ number, raw }))
    const changes = action(...renumberOps(['nat', 'source', 'rule'], newRuleNumbers(rules, 10, 10)))
    const start = performance.now()
    const rows = queuedRows({
      root: ['nat'],
      tree: { source: { rule } },
      changes,
      parse: (nat) => parseNATConfig(nat).sourceRules,
      path: ({ number }) => natRulePath('source', number),
    })
    expect(performance.now() - start).toBeLessThan(4000)
    expect(rows).toHaveLength(3800)
  })

  describe('values', () => {
    const LEAF = ['x', 'item', 'a', 'server']
    const servers = (committed: unknown, ...ops: ConfigOp[]) =>
      queuedRows({
        root: ['x'],
        tree: { item: { a: { server: committed } } },
        changes: action(...ops),
        parse: (tree) => [{ server: (tree as { item: { a: { server?: unknown } } }).item.a.server }],
        path: () => ['x', 'item', 'a'],
      })[0]

    it.each([
      ['replaces a single value', '1', [set(LEAF, '2')], '2', 'changed'],
      ['adds to a list that has one value', '1', [addTo(LEAF, '2')], ['1', '2'], 'changed'],
      ['adds to a list that has several, even without the mark', ['1', '2'], [set(LEAF, '3')], ['1', '2', '3'], 'changed'],
      ['removes one value of a list', ['1', '2'], [del(LEAF, '1')], ['2'], 'changed'],
      ['removes the last value', '1', [del(LEAF, '1')], undefined, 'changed'],
      ['removes the whole list', ['1', '2'], [del(LEAF)], undefined, 'changed'],
      ['keeps a list whose value is added again', ['1', '2'], [addTo(LEAF, '1')], ['1', '2'], undefined],
      ['sees no change after adding and removing', '1', [addTo(LEAF, '2'), del(LEAF, '2')], ['1'], undefined],
    ])('%s', (_, committed, ops, server, queued) => {
      const row = servers(committed, ...(ops as ConfigOp[]))
      expect(row.server).toEqual(server)
      expect(row.queued).toBe(queued)
    })
  })

  it('masks a queued secret and still marks its row', () => {
    const tree = { user: { bob: { authentication: { 'plaintext-password': '••••••••' } } } }
    const rows = queuedRows({
      root: ['login'],
      tree,
      changes: action(set(['login', 'user', 'bob', 'authentication', 'plaintext-password'], 'hunter2')),
      parse: (t) => Object.entries((t as typeof tree).user).map(([name, raw]) => ({ name, raw })),
      path: ({ name }) => ['login', 'user', name],
    })
    expect(rows).toEqual([{ name: 'bob', raw: tree.user.bob, queued: 'changed' }])
  })

  it('sorts new NAT rules in by number', () => {
    const tree = { source: { rule: { '10': { translation: { address: 'masquerade' } }, '30': {} } } }
    const rows = queuedRows({
      root: ['nat'],
      tree,
      changes: action(set(natRulePath('source', '20', 'description'), 'x'), del(natRulePath('source', '30'))),
      parse: (nat) => parseNATConfig(nat).sourceRules,
      path: (rule) => natRulePath('source', rule.number),
    })
    expect(rows.map((r) => [r.number, r.queued])).toEqual([
      ['10', undefined],
      ['20', 'new'],
      ['30', 'deleted'],
    ])
  })

  describe('firewall rules', () => {
    const ref: RulesetRef = { kind: 'custom', family: 'ipv4', id: 'LAN' }
    const tree = {
      ipv4: { name: { LAN: { rule: { '1': { action: 'accept' }, '2': { action: 'drop' }, '3': { action: 'reject' } } } } },
    }
    const parse = (firewall: unknown) => parseRulesets(firewall).find((r) => r.id === 'LAN')?.rules ?? []
    const rules = (changes: PendingChange[]) =>
      queuedRows({ root: ['firewall'], tree, changes, parse, path: (rule) => rulePath(ref, rule.number) }).map((r) => [
        r.number,
        r.action,
        r.queued,
      ])

    it('shows the result of moving a rule', () => {
      expect(rules(action(...reorderRuleOps(ref, parse(tree), 2, 0)))).toEqual([
        ['1', 'accept', 'deleted'],
        ['2', 'drop', 'deleted'],
        ['3', 'reject', 'deleted'],
        ['10', 'reject', 'new'],
        ['20', 'accept', 'new'],
        ['30', 'drop', 'new'],
      ])
    })

    it('only marks what differs after deleting and setting all rules', () => {
      const changes = action(
        del(['firewall', 'ipv4', 'name', 'LAN', 'rule']),
        set(rulePath(ref, '1', 'action'), 'accept'),
        set(rulePath(ref, '2', 'action'), 'reject'),
      )
      expect(rules(changes)).toEqual([
        ['1', 'accept', undefined],
        ['2', 'reject', 'changed'],
        ['3', 'reject', 'deleted'],
      ])
    })

    it('marks the rules of a deleted ruleset', () => {
      const changes = action(del(['firewall', 'ipv4', 'name', 'LAN']))
      expect(rules(changes).map(([, , queued]) => queued)).toEqual(['deleted', 'deleted', 'deleted'])
    })
  })

  it('finds a DHCP reservation in a subnet that is itself queued', () => {
    const path = dhcpReservationPath(['service'], 'LAN', '192.0.2.0/24', 'printer')
    const rows = queuedRows({
      root: ['service', 'dhcp-server'],
      tree: null,
      changes: action(set([...path, 'ip-address'], '192.0.2.5')),
      parse: (tree) => parseDhcpNetworks(tree)[0]?.subnets[0]?.reservations ?? [],
      path: ({ name }) => dhcpReservationPath(['service'], 'LAN', '192.0.2.0/24', name),
    })
    expect(rows).toMatchObject([{ name: 'printer', queued: 'new' }])
  })

  it('handles BGP neighbours with addresses as names', () => {
    const rows = queuedRows({
      root: ['protocols'],
      tree: { bgp: { neighbor: { '2001:db8::1': { 'remote-as': '65001' } } } },
      changes: action(
        set([...bgpPeerPath(['protocols'], 'neighbor', '192.0.2.1'), 'remote-as'], '65002'),
        set([...bgpPeerPath(['protocols'], 'neighbor', '2001:db8::1'), 'remote-as'], '65003'),
      ),
      parse: (protocols) => parseBgpPeers(protocols, 'neighbor'),
      path: (peer) => bgpPeerPath(['protocols'], 'neighbor', peer.name),
    })
    expect(Object.fromEntries(rows.map((r) => [r.name, r.queued]))).toEqual({
      '192.0.2.1': 'new',
      '2001:db8::1': 'changed',
    })
  })

  it('handles container ports, whose listen addresses are a list', () => {
    const port = containerNamePath('web', 'port', 'http')
    const rows = queuedRows({
      root: ['container'],
      tree: { name: { web: { port: { http: { source: '80', 'listen-address': '192.0.2.1' } } } } },
      changes: action(addTo([...port, 'listen-address'], '192.0.2.2')),
      parse: (tree) => parseContainers(tree)[0].ports,
      path: (p) => containerNamePath('web', 'port', p.id),
    })
    expect(rows).toMatchObject([{ id: 'http', listenAddresses: ['192.0.2.1', '192.0.2.2'], queued: 'changed' }])
  })
})

describe('the node of queuedConfig', () => {
  const mdns = (changes: PendingChange[], repeater?: unknown) =>
    queuedConfig({ root: ['service'], tree: repeater && { mdns: { repeater } }, changes }).node(
      (service) => parseMdnsRepeaterConfig((service as { mdns?: { repeater?: unknown } })?.mdns?.repeater),
      mdnsRepeaterPath(),
    )

  it('has no status when nothing is queued for it', () => {
    const node = mdns(action(set(['service', 'ssh'])), { 'ip-version': 'ipv4' })
    expect(node).toMatchObject({ enabled: true, ipVersion: 'ipv4', committed: { ipVersion: 'ipv4' } })
    expect(node.queued).toBeUndefined()
  })

  it('is new, also without any options', () => {
    expect(mdns(action(set(mdnsRepeaterPath())))).toMatchObject({
      enabled: true,
      queued: 'new',
      committed: { enabled: false },
    })
  })

  it('has the queued values next to the committed ones', () => {
    const changes = action(set(mdnsRepeaterPath('ip-version'), 'ipv6'), addTo(mdnsRepeaterPath('interface'), 'eth1'))
    expect(mdns(changes, { interface: 'eth0', 'ip-version': 'ipv4' })).toMatchObject({
      queued: 'changed',
      ipVersion: 'ipv6',
      interfaces: ['eth0', 'eth1'],
      committed: { ipVersion: 'ipv4', interfaces: ['eth0'] },
    })
  })

  it('has no status when a queued value is set back', () => {
    const path = mdnsRepeaterPath('ip-version')
    const changes = [...action(set(path, 'ipv6')), ...action(set(path, 'ipv4'))]
    expect(mdns(changes, { 'ip-version': 'ipv4' }).queued).toBeUndefined()
  })

  it.each([
    ['itself', mdnsRepeaterPath()],
    ['its parent', ['service', 'mdns']],
  ])('is off when %s is deleted', (_, path) => {
    expect(mdns(action(del(path)), { 'ip-version': 'ipv4' })).toMatchObject({
      enabled: false,
      queued: 'deleted',
      committed: { enabled: true },
    })
  })
})

describe('taking changes back', () => {
  const RED = vrfPath('red')
  const drop = (changes: PendingChange[], ids: string[]) => vrfs(changes.filter((c) => !ids.includes(c.id)))

  it('takes back a deletion but keeps an earlier edit', () => {
    const changes = [...action(set([...RED, 'table'], '201')), ...action(del(RED))]
    expect(drop(changes, changesDeleting(changes, RED))).toContainEqual({ name: 'red', table: '201', queued: 'changed' })
  })

  it('takes back every deletion that covers the row', () => {
    const changes = [...action(del(RED)), ...action(del(['vrf', 'name']))]
    expect(changesDeleting(changes, RED)).toEqual(changes.map((c) => c.id))
  })

  it('takes back only the last deletion if the row was created again before', () => {
    const changes = [...action(del(RED)), ...action(set([...RED, 'table'], '9')), ...action(del(RED))]
    expect(changesDeleting(changes, RED)).toEqual([changes[2].id])
  })

  it('takes back what was queued together with the deletion', () => {
    const changes = [...action(del(RED), set(vrfPath('blue', 'table'), '200')), ...action(del(vrfPath('mgmt')))]
    expect(changesDeleting(changes, RED)).toEqual([changes[0].id, changes[1].id])
  })

  it('takes back only one of several rows whose parent was deleted with the last one', () => {
    const [a, b] = [vrfPath('red'), vrfPath('mgmt')]
    const changes = [...action(del(a)), ...action(del(b), del(['vrf', 'name']))]
    expect(changesDeleting(changes, a)).toEqual([changes[0].id, changes[2].id])
    expect(changesDeleting(changes, b)).toEqual([changes[1].id, changes[2].id])
    // The Config Tree can also restore what is between the row and the parent.
    const last = action(del(a), del(['vrf']))
    expect(changesDeleting(last, ['vrf', 'name'])).toEqual(last.map((c) => c.id))
  })

  it('drops a new row without its parent or a similar name', () => {
    const changes = action(
      set(vrfPath('guest', 'table'), '300'),
      set(vrfPath('guest', 'description'), 'x'),
      set(vrfPath('guest2', 'table'), '301'),
    )
    expect(changesBelow(changes, vrfPath('guest'))).toEqual([changes[0].id, changes[1].id])
  })
})

describe('the queued changes of a single node', () => {
  const path = ['system', 'host-name']
  const queue = (id: string, group: string, op: PendingChange['op']): PendingChange => ({ id, group, op, label: '' })

  it('are its own and those of a replaced parent, with everything queued together', () => {
    const changes = [
      queue('1', 'a', { op: 'delete', path: ['system'] }),
      queue('2', 'a', { op: 'set', path: ['system', 'domain-name'], value: 'x' }),
      queue('3', 'b', { op: 'set', path, value: 'r2' }),
      queue('4', 'c', { op: 'set', path: ['system', 'time-zone'], value: 'UTC' }),
    ]
    expect(changesAt(changes, path)).toEqual(['1', '2', '3'])
    expect(changesAt(changes.slice(2), path)).toEqual(['3'])
  })

  it('leave everything else the same object', () => {
    const tree = { system: { 'host-name': 'r1' }, service: { ssh: {} } }
    const after = applyChanges(tree, [queue('1', 'a', { op: 'set', path, value: 'r2' })]) as typeof tree
    expect(after.system).toEqual({ 'host-name': 'r2' })
    expect(after.service).toBe(tree.service)
  })
})
