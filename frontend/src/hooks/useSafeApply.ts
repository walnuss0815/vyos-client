import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState } from 'react'
import { forgetRuleHits, invalidateConfigQueries } from '../lib/invalidateConfigQueries'
import { MAX_CONFIRM_SECONDS, MIN_CONFIRM_SECONDS } from '../lib/safeApply'
import { confirmCommit, type CommitResponse } from '../lib/vyosApi'
import { useConfirmWindowStore, type ConfirmWindow } from '../store/confirmWindow'
import { usePendingChangesStore } from '../store/pendingChanges'
import { useUnsavedCommitStore } from '../store/unsavedCommit'
import { useConfirmCountdown } from './useConfirmCountdown'
import { useDefaultConfirmSeconds } from './useSystemInfo'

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

// VyOS can take this long after the window ended to undo the change. The
// longest measured was 44 seconds, after a change of `service https`.
const UNDO_SECONDS = 60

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
 */
export function useCommitConfirm(inCommitBar = false) {
  const queryClient = useQueryClient()
  const window = useConfirmWindowStore((s) => s.window)
  const id = useId()
  const owner = inCommitBar ? null : id
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      useConfirmWindowStore.getState().release(id)
    }
  }, [id])

  const secondsBlocked = useConfirmCountdown(window && window.endsAt + UNDO_SECONDS * 1000, () => {
    const store = useConfirmWindowStore.getState()
    // Every mounted user of this hook gets here; only the first reloads.
    if (store.window === null) return
    store.close()
    invalidateConfigQueries(queryClient)
  })
  const secondsLeft = secondsBlocked - UNDO_SECONDS
  const timeUp = secondsLeft <= 0
  const owned = window !== null && !window.abandoned && window.owner === owner

  return {
    kind: window?.kind,
    active: owned && !timeUp,
    undoing: owned && timeUp,
    secondsLeft,
    blockedReason:
      window === null
        ? null
        : timeUp
          ? 'Time is up. VyOS is undoing the change.'
          : window.abandoned
            ? 'An earlier change was never confirmed. VyOS is about to undo it.'
            : 'Waiting for your confirmation of the last change.',
    // VyOS rounds the window up to whole minutes, so prefer what it reports.
    start: (
      response: CommitResponse,
      requestedSeconds: number,
      started: Pick<ConfirmWindow, 'kind' | 'changes' | 'alsoSave'>,
    ) => {
      forgetRuleHits(queryClient)
      useConfirmWindowStore.getState().open({
        ...started,
        endsAt: Date.now() + (response.confirmSeconds ?? requestedSeconds) * 1000,
        // The page may have been left while the request was running.
        owner: mounted.current ? owner : null,
      })
    },
    /** Confirms the open window and records what it was started for.
     * Resolves to whether the configuration should be saved now. */
    keep: async (): Promise<boolean> => {
      await confirmCommit()
      const { window: kept, close } = useConfirmWindowStore.getState()
      close()
      invalidateConfigQueries(queryClient)
      if (kept === null) return false
      if (kept.kind === 'rollback') {
        // The running configuration now matches the saved one.
        useUnsavedCommitStore.getState().markSaved()
      } else {
        // Only what was committed: edits queued during the window stay pending.
        usePendingChangesStore.getState().removeMany(kept.changes.map((c) => c.id))
        useUnsavedCommitStore.getState().markCommitted(kept.changes)
        // After a reload, these are listed as lost, but they were committed.
        usePendingChangesStore.setState((state) => ({
          droppedSecretPaths: state.droppedSecretPaths.filter((path) => !kept.secretPaths?.includes(path)),
        }))
      }
      return kept.alsoSave
    },
  }
}
