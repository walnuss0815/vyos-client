import type { CommitResponse } from '../lib/vyosApi'
import { useCommitMessagesStore } from './commitMessages'
import { watchUser } from './session'

/** Shows what VyOS says to a change that has just been sent, but only to its
 * user: it can quote what the user entered. */
export async function withCommitMessage(change: Promise<CommitResponse>): Promise<CommitResponse> {
  const isSameUser = watchUser()
  const result = await change
  if (isSameUser()) useCommitMessagesStore.getState().add(result.message)
  return result
}
