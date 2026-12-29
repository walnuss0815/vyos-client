// Matches and compares the options of VyOS versions, as listed by
// extract.py. An option is a tag or a leaf; `other` nodes are only
// needed to walk down to them.

const isOption = (options, path) => Object.hasOwn(options, path) && options[path].type !== 'other'

const listOptions = (options) => Object.keys(options).filter((path) => isOption(options, path))

export function matchPath(options, words) {
  const found = []
  let path = ''
  let nameNext = false
  for (const word of words) {
    if (nameNext) {
      path += ' <v>'
      found.push(path)
      nameNext = false
      continue
    }
    path = path ? `${path} ${word}` : word
    if (Object.hasOwn(options, `${path} <v>`)) {
      nameNext = true
    } else if (!Object.hasOwn(options, path)) {
      return null
    } else if (options[path].type === 'leaf') {
      return [...found, path]
    }
  }
  return found
}

export function matchesPattern(pattern, option) {
  const wanted = pattern.split(' ')
  const words = option.split(' ')
  const below = wanted.at(-1) === '**'
  if (below) wanted.pop()
  return (
    (below ? words.length >= wanted.length : words.length === wanted.length) &&
    wanted.every((word, i) => word === '*' || word === words[i])
  )
}

// `rolling` stands for the pinned rolling build, because its tag changes with
// each update.
export const appliesTo = ({ versions }, tag) =>
  !versions || versions.includes(tag) || (versions.includes('rolling') && tag.endsWith('-rolling'))

// Its versions lack the page, although newer ones have it.
const winsOverCovered = ({ kind, versions }) => kind === 'no-page' && versions !== undefined

// `tested` is what earlier runs committed on this version, `committed` what
// this run did.
export function compare({ tag, options, covered, tested = new Set(), exceptions, committed }) {
  const applying = exceptions.filter((exception) => appliesTo(exception, tag))
  const isExcused = (option, kind) =>
    applying.some((e) => e.kind === kind && e.options.some((pattern) => matchesPattern(pattern, option)))

  const withoutPage = applying.filter(winsOverCovered).flatMap((e) => e.options)
  const status = new Map()
  for (const option of listOptions(options)) {
    const isCovered = covered.has(option) && !withoutPage.some((pattern) => matchesPattern(pattern, option))
    const kind = isCovered
      ? 'covered'
      : ['left-out', 'no-page'].find((k) => isExcused(option, k))
    status.set(option, kind ?? 'undecided')
  }

  const missing = [...covered].filter((option) => !status.has(option) && !isExcused(option, 'missing'))
  const notCommitted = committed
    ? [...tested].filter((o) => status.has(o) && !committed.has(o) && !isExcused(o, 'missing'))
    : []
  const newlyCommitted = committed ? [...committed].filter((option) => !tested.has(option)) : []

  return {
    status,
    missing: missing.sort(),
    notCommitted: notCommitted.sort(),
    newlyCommitted: newlyCommitted.sort(),
  }
}

export function difference(older, newer) {
  const before = listOptions(older)
  const after = listOptions(newer)
  return {
    added: after.filter((option) => !isOption(older, option)).sort(),
    removed: before.filter((option) => !isOption(newer, option)).sort(),
    defaults: before
      .filter((option) => isOption(newer, option) && older[option].default !== newer[option].default)
      .sort()
      .map((option) => ({ option, before: older[option].default, after: newer[option].default })),
  }
}

// One entry for an option that repeats, with its full paths as `places`.
export function groupPlaces(options) {
  return [...Map.groupBy(options, placeless)].map(([option, places]) => ({ option, places }))
}

// A `missing` exception is used while a pinned version it applies to
// lacks an option that another pinned version still has. `isGone` tells
// that no pinned version has a matching option. The other kinds only matter for
// options that aren't covered.
export function unusedExceptions(exceptions, versions, covered) {
  const lists = versions.map(({ tag, options }) => ({ tag, options, names: listOptions(options) }))
  return exceptions.flatMap((exception) => {
    const applying = lists.filter(({ tag }) => appliesTo(exception, tag))
    const isUsed = (pattern) =>
      exception.kind === 'missing'
        ? lists.some(({ names }) =>
            names.some(
              (option) =>
                matchesPattern(pattern, option) && applying.some(({ options }) => !isOption(options, option)),
            ),
          )
        : applying.some(({ names }) =>
            names.some(
              (option) => (winsOverCovered(exception) || !covered.has(option)) && matchesPattern(pattern, option),
            ),
          )
    return exception.options
      .filter((pattern) => !isUsed(pattern))
      .map((pattern) => ({
        pattern,
        kind: exception.kind,
        versions: exception.versions,
        isGone: !lists.some(({ names }) => names.some((option) => matchesPattern(pattern, option))),
      }))
  })
}

// Same name, but a different option for each interface type (the mode
// of a bond, of an OpenVPN tunnel and of a wireless card, for example).
const typeSpecific = /^interfaces (openvpn <v> protocol|(vpp )?\S+ <v> (mode|encapsulation|port))$/

// The tag of a VLAN stays: adding one isn't the same as adding an interface.
export function placeless(option) {
  if (typeSpecific.test(option)) return option
  return option
    .replace(/^vrf name <v> (?=(protocols|service) )/, '')
    .replace(/^interfaces (vpp )?\S+ <v>(?= |$)/, 'interfaces <v>')
    .replace(/^interfaces <v>( vif(-[sc])? <v>)+ (?!vif)/, 'interfaces <v> ')
    .replace(/^firewall (ipv4|ipv6|bridge) (name <v>|\S+ (filter|raw))(?= |$)/, 'firewall <v>')
}
