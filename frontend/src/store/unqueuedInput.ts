import { create } from 'zustand'

interface UnqueuedInputState {
  /** The ids of the forms with input that would be lost. */
  forms: string[]
  /** How many dialogs are open, on top of a form or not. */
  dialogs: number
}

/** Which forms have input that isn't queued yet. LeaveQuestion asks before
 * it gets lost. */
export const useUnqueuedInputStore = create<UnqueuedInputState>(() => ({ forms: [], dialogs: 0 }))

/** Waits until no dialog is open, such as the question whether to discard the
 * input. Returns whether the input is still wanted. The form that asks has to
 * count as one with input. */
export async function inputIsKept(): Promise<boolean> {
  if (useUnqueuedInputStore.getState().dialogs > 0) {
    await new Promise<void>((resolve) => {
      const stop = useUnqueuedInputStore.subscribe(({ dialogs }) => {
        if (dialogs > 0) return
        stop()
        resolve()
      })
    })
  }
  // After "Discard", the form stays open until the next page is loaded.
  return useUnqueuedInputStore.getState().forms.length > 0
}

/** For leaving the page on purpose, such as after deleting its entry. */
export const forgetUnqueuedInput = () => useUnqueuedInputStore.setState({ forms: [] })
