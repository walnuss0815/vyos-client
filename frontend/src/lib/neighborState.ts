export type NeighborState = 'reachable' | 'noAnswer' | 'checking' | 'idle' | 'fixed' | 'unknown'

/** What the states of the kernel mean. If there are several, the first one in
 * this list counts. */
const STATES: [string, NeighborState][] = [
  ['FAILED', 'noAnswer'],
  ['INCOMPLETE', 'noAnswer'],
  ['REACHABLE', 'reachable'],
  ['DELAY', 'checking'],
  ['PROBE', 'checking'],
  ['STALE', 'idle'],
  ['PERMANENT', 'fixed'],
  ['NOARP', 'fixed'],
]

/** `text` is as VyOS prints it, such as "REACHABLE" or "STALE, PERMANENT". */
export function neighborState(text: string): NeighborState {
  const words = text.toUpperCase().split(/[\s,]+/)
  return STATES.find(([word]) => words.includes(word))?.[1] ?? 'unknown'
}
