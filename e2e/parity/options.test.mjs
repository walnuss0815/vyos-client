import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  compare,
  difference,
  groupPlaces,
  matchesPattern,
  matchPath,
  placeless,
  unusedExceptions,
} from './options.mjs'

const other = { type: 'other', default: null }
const tag = { type: 'tag', default: null }
const leaf = { type: 'leaf', default: null }

const options = {
  interfaces: other,
  'interfaces ethernet <v>': tag,
  'interfaces ethernet <v> description': leaf,
  'interfaces ethernet <v> disable': leaf,
  'interfaces ethernet <v> ip': other,
  'interfaces ethernet <v> ip arp-timeout': leaf,
  'interfaces ethernet <v> vif <v>': tag,
  'interfaces ethernet <v> vif <v> description': leaf,
  system: other,
  'system host-name': leaf,
}

const renamed = {
  system: other,
  'system name': leaf,
}

const exception = (kind, pattern, versions) => ({
  options: [pattern],
  kind,
  reason: 'test',
  ...(versions && { versions }),
})

test('matchPath returns the option and the tags above it, without names or values', () => {
  const words = 'interfaces ethernet eth0 vif 10 description Secret'.split(' ')
  const found = matchPath(options, words)
  assert.deepEqual(found, [
    'interfaces ethernet <v>',
    'interfaces ethernet <v> vif <v>',
    'interfaces ethernet <v> vif <v> description',
  ])
  assert.doesNotMatch(found.join('\n'), /eth0|Secret/)
})

test('matchPath matches a flag without a value', () => {
  assert.deepEqual(matchPath(options, ['interfaces', 'ethernet', 'eth0', 'disable']), [
    'interfaces ethernet <v>',
    'interfaces ethernet <v> disable',
  ])
})

test('matchPath returns only the tags above a tag without a name or a node', () => {
  assert.deepEqual(matchPath(options, ['interfaces', 'ethernet']), [])
  assert.deepEqual(matchPath(options, ['interfaces', 'ethernet', 'eth0', 'ip']), ['interfaces ethernet <v>'])
})

test('matchPath takes a name equal to an option as a name', () => {
  assert.deepEqual(matchPath(options, ['interfaces', 'ethernet', 'description']), ['interfaces ethernet <v>'])
  assert.deepEqual(matchPath(options, ['interfaces', 'ethernet', 'description', 'description', 'description']), [
    'interfaces ethernet <v>',
    'interfaces ethernet <v> description',
  ])
})

test('matchPath returns nothing of an unknown path, even if its start is known', () => {
  assert.equal(matchPath(options, ['unknown', 'Secret']), null)
  assert.equal(matchPath(options, ['interfaces', 'ethernet', 'eth0', 'unknown', 'Secret']), null)
  assert.equal(matchPath(options, ['constructor']), null)
})

test('matchesPattern', () => {
  assert.ok(matchesPattern('system host-name', 'system host-name'))
  assert.ok(!matchesPattern('system', 'system host-name'))

  assert.ok(matchesPattern('system **', 'system'))
  assert.ok(matchesPattern('system **', 'system host-name'))
  assert.ok(!matchesPattern('system **', 'systemx'))
  assert.ok(matchesPattern('vrf name <v> protocols **', 'vrf name <v> protocols bgp system-as'))
  assert.ok(!matchesPattern('vrf name <v> protocols **', 'vrf name <v> table'))

  assert.ok(matchesPattern('interfaces * <v> mtu', 'interfaces ethernet <v> mtu'))
  assert.ok(!matchesPattern('interfaces * mtu', 'interfaces ethernet <v> mtu'))
  assert.ok(!matchesPattern('system *', 'system'))
})

test('compare gives each tag and leaf a status, covered first', () => {
  const { status } = compare({
    tag: '2025.11',
    options,
    covered: new Set(['interfaces ethernet <v>', 'interfaces ethernet <v> description']),
    exceptions: [
      exception('left-out', 'interfaces ethernet <v> description'),
      exception('left-out', 'interfaces ethernet <v> disable'),
      exception('no-page', 'interfaces ethernet <v> vif <v> **'),
      exception('no-page', 'interfaces ethernet <v> ip **'),
      exception('left-out', 'system **', ['2026.02']),
    ],
  })
  assert.deepEqual(Object.fromEntries(status), {
    'interfaces ethernet <v>': 'covered',
    'interfaces ethernet <v> description': 'covered',
    'interfaces ethernet <v> disable': 'left-out',
    'interfaces ethernet <v> ip arp-timeout': 'no-page',
    'interfaces ethernet <v> vif <v>': 'no-page',
    'interfaces ethernet <v> vif <v> description': 'no-page',
    'system host-name': 'undecided',
  })
})

test('an exception without a page for some versions wins over covered there', () => {
  const status = (tag, versions) =>
    compare({
      tag,
      options,
      covered: new Set(['system host-name']),
      exceptions: [exception('no-page', 'system **', versions)],
    }).status.get('system host-name')
  assert.equal(status('2025.11', ['2025.11']), 'no-page')
  assert.equal(status('2026.02', ['2025.11']), 'covered')
  assert.equal(status('2025.11'), 'covered')

  const unused = (versions) =>
    unusedExceptions(
      [exception('no-page', 'system **', versions)],
      [{ tag: '2025.11', options }],
      new Set(['system host-name']),
    ).length
  assert.equal(unused(['2025.11']), 0)
  assert.equal(unused(), 1)
})

test('compare reports a renamed option as missing and undecided', () => {
  const run = (exceptions) =>
    compare({ tag: '2026.02', options: renamed, covered: new Set(['system host-name']), exceptions })

  const result = run([])
  assert.deepEqual(result.missing, ['system host-name'])
  assert.equal(result.status.get('system name'), 'undecided')

  assert.deepEqual(run([exception('missing', 'system host-name', ['2026.02'])]).missing, [])
  assert.deepEqual(run([exception('missing', 'system host-name')]).missing, [])
  assert.deepEqual(run([exception('missing', 'system host-name', ['2025.11'])]).missing, ['system host-name'])
  assert.deepEqual(run([exception('left-out', 'system host-name')]).missing, ['system host-name'])
})

test('an exception for rolling applies to each rolling build and not to Stream', () => {
  const exceptions = [exception('left-out', 'system name', ['rolling'])]
  const status = (tag) =>
    compare({ tag, options: renamed, covered: new Set(), exceptions }).status.get('system name')
  assert.equal(status('2026.12.24-0014-rolling'), 'left-out')
  assert.equal(status('2026.12.28-0014-rolling'), 'left-out')
  assert.equal(status('2026.11'), 'undecided')

  const unused = (tag) => unusedExceptions(exceptions, [{ tag, options: renamed }], new Set()).length
  assert.equal(unused('2026.12.28-0014-rolling'), 0)
  assert.equal(unused('2026.11'), 1)
})

test('compare lists the differences between what was tested before and committed now', () => {
  const args = {
    tag: '2025.11',
    options,
    covered: new Set(['system host-name', 'interfaces ethernet <v> vif <v>']),
    tested: new Set([
      'interfaces ethernet <v>',
      'interfaces ethernet <v> description',
      'interfaces ethernet <v> disable',
      'system name',
    ]),
    exceptions: [exception('missing', 'interfaces ethernet <v> disable', ['2025.11'])],
  }
  const result = compare({ ...args, committed: new Set(['interfaces ethernet <v>', 'system host-name']) })
  assert.deepEqual(result.notCommitted, ['interfaces ethernet <v> description'])
  assert.deepEqual(result.newlyCommitted, ['system host-name'])

  const without = compare(args)
  assert.deepEqual(without.notCommitted, [])
  assert.deepEqual(without.newlyCommitted, [])
})

test('unusedExceptions returns patterns without a match or a pinned version', () => {
  const versions = [
    { tag: '2025.11', options },
    { tag: '2026.02', options: renamed },
  ]
  const exceptions = [
    exception('left-out', 'interfaces **'),
    exception('left-out', 'service **'),
    exception('no-page', 'system host-name', ['2025.11', '2024.01']),
    exception('no-page', 'system name', ['2024.01']),
    exception('left-out', 'system name', ['2025.11']),
  ]
  assert.deepEqual(unusedExceptions(exceptions, versions, new Set()), [
    { pattern: 'service **', kind: 'left-out', versions: undefined, isGone: true },
    { pattern: 'system name', kind: 'no-page', versions: ['2024.01'], isGone: false },
    { pattern: 'system name', kind: 'left-out', versions: ['2025.11'], isGone: false },
  ])
})

test('unusedExceptions keeps a missing exception only while a version lacks the option', () => {
  const versions = [
    { tag: '2025.11', options },
    { tag: '2026.02', options: renamed },
  ]
  const unused = (pattern, tags) =>
    unusedExceptions([exception('missing', pattern, tags)], versions, new Set()).map(({ isGone }) => ({ isGone }))
  assert.deepEqual(unused('system host-name', ['2026.02']), [])
  assert.deepEqual(unused('system host-name'), [])
  assert.deepEqual(unused('system host-name', ['2025.11']), [{ isGone: false }])
  assert.deepEqual(unused('system host-name', ['2024.01']), [{ isGone: false }])
  assert.deepEqual(unused('service ssh', ['2026.02']), [{ isGone: true }])
})

test('unusedExceptions ignores covered options, except for missing ones', () => {
  const versions = [
    { tag: '2025.11', options },
    { tag: '2026.02', options: renamed },
  ]
  const exceptions = [
    exception('left-out', 'system host-name'),
    exception('no-page', 'interfaces ethernet <v>'),
    exception('no-page', 'interfaces ethernet <v> **'),
    exception('missing', 'system host-name', ['2026.02']),
  ]
  const covered = new Set(['system host-name', 'interfaces ethernet <v>'])
  assert.deepEqual(
    unusedExceptions(exceptions, versions, covered).map(({ pattern }) => pattern),
    ['system host-name', 'interfaces ethernet <v>'],
  )
})

test('placeless removes interface type and VLAN, firewall chain and VRF', () => {
  assert.equal(placeless('interfaces ethernet <v> mtu'), placeless('interfaces bonding <v> vif <v> mtu'))
  assert.equal(placeless('interfaces ethernet <v> mtu'), placeless('interfaces ethernet <v> vif-s <v> vif-c <v> mtu'))
  assert.equal(placeless('interfaces ethernet <v> mtu'), placeless('interfaces vpp bonding <v> vif <v> mtu'))
  assert.equal(
    placeless('firewall ipv4 name <v> rule <v> log'),
    placeless('firewall ipv6 input filter rule <v> log'),
  )
  assert.equal(placeless('vrf name <v> protocols bgp system-as'), placeless('protocols bgp system-as'))
})

test('placeless keeps the tag of a VLAN itself', () => {
  assert.equal(placeless('interfaces ethernet <v> vif <v>'), 'interfaces <v> vif <v>')
  assert.equal(placeless('interfaces vpp bonding <v> vif <v>'), 'interfaces <v> vif <v>')
  assert.equal(placeless('interfaces bonding <v> vif-s <v>'), 'interfaces <v> vif-s <v>')
  assert.equal(placeless('interfaces bonding <v> vif-s <v> vif-c <v>'), 'interfaces <v> vif-s <v> vif-c <v>')
  assert.equal(placeless('interfaces ethernet <v>'), 'interfaces <v>')
})

test('placeless keeps options apart that only share a name', () => {
  assert.notEqual(placeless('interfaces openvpn <v> mode'), placeless('interfaces bonding <v> mode'))
  assert.notEqual(placeless('interfaces openvpn <v> protocol'), placeless('interfaces ethernet <v> vif-s <v> protocol'))
  assert.equal(placeless('vrf name <v> table'), 'vrf name <v> table')
  assert.equal(placeless('firewall group port-group <v>'), 'firewall group port-group <v>')
})

test('difference finds added and removed options and changed defaults', () => {
  const older = { ...options, 'system timeout': leaf }
  const newer = { ...options, ...renamed, 'system timeout': { type: 'leaf', default: '10' }, service: other }
  delete newer['system host-name']
  assert.deepEqual(difference(older, newer), {
    added: ['system name'],
    removed: ['system host-name'],
    defaults: [{ option: 'system timeout', before: null, after: '10' }],
  })
})

test('groupPlaces collects the places of an option', () => {
  const groups = groupPlaces(['interfaces ethernet <v> mtu', 'system host-name', 'interfaces bonding <v> mtu'])
  assert.deepEqual(groups, [
    { option: 'interfaces <v> mtu', places: ['interfaces ethernet <v> mtu', 'interfaces bonding <v> mtu'] },
    { option: 'system host-name', places: ['system host-name'] },
  ])
})
