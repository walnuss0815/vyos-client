import { create } from 'zustand'

interface UnqueuedInputState {
  /** The ids of the forms with input that would be lost. */
  forms: string[]
  /** Whether LeaveQuestion is open. */
  asking: boolean
}

/** Which forms have input that isn't queued yet. LeaveQuestion asks before
 * it gets lost. */
export const useUnqueuedInputStore = create<UnqueuedInputState>(() => ({ forms: [], asking: false }))

/** For leaving the page on purpose, such as after deleting its entry. */
export const forgetUnqueuedInput = () => useUnqueuedInputStore.setState({ forms: [] })
