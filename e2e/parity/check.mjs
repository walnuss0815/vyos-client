// Compares the options of the pinned VyOS versions with what the app
// covers, and writes the result as Markdown to stdout.
//
// Usage:
//   check.mjs version <key> [previous-options.json]
//     Fails if the version lacks an option that the app uses. With the
//     options of the previous version, it also lists what changed.
//   check.mjs run <key>
//     Fails if the e2e run didn't commit an option of the covered list.
//   check.mjs update <directory>
//     Writes covered.txt and docs/vyos-parity.md from the
//     committed-<key>.txt of complete e2e runs on all versions.
//
// Needs the command lists of list-options.sh.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { appliesTo, compare, difference, groupPlaces, matchesPattern, placeless, unusedExceptions } from './options.mjs'

const root = process.env.PARITY_ROOT ?? fileURLToPath(new URL('../../', import.meta.url))
const coveredFile = join(root, 'e2e/parity/covered.txt')
const pageFile = join(root, 'docs/vyos-parity.md')

// Newest first.
const keys = ['rolling', 'stream-0', 'stream-1', 'stream-2', 'stream-3']

// As in the menu, in the order of docs/roadmap.md.
const areas = [
  ['Interfaces', ['interfaces', 'vrf', 'netns']],
  ['Protocols', ['protocols']],
  ['Load Balancing', ['load-balancing']],
  ['QoS', ['qos']],
  ['High Availability', ['high-availability']],
  ['Firewall', ['firewall']],
  ['NAT', ['nat', 'nat64', 'nat66']],
  ['VPN', ['vpn']],
  ['Policy', ['policy']],
  ['PKI', ['pki']],
  ['Service', ['service']],
  ['Container', ['container']],
  ['System', ['system']],
  ['VPP', ['vpp']],
  ['Other', []],
]

const columns = [
  ['covered', 'Covered'],
  ['left-out', 'Left out'],
  ['no-page', 'No page yet'],
  ['untested', 'Not tested'],
  ['undecided', 'Undecided'],
]

class Refusal extends Error {}

// Reading

const optionsPath = (key) => join(root, 'e2e/.cache', key, 'options.json')

function readVersion(key) {
  if (!existsSync(optionsPath(key))) {
    throw new Refusal(`The command list of ${key} is absent. Run e2e/list-options.sh ${key} first.`)
  }
  const { tag, options } = JSON.parse(readFileSync(optionsPath(key), 'utf8'))
  return { key, tag, options, name: key === 'rolling' ? 'rolling' : tag }
}

const readLines = (path) => readFileSync(path, 'utf8').split('\n').filter(Boolean)

const readCovered = () => new Set(readLines(coveredFile))

const kinds = ['left-out', 'no-page', 'untested', 'missing']

function readExceptions() {
  const exceptions = JSON.parse(readFileSync(join(root, 'e2e/parity/exceptions.json'), 'utf8'))
  for (const { options, kind, reason } of exceptions) {
    const subject = `The exception for ${options.join(', ')} has`
    if (!kinds.includes(kind)) throw new Refusal(`${subject} the unknown kind "${kind}". Use one of: ${kinds.join(', ')}.`)
    if (!reason?.trim()) throw new Refusal(`${subject} no reason.`)
  }
  return exceptions
}

function readCommitted(directory, { key, tag, options }) {
  const file = `committed-${key}.txt`
  const path = join(directory, file)
  if (!existsSync(path)) throw new Refusal(`${file} is absent. Run the e2e tests on ${key} first.`)
  const lines = readLines(path)
  if (lines.pop() !== 'complete') {
    throw new Refusal(`${file} is not complete, because the e2e tests failed or stopped. Run them again on ${key}.`)
  }
  if (lines.some((line) => !Object.hasOwn(options, line))) {
    throw new Refusal(`${file} has options that VyOS ${tag} doesn't have. Run the e2e tests again on ${key}.`)
  }
  return new Set(lines)
}

function readPrevious(path) {
  try {
    const previous = JSON.parse(readFileSync(path, 'utf8'))
    return previous.options ? previous : null
  } catch {
    return null
  }
}

// Markdown

const code = (text) => `\`${text}\``

const cell = (text) => text.replaceAll('|', '\\|')

// GitHub takes <v> outside of backticks as HTML and hides it.
const prose = (text) => text.replace(/`[^`]*`|</g, (found) => (found === '<' ? '&lt;' : found))

const table = (header, rows) =>
  [header, header.map(() => '---'), ...rows].map((row) => `| ${row.join(' | ')} |`).join('\n')

const list = (lines) => lines.map((line) => `- ${line}`).join('\n')

const folded = (summary, blocks) => ['<details>', `<summary>${summary}</summary>`, ...blocks, '</details>']

const heading = ({ key, tag }) => (key === 'rolling' ? `rolling (${tag})` : tag)

const page = (blocks) => `${blocks.join('\n\n')}\n`

// Grouping

function areaOf(option) {
  const [first, second] = option.split(' ')
  if (first === 'service' && second === 'conntrack-sync') return 'High Availability'
  return areas.find(([, words]) => words.includes(first))?.[0] ?? 'Other'
}

// An option of a VRF belongs to the area of the same option outside of one.
const listArea = ({ option }) => areaOf(placeless(option))

function byArea(items, areaOfItem = listArea) {
  const found = Map.groupBy(items, areaOfItem)
  return areas.filter(([area]) => found.has(area)).map(([area]) => [area, found.get(area)])
}

const byName = (a, b) => (a.option < b.option ? -1 : a.option > b.option ? 1 : 0)

const label = ({ option, places }) => code(option) + (places.length > 1 ? ` (${places.length} places)` : '')

/** The number of entries, and of their places if there are more. */
function counted(entries, word) {
  const places = entries.reduce((sum, entry) => sum + entry.places.length, 0)
  return `${entries.length} ${word}${places > entries.length ? ` (${places} places)` : ''}`
}

/** Changed options with their coverage. The places of an option are one entry,
 * unless it also exists in a place that didn't change: the short path would
 * then say too much. */
function changedOptions(changed, options, covered) {
  const isChanged = new Set(changed)
  const unchanged = new Set(Object.keys(options).filter((option) => !isChanged.has(option)).map(placeless))
  return groupPlaces(changed)
    .flatMap(({ option, places }) =>
      places.length === 1 || unchanged.has(option)
        ? places.map((path) => ({ option: path, places: [path] }))
        : [{ option, places }],
    )
    .map((entry) => {
      const count = entry.places.filter((path) => covered.has(path)).length
      const coverage = count === 0 ? 'not covered' : count === entry.places.length ? 'covered' : `covered in ${count}`
      return { ...entry, coverage }
    })
    .sort(byName)
}

// Parts of the report

function summaryTable({ status }) {
  const counts = (statuses) => [
    statuses.length,
    ...columns.map(([kind]) => statuses.filter((found) => found === kind).length),
  ]
  const rows = byArea([...status], ([option]) => areaOf(option)).map(([area, entries]) => [
    area,
    ...counts(entries.map(([, found]) => found)),
  ])

  const order = ['covered', 'undecided', 'no-page', 'untested', 'left-out']
  const once = groupPlaces([...status.keys()]).map(({ places }) =>
    order.find((kind) => places.some((path) => status.get(path) === kind)),
  )

  return table(
    ['Area', 'Options', ...columns.map(([, title]) => title)],
    [...rows, ['**Total**', ...counts([...status.values()])], ['**Total without places**', ...counts(once)]],
  )
}

/** The changes between two versions by area, and how many there are. */
function changes(older, newer, covered, onlyCoveredDefaults = false) {
  const { added, removed, defaults } = difference(older.options, newer.options)
  const shown = defaults.filter(({ option }) => !onlyCoveredDefaults || covered.has(option))
  const sameChange = Map.groupBy(shown, ({ before, after }) => JSON.stringify([before, after]))
  const entries = {
    added: changedOptions(added, newer.options, covered),
    removed: changedOptions(removed, older.options, covered),
    defaults: [...sameChange.values()].flatMap((group) =>
      changedOptions(
        group.map(({ option }) => option),
        newer.options,
        covered,
      ).map((entry) => ({ ...group[0], ...entry })),
    ),
  }
  const all = Object.entries(entries).flatMap(([kind, found]) => found.map((entry) => ({ ...entry, kind })))

  const value = (text) => (text === null ? 'none' : text === '' ? 'empty' : cell(code(text)))
  const blocks = byArea(all).flatMap(([area, found]) => {
    const of = (kind) => found.filter((entry) => entry.kind === kind)
    const lines = (title, kind) =>
      of(kind).length ? [title, list(of(kind).map((entry) => `${label(entry)}: ${entry.coverage}`))] : []
    const rows = of('defaults')
      .sort(byName)
      .map((entry) => [label(entry), value(entry.before), value(entry.after), entry.coverage])
    return [
      `**${area}**`,
      ...lines('New:', 'added'),
      ...lines('Removed:', 'removed'),
      ...(rows.length ? ['Changed defaults:', table(['Option', 'Before', 'After', 'App'], rows)] : []),
    ]
  })
  return {
    summary: [
      counted(entries.added, 'new'),
      counted(entries.removed, 'removed'),
      counted(entries.defaults, 'changed defaults'),
    ].join(', '),
    blocks: blocks.length ? blocks : ['No changes.'],
  }
}

function missingTable(versions, covered, exceptions) {
  const rows = [...covered].sort().flatMap((option) => {
    const without = versions
      .filter(({ status }) => !status.has(option))
      .map(({ tag, name }) => ({
        name,
        reason:
          exceptions.find(
            (e) => e.kind === 'missing' && appliesTo(e, tag) && e.options.some((p) => matchesPattern(p, option)),
          )?.reason ?? 'No reason given yet',
      }))
    return [...Map.groupBy(without, ({ reason }) => reason)].map(([reason, found]) => [
      code(option),
      found.map(({ name }) => name).join(', '),
      cell(prose(reason)),
    ])
  })
  return rows.length ? table(['Option', 'Missing in', 'Reason'], rows) : 'None.'
}

/** What the versions don't cover, folded by area: exceptions with their
 * reason, undecided options by name. */
function notCovered(versions, exceptions) {
  const statusOf = new Map()
  for (const { name, tag, status } of versions) {
    for (const [option, kind] of status) {
      if (!statusOf.has(option)) statusOf.set(option, [])
      statusOf.get(option).push({ name, tag, kind })
    }
  }

  const undecided = groupPlaces([...statusOf.keys()])
    .flatMap(({ option, places }) => {
      const open = places.filter((path) => statusOf.get(path).some(({ kind }) => kind === 'undecided'))
      if (!open.length) return []
      const names = versions
        .map(({ name }) => name)
        .filter((name) =>
          open.some((path) => statusOf.get(path).some((found) => found.name === name && found.kind === 'undecided')),
        )
      const count = open.length === places.length ? open.length : `${open.length} of ${places.length}`
      const notes = [
        ...(open.length > 1 ? [`${count} places`] : []),
        ...(names.length < versions.length ? [`in ${names.join(', ')}`] : []),
      ]
      const shown = open.length === 1 ? open[0] : option
      return [{ option: shown, places: open, line: code(shown) + (notes.length ? ` (${notes.join('; ')})` : '') }]
    })
    .sort(byName)

  const explained = exceptions
    .filter(({ kind }) => kind !== 'missing')
    .flatMap((exception) => {
      const matching = [...statusOf].flatMap(([option, found]) => {
        if (!found.some(({ kind, tag }) => kind === exception.kind && appliesTo(exception, tag))) return []
        const patterns = exception.options.filter((pattern) => matchesPattern(pattern, option))
        return patterns.length ? [{ option, patterns }] : []
      })
      return byArea(matching).map(([area, found]) => {
        const patterns = [...new Set(found.flatMap((entry) => entry.patterns))].sort().map(code).join(', ')
        const title = columns.find(([kind]) => kind === exception.kind)[1]
        const count = `${found.length} ${found.length === 1 ? 'place' : 'places'}`
        return { area, line: `${title}: ${patterns} (${count}). ${prose(exception.reason)}` }
      })
    })

  const undecidedByArea = new Map(byArea(undecided))
  return areas.flatMap(([area]) => {
    const names = undecidedByArea.get(area) ?? []
    const reasons = explained.filter((entry) => entry.area === area)
    if (!names.length && !reasons.length) return []
    return folded(`${area}: ${counted(names, 'undecided')}`, [
      ...(reasons.length ? ['With a reason:', list(reasons.map(({ line }) => line).sort())] : []),
      ...(names.length ? ['Undecided:', list(names.map(({ line }) => line))] : []),
    ])
  })
}

function unusedPart(exceptions) {
  const absent = keys.filter((key) => !existsSync(optionsPath(key)))
  if (absent.length) {
    return ['## Unused exceptions', `Not checked: the command lists of ${absent.join(', ')} are absent.`]
  }
  const unused = unusedExceptions(exceptions, keys.map(readVersion))
  if (!unused.length) return []
  return [
    '## Unused exceptions',
    'These patterns in `e2e/parity/exceptions.json` have no effect. Remove or correct them.',
    list(
      unused.map(({ pattern, kind, versions, isGone }) => {
        const where = `${code(pattern)} (${kind}, ${versions?.join(', ') ?? 'all versions'})`
        return kind === 'missing' && isGone
          ? `${where}: no pinned version has this option any more. Remove it from \`e2e/parity/covered.txt\` too.`
          : where
      }),
    ),
  ]
}

const optionList = (options) => list(options.map(code))

// Commands

function version(key, previousPath) {
  const covered = readCovered()
  const exceptions = readExceptions()
  const current = readVersion(key)
  const result = { ...current, ...compare({ ...current, covered, exceptions }) }
  const blocks = [`# Options of VyOS ${heading(current)}`, summaryTable(result)]

  if (result.missing.length) {
    blocks.push(
      '## Missing options',
      'The app uses these options, but this version lacks them. Change the app, or add a `missing` exception with a reason to `e2e/parity/exceptions.json`.',
      optionList(result.missing),
    )
  }

  const previous = previousPath && readPrevious(previousPath)
  blocks.push('## Changes')
  if (previous) {
    const { summary, blocks: found } = changes(previous, current, covered, true)
    blocks.push(`Compared with ${previous.tag}: ${summary}. Only defaults of covered options are listed.`, ...found)
  } else {
    blocks.push('Not compared with the previous version: its command list is not available.')
  }

  const undecided = notCovered([result], []) // without exceptions, only the undecided options are left
  if (undecided.length) blocks.push('## Undecided options', ...undecided)
  blocks.push(...unusedPart(exceptions))
  return { report: page(blocks), failed: result.missing.length > 0 }
}

function run(key) {
  const current = readVersion(key)
  const committed = readCommitted(join(root, 'e2e/tests/logs'), current)
  const { notCommitted, newlyCommitted } = compare({
    ...current,
    covered: readCovered(),
    exceptions: readExceptions(),
    committed,
  })
  const blocks = [`# Options in the e2e tests on VyOS ${heading(current)}`]
  if (notCommitted.length) {
    blocks.push(
      '## Not committed',
      'These options are in `e2e/parity/covered.txt`, but no test set them from a page. Repair the page or its test, or update the list if this is intended.',
      optionList(notCommitted),
    )
  }
  if (newlyCommitted.length) {
    blocks.push(
      '## Newly committed',
      'These options are not in `e2e/parity/covered.txt` yet. Add them with `check.mjs update`.',
      optionList(newlyCommitted),
    )
  }
  if (blocks.length === 1) blocks.push('The tests committed exactly the covered options.')
  return { report: page(blocks), failed: notCommitted.length > 0 }
}

function parityPage(versions, covered, exceptions) {
  return page([
    '# Parity with VyOS versions',
    'This page is generated. Don\'t edit it, run `node e2e/parity/check.mjs update <directory>` with the results of the e2e tests on all versions.',
    'It compares the options of each VyOS version that the e2e tests use with what the pages of the app can set. "Covered" means that a test set the option from a page and that it was accepted by a real router. It doesn\'t mean that every value works.',
    list([
      '**Left out**: the app doesn\'t offer it on purpose.',
      '**No page yet**: only in the Config Tree.',
      '**Not tested**: it has a page, but the e2e tests can\'t set it.',
      '**Undecided**: nobody has looked at it yet, or it has a page but no test.',
    ]),
    'Many options repeat in several places: for each type of interface and its VLANs, for each firewall chain, and in each VRF. "Total without places" counts them once, as covered if one of the places is. The folded lists also have one line for them, with a shortened path: `interfaces <v> mtu` stands for the MTU of several types of interfaces. The protocols and services of a VRF are part of Interfaces in the tables, but the folded lists have them under Protocols and Service. The titles of these lists count lines, with the number of places in brackets if it is higher. The tables count each place.',
    '`<v>` stands for a name. In patterns, `*` stands for one word and `**` for everything below.',
    '## Versions',
    ...versions.flatMap((found) => [`### ${heading(found)}`, summaryTable(found)]),
    '## Used by the app, but missing in a version',
    missingTable(versions, covered, exceptions),
    '## Differences between versions',
    'Each version is compared with the next older one. A renamed option is listed as removed and new.',
    ...versions.slice(0, -1).flatMap((newer, i) => {
      const older = versions[i + 1]
      const { summary, blocks } = changes(older, newer, covered)
      return folded(`${older.name} to ${newer.name}: ${summary}`, blocks)
    }),
    '## Not covered',
    ...notCovered(versions, exceptions),
  ])
}

function update(directory) {
  const exceptions = readExceptions()
  const before = readCovered()
  const pinned = keys.map(readVersion)
  const covered = new Set(pinned.flatMap((found) => [...readCommitted(directory, found)]).sort())
  const versions = pinned.map((found) => ({ ...found, ...compare({ ...found, covered, exceptions }) }))
  const text = parityPage(versions, covered, exceptions)

  writeFileSync(coveredFile, [...covered].map((option) => `${option}\n`).join(''))
  writeFileSync(pageFile, text)

  const part = (title, options) => (options.length ? [title, optionList(options)] : [])
  const blocks = [
    '# Updated the covered options',
    `${covered.size} options are covered. Wrote \`e2e/parity/covered.txt\` and \`docs/vyos-parity.md\`.`,
    ...part('## Newly covered', [...covered].filter((option) => !before.has(option))),
    ...part('## No longer covered', [...before].filter((option) => !covered.has(option))),
    ...versions.flatMap((found) => part(`## Missing in ${heading(found)} without a reason`, found.missing)),
    ...unusedPart(exceptions),
  ]
  return { report: page(blocks), failed: false }
}

const usage = `usage: check.mjs version <key> [previous-options.json]
       check.mjs run <key>
       check.mjs update <directory>
  key is one of: ${keys.join(', ')}`

function main([command, target, previousPath]) {
  if (command === 'version' && keys.includes(target)) return version(target, previousPath)
  if (command === 'run' && keys.includes(target)) return run(target)
  if (command === 'update' && target) return update(target)
  throw new Refusal(usage)
}

try {
  const { report, failed } = main(process.argv.slice(2))
  process.stdout.write(report)
  if (failed) process.exitCode = 1
} catch (error) {
  if (!(error instanceof Refusal)) throw error
  console.error(error.message)
  process.exitCode = 1
}
