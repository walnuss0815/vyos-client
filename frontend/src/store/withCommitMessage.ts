import type { CommitResponse } from '../lib/vyosApi'
import { useCommitMessagesStore } from './commitMessages'
import { useSessionStore } from './session'

/** Shows what VyOS says to a change that has just been sent, unless its user has
 * signed out or someone else is signed in when the answer arrives: it can quote
 * what the user entered. An expired session alone doesn't count, because
 * session.ts clears the messages if someone else signs in after it. */
export async function withCommitMessage(change: Promise<CommitResponse>): Promise<CommitResponse> {
  const sentBy = useSessionStore.getState().lastUser
  const result = await change
  if (useSessionStore.getState().lastUser === sentBy) useCommitMessagesStore.getState().add(result.message)
  return result
}
