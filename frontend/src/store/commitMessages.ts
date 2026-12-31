import { create } from 'zustand'

interface CommitMessagesState {
  messages: string[]
  /** Adds what VyOS said to a commit, or nothing if it said nothing. */
  add: (message?: string) => void
  clear: () => void
}

/** What VyOS said to commits that succeeded, such as warnings, until the user
 * closes it. Not stored in the browser, because it can quote a secret. */
export const useCommitMessagesStore = create<CommitMessagesState>()((set) => ({
  messages: [],
  add: (message) =>
    set((state) => (message && !state.messages.includes(message) ? { messages: [...state.messages, message] } : state)),
  clear: () => set({ messages: [] }),
}))
