import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { update } from './update.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const page = readFileSync(join(here, 'stream-page.html'), 'utf8')
const all = ['2026.11', '2026.03', '2026.02', '2025.11', '1.5-stream-2025-Q2', '1.5-stream-2025-Q1']
const isoOf = (version) =>
  `https://community-downloads.vyos.dev/stream/${version}/vyos-${version}-generic-amd64.iso`
const signature = (comment) => `untrusted comment: signature\nRUTR\ntrusted comment: ${comment}\nqzfO==\n`

let dir, file

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'vyos-stream-'))
  file = join(dir, 'version.json')
  writeFileSync(file, 'as before')
})

afterEach(() => rmSync(dir, { recursive: true }))

// The servers of VyOS. `answers` replaces single answers, by address.
function servers(html, answers = {}) {
  return async (address, { method = 'GET' } = {}) => {
    if (address in answers) return answers[address]()
    if (address === 'https://vyos.net/get/stream/') return new Response(html)
    if (address.endsWith('.iso') && method === 'HEAD') return new Response(null)
    if (address.endsWith('.iso.minisig')) return new Response(signature('timestamp:1796036592\tfile:a.iso\thashed'))
    throw new Error(`unexpected request: ${method} ${address}`)
  }
}

const written = () => JSON.parse(readFileSync(file, 'utf8'))
const versions = () => written().map((entry) => entry.version)

async function refuses(fetch, message) {
  await assert.rejects(update(file, fetch), message)
  assert.equal(readFileSync(file, 'utf8'), 'as before')
}

describe('version file', () => {
  test('has all versions of the page with their address and date', async () => {
    await update(file, servers(page))
    assert.deepEqual(versions(), all)
    assert.deepEqual(written()[0], {
      url: isoOf('2026.11'),
      version: '2026.11',
      timestamp: '2026-11-30T11:03:12Z',
    })
    assert.equal(written()[5].url, isoOf('1.5-stream-2025-Q1'))
    assert.ok(readFileSync(file, 'utf8').endsWith(']\n'))
  })

  test('is sorted by version, whatever the order of the page', async () => {
    const names = ['1.5-stream-2025-Q1', '2025.11', '2027.01', '1.5-stream-2025-Q2', '2026.02', '2026.11']
    await update(file, servers(names.map((name) => `<a href="${isoOf(name)}">`).join('\n')))
    assert.deepEqual(versions(), ['2027.01', '2026.11', '2026.02', '2025.11', '1.5-stream-2025-Q2', '1.5-stream-2025-Q1'])
  })

  test('leaves out a version whose ISO is gone', async () => {
    await update(file, servers(page, { [isoOf('2026.11')]: () => new Response(null, { status: 404 }) }))
    assert.deepEqual(versions(), all.slice(1))
  })

  test('accepts a signature without "hashed"', async () => {
    const answer = () => new Response(signature('timestamp:1752168681\tfile:a.iso'))
    await update(file, servers(page, { [`${isoOf('2026.11')}.minisig`]: answer }))
    assert.equal(written()[0].timestamp, '2025-07-10T17:31:21Z')
  })
})

test('the file of this repository has only known versions and their addresses', () => {
  for (const { url, version, timestamp, ...rest } of JSON.parse(readFileSync(join(here, 'version.json'), 'utf8'))) {
    assert.match(version, /^[0-9][0-9A-Za-z.-]*$/)
    assert.equal(url, isoOf(version))
    assert.match(timestamp, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/)
    assert.deepEqual(rest, {})
  }
})

describe('the file stays as it is and the update fails', () => {
  for (const name of [
    '2026.12;reboot',
    '2026.12$(reboot)',
    '2026.12`reboot`',
    '2026.12 | reboot',
    '2026.12"; reboot; "',
    "2026.12'; reboot; '",
    '2026.12&amp;reboot',
    '2026.12/$(reboot)',
    '2026.12\nreboot',
    '2026.12<b>',
    '$(reboot)2026.12',
    '2026.12-beta',
    '２０２６.12',
  ]) {
    test(`for the name ${JSON.stringify(name)}`, () =>
      refuses(servers(page.replaceAll('2026.11', () => name)), /unexpected name/))
  }

  test('for an empty page', () => refuses(servers(''), /no versions/))

  test('for a page with another layout', async () => {
    await refuses(servers('<h3>VyOS Stream 2026.11</h3><a href="/download/2026.11">Download</a>'), /no versions/)
    await refuses(servers(page.replaceAll('vyos-2026.11-generic-amd64.iso', 'VyOS-Stream-2026.11.ISO')), /unexpected name/)
  })

  test('if a download has moved', async () => {
    const old = 'https://community-downloads.vyos.dev/stream/2026.11/'
    const gone = { [isoOf('2026.11')]: () => new Response(null, { status: 404 }) }
    for (const moved of ['https://downloads.vyos.io/stream/2026.11/', 'https://community-downloads.vyos.dev/2026.11/', '/stream/2026.11/']) {
      await refuses(servers(page.replaceAll(old, moved), gone), /unexpected address/)
    }
    // Only its text and the signature still name the file.
    const link = `href="${isoOf('2026.11')}"`
    await refuses(servers(page.replaceAll(link, 'href="/download/2026.11"'), gone), /no link/)
  })

  test('if the page answers with an error', () =>
    refuses(servers(page, { 'https://vyos.net/get/stream/': () => new Response(page, { status: 500 }) }), /500/))

  test('if no ISO is there', () =>
    refuses(
      servers(page, Object.fromEntries(all.map((v) => [isoOf(v), () => new Response(null, { status: 404 })]))),
      /no ISO/,
    ))

  test('if it is unclear whether an ISO is there', () =>
    refuses(servers(page, { [isoOf('2026.11')]: () => new Response(null, { status: 503 }) }), /503/))

  test('if a signature is missing or has no date of digits', async () => {
    const address = `${isoOf('2026.11')}.minisig`
    await refuses(servers(page, { [address]: () => new Response(null, { status: 404 }) }), /404/)
    for (const comment of ['timestamp:', 'timestamp:$(reboot)', 'timestamp:1796036592;reboot', 'file:a.iso']) {
      await refuses(servers(page, { [address]: () => new Response(signature(comment)) }), /no date/)
    }
  })
})

describe('pull request', () => {
  const branch = 'chore/vyos-stream-versions'
  let remote, work, env

  const git = (...args) => execFileSync('git', args, { cwd: work, env, encoding: 'utf8' }).trim()
  // What the job does after the update.
  const run = () => execFileSync(join(here, 'pull-request.sh'), { cwd: work, env, encoding: 'utf8', stdio: 'pipe' })
  const calls = () => (existsSync(env.GH_LOG) ? readFileSync(env.GH_LOG, 'utf8').trim().split('\n') : [])
  const offer = (text) => {
    git('switch', '--quiet', '--detach', 'origin/main')
    writeFileSync(join(work, 'vyos-stream/version.json'), text)
  }
  const onBranch = () => execFileSync('git', ['show', `${branch}:vyos-stream/version.json`], { cwd: remote, encoding: 'utf8' })
  const tip = () => execFileSync('git', ['rev-parse', branch], { cwd: remote, encoding: 'utf8' })

  beforeEach(() => {
    remote = join(dir, 'remote.git')
    work = join(dir, 'work')
    const bin = join(dir, 'bin')
    mkdirSync(bin)
    // Stands in for gh: knows one pull request, and logs what changes it.
    writeFileSync(
      join(bin, 'gh'),
      `#!/bin/sh
case "$2" in
  list) [ ! -f "$GH_OPEN" ] || echo 7; exit ;;
  create) touch "$GH_OPEN" ;;
  close) rm "$GH_OPEN" ;;
esac
echo "$2 $3" >> "$GH_LOG"
`,
    )
    chmodSync(join(bin, 'gh'), 0o755)
    env = {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      GH_OPEN: join(dir, 'open'),
      GH_LOG: join(dir, 'gh.log'),
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_SYSTEM: '/dev/null',
    }
    execFileSync('git', ['init', '--quiet', '--bare', '--initial-branch=main', remote], { env })
    execFileSync('git', ['clone', '--quiet', remote, work], { env, stdio: 'pipe' })
    mkdirSync(join(work, 'vyos-stream'))
    writeFileSync(join(work, 'vyos-stream/version.json'), 'one\n')
    git('add', '.')
    git('-c', 'user.name=a', '-c', 'user.email=a@example.com', 'commit', '--quiet', '-m', 'first')
    git('push', '--quiet', 'origin', 'HEAD:main')
  })

  test('is not opened without a change', () => {
    run()
    assert.deepEqual(calls(), [])
    assert.equal(git('ls-remote', '--heads', 'origin', branch), '')
  })

  test('is opened once and then updated', () => {
    offer('two\n')
    run()
    assert.deepEqual(calls(), ['create --base'])
    assert.equal(onBranch(), 'two\n')
    assert.match(git('log', '-1', '--format=%s', 'origin/main..HEAD'), /^chore: .{1,43}$/)

    // The same again leaves the commit alone, and with it its checks.
    const before = tip()
    offer('two\n')
    run()
    assert.equal(tip(), before)

    offer('three\n')
    run()
    assert.equal(onBranch(), 'three\n')
    assert.equal(git('rev-list', '--count', 'origin/main..HEAD'), '1')
    assert.deepEqual(calls(), ['create --base'])
  })

  test('is based on the new main if the file has changed there', () => {
    offer('two\n')
    run()
    offer('by hand\n')
    git('-c', 'user.name=a', '-c', 'user.email=a@example.com', 'commit', '--quiet', '-am', 'second')
    git('push', '--quiet', 'origin', 'HEAD:main')

    offer('two\n')
    run()
    assert.equal(onBranch(), 'two\n')
    assert.equal(git('ls-remote', 'origin', branch).split('\t')[0], git('rev-parse', 'HEAD'))
    assert.equal(git('rev-parse', 'HEAD^'), git('rev-parse', 'origin/main'))
    assert.deepEqual(calls(), ['create --base'])
  })

  test('is opened again with a branch left over from a merged one', () => {
    offer('two\n')
    run()
    rmSync(env.GH_OPEN)
    offer('two\n')
    run()
    assert.deepEqual(calls(), ['create --base', 'create --base'])
  })

  test('is closed if main already has the right file', () => {
    offer('two\n')
    run()
    offer('one\n')
    run()
    assert.deepEqual(calls(), ['create --base', 'close 7'])
  })
})
