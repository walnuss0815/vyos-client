import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const tool = fileURLToPath(new URL('check.mjs', import.meta.url))

const other = { type: 'other', default: null }
const tag = { type: 'tag', default: null }
const leaf = { type: 'leaf', default: null }
const withDefault = (value) => ({ type: 'leaf', default: value })

const base = {
  interfaces: other,
  'interfaces ethernet <v>': tag,
  'interfaces ethernet <v> mtu': withDefault('1500'),
  'interfaces ethernet <v> vif <v>': tag,
  'interfaces ethernet <v> vif <v> mtu': leaf,
  'service conntrack-sync listen-address': leaf,
  'system host-name': leaf,
}

const versions = {
  rolling: [
    '2026.12.24-rolling',
    {
      ...base,
      'interfaces ethernet <v> mtu': withDefault('a|b'),
      'interfaces ethernet <v> speed': leaf,
      'interfaces bonding <v> speed': leaf,
      'newthing <v>': tag,
    },
  ],
  'stream-0': ['2026.11', base],
  'stream-1': ['2026.03', base],
  'stream-2': ['2026.02', base],
  'stream-3': ['2025.11', { ...base, 'system old-name': leaf }],
}

const defaultCommitted = ['interfaces ethernet <v>', 'interfaces ethernet <v> mtu']

let root

const path = (name) => join(root, name)
const read = (name) => readFileSync(path(name), 'utf8')

function write(name, content) {
  mkdirSync(dirname(path(name)), { recursive: true })
  writeFileSync(path(name), typeof content === 'string' ? content : JSON.stringify(content))
}

const writeCovered = (...options) => write('e2e/parity/covered.txt', options.map((o) => `${o}\n`).join(''))
const writeCommitted = (key, options, end = 'complete\n') =>
  write(`e2e/tests/logs/committed-${key}.txt`, options.map((o) => `${o}\n`).join('') + end)

function run(...args) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [tool, ...args], {
    encoding: 'utf8',
    env: { ...process.env, PARITY_ROOT: root },
  })
  return { status, stdout, stderr }
}

function update() {
  const result = run('update', path('e2e/tests/logs'))
  assert.equal(result.status, 0, result.stderr)
  return read('docs/vyos-parity.md')
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'parity-'))
  mkdirSync(path('docs'))
  for (const [key, [name, options]] of Object.entries(versions)) {
    write(`e2e/.cache/${key}/options.json`, { tag: name, options })
    writeCommitted(key, defaultCommitted)
  }
  writeCovered(...defaultCommitted)
  write('e2e/parity/exceptions.json', [])
})

afterEach(() => rmSync(root, { recursive: true }))

test('version fails and names an option that is missing', () => {
  writeCovered(...defaultCommitted, 'system old-name')
  const { status, stdout } = run('version', 'rolling')
  assert.equal(status, 1)
  assert.match(stdout, /missing[^]*- `system old-name`/i)
})

test('version lists an undecided option and passes', () => {
  const { status, stdout } = run('version', 'rolling')
  assert.equal(status, 0)
  assert.match(stdout, /undecided[^]*- `system host-name`/i)
})

test('version compares with the previous options', () => {
  write('previous.json', {
    tag: '2026.12.20-rolling',
    options: {
      ...base,
      'interfaces ethernet <v> vif <v> mtu': withDefault('1400'),
      'system old-name': leaf,
    },
  })
  const { status, stdout } = run('version', 'rolling', path('previous.json'))
  assert.equal(status, 0)
  assert.match(stdout, /2026\.12\.20-rolling/)
  assert.match(stdout, /New:\n\n- `newthing <v>`: not covered/)
  assert.match(stdout, /Removed:\n\n- `system old-name`: not covered/)
  assert.match(stdout, /\| `interfaces ethernet <v> mtu` \| `1500` \| `a\\\|b` \| covered \|/)
  assert.doesNotMatch(stdout, /1400/)
})

test('version runs without the previous options', () => {
  write('broken.json', '')
  write('empty.json', {})
  for (const args of [[], [path('absent.json')], [path('broken.json')], [path('empty.json')]]) {
    const { status, stdout } = run('version', 'rolling', ...args)
    assert.equal(status, 0)
    assert.match(stdout, /Not compared with the previous version/)
  }
})

test('version lists unused exceptions with kind and versions', () => {
  write('e2e/parity/exceptions.json', [
    { options: ['service **'], kind: 'left-out', reason: 'test', versions: ['2024.01'] },
    { options: ['system gone'], kind: 'missing', reason: 'test' },
  ])
  const { status, stdout } = run('version', 'rolling')
  assert.equal(status, 0)
  assert.match(stdout, /- `service \*\*` \(left-out, 2024\.01\)/)
  assert.match(stdout, /- `system gone` \(missing, all versions\).*covered\.txt/)
})

test('version says so if it cannot look for unused exceptions', () => {
  rmSync(path('e2e/.cache/stream-2'), { recursive: true })
  const { status, stdout } = run('version', 'rolling')
  assert.equal(status, 0)
  assert.match(stdout, /Unused exceptions[^]*stream-2/)
})

test('run fails if a covered option was not committed', () => {
  writeCommitted('rolling', ['interfaces ethernet <v>', 'system host-name'])
  const { status, stdout } = run('run', 'rolling')
  assert.equal(status, 1)
  assert.match(stdout, /not committed[^]*- `interfaces ethernet <v> mtu`/i)
  assert.match(stdout, /newly committed[^]*- `system host-name`/i)
  assert.doesNotMatch(stdout, /`complete`/)
})

test('run passes if all covered options were committed', () => {
  assert.equal(run('run', 'rolling').status, 0)
})

test('run refuses a list that is not complete', () => {
  writeCommitted('rolling', defaultCommitted, '')
  const { status, stdout, stderr } = run('run', 'rolling')
  assert.equal(status, 1)
  assert.equal(stdout, '')
  assert.match(stderr, /committed-rolling\.txt.*not complete/)
})

test('a list of another version is refused without printing it', () => {
  writeCommitted('rolling', ['system Secret'])
  for (const args of [['run', 'rolling'], ['update', path('e2e/tests/logs')]]) {
    const { status, stdout, stderr } = run(...args)
    assert.equal(status, 1)
    assert.match(stderr, /committed-rolling\.txt/)
    assert.doesNotMatch(stdout + stderr, /Secret/)
  }
})

test('update refuses incomplete input and changes nothing', () => {
  write('docs/vyos-parity.md', 'old page\n')
  const breakings = [
    () => writeCommitted('stream-1', defaultCommitted, ''),
    () => rmSync(path('e2e/tests/logs/committed-stream-1.txt')),
    () => rmSync(path('e2e/.cache/stream-1/options.json')),
  ]
  for (const breakInput of breakings) {
    writeCommitted('stream-1', defaultCommitted)
    writeCommitted('rolling', [...defaultCommitted, 'system host-name'])
    breakInput()
    const { status, stderr } = run('update', path('e2e/tests/logs'))
    assert.equal(status, 1)
    assert.match(stderr, /stream-1/)
    assert.equal(read('e2e/parity/covered.txt'), defaultCommitted.map((o) => `${o}\n`).join(''))
    assert.equal(read('docs/vyos-parity.md'), 'old page\n')
  }
})

test('update writes the union of all versions, sorted', () => {
  writeCommitted('stream-3', ['system old-name'])
  writeCommitted('rolling', ['system host-name', 'interfaces ethernet <v>'])
  const result = run('update', path('e2e/tests/logs'))
  assert.equal(result.status, 0)
  assert.equal(
    read('e2e/parity/covered.txt'),
    'interfaces ethernet <v>\ninterfaces ethernet <v> mtu\nsystem host-name\nsystem old-name\n',
  )
  assert.match(result.stdout, /- `system old-name`/)
})

test('update lists unused exceptions', () => {
  write('e2e/parity/exceptions.json', [{ options: ['service nothing'], kind: 'no-page', reason: 'test' }])
  const { status, stdout } = run('update', path('e2e/tests/logs'))
  assert.equal(status, 0)
  assert.match(stdout, /- `service nothing` \(no-page, all versions\)/)
})

test('the page starts with where it comes from and has a table for each version', () => {
  write('e2e/parity/exceptions.json', [
    { options: ['service conntrack-sync **'], kind: 'left-out', reason: 'test' },
    { options: ['interfaces ethernet <v> vif <v> mtu'], kind: 'untested', reason: 'test' },
    { options: ['newthing <v>'], kind: 'no-page', reason: 'test' },
  ])
  const page = update()
  const start = page.split('\n').slice(0, 12).join('\n')
  assert.match(start, /generated/)
  assert.match(start, /check\.mjs update/)
  assert.match(start, /accepted by a real router/)

  const header = '| Area | Options | Covered | Left out | No page yet | Not tested | Undecided |'
  assert.equal(page.split(header).length - 1, 5)
  for (const [name] of Object.values(versions)) assert.ok(page.includes(name))

  const rolling = page.slice(page.indexOf(header)).split('\n\n')[0]
  assert.deepEqual(rolling.split('\n').slice(2), [
    '| Interfaces | 6 | 2 | 0 | 0 | 1 | 3 |',
    '| High Availability | 1 | 0 | 1 | 0 | 0 | 0 |',
    '| System | 1 | 0 | 0 | 0 | 0 | 1 |',
    '| Other | 1 | 0 | 0 | 1 | 0 | 0 |',
    '| **Total** | 9 | 2 | 1 | 1 | 1 | 4 |',
    '| **Total without places** | 7 | 2 | 1 | 1 | 0 | 3 |',
  ])
})

test('the page has the details below the tables, in order', () => {
  writeCommitted('stream-3', ['system old-name'])
  write('e2e/parity/exceptions.json', [
    { options: ['system old-name'], kind: 'missing', reason: 'Renamed in 2026.02' },
    { options: ['newthing **'], kind: 'left-out', reason: 'Not for this app' },
  ])
  const page = update()
  const [tables, missing, differences, notCovered] = page.split(
    /^## (?:Used by the app, but missing in a version|Differences between versions|Not covered)$/m,
  )
  assert.ok(tables.includes('| Area |'))

  assert.doesNotMatch(missing, /<details>/)
  assert.match(missing, /\| `system old-name` \| rolling, 2026\.11, 2026\.03, 2026\.02 \| Renamed in 2026\.02 \|/)

  assert.equal(differences.split('<details>').length - 1, 4)
  assert.match(differences, /\*\*Interfaces\*\*\n\nNew:\n\n- `interfaces <v> speed` \(2 places\): not covered/)
  assert.match(differences, /\| `interfaces ethernet <v> mtu` \| `1500` \| `a\\\|b` \| covered \|/)
  assert.match(differences, /Removed:\n\n- `system old-name`: covered/)

  assert.match(notCovered, /<summary>System: 1 undecided<\/summary>[^]*- `system host-name`/)
  assert.match(notCovered, /<summary>Other: 0 undecided<\/summary>[^]*- Left out: `newthing \*\*` \(1 place\)\. Not for this app/)
})

test('a missing option without a reason is on the page', () => {
  writeCommitted('stream-3', ['system old-name'])
  assert.match(update(), /\| `system old-name` \| rolling, .* \| No reason given yet \|/)
})

test('an option that is covered in some places says so', () => {
  writeCommitted('rolling', ['interfaces bonding <v> speed'])
  assert.match(update(), /- `interfaces <v> speed` \(2 places\): covered in 1/)
})

test('an option that is new in one place only is listed with its full path', () => {
  const [name, options] = versions.rolling
  const more = { ...options, 'interfaces bonding <v> mtu': leaf, 'interfaces dummy <v> mtu': leaf }
  write('e2e/.cache/rolling/options.json', { tag: name, options: more })
  const differences = update().split('## Differences between versions')[1].split('## Not covered')[0]
  assert.match(differences, /- `interfaces bonding <v> mtu`: not covered\n/)
  assert.match(differences, /- `interfaces dummy <v> mtu`: not covered\n/)
  assert.doesNotMatch(differences, /`interfaces <v> mtu`/)
})

test('the folded lists have the options of a VRF where those outside of one are', () => {
  const top = 'protocols bgp system-as'
  const inVrf = `vrf name <v> ${top}`
  const older = { ...base, [top]: leaf, [inVrf]: leaf, 'protocols bgp port': withDefault('1') }
  const newer = { ...older, 'vrf name <v> protocols bgp port': leaf, 'vrf name <v> service ssh port': leaf }
  for (const [key, [name]] of Object.entries(versions)) {
    write(`e2e/.cache/${key}/options.json`, { tag: name, options: key === 'rolling' ? newer : older })
    writeCommitted(key, [top, 'protocols bgp port'])
  }
  write('e2e/parity/exceptions.json', [
    { options: ['vrf name <v> protocols bgp port'], kind: 'no-page', reason: 'test' },
  ])
  const page = update()

  const differences = page.split('## Differences between versions')[1].split('## Not covered')[0]
  assert.match(differences, /\*\*Protocols\*\*\n\nNew:\n\n- `vrf name <v> protocols bgp port`: not covered/)
  assert.match(differences, /\*\*Service\*\*\n\nNew:\n\n- `vrf name <v> service ssh port`: not covered/)
  assert.doesNotMatch(differences, /\*\*Interfaces\*\*/)

  const areas = page.split('## Not covered')[1].split('<summary>')
  const protocols = areas.find((text) => text.startsWith('Protocols:'))
  assert.ok(protocols.includes(`- \`${inVrf}\``))
  assert.ok(protocols.includes('- No page yet: `vrf name <v> protocols bgp port`'))
  assert.doesNotMatch(areas.find((text) => text.startsWith('Interfaces:')), /vrf name/)

  // The tables count them under Interfaces.
  assert.match(page, /\| Protocols \| 2 \| 2 \|/)
})

test('the summaries give the number of options and of their places', () => {
  const page = update()
  assert.match(page, /<summary>2026\.11 to rolling: 2 new \(3 places\), 0 removed, 1 changed defaults<\/summary>/)
  assert.match(page, /<summary>Interfaces: 3 undecided \(4 places\)<\/summary>/)
})

test('an exception for rolling applies to the page after the tag changed', () => {
  writeCommitted('stream-3', ['system old-name'])
  write('e2e/parity/exceptions.json', [
    { options: ['system old-name'], kind: 'missing', reason: 'Gone', versions: ['rolling'] },
  ])
  for (const tag of ['2026.12.24-0014-rolling', '2026.12.28-0014-rolling']) {
    write('e2e/.cache/rolling/options.json', { tag, options: versions.rolling[1] })
    const page = update()
    assert.match(page, /\| `system old-name` \| rolling \| Gone \|/)
    assert.match(page, /\| `system old-name` \| 2026\.11, 2026\.03, 2026\.02 \| No reason given yet \|/)
  }
})

test('an exception with an unknown kind or without a reason is refused', () => {
  for (const wrong of [{ kind: 'leftout', reason: 'test' }, { kind: 'left-out' }, { kind: 'left-out', reason: ' ' }]) {
    write('e2e/parity/exceptions.json', [{ options: ['system host-name'], ...wrong }])
    for (const args of [['version', 'rolling'], ['run', 'rolling'], ['update', path('e2e/tests/logs')]]) {
      const { status, stdout, stderr } = run(...args)
      assert.equal(status, 1)
      assert.equal(stdout, '')
      assert.match(stderr, /^The exception for system host-name has /)
    }
  }
})

test('<v> is always inside backticks', () => {
  write('e2e/parity/exceptions.json', [
    { options: ['newthing <v>'], kind: 'left-out', reason: 'Only for <v> and `<v>`' },
  ])
  const pages = [update(), run('version', 'rolling', path('e2e/.cache/stream-3/options.json')).stdout]
  for (const page of pages) {
    assert.ok(page.includes('`newthing <v>`'))
    assert.doesNotMatch(page.replace(/`[^`\n]*`/g, ''), /<v>/)
  }
})

test('the same input gives the same bytes', () => {
  const page = update()
  const covered = read('e2e/parity/covered.txt')
  assert.equal(update(), page)
  assert.equal(read('e2e/parity/covered.txt'), covered)
  assert.ok(page.endsWith('\n') && !page.endsWith('\n\n'))
})

test('wrong arguments are refused', () => {
  for (const args of [[], ['version'], ['version', 'stream-9'], ['run', '../x'], ['update']]) {
    const { status, stderr } = run(...args)
    assert.equal(status, 1)
    assert.match(stderr, /usage/)
  }
  assert.ok(!existsSync(path('docs/vyos-parity.md')))
})
