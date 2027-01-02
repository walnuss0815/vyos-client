// Compares the options of the pinned VyOS versions with what the app
// covers, and writes the result as Markdown to stdout.
//
// Usage:
//   check.mjs version <key> [previous-options.json]
//     Lists what changed since the previous version. Fails if that still
//     had an option that the app has a field for: the app hides what the
//     router lacks, so a function would disappear without a word.
//   check.mjs join <key>
//     Joins committed-<key>-1.txt and committed-<key>-2.txt, the lists of the
//     two halves of the e2e specs, into committed-<key>.txt. That is complete
//     only if both halves are.
//   check.mjs run <key>
//     Fails if the e2e run didn't commit an option that was tested on this
//     version before.
//   check.mjs fields
//     Compares covered.txt with the fields of the forms (`npm run fields` in
//     frontend/). Never fails because of a difference.
//   check.mjs changed <old vyos-versions.env>
//     Prints the keys of the versions with another tag than in that file, as
//     JSON.
//   check.mjs update <directory> [<text file> <address of the run>]
//     Writes covered.txt, tested.txt and docs/vyos-parity.md from the
//     fields of the forms and the committed-<key>.txt of complete e2e runs
//     on all versions. Also writes the text of the pull request to the text
//     file, with shortened lists that link to the run.
//
// All but `changed` need the command lists of list-options.sh.
//
// covered.txt has the options with a field, and those that were tested although
// no field was found. tested.txt has the options that the e2e tests committed,
// each with the versions, because some tests skip steps on older ones: the tag
// of a Stream release, or `rolling`, whose tag changes with each update.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  appliesTo,
  compare,
  difference,
  groupPlaces,
  matchesPattern,
  matchPath,
  placeless,
  unusedExceptions,
} from './options.mjs'

const root = process.env.PARITY_ROOT ?? fileURLToPath(new URL('../../', import.meta.url))
const coveredFile = join(root, 'e2e/parity/covered.txt')
const testedFile = join(root, 'e2e/parity/tested.txt')
const fieldsFile = join(root, 'e2e/.cache/form-fields.jsonl')
const pageFile = join(root, 'docs/vyos-parity.md')
const versionsFile = join(root, 'e2e/vyos-versions.env')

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

const titles = { 'left-out': 'Left out', 'no-page': 'No page yet' }

class Refusal extends Error {}

// Reading

// They end up in lists with a line for each, and in Markdown.
const isPlain = (option) => /^[\w<>. -]+$/.test(option)

const optionsPath = (key) => join(root, 'e2e/.cache', key, 'options.json')

function readVersion(key) {
  if (!existsSync(optionsPath(key))) {
    throw new Refusal(`The command list of ${key} is absent. Run e2e/list-options.sh ${key} first.`)
  }
  const { tag, options } = JSON.parse(readFileSync(optionsPath(key), 'utf8'))
  if (!Object.keys(options).every(isPlain)) {
    throw new Refusal(`The command list of ${key} has an option with unexpected characters.`)
  }
  return { key, tag, options, name: key === 'rolling' ? 'rolling' : tag }
}

const readLines = (path) => readFileSync(path, 'utf8').split('\n').filter(Boolean)

const readCovered = () => new Set(readLines(coveredFile))

/** The names of the versions that each option was tested on. */
function readTested() {
  return new Map(
    readLines(testedFile).map((line) => {
      const [option, on] = line.split(': ')
      return [option, on.split(', ')]
    }),
  )
}

const testedOn = ({ name }) => new Set([...readTested()].filter(([, on]) => on.includes(name)).map(([option]) => option))

function readFields() {
  const hint = 'Run `npm run fields` in frontend/ first.'
  if (!existsSync(fieldsFile)) throw new Refusal(`form-fields.jsonl is absent. ${hint}`)
  const lines = readLines(fieldsFile)
  if (lines.pop() !== '{"complete":true}') throw new Refusal(`form-fields.jsonl is not complete. ${hint}`)
  return lines.map((line) => JSON.parse(line))
}

/** The options that each path in the forms matches, on any version. */
const matchFields = (versions) =>
  readFields().map((words) => versions.flatMap(({ options }) => matchPath(options, words) ?? []))

/** The tag of each version, by the name of its variable. */
const readTags = (path) => new Map([...readFileSync(path, 'utf8').matchAll(/^(VYOS_\w+_TAG)=(.*)$/gm)].map((m) => [m[1], m[2]]))

const tagVariable = (key) => `VYOS_${key.toUpperCase().replace('-', '_')}_TAG`

/** All versions, only if their command lists are of the pinned builds. */
function readPinned() {
  const tags = readTags(versionsFile)
  return keys.map((key) => {
    const found = readVersion(key)
    const pinned = tags.get(tagVariable(key))
    if (found.tag !== pinned) {
      throw new Refusal(
        `The command list of ${key} is of VyOS ${found.tag}, but vyos-versions.env has ${pinned}. Run e2e/list-options.sh ${key} and the e2e tests again.`,
      )
    }
    return found
  })
}

const kinds = [...Object.keys(titles), 'missing']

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

/** As code, whatever the text has. */
function code(text) {
  const line = text.replace(/[\r\n]+/g, ' ')
  if (!line.includes('`')) return `\`${line}\``
  const fence = '`'.repeat(Math.max(...line.match(/`+/g).map((found) => found.length)) + 1)
  return `${fence} ${line} ${fence}`
}

const cell = (text) => text.replaceAll('|', '\\|')

// GitHub takes <v> outside of backticks as HTML and hides it.
const prose = (text) => text.replace(/`[^`]*`|</g, (found) => (found === '<' ? '&lt;' : found))

const table = (header, rows) =>
  [header, header.map(() => '---'), ...rows].map((row) => `| ${row.join(' | ')} |`).join('\n')

const list = (lines) => lines.map((line) => `- ${line}`).join('\n')

const maxLines = 20

/** A list for the text of a pull request, which GitHub limits. */
const shortList = (address) => (lines) =>
  list(
    lines.length > maxLines
      ? [...lines.slice(0, maxLines), `and ${lines.length - maxLines} more, see the [summary of the run](${address})`]
      : lines,
  )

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

/** The places of an option as one entry, unless `others` has the option in
 * another place: the short path would then say too much. */
function mergePlaces(options, others) {
  const elsewhere = new Set(others.map(placeless))
  return groupPlaces(options)
    .flatMap(({ option, places }) =>
      places.length === 1 || elsewhere.has(option)
        ? places.map((path) => ({ option: path, places: [path] }))
        : [{ option, places }],
    )
    .sort(byName)
}

/** What a version covers. One without a status is only known by its options. */
const coveredOn = ({ status }, covered) =>
  status ? new Set([...covered].filter((option) => status.get(option) === 'covered')) : covered

/** Changed options with their coverage. */
function changedOptions(changed, options, covered) {
  const isChanged = new Set(changed)
  const unchanged = Object.keys(options).filter((option) => !isChanged.has(option))
  return mergePlaces(changed, unchanged).map((entry) => {
    const count = entry.places.filter((path) => covered.has(path)).length
    const coverage = count === 0 ? 'not covered' : count === entry.places.length ? 'covered' : `covered in ${count}`
    return { ...entry, coverage }
  })
}

/** One entry for each option with an open place. `notesOf` adds to its line. */
function openOptions(options, isOpen, notesOf = () => []) {
  return groupPlaces(options)
    .flatMap(({ option, places }) => {
      const open = places.filter(isOpen)
      if (!open.length) return []
      const count = open.length === places.length ? open.length : `${open.length} of ${places.length}`
      const notes = [...(open.length > 1 ? [`${count} places`] : []), ...notesOf(open)]
      const shown = open.length === 1 ? open[0] : option
      return [{ option: shown, places: open, line: code(shown) + (notes.length ? ` (${notes.join('; ')})` : '') }]
    })
    .sort(byName)
}

// Parts of the report

function summaryTable({ status, tested }) {
  // Each entry has the options that count as one, so several places if they count once.
  const counts = (entries) => {
    const withKind = (kind) => (places) => places.some((option) => status.get(option) === kind)
    const kindOf = (places) => ['covered', 'undecided', 'no-page', 'left-out'].find((kind) => withKind(kind)(places))
    const count = (kind) => entries.filter((places) => kindOf(places) === kind).length
    return [
      entries.length,
      count('covered'),
      entries.filter((places) => places.some((option) => tested.has(option))).length,
      count('left-out'),
      count('no-page'),
      count('undecided'),
    ]
  }
  const each = (options) => options.map((option) => [option])
  const all = [...status.keys()]

  return table(
    ['Area', 'Options', 'Covered', 'Tested', titles['left-out'], titles['no-page'], 'Undecided'],
    [
      ...byArea(all, areaOf).map(([area, options]) => [area, ...counts(each(options))]),
      ['**Total**', ...counts(each(all))],
      ['**Total without places**', ...counts(groupPlaces(all).map(({ places }) => places))],
    ],
  )
}

/** The changes between two versions by area, and how many there are. */
function changes(older, newer, covered, onlyCoveredDefaults = false) {
  const { added, removed, defaults } = difference(older.options, newer.options)
  const coveredNow = coveredOn(newer, covered)
  const shown = defaults.filter(({ option }) => !onlyCoveredDefaults || coveredNow.has(option))
  const sameChange = Map.groupBy(shown, ({ before, after }) => JSON.stringify([before, after]))
  const entries = {
    added: changedOptions(added, newer.options, coveredNow),
    removed: changedOptions(removed, older.options, coveredOn(older, covered)),
    defaults: [...sameChange.values()].flatMap((group) =>
      changedOptions(
        group.map(({ option }) => option),
        newer.options,
        coveredNow,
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

/** The covered options that each version lacks. */
function hiddenOptions(versions, covered) {
  const blocks = versions.flatMap(({ name, status }) => {
    const entries = mergePlaces([...covered].filter((option) => !status.has(option)), [...status.keys()])
    if (!entries.length) return []
    const lists = byArea(entries).flatMap(([area, found]) => [`**${area}**`, list(found.map(label))])
    return folded(`${name}: ${counted(entries, 'hidden')}`, lists)
  })
  return blocks.length ? blocks : ['None.']
}

function neverTested(versions, covered) {
  const entries = openOptions([...covered], (option) => !versions.some(({ tested }) => tested.has(option)))
  if (!entries.length) return ['None.']
  return byArea(entries).flatMap(([area, found]) =>
    folded(`${area}: ${counted(found, 'never tested')}`, [list(found.map(({ line }) => line))]),
  )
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

  const isUndecided = ({ kind }) => kind === 'undecided'
  const undecided = openOptions(
    [...statusOf.keys()],
    (option) => statusOf.get(option).some(isUndecided),
    (open) => {
      const found = new Set(open.flatMap((option) => statusOf.get(option).filter(isUndecided).map(({ name }) => name)))
      const names = versions.map(({ name }) => name).filter((name) => found.has(name))
      return names.length < versions.length ? [`in ${names.join(', ')}`] : []
    },
  )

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
        const count = `${found.length} ${found.length === 1 ? 'place' : 'places'}`
        return { area, line: `${titles[exception.kind]}: ${patterns} (${count}). ${prose(exception.reason)}` }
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

function unusedPart(exceptions, covered, show = list) {
  const absent = keys.filter((key) => !existsSync(optionsPath(key)))
  if (absent.length) {
    return ['## Unused exceptions', `Not checked: the command lists of ${absent.join(', ')} are absent.`]
  }
  const unused = unusedExceptions(exceptions, keys.map(readVersion), covered)
  if (!unused.length) return []
  return [
    '## Unused exceptions',
    'These patterns in `e2e/parity/exceptions.json` have no effect. Remove or correct them.',
    show(
      unused.map(({ pattern, kind, versions, isGone }) => {
        const where = `${code(pattern)} (${kind}, ${versions?.join(', ') ?? 'all versions'})`
        return kind === 'missing' && isGone
          ? `${where}: no pinned version has this option any more. An update also removes it from \`e2e/parity/covered.txt\`.`
          : where
      }),
    ),
  ]
}

const optionList = (options) => list(options.map(code))

const part = (title, options, show = list) => (options.length ? [title, show(options.map(code))] : [])

// Commands

function version(key, previousPath) {
  const covered = readCovered()
  const exceptions = readExceptions()
  const current = readVersion(key)
  const result = { ...current, tested: testedOn(current), ...compare({ ...current, covered, exceptions }) }
  const blocks = [`# Options of VyOS ${heading(current)}`, summaryTable(result)]

  const previous = previousPath && readPrevious(previousPath)
  const before = previous && compare({ ...previous, covered, exceptions }).status
  const lost = before ? result.missing.filter((option) => before.get(option) === 'covered') : []
  if (lost.length) {
    blocks.push(
      '## Lost options',
      `The app has a field for these options. ${previous.tag} still had them, but this version lacks them, so the fields disappear. Change the app, or add a \`missing\` exception with a reason to \`e2e/parity/exceptions.json\`.`,
      optionList(lost),
    )
  }

  blocks.push('## Changes')
  if (previous) {
    const { summary, blocks: found } = changes(previous, result, covered, true)
    blocks.push(`Compared with ${previous.tag}: ${summary}. Only defaults of covered options are listed.`, ...found)
  } else {
    blocks.push('Not compared with the previous version, because its command list is not available. The app can have lost options.')
  }

  const undecided = notCovered([result], []) // without exceptions, only the undecided options are left
  if (undecided.length) blocks.push('## Undecided options', ...undecided)
  blocks.push(...unusedPart(exceptions, covered))
  return { report: page(blocks), failed: lost.length > 0 }
}

/** The two halves of a run, written by `run.sh` with VYOS_E2E_HALF. A half that
 * is absent or didn't finish makes the joined list incomplete. */
function joinHalves(key) {
  const directory = join(root, 'e2e/tests/logs')
  mkdirSync(directory, { recursive: true })
  const halves = [1, 2].map((half) => {
    const file = join(directory, `committed-${key}-${half}.txt`)
    const lines = existsSync(file) ? readLines(file) : []
    return { half, complete: lines.at(-1) === 'complete', options: lines.filter((line) => line !== 'complete') }
  })
  const unfinished = halves.filter(({ complete }) => !complete)
  const options = [...new Set(halves.flatMap(({ options }) => options))].sort()
  writeFileSync(
    join(directory, `committed-${key}.txt`),
    [...options, ...(unfinished.length ? [] : ['complete'])].map((line) => `${line}\n`).join(''),
  )
  const text = unfinished.length
    ? `The list isn't complete: half ${unfinished.map(({ half }) => half).join(' and ')} failed or stopped before its end, or left no list. Run it again on ${key}.`
    : `Both halves are complete: ${options.length} options.`
  return { report: page([`# Halves of the e2e tests on ${key}`, text]), failed: false }
}

function run(key) {
  const current = readVersion(key)
  const committed = readCommitted(join(root, 'e2e/tests/logs'), current)
  const { notCommitted, newlyCommitted } = compare({
    ...current,
    covered: readCovered(),
    tested: testedOn(current),
    exceptions: readExceptions(),
    committed,
  })
  const blocks = [`# Options in the e2e tests on VyOS ${heading(current)}`]
  if (notCommitted.length) {
    blocks.push(
      '## Not committed',
      'These options were tested on this version before (`e2e/parity/tested.txt`), but no test set them from a page now. Repair the page or its test. If this is intended, merge the pull request that a complete run on `main` opens.',
      optionList(notCommitted),
    )
  }
  if (newlyCommitted.length) {
    blocks.push(
      '## Newly committed',
      '`e2e/parity/tested.txt` doesn\'t have these options for this version yet. A complete run on `main` adds them.',
      optionList(newlyCommitted),
    )
  }
  if (blocks.length === 1) blocks.push('The tests committed the same options as before.')
  return { report: page(blocks), failed: notCommitted.length > 0 }
}

function fields() {
  const covered = readCovered()
  const found = new Set([...matchFields(keys.map(readVersion)).flat(), ...readTested().keys()])
  const blocks = [
    ...part('## Not in the list yet', [...found].filter((option) => !covered.has(option)).sort()),
    ...part('## In the list, but without a field', [...covered].filter((option) => !found.has(option))),
  ]
  const text = blocks.length
    ? 'The forms have other fields than `e2e/parity/covered.txt` says. A complete e2e run on `main` updates it.'
    : '`e2e/parity/covered.txt` is up to date.'
  return { report: page(['# Fields of the forms', text, ...blocks]), failed: false }
}

function changed(oldPath) {
  const before = readTags(oldPath)
  const now = readTags(versionsFile)
  const found = keys.filter((key) => now.get(tagVariable(key)) !== before.get(tagVariable(key)))
  return { report: `${JSON.stringify(found)}\n`, failed: false }
}

function parityPage(versions, covered, exceptions) {
  return page([
    '# Parity with VyOS versions',
    'This page is generated. Don\'t edit it. After each complete e2e run on `main`, CI updates it with `node e2e/parity/check.mjs update` and opens a pull request, see [Parity with VyOS versions](../e2e/README.md#parity-with-vyos-versions).',
    'It compares the options of each VyOS version that the e2e tests use with what the pages of the app can set.',
    list([
      '**Covered**: a form of the app has a field for the option. An option that was tested also counts, even if its field wasn\'t found.',
      '**Tested**: an e2e test has set the option from a page, and a real router of this version accepted it. That doesn\'t mean that every value works.',
      '**Left out**: the app doesn\'t offer it on purpose.',
      '**No page yet**: only in the Config Tree.',
      '**Undecided**: no form has a field for it, and nobody has decided what to do about it yet.',
    ]),
    'Many options repeat in several places: for each type of interface and its VLANs, for each firewall chain, and in each VRF. "Total without places" counts them once, as covered or tested if one of the places is. The folded lists also have one line for them, with a shortened path: `interfaces <v> mtu` stands for the MTU of several types of interfaces. The protocols and services of a VRF are part of Interfaces in the tables, but the folded lists have them under Protocols and Service. The titles of these lists count lines, with the number of places in brackets if it is higher. The tables count each place.',
    '`<v>` stands for a name. In patterns, `*` stands for one word and `**` for everything below.',
    '## Versions',
    ...versions.flatMap((found) => [`### ${heading(found)}`, summaryTable(found)]),
    '## Hidden in a version',
    'The app only shows what the router has. These options have a field, but the version lacks them, so the app hides the field there.',
    ...hiddenOptions(versions, covered),
    '## Differences between versions',
    'Each version is compared with the next older one. A renamed option is listed as removed and new.',
    ...versions.slice(0, -1).flatMap((newer, i) => {
      const older = versions[i + 1]
      const { summary, blocks } = changes(older, newer, covered)
      return folded(`${older.name} to ${newer.name}: ${summary}`, blocks)
    }),
    '## Covered, but never tested',
    'These options have a field, but no e2e test has set them on any version. "7 of 27 places" means that 27 places are covered, and 7 of them were never tested.',
    ...neverTested(versions, covered),
    '## Not covered',
    '"7 of 27 places" means that 7 of all places where VyOS has the option are undecided.',
    ...notCovered(versions, exceptions),
  ])
}

function update(directory, textFile, address) {
  const exceptions = readExceptions()
  const coveredBefore = readCovered()
  const testedBefore = readTested()
  const pinned = readPinned().map((found) => ({ ...found, tested: readCommitted(directory, found) }))

  const inForms = matchFields(pinned)
  const withField = new Set(inForms.flat())
  const unknown = inForms.filter((found) => !found.length).length
  const tested = [...new Set(pinned.flatMap((found) => [...found.tested]))].sort()
  const covered = new Set([...withField, ...tested].sort())
  const versions = pinned.map((found) => ({ ...found, ...compare({ ...found, covered, exceptions }) }))
  const text = parityPage(versions, covered, exceptions)

  const testedIn = (option) => pinned.filter((found) => found.tested.has(option)).map(({ name }) => name)
  writeFileSync(coveredFile, [...covered].map((option) => `${option}\n`).join(''))
  writeFileSync(testedFile, tested.map((option) => `${option}: ${testedIn(option).join(', ')}\n`).join(''))
  writeFileSync(pageFile, text)

  // Without the releases that are no longer pinned.
  const lost = [...testedBefore].flatMap(([option, on]) => {
    const gone = on.filter((name) => pinned.some((found) => found.name === name) && !testedIn(option).includes(name))
    return gone.length ? [`${code(option)} (${gone.join(', ')})`] : []
  })
  const noLongerCovered = [...coveredBefore].filter((option) => !covered.has(option))
  const holes = tested.filter((option) => !withField.has(option))
  const blocks = (intro, show) => [
    ...(noLongerCovered.length || lost.length
      ? [
          `> [!WARNING]\n> Options that are no longer covered: ${noLongerCovered.length}. Options that are no longer tested on a version: ${lost.length}. Check whether that is intended.`,
        ]
      : []),
    ...part('## No longer covered', noLongerCovered, show),
    ...(lost.length ? ['## No longer tested', show(lost)] : []),
    '## Result',
    `${intro} ${covered.size} options are covered, ${tested.length} are tested.`,
    `${unknown} of the ${inForms.length} collected paths of the forms match no option of a pinned version.`,
    ...part('## Newly covered', [...covered].filter((option) => !coveredBefore.has(option)), show),
    ...(holes.length
      ? [
          '## Tested, but without a field',
          'A test set these options from a page, but `npm run fields` didn\'t find their field. They count as covered. Complete the collection of the fields.',
          show(holes.map(code)),
        ]
      : []),
    ...unusedPart(exceptions, covered, show),
  ]
  const files = '`e2e/parity/covered.txt`, `e2e/parity/tested.txt` and `docs/vyos-parity.md`'
  if (textFile) {
    const intro = `Updates ${files} from the results of [this e2e run](${address}) on all versions.`
    writeFileSync(textFile, page(blocks(intro, shortList(address))))
  }
  return { report: page(['# Updated the covered and tested options', ...blocks(`Wrote ${files}.`, list)]), failed: false }
}

const usage = `usage: check.mjs version <key> [previous-options.json]
       check.mjs join <key>
       check.mjs run <key>
       check.mjs fields
       check.mjs changed <old vyos-versions.env>
       check.mjs update <directory> [<text file> <address of the run>]
  key is one of: ${keys.join(', ')}`

function main([command, target, path, address]) {
  if (command === 'version' && keys.includes(target)) return version(target, path)
  if (command === 'join' && keys.includes(target)) return joinHalves(target)
  if (command === 'run' && keys.includes(target)) return run(target)
  if (command === 'fields') return fields()
  if (command === 'changed' && target) return changed(target)
  if (command === 'update' && target && !path === !address) return update(target, path, address)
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
