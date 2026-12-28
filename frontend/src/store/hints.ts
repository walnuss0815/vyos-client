import { create } from 'zustand'
import type { Hint } from '../lib/hints'
import { errorCount } from '../lib/interfaceState'
import type { NetworkInterface } from '../lib/vyosApi'

/** Live charts and commits can bring two answers right after each other, while
 * something is still starting. Shorter than the shortest refresh interval. */
const MIN_DURATION_MS = 10_000

interface Problem extends Hint {
  /** When the first of the answers came that all had this problem. */
  since: number
}

interface HintsState {
  /** What was wrong in the last answer of each source, such as "BGP". */
  answers: Partial<Record<string, { answeredAt: number; problems: Problem[] }>>
  /** The errors of each interface: `first` is where the counting starts. */
  errors: Partial<Record<string, { first: number; last: number }>>
  report: (source: string, hints: Hint[], answeredAt: number) => void
  recordErrors: (interfaces: NetworkInterface[]) => void
  clear: () => void
}

/**
 * What the Dashboard has to remember for its hints: since when something is
 * wrong, and how many errors the interfaces had when the app was opened.
 * In memory only, so that it stays while other pages are open, but starts
 * again after a reload.
 */
export const useHintsStore = create<HintsState>((set) => ({
  answers: {},
  errors: {},
  report: (source, hints, answeredAt) =>
    set((state) => {
      const before = state.answers[source]
      const problems = hints.map((hint) => ({
        ...hint,
        since: before?.problems.find(({ text }) => text === hint.text)?.since ?? answeredAt,
      }))
      const isSame =
        before?.answeredAt === answeredAt &&
        before.problems.length === problems.length &&
        problems.every(({ text }, i) => text === before.problems[i].text)
      return isSame ? state : { answers: { ...state.answers, [source]: { answeredAt, problems } } }
    }),
  recordErrors: (interfaces) =>
    set((state) => {
      const errors = { ...state.errors }
      let changed = false
      for (const iface of interfaces) {
        if (iface.rxErrors === undefined && iface.txErrors === undefined) continue
        const count = errorCount(iface)
        const before = errors[iface.name]
        if (before?.last === count) continue
        // A counter that falls back starts again.
        errors[iface.name] = { first: before && count > before.last ? before.first : count, last: count }
        changed = true
      }
      return changed ? { errors } : state
    }),
  clear: () => set({ answers: {}, errors: {} }),
}))

/** The problems of a source that at least two answers in a row had. */
export function lastingProblems({ answers }: Pick<HintsState, 'answers'>, source: string): Hint[] {
  const { answeredAt = 0, problems = [] } = answers[source] ?? {}
  return problems.filter(({ since }) => answeredAt - since >= MIN_DURATION_MS)
}
