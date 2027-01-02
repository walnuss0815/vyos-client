import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState } from 'react'
import { forgetRuleHits, invalidateConfigQueries } from '../lib/invalidateConfigQueries'
import { ApiError, canHaveWorked, isLostAnswer } from '../lib/api'
import {
  CONFIRM_LOST_TEXT,
  CONFIRM_WAITING_TEXT,
  DEFAULT_CONFIRM_SECONDS,
  lostAnswerText,
  MAX_CONFIRM_SECONDS,
  MIN_CONFIRM_SECONDS,
  UNDO_SECONDS,
} from '../lib/safeApply'
import { confirmCommit, type CommitResponse } from '../lib/vyosApi'
import { useConfirmWindowStore, type ConfirmWindow } from '../store/confirmWindow'
import { MAX_COMMIT_MS, useLostChangeStore } from '../store/lostChange'
import { watchUser } from '../store/session'
import { recordCommitted, useUnsavedCommitStore } from '../store/unsavedCommit'
import { withCommitMessage } from '../store/withCommitMessage'
import { useConfirmCountdown } from './useConfirmCountdown'
import { useDefaultConfirmSeconds } from './useSystemInfo'
import { withTimeLimit } from './useWaitUntil'

/**
 * State of a "Safe apply" toggle plus its seconds input. `valid` is
 * false when the toggle is on but the seconds are outside the
 * backend's accepted range: clearing the field gives Number('') === 0,
 * which vyosApi would otherwise silently send as "no confirm window",
 * so callers must block the action while it is false instead of
 * quietly dropping the safety net.
 */
export function useSafeApplyInput(initialEnabled: boolean) {
  const defaultSeconds = useDefaultConfirmSeconds()
  const [enabled, setEnabled] = useState(initialEnabled)
  // null until edited, so the backend default that arrives after mount still applies.
  const [edited, setSeconds] = useState<number | null>(null)
  const seconds = edited ?? defaultSeconds
  const valid = !enabled || (seconds >= MIN_CONFIRM_SECONDS && seconds <= MAX_CONFIRM_SECONDS)
  return { enabled, setEnabled, seconds, setSeconds, valid, defaultSeconds }
}

/** Most changes take a few seconds. But the backend waits for other commits, and answers after a minute at the
 * latest. */
const WAITING_AFTER_MS = 30_000
const LOST_AFTER_MS = 60_000
/** A confirmation waits for nothing. */
const CONFIRM_WAITING_AFTER_MS = 5_000

/** Records a change that is certain to be active. */
function record(change: Pick<ConfirmWindow, 'kind' | 'changes' | 'secretPaths'>) {
  // After a rollback, the running configuration matches the saved one.
  if (change.kind === 'rollback') useUnsavedCommitStore.getState().markSaved()
  else recordCommitted(change)
}

/**
 * The commit-confirm window shared by commit, import, rollback and restore
 * (store/confirmWindow.ts), its countdown and its confirmation.
 *
 * `blockedReason` is set from the start of a window until it is
 * confirmed or VyOS had time to undo the change; nothing that changes
 * or saves the configuration may run meanwhile. `active` is only true
 * where the "Keep" button belongs: in the component that started the
 * window, or in the commit bar (`inCommitBar`) once that is unmounted. A
 * component that leaves the button to the commit bar also uses `inCommitBar`.
 *
 * `failed` is set if VyOS rejected the change and will undo it anyway. That is
 * always up to the commit bar, which then offers `stop` instead of `keep`.
 */
export function useCommitConfirm(inCommitBar = false) {
  const queryClient = useQueryClient()
  const window = useConfirmWindowStore((s) => s.window)
  const id = useId()
  const owner = inCommitBar ? null : id
  const [unanswered, setUnanswered] = useState<string>()
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      useConfirmWindowStore.getState().release(id)
    }
  }, [id])

  const secondsBlocked = useConfirmCountdown(window && window.endsAt + UNDO_SECONDS * 1000, () => {
    setUnanswered(undefined)
    const store = useConfirmWindowStore.getState()
    // Every mounted user of this hook gets here; only the first reloads.
    if (store.window === null) return
    store.close()
    invalidateConfigQueries(queryClient)
  })
  const secondsLeft = secondsBlocked - UNDO_SECONDS
  const timeUp = secondsLeft <= 0
  const owned = window !== null && !window.abandoned && window.owner === owner

  /** Stops the timer on the router. Resolves to false, and says so in `unanswered`, if the connection is lost: the
   * change that waits for it can be the reason, and then VyOS undoes it. */
  async function confirmWindow(): Promise<boolean> {
    const endsAt = window?.endsAt ?? 0
    const waiting = setTimeout(() => setUnanswered(CONFIRM_WAITING_TEXT), CONFIRM_WAITING_AFTER_MS)
    setUnanswered(undefined)
    try {
      await withTimeLimit(confirmCommit, endsAt + UNDO_SECONDS * 1000 - Date.now())
      setUnanswered(undefined)
      return true
    } catch (error) {
      // Once the time is up, `blockedReason` says all there is to say.
      const isOver = Date.now() >= endsAt
      setUnanswered(!isOver && isLostAnswer(error) ? CONFIRM_LOST_TEXT : undefined)
      if (isOver || isLostAnswer(error)) return false
      throw error
    } finally {
      clearTimeout(waiting)
    }
  }

  return {
    kind: window?.kind,
    active: owned && !timeUp,
    undoing: owned && timeUp,
    failed: owned ? window.failed : undefined,
    secondsLeft,
    /** What to say while `apply` with Safe apply, `keep` or `stop` waits for long, or if `keep` or `stop` got no
     * answer: the connection can be lost. */
    unanswered: window !== null && timeUp ? undefined : unanswered,
    blockedReason:
      window === null
        ? null
        : timeUp
          ? window.failed?.certain === false
            ? 'Time is up. VyOS may be undoing the change.'
            : 'Time is up. VyOS is undoing the change.'
          : window.abandoned
            ? 'An earlier change was never confirmed. VyOS is about to undo it.'
            : window.failed
              ? 'The last change failed. Decide in the bar below whether VyOS may undo it.'
              : 'Waiting for your confirmation of the last change.',
    /** Waits for the answer to a change that has just been sent, and opens the
     * window or records the change as committed. If VyOS rejected the change, but
     * can undo it anyway, the window opens too, and the commit bar shows the
     * error. Any other error is thrown. `requestedSeconds` is missing without Safe
     * apply.
     *
     * If someone else uses this tab by then, they only get to know that commits
     * are blocked while the timer runs, as after abandon(). */
    apply: async (
      change: Promise<CommitResponse>,
      requestedSeconds: number | undefined,
      sent: Pick<ConfirmWindow, 'kind' | 'changes' | 'alsoSave'>,
    ): Promise<'applied' | 'pending' | 'failed' | 'user-left'> => {
      const isSameUser = watchUser()
      const sentAt = Date.now()
      const say = (state: 'waiting' | 'lost', after: number) =>
        setTimeout(() => setUnanswered(lostAnswerText(sentAt, requestedSeconds ?? 0, state)), after)
      const timers = requestedSeconds ? [say('waiting', WAITING_AFTER_MS), say('lost', LOST_AFTER_MS)] : []
      const until = Date.now() + MAX_COMMIT_MS
      const open = (opened: Omit<ConfirmWindow, 'kind'>) => {
        const { open, abandon } = useConfirmWindowStore.getState()
        if (isSameUser()) open({ ...opened, kind: sent.kind })
        else abandon({ kind: sent.kind, endsAt: opened.endsAt })
      }
      try {
        const response = await withCommitMessage(change)
        if (response.pendingConfirm) {
          // The queue still shows a commit, but nothing shows the other changes.
          if (sent.kind === 'commit') forgetRuleHits(queryClient)
          else invalidateConfigQueries(queryClient)
          open({
            ...sent,
            // VyOS rounds the window up to whole minutes, so prefer what it reports.
            endsAt: Date.now() + (response.confirmSeconds ?? requestedSeconds ?? DEFAULT_CONFIRM_SECONDS) * 1000,
            // The page may have been left while the request was running.
            owner: mounted.current ? owner : null,
          })
          return 'pending'
        }
      } catch (error) {
        if (!(error instanceof ApiError) || !error.undo) {
          if (canHaveWorked(error)) {
            invalidateConfigQueries(queryClient)
            // The queue still shows a commit, see PendingChangesBar.
            if (sent.kind !== 'commit') useLostChangeStore.getState().wait({ until, changes: [] })
          }
          if (!requestedSeconds || !isLostAnswer(error)) throw error
          const lost = new ApiError(0, lostAnswerText(sentAt, requestedSeconds, 'failed'))
          lost.fromProxy = true
          throw lost
        }
        const { seconds, certain } = error.undo
        open({
          endsAt: Date.now() + seconds * 1000,
          changes: [],
          alsoSave: false,
          owner: null,
          failed: { certain, error: error.message },
        })
        // Parts of the change can be active.
        invalidateConfigQueries(queryClient)
        return 'failed'
      } finally {
        timers.forEach(clearTimeout)
        setUnanswered(undefined)
      }
      invalidateConfigQueries(queryClient)
      if (!isSameUser()) return 'user-left'
      record(sent)
      return 'applied'
    },
    /** Stops the timer of a change that failed, which records nothing as
     * committed. Resolves to whether there was one, or to 'lost' like `keep`. */
    stop: async (): Promise<boolean | 'lost'> => {
      let stopped = true
      try {
        if (!(await confirmWindow())) return 'lost'
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 409 && !error.otherUser && !error.restarted)) throw error
        stopped = false
      }
      useConfirmWindowStore.getState().close()
      invalidateConfigQueries(queryClient)
      return stopped
    },
    /** Confirms the open window and records what it was started for.
     * Resolves to whether the configuration should be saved now, or to 'lost'
     * if no answer came: then `unanswered` says what that means. */
    keep: async (): Promise<'kept' | 'save' | 'lost'> => {
      const isSameUser = watchUser()
      if (!(await confirmWindow())) return 'lost'
      const { window: kept, close } = useConfirmWindowStore.getState()
      close()
      invalidateConfigQueries(queryClient)
      if (kept === null || !isSameUser()) return 'kept'
      record(kept)
      return kept.alsoSave ? 'save' : 'kept'
    },
  }
}
