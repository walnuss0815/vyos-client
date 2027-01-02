import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('pull-request.sh', import.meta.url))
const branch = 'chore/lists'
const title = 'chore: update the lists'
const created = `pr create --base main --head ${branch} --title ${title} --body`
const edited = 'api --silent --method PATCH repos/{owner}/{repo}/pulls/7 --raw-field'

let dir, remote, work, env

const git = (...args) => execFileSync('git', args, { cwd: work, env, encoding: 'utf8' }).trim()
const inRemote = (...args) => execFileSync('git', args, { cwd: remote, env, encoding: 'utf8' })
const run = (text = 'text') =>
  execFileSync(script, [branch, title, 'a.txt', 'docs/b.txt'], { cwd: work, env, input: text, encoding: 'utf8', stdio: 'pipe' })

// What changed something on GitHub, without the texts.
const calls = () => (existsSync(env.GH_LOG) ? readFileSync(env.GH_LOG, 'utf8').trim().split('\n') : [])
const text = () => readFileSync(env.GH_TEXT, 'utf8')

const write = (a, b = 'b\n') => {
  writeFileSync(join(work, 'a.txt'), a)
  writeFileSync(join(work, 'docs/b.txt'), b)
}
// A new run of the workflow that writes the files.
const offer = (...contents) => {
  git('switch', '--quiet', '--force', '--detach', 'origin/main')
  write(...contents)
}
const commit = (message) => git('-c', 'user.name=a', '-c', 'user.email=a@example.com', 'commit', '--quiet', '-am', message)
const onBranch = (file = 'a.txt') => inRemote('show', `${branch}:${file}`)
const tip = () => inRemote('rev-parse', branch)

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pull-request-'))
  remote = join(dir, 'remote.git')
  work = join(dir, 'work')
  const bin = join(dir, 'bin')
  mkdirSync(bin)
  // Stands in for gh: knows one pull request, and logs what changes it. The
  // text is always the last argument.
  writeFileSync(
    join(bin, 'gh'),
    `#!/usr/bin/env bash
case "$1 $2" in
  'pr list') [ ! -f "$GH_OPEN" ] || echo 7; exit ;;
  'pr create') touch "$GH_OPEN" ;;
  'pr close') rm "$GH_OPEN"; echo "$1 $2 $3" >> "$GH_LOG"; exit ;;
esac
echo "\${*:1:$#-1}" >> "$GH_LOG"
printf '%s' "\${*: -1}" > "$GH_TEXT"
`,
  )
  chmodSync(join(bin, 'gh'), 0o755)
  env = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    GH_OPEN: join(dir, 'open'),
    GH_LOG: join(dir, 'gh.log'),
    GH_TEXT: join(dir, 'text'),
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_SYSTEM: '/dev/null',
  }
  execFileSync('git', ['init', '--quiet', '--bare', '--initial-branch=main', remote], { env })
  execFileSync('git', ['clone', '--quiet', remote, work], { env, stdio: 'pipe' })
  mkdirSync(join(work, 'docs'))
  write('one\n')
  writeFileSync(join(work, 'other.txt'), 'other\n')
  git('add', '.')
  commit('first')
  git('push', '--quiet', 'origin', 'HEAD:main')
})

afterEach(() => rmSync(dir, { recursive: true }))

test('is not opened without a change', () => {
  writeFileSync(join(work, 'other.txt'), 'not one of the files\n')
  run()
  assert.deepEqual(calls(), [])
  assert.equal(git('ls-remote', '--heads', 'origin', branch), '')
})

test('is opened once and then updated', () => {
  offer('two\n', 'b2\n')
  writeFileSync(join(work, 'other.txt'), 'not one of the files\n')
  run('first text')
  assert.deepEqual(calls(), [created])
  assert.equal(text(), 'first text')
  assert.equal(onBranch(), 'two\n')
  assert.equal(onBranch('docs/b.txt'), 'b2\n')
  assert.equal(onBranch('other.txt'), 'other\n')
  assert.equal(git('log', '-1', '--format=%s', 'origin/main..HEAD'), title)

  // The same again leaves the commit alone, and with it its checks.
  const before = tip()
  offer('two\n', 'b2\n')
  run()
  assert.equal(tip(), before)

  offer('two\n', 'b3\n')
  run('third text')
  assert.equal(onBranch('docs/b.txt'), 'b3\n')
  assert.equal(git('rev-list', '--count', 'origin/main..HEAD'), '1')
  assert.deepEqual(calls(), [created, edited, edited])
  assert.equal(text(), 'body=third text')
})

test('takes its text as it is', () => {
  const odd = '$(touch hacked) `touch hacked` "; touch hacked; \' \\n @file\n\n- 100 %s'
  offer('two\n')
  run(odd)
  assert.equal(text(), odd)
  offer('three\n')
  run(odd)
  assert.equal(text(), `body=${odd}`)
  assert.ok(!existsSync(join(work, 'hacked')))
})

test('is based on the new main if a file has changed there', () => {
  offer('two\n')
  run()
  offer('by hand\n')
  commit('second')
  git('push', '--quiet', 'origin', 'HEAD:main')

  offer('two\n')
  run()
  assert.equal(onBranch(), 'two\n')
  assert.equal(tip().trim(), git('rev-parse', 'HEAD'))
  assert.equal(git('rev-parse', 'HEAD^'), inRemote('rev-parse', 'main').trim())
  assert.deepEqual(calls(), [created, edited])
})

test('is based on the new main if that has moved since the checkout', () => {
  const start = git('rev-parse', 'HEAD')
  writeFileSync(join(work, 'other.txt'), 'newer\n')
  commit('second')
  git('push', '--quiet', 'origin', 'HEAD:main')
  git('switch', '--quiet', '--detach', start)

  write('two\n')
  run()
  assert.equal(git('rev-parse', 'HEAD^'), inRemote('rev-parse', 'main').trim())
  assert.equal(inRemote('diff', '--name-only', 'main', branch), 'a.txt\n')
  assert.equal(onBranch('other.txt'), 'newer\n')
})

test('replaces what somebody has changed on its branch', () => {
  offer('two\n')
  run()
  write('by hand\n')
  commit('by hand')
  git('push', '--quiet', 'origin', `HEAD:${branch}`)

  offer('two\n')
  run()
  assert.equal(onBranch(), 'two\n')
  assert.equal(git('rev-list', '--count', 'origin/main..HEAD'), '1')
})

test('is opened again with a branch left over from a merged one', () => {
  offer('two\n')
  run()
  rmSync(env.GH_OPEN)
  offer('two\n')
  run()
  assert.deepEqual(calls(), [created, created])
})

test('is closed if main already has the right files', () => {
  offer('two\n')
  run()
  offer('one\n')
  run()
  assert.deepEqual(calls(), [created, 'pr close 7'])
})
