/** Something else to find an item by, such as an address of a rule. */
export interface SearchFact {
  /** Where the value is, such as "source address". Empty for a description,
   * and left out for what isn't shown. */
  label?: string
  value: string
  /** The option that the router needs for it. */
  option?: string[]
}

export interface SearchItem {
  /** The heading of the result, such as "Firewall". */
  group: string
  /** Such as "IPv4 WAN-LAN rule 10". */
  title: string
  /** The part of the title that is its own name, such as "10". */
  name: string
  facts: SearchFact[]
  /** The address of the page. */
  to: string
}

export interface SearchResult extends SearchItem {
  /** What to show below the title. */
  details: string[]
}

export interface SearchGroup {
  label: string
  results: SearchResult[]
  /** How many more there are. */
  more: number
}

const MAX_SHOWN = 5

// The lower the better. A word that only matches the group or the title counts
// least: it narrows down the results, but doesn't make one.
const EXACT = 0
const START = 1
const WORD_START = 2
const INSIDE = 3
const CONTEXT = 5
/** Taken off for a whole word: "192.0.2.1" finds 192.0.2.1/24 before
 * 192.0.2.10. */
const WHOLE = 0.25
/** Names come before addresses and descriptions that match equally well. */
const FACT = 0.5

const isBoundary = (character: string | undefined) => !character || !/[\p{L}\p{N}]/u.test(character)

/** How well the lower case `word` matches `text`, or undefined. */
function matchWord(text: string, word: string): number | undefined {
  let at = text.indexOf(word)
  if (at === -1) return undefined
  if (text === word) return EXACT
  let best = INSIDE
  for (; at !== -1; at = text.indexOf(word, at + 1)) {
    if (!isBoundary(text[at - 1])) continue
    best = Math.min(best, (at === 0 ? START : WORD_START) - (isBoundary(text[at + word.length]) ? WHOLE : 0))
  }
  return best
}

interface Indexed {
  item: SearchItem
  all: string
  name: string
  context: string
  values: string[]
}

/** Prepares `items`, so that searching them is fast. */
export function searchIndex(items: SearchItem[]): Indexed[] {
  return items.map((item) => {
    const name = item.name.toLowerCase()
    const context = `${item.group} ${item.title}`.toLowerCase()
    const values = item.facts.map(({ value }) => value.toLowerCase())
    return { item, name, context, values, all: [context, ...values].join('\n') }
  })
}

function rate({ item, all, name, context, values }: Indexed, words: string[], query: string) {
  if (!words.every((word) => all.includes(word))) return undefined

  let score = 0
  let isOwn = false
  let found: SearchFact | undefined
  for (const word of words) {
    let best = matchWord(name, word)
    values.forEach((value, i) => {
      const match = matchWord(value, word)
      if (match === undefined || (best !== undefined && match + FACT >= best)) return
      // It would be a riddle why "lan" finds a page that is known as "vlan".
      if (match === INSIDE && item.facts[i].label === undefined) return
      best = match + FACT
      found = item.facts[i]
    })
    if (best !== undefined) isOwn = true
    else if (!context.includes(word)) return undefined
    score += best ?? CONTEXT
  }
  if (!isOwn) return undefined
  return { item, score: name === query ? -1 : score, found }
}

/** The description, and what else was found or is worth knowing. */
function detailsOf(facts: SearchFact[], found: SearchFact | undefined): string[] {
  const description = facts.find(({ label }) => label === '')
  const other = found ?? (description ? undefined : facts[0])
  return [...new Set([description, other])].flatMap((fact) =>
    fact?.label === undefined ? [] : `${fact.label} ${fact.value}`.trim(),
  )
}

/** The items that match every word of `query`, the best first. Groups are in
 * the order of their best result. */
export function search(index: Indexed[], query: string): SearchGroup[] {
  const phrase = query.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!phrase) return []
  const words = phrase.split(' ')

  const groups = new Map<string, NonNullable<ReturnType<typeof rate>>[]>()
  index
    .map((entry) => rate(entry, words, phrase))
    .filter((match) => match !== undefined)
    // Equally good ones stay in the order of the index.
    .sort((a, b) => a.score - b.score)
    .forEach((match) => {
      const group = groups.get(match.item.group)
      if (group) group.push(match)
      else groups.set(match.item.group, [match])
    })

  return [...groups].map(([label, matches]) => ({
    label,
    results: matches.slice(0, MAX_SHOWN).map(({ item, found }) => ({ ...item, details: detailsOf(item.facts, found) })),
    more: Math.max(0, matches.length - MAX_SHOWN),
  }))
}
