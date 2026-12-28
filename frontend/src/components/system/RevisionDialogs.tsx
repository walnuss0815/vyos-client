import { Alert, Button, Code, Stack, Text } from '@mantine/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useCommitConfirm, useSafeApplyInput } from '../../hooks/useSafeApply'
import { useUndoNotice } from '../../hooks/useUndoNotice'
import { groupChanges } from '../../lib/describeChanges'
import { invalidateConfigQueries } from '../../lib/invalidateConfigQueries'
import { getRevisionDiff, restoreRevision, type ListedRevision } from '../../lib/vyosApi'
import { wholeConfigChange } from '../../lib/wholeConfigChange'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { useUnsavedCommitStore } from '../../store/unsavedCommit'
import LoadState from '../LoadState'
import Modal from '../Modal'
import SafeApplyField, { SAFE_APPLY_RANGE_MESSAGE } from '../SafeApplyField'
import RevisionDiff from './RevisionDiff'

interface RevisionDialogProps {
  revision: ListedRevision
  onClose: () => void
}

function useRevisionDiff(revision: ListedRevision, restore: boolean) {
  const { number, time, newest } = revision
  return useQuery({
    queryKey: ['revisions', 'diff', number, time, newest, restore],
    queryFn: () => getRevisionDiff(revision, restore),
    select: (res) => res.lines,
    // Neither of the two configurations can change.
    staleTime: Infinity,
  })
}

/** What the commit of a revision has changed. */
export function RevisionChangesDialog({ revision, onClose }: RevisionDialogProps) {
  const { data: lines, isError, error } = useRevisionDiff(revision, false)

  return (
    <Modal
      title={`Changes of ${revision.time}`}
      size={800}
      onClose={onClose}
      footer={
        <Button variant="default" onClick={onClose}>
          Close
        </Button>
      }
    >
      <LoadState loaded={lines !== undefined} isError={isError} error={error?.message ?? ''}>
        {lines && lines.length > 0 ? (
          <RevisionDiff lines={lines} />
        ) : (
          'This commit changed no settings. It can still have changed comments or the order of values.'
        )}
      </LoadState>
    </Modal>
  )
}

/** Shows what restoring a revision would change, and does it. The commit bar
 * then asks whether to keep it. */
export function RestoreRevisionDialog({ revision, onClose }: RevisionDialogProps) {
  const queryClient = useQueryClient()
  const { data: lines, isError, error: loadError } = useRevisionDiff(revision, true)
  const safeApply = useSafeApplyInput(true)
  const undoNotice = useUndoNotice('restore')
  const confirm = useCommitConfirm(true)
  const markCommitted = useUnsavedCommitStore((s) => s.markCommitted)
  const queuedChanges = usePendingChangesStore((s) => groupChanges(s.changes).length)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  const changesHttps = lines?.some(({ words }) => words[0] === 'service' && words[1] === 'https')

  async function restore() {
    setBusy(true)
    setError(undefined)
    try {
      const restored = wholeConfigChange('restore', `Restored the configuration of ${revision.time}`)
      const result = await restoreRevision(revision, safeApply.enabled ? safeApply.seconds : undefined)
      if (result.pendingConfirm) {
        confirm.start(result, safeApply.seconds, { kind: 'restore', changes: [restored], alsoSave: false })
      } else {
        markCommitted([restored])
        invalidateConfigQueries(queryClient)
      }
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restore the configuration.')
      // The list can be outdated.
      void queryClient.invalidateQueries({ queryKey: ['revisions'], exact: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={`Restore the configuration of ${revision.time}?`}
      size={800}
      onClose={() => {
        // The answer decides about the commit bar and can be an error.
        if (!busy) onClose()
      }}
      footer={
        <>
          <Button variant="default" data-autofocus disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            color="red"
            loading={busy}
            disabled={!lines?.length || !safeApply.valid || confirm.blockedReason !== null}
            onClick={() => void restore()}
          >
            Restore
          </Button>
        </>
      }
    >
      <Stack gap="sm">
        {error && <Alert color="red">{error}</Alert>}
        <LoadState loaded={lines !== undefined} isError={isError} error={loadError?.message ?? ''}>
          {lines?.length === 0 && 'There is nothing to restore: all settings are the same as in the current configuration.'}
          {lines && lines.length > 0 && (
            <>
              <div>
                <Text size="sm" mb={4}>
                  This changes the current configuration at once:
                </Text>
                <RevisionDiff lines={lines} />
              </div>
              {changesHttps && (
                <Alert color="red" title="You can lose access to this app">
                  This changes <Code>service https</Code>, which this app needs to reach the router. Keep Safe apply on,
                  so that VyOS can undo it. VyOS applies it in the background: the router can be unreachable for half a
                  minute, and there is no message if it fails. You can confirm it after that.
                </Alert>
              )}
              {queuedChanges > 0 && (
                <Alert color="yellow">
                  {queuedChanges} queued change{queuedChanges === 1 ? ' was' : 's were'} made against the current
                  configuration; review or discard {queuedChanges === 1 ? 'it' : 'them'} after restoring.
                </Alert>
              )}
              <div>
                <SafeApplyField
                  enabled={safeApply.enabled}
                  onEnabledChange={safeApply.setEnabled}
                  seconds={safeApply.seconds}
                  onSecondsChange={safeApply.setSeconds}
                  valid={safeApply.valid}
                />
                {safeApply.enabled && (
                  <Text size="xs" c="dimmed">
                    {undoNotice?.short}
                  </Text>
                )}
              </div>
              {!safeApply.valid && (
                <Alert color="red" py="xs">
                  {SAFE_APPLY_RANGE_MESSAGE}
                </Alert>
              )}
              <Text size="sm">
                Restoring is a new commit: it isn't saved by itself, and you can undo it from the history.
              </Text>
            </>
          )}
        </LoadState>
        {confirm.blockedReason && (
          <Alert color="yellow" py="xs">
            {confirm.blockedReason}
          </Alert>
        )}
      </Stack>
    </Modal>
  )
}
