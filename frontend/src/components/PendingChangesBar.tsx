import { ActionIcon, Button, Group, Text, Tooltip, UnstyledButton } from '@mantine/core'
import IconChevronDown from '@tabler/icons-react/icons/IconChevronDown'
import IconChevronUp from '@tabler/icons-react/icons/IconChevronUp'
import IconX from '@tabler/icons-react/icons/IconX'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { keepFocusVisible } from '../hooks/useReturnFocus'
import { useLostChange } from '../hooks/useLostChange'
import { useRouterOptions } from '../hooks/useRouterOptions'
import { useCommitConfirm, useSafeApplyInput } from '../hooks/useSafeApply'
import { useUndoNotice } from '../hooks/useUndoNotice'
import { ApiError, canHaveWorked, isLostAnswer } from '../lib/api'
import { commandOf, describeEntry, groupChanges } from '../lib/describeChanges'
import { invalidateConfigQueries } from '../lib/invalidateConfigQueries'
import { reloadPage } from '../lib/reloadPage'
import * as api from '../lib/vyosApi'
import { MAX_CONFIRM_SECONDS, MIN_CONFIRM_SECONDS } from '../lib/safeApply'
import { canReplaceApp, useAppUpdateStore, type AppUpdate } from '../store/appUpdate'
import { useConfirmWindowStore } from '../store/confirmWindow'
import { usePendingChangesStore, type PendingChange } from '../store/pendingChanges'
import { MAX_COMMIT_MS, useLostChangeStore } from '../store/lostChange'
import { useStorageStore } from '../store/storage'
import { recordCommitted, useUnsavedCommitStore } from '../store/unsavedCommit'
import type { ConfigOp, SelfUpgradeStatus } from '../lib/vyosApi'
import { watchUser } from '../store/session'
import AppUpdateBar from './AppUpdateBar'
import CommitProblems from './CommitProblems'
import Modal from './Modal'
import QueuedBadge from './QueuedBadge'
import SafeApplyField, { SAFE_APPLY_RANGE_MESSAGE } from './SafeApplyField'

const KIND_LABELS = { new: 'New', changed: 'Change', deleted: 'Delete', set: 'Set' }

// What can be too long for the browser, see safeStorage.
const QUEUE = usePendingChangesStore.persist.getOptions().name ?? ''
const WINDOW = useConfirmWindowStore.persist.getOptions().name ?? ''
const UNSAVED = useUnsavedCommitStore.persist.getOptions().name ?? ''

const KEEP_COPY = {
  commit: { question: 'Keep these changes?', button: 'Keep changes' },
  import: { question: 'Keep this imported configuration?', button: 'Keep changes' },
  rollback: { question: 'Keep this rollback?', button: 'Keep this rollback' },
  restore: { question: 'Keep the restored configuration?', button: 'Keep changes' },
}

const FAILED_TITLES = {
  commit: 'The commit failed',
  import: 'The import failed',
  rollback: 'The rollback failed',
  restore: 'The restore failed',
}

// VyOS's own config syntax has no escape mechanism for an embedded
// single quote, so a literal `'` is rejected at commit time with a
// raw, VyOS-internals-flavored error ("Cannot use the single quote (')
// character in a value string"). Nothing upstream of this component
// validates for that (forms only check things like "already
// exists"/required fields), so without this check the first the user
// hears about it is that confusing post-commit error. Checked here,
// once, for every op regardless of which form/page queued it, rather
// than duplicating the check across every free-text field in the app.
//
// Checks every path segment too, not just value: most producers only
// ever put free text into value (a scalar leaf's own field), but a
// handful embed user-typed text directly into a path segment instead
// - e.g. haVrrpForm.ts's vrrpGroupToOps (a typed address becomes an
// `address <addr>` tag-node segment), whose op has no `value` at all.
function hasInvalidQuote(op: ConfigOp): boolean {
  return (typeof op.value === 'string' && op.value.includes("'")) || op.path.some((segment) => segment.includes("'"))
}

// Later, the running configuration can have changes that nobody meant to save.
const MAX_SAVE_DELAY_MS = 60 * 60 * 1000

const TONES = {
  neutral: 'border-surface-border',
  warning: 'border-warning-500/40',
  danger: 'border-danger-500/40',
}

/** Below the page, so it never covers any of it. */
function Bar({ tone = 'neutral', children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return (
    <div className={`max-h-[70dvh] shrink-0 overflow-y-auto border-t bg-surface-900 [scrollbar-gutter:stable] ${TONES[tone]}`}>
      <div className="mx-auto max-w-page px-4 py-3 sm:px-6">{children}</div>
    </div>
  )
}

interface ChangeCountProps {
  expanded: boolean
  onToggle: () => void
  color?: string
  children: ReactNode
}

/** How many changes there are. Shows or hides their list. */
function ChangeCount({ expanded, onToggle, color, children }: ChangeCountProps) {
  const Chevron = expanded ? IconChevronDown : IconChevronUp
  return (
    <UnstyledButton
      onClick={onToggle}
      aria-expanded={expanded}
      fz="sm"
      fw={500}
      c={color}
      className="flex items-center gap-1"
    >
      {children}
      <Chevron aria-hidden size={16} className="shrink-0" />
    </UnstyledButton>
  )
}

function Note({ color, children }: { color: string; children: ReactNode }) {
  return (
    <Text size="sm" c={color} mt="xs">
      {children}
    </Text>
  )
}

/** One entry per user action. Without `onRemove`, the entries are already
 * committed, so only a rollback can take them back. */
function ChangeList({ entries, onRemove }: { entries: PendingChange[][]; onRemove?: (id: string) => void }) {
  const [showCommands, setShowCommands] = useState(false)
  const list = useRef<HTMLUListElement>(null)

  function discard(id: string, index: number) {
    flushSync(() => onRemove?.(id))
    // The next one takes its place. Without any, the bar is gone.
    const buttons = list.current?.querySelectorAll('button')
    buttons?.[Math.min(index, buttons.length - 1)]?.focus()
    keepFocusVisible()
  }

  return (
    <div className="mt-3 max-h-[40vh] overflow-y-auto border-t border-surface-border pt-2">
      <Button variant="subtle" size="compact-xs" onClick={() => setShowCommands((v) => !v)}>
        {showCommands ? 'Hide VyOS commands' : 'Show VyOS commands'}
      </Button>
      <ul ref={list} className="mt-1 space-y-1">
        {entries.map((entry, index) => {
          const { kind, text } = describeEntry(entry)
          const invalidQuote = entry.some((c) => hasInvalidQuote(c.op))
          return (
            <li
              key={entry[0].id}
              className={`flex items-start gap-2 rounded px-2 py-1 hover:bg-surface-800 ${
                invalidQuote ? 'ring-1 ring-danger-500' : ''
              }`}
            >
              <div className="flex h-5 w-16 shrink-0 items-center">
                <QueuedBadge kind={kind}>{KIND_LABELS[kind]}</QueuedBadge>
              </div>
              <div className="min-w-0 grow wrap-anywhere">
                <Text size="sm">{text}</Text>
                {invalidQuote && (
                  <Text size="xs" c="red">
                    Contains an unsupported single quote.
                  </Text>
                )}
                {showCommands &&
                  entry.map((c) => (
                    <Text key={c.id} size="xs" c="dimmed" ff="monospace">
                      {commandOf(c.op)}
                    </Text>
                  ))}
              </div>
              {onRemove && (
                <Tooltip label="Discard">
                  <ActionIcon
                    size="sm"
                    onClick={() => discard(entry[0].id, index)}
                    aria-label={`Discard change: ${text}`}
                  >
                    <IconX aria-hidden size={14} stroke={1.75} />
                  </ActionIcon>
                </Tooltip>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export default function PendingChangesBar() {
  const changes = usePendingChangesStore((s) => s.changes)
  const remove = usePendingChangesStore((s) => s.remove)
  const clear = usePendingChangesStore((s) => s.clear)
  const removeMany = usePendingChangesStore((s) => s.removeMany)
  const droppedSecretPaths = usePendingChangesStore((s) => s.droppedSecretPaths)
  const dismissDroppedSecrets = usePendingChangesStore((s) => s.dismissDroppedSecrets)
  const committedChanges = useUnsavedCommitStore((s) => s.committedChanges)
  const markSaved = useUnsavedCommitStore((s) => s.markSaved)
  const hasUnsavedCommit = committedChanges.length > 0
  const entries = groupChanges(changes)
  const committedEntries = groupChanges(committedChanges)
  const queryClient = useQueryClient()

  // If a commit failed but can have worked, the reload after it can have come too
  // early. Only the queue hid that.
  const previous = useRef(changes)
  useEffect(() => {
    const left = new Set(changes.map((c) => c.id))
    const committed = new Set(useUnsavedCommitStore.getState().committedChanges.map((c) => c.id))
    const lost = previous.current.filter((c) => c.unsure && !left.has(c.id) && !committed.has(c.id))
    if (lost.length > 0) {
      invalidateConfigQueries(queryClient)
      useLostChangeStore.getState().wait({ until: Math.max(...lost.map((c) => c.unsure ?? 0)), changes: lost })
    }
    previous.current = changes
  }, [changes, queryClient])
  useLostChange()

  const [expanded, setExpanded] = useState(false)
  const [asking, setAsking] = useState<'discard' | 'saved' | 'rollback' | null>(null)
  const safeApplyInput = useSafeApplyInput(false)
  const { enabled: safeApply, seconds: confirmSeconds, defaultSeconds: defaultConfirmSeconds } = safeApplyInput
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const confirm = useCommitConfirm(true)
  const undoNotice = useUndoNotice()
  const rollbackNotice = useUndoNotice('rollback')
  const { missingIn } = useRouterOptions()
  const blocked = confirm.blockedReason !== null
  const appUpdate = useAppUpdateStore((s) => s.update)
  const notStored = useStorageStore((s) => s.failed)

  if (appUpdate) {
    return (
      <Bar tone="warning">
        <AppUpdateBar
          update={appUpdate}
          onActive={(update, complete, outdated) => void finishAppUpdate(update, complete, outdated)}
          onFailed={(message) => {
            useAppUpdateStore.getState().close()
            setError(message)
          }}
        />
      </Bar>
    )
  }

  // Also stay mounted (rather than disappearing) when there's an error
  // to show, even once changes is empty - e.g. a commit succeeded
  // (clearing the changeset) but the follow-up Save failed, which must
  // remain visible rather than vanishing along with the now-empty list -
  // or when a past commit succeeded without ever being saved
  // (hasUnsavedCommit - see store/unsavedCommit.ts), which must stay
  // visible until saved (or explicitly dismissed) rather than
  // disappearing the moment the pending-changes cart happens to be
  // empty.
  const dropped = droppedSecretPaths.length
  const confirmShown = confirm.active || confirm.undoing
  if (changes.length === 0 && !confirmShown && !error && !hasUnsavedCommit && dropped === 0) return null

  const droppedSecretsNotice = dropped > 0 && (
    <Text component="div" size="sm" c="yellow" mt="xs">
      <p>
        {dropped} change{dropped === 1 ? ' with secrets was' : 's with secrets were'} not restored after the
        page reloaded; re-enter {dropped === 1 ? 'it' : 'them'} if still needed:{' '}
        <Button variant="subtle" color="gray" size="compact-xs" onClick={dismissDroppedSecrets}>
          Dismiss
        </Button>
      </p>
      <ul className="mt-1 list-disc pl-5 font-mono text-xs wrap-anywhere">
        {droppedSecretPaths.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </Text>
  )

  // An invalid Safe apply value must block committing (visibly, via the
  // disabled buttons below), not silently degrade to "unsafe" - see
  // useSafeApplyInput.
  const confirmSecondsValid = safeApplyInput.valid

  const invalidQuoteChanges = entries.filter((entry) => entry.some((c) => hasInvalidQuote(c.op)))
  const hasInvalidQuoteValue = invalidQuoteChanges.length > 0

  // No form offers such an option. But the changes can be from before an update
  // of the router.
  const impossible = entries.flatMap((entry) => {
    const missing = entry.flatMap((c) => (!c.anyPath && missingIn(c.op)?.join(' ')) || [])
    return missing.length > 0 ? [{ entry, missing: [...new Set(missing)] }] : []
  })

  // Persists the already-applied running config to disk. Used both
  // right after a no-confirm commit and after confirming a pending
  // commit-confirm. A failure here is deliberately reported with a
  // distinct message and does NOT re-throw into the caller's catch
  // block: the commit itself already succeeded and is live, so
  // "Failed to apply changes" (the generic commit-failure message)
  // would be actively misleading - only persistence-to-disk failed,
  // and the change will be lost on reboot unless the user retries Save.
  // Returns whether it was saved.
  async function saveAfterSuccessfulCommit(): Promise<boolean> {
    try {
      await api.save()
      markSaved()
      return true
    } catch (err) {
      const detail = err instanceof ApiError ? err.message : 'saving failed'
      setError(
        `Applied but not saved: ${detail}. Your change is live but will be lost on reboot unless you save.`,
      )
      return false
    }
  }

  async function finishAppUpdate(update: AppUpdate, complete: boolean, outdated: boolean) {
    useAppUpdateStore.getState().close()
    if (!complete) {
      // The whole commit stays queued: without the changes that are active, a
      // deletion could be left whose new value is no longer queued.
      setError('The router has the new image, but not all changes of this commit. Nothing is saved. Check the queued changes, then commit again.')
      invalidateConfigQueries(queryClient)
      return
    }
    invalidateConfigQueries(queryClient)
    recordCommitted(update)
    setBusy(true)
    const alsoSave = update.alsoSave && Date.now() - update.since < MAX_SAVE_DELAY_MS
    const failedToSave = alsoSave && !(await saveAfterSuccessfulCommit())
    setBusy(false)
    // The new version has other files than the ones this page was built from.
    if (outdated && !failedToSave) reloadPage()
  }

  async function runCommit(alsoSave: boolean) {
    setBusy(true)
    setError(null)
    // Captured now (before commit/clear), not read fresh later - by
    // the time a confirm step (if any) resolves, usePendingChangesStore
    // may already reflect newer, unrelated edits made while this
    // commit-confirm window was open.
    const committing = changes
    const isSameUser = watchUser()
    const until = Date.now() + MAX_COMMIT_MS
    try {
      const outcome = await confirm.apply(
        api.commit(
          committing.map((c) => c.op),
          safeApply ? confirmSeconds : undefined,
        ),
        safeApply ? confirmSeconds : undefined,
        { kind: 'commit', changes: committing, alsoSave },
      )
      // Recorded as unsaved until then, also if saving fails: once its error
      // is dismissed, the bar still says "committed but not saved".
      if (outcome === 'applied' && alsoSave) await saveAfterSuccessfulCommit()
    } catch (err) {
      if (canHaveWorked(err)) {
        const ids = new Set(committing.map((c) => c.id))
        usePendingChangesStore.setState((state) => ({
          changes: state.changes.map((c) => (ids.has(c.id) ? { ...c, unsure: until } : c)),
        }))
      }
      const ownName = queryClient.getQueryData<SelfUpgradeStatus>(['self-upgrade'])?.containerName
      if (isLostAnswer(err) && !safeApply && canReplaceApp(committing, ownName)) {
        // Someone else can use this tab by now.
        if (isSameUser()) {
          useAppUpdateStore.getState().start(committing, alsoSave)
        }
      } else {
        setError(err instanceof ApiError ? err.message : 'Failed to apply changes.')
      }
    } finally {
      setBusy(false)
    }
  }

  async function handleKeep() {
    setBusy(true)
    setError(null)
    try {
      if ((await confirm.keep()) === 'save') await saveAfterSuccessfulCommit()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to confirm changes.')
    } finally {
      setBusy(false)
    }
  }

  async function handleStop() {
    setBusy(true)
    setError(null)
    // Still needed to correct the change.
    const reason = confirm.failed?.error
      ? `${FAILED_TITLES[confirm.kind ?? 'commit']}: ${confirm.failed.error}`
      : null
    // After a timeout, VyOS can still be working on the change.
    const noTimer = confirm.failed?.certain
      ? "No timer is running on the router, so it doesn't undo anything."
      : 'No timer is running on the router. If it is still working on the change, it can start one later.'
    try {
      const stopped = await confirm.stop()
      if (stopped !== 'lost') setError(stopped ? reason : [noTimer, reason].join(' ').trim())
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to stop the timer.')
    } finally {
      setBusy(false)
    }
  }

  // Standalone Save for the "committed but not saved" bar below -
  // reuses the same busy/error state as commit/confirm: a failure here
  // falls straight into the existing "changes.length === 0 && error"
  // branch (just below), which already renders an error + Dismiss
  // bar - no separate error UI needed for this path.
  async function handleStandaloneSave() {
    setBusy(true)
    setError(null)
    try {
      await api.save()
      markSaved()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save configuration.')
    } finally {
      setBusy(false)
    }
  }

  // Discards everything committedChanges represents, restoring the
  // running configuration to whatever's saved on disk (see
  // api.rollback's own doc comment). Always requests a commit-confirm
  // window (unlike a normal Commit, where "Safe apply" is optional) -
  // the saved configuration being rolled back to isn't automatically
  // risk-free just because it predates these commits (it may be
  // exactly what they fixed), so the same VyOS-side auto-revert safety
  // net always applies here, with no separate opt-out control. This
  // branch of the bar never renders the confirmSeconds <input> (it
  // only exists in the main, changes.length > 0 bar below), so there's
  // no way for the operator to have left it at an invalid value on
  // purpose here either - falls back to the same default the
  // field itself starts at if it's somehow out of bounds, rather than
  // risking an unconfirmed (unsafe) rollback the way sending an
  // invalid value straight through would.
  const rollbackSeconds =
    confirmSeconds >= MIN_CONFIRM_SECONDS && confirmSeconds <= MAX_CONFIRM_SECONDS
      ? confirmSeconds
      : defaultConfirmSeconds
  async function runRollback() {
    setBusy(true)
    setError(null)
    try {
      await confirm.apply(api.rollback(rollbackSeconds), rollbackSeconds, {
        kind: 'rollback',
        changes: [],
        alsoSave: false,
      })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to roll back configuration.')
    } finally {
      setBusy(false)
    }
  }

  if (confirm.active && confirm.failed) {
    return (
      <Bar tone="danger">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <Text fw={500} c="red">
              {FAILED_TITLES[confirm.kind ?? 'commit']}
            </Text>
            {confirm.failed.error && (
              <Text size="sm" className="whitespace-pre-wrap wrap-anywhere">
                {confirm.failed.error.trim()}
              </Text>
            )}
            <Text size="sm" c="yellow" mt="xs">
              {undoNotice?.failed(confirm.failed.certain ? 'will' : 'can')} ({confirm.secondsLeft}s&nbsp;left)
            </Text>
            <Text size="sm" c="dimmed">
              Parts of the change may already be active. If you stop this, they stay active, but aren't saved.
            </Text>
          </div>
          <Button size="sm" className="shrink-0" onClick={() => void handleStop()} loading={busy}>
            {undoNotice?.stop ?? 'Keep the router as it is'}
          </Button>
        </div>
        {confirm.unanswered && <Note color="yellow">{confirm.unanswered}</Note>}
        {error && <Note color="red">{error}</Note>}
      </Bar>
    )
  }

  if (confirm.active) {
    const copy = KEEP_COPY[confirm.kind ?? 'commit']
    return (
      <Bar tone="warning">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Text fw={500} c="yellow">
              {copy.question}
            </Text>
            <Text size="sm" c="dimmed">
              {undoNotice?.text} ({confirm.secondsLeft}s&nbsp;left)
            </Text>
            {notStored[WINDOW] && (
              <Note color="yellow">
                Don't reload this page until then. The change is too long for the storage of this browser, so you
                couldn't keep it any more.
              </Note>
            )}
          </div>
          <Button size="sm" color="green" className="shrink-0" onClick={() => void handleKeep()} disabled={busy}>
            {copy.button}
          </Button>
        </div>
        {confirm.unanswered && <Note color="yellow">{confirm.unanswered}</Note>}
        {error && <Note color="red">{error}</Note>}
      </Bar>
    )
  }

  if (changes.length === 0 && confirm.undoing) {
    return (
      <Bar tone="warning">
        <Text size="sm" c="yellow">
          {confirm.blockedReason}
        </Text>
      </Bar>
    )
  }

  // A commit can succeed (clearing the changeset) while the follow-up
  // save still fails - see saveAfterSuccessfulCommit.
  if (changes.length === 0 && error) {
    return (
      <Bar tone="danger">
        <Group justify="space-between" wrap="nowrap">
          <Text size="sm" c="red">
            {error}
          </Text>
          <Button variant="default" className="shrink-0" onClick={() => setError(null)}>
            Dismiss
          </Button>
        </Group>
      </Bar>
    )
  }

  // Stays across reloads until saved or marked as saved - see
  // store/unsavedCommit.ts for what this can and can't know.
  if (changes.length === 0 && hasUnsavedCommit) {
    return (
      <Bar tone="warning">
        <Group justify="space-between">
          <ChangeCount expanded={expanded} onToggle={() => setExpanded((v) => !v)} color="yellow">
            {committedEntries.length} change{committedEntries.length === 1 ? '' : 's'} committed but not saved
          </ChangeCount>

          <Group gap="xs">
            <Button variant="default" onClick={() => setAsking('saved')}>
              Mark as saved
            </Button>
            <Button variant="default" onClick={() => setAsking('rollback')} disabled={busy || blocked}>
              Roll back
            </Button>
            <Button onClick={() => void handleStandaloneSave()} disabled={busy || blocked}>
              {busy ? 'Saving…' : 'Save configuration'}
            </Button>
          </Group>
        </Group>

        <Text size="xs" c="dimmed" mt="xs">
          Unsaved changes are lost on reboot. Roll back to discard them and restore the last saved configuration.
        </Text>
        {notStored[UNSAVED] && (
          <Note color="yellow">
            This list is too long for the storage of this browser. If you reload this page, parts of it or all of it are
            missing.
          </Note>
        )}
        {blocked && <Note color="yellow">{confirm.blockedReason}</Note>}
        {confirm.unanswered && <Note color="yellow">{confirm.unanswered}</Note>}
        {droppedSecretsNotice}

        {expanded && <ChangeList entries={committedEntries} />}

        {asking === 'saved' && (
          <Modal
            title="Mark as saved?"
            onClose={() => setAsking(null)}
            footer={
              <>
                <Button variant="default" data-autofocus onClick={() => setAsking(null)}>
                  Cancel
                </Button>
                <Button
                  onClick={() => {
                    setAsking(null)
                    markSaved()
                  }}
                >
                  Mark as saved
                </Button>
              </>
            }
          >
            This only hides the reminder and saves nothing. Use it if you have already saved the configuration
            elsewhere, for example on the command line.
          </Modal>
        )}

        {asking === 'rollback' && (
          <Modal
            title="Roll back to the saved configuration?"
            onClose={() => setAsking(null)}
            footer={
              <>
                <Button variant="default" data-autofocus onClick={() => setAsking(null)}>
                  Cancel
                </Button>
                <Button
                  color="red"
                  disabled={busy || blocked}
                  onClick={() => {
                    setAsking(null)
                    void runRollback()
                  }}
                >
                  Roll back
                </Button>
              </>
            }
          >
            Everything that was committed but not saved is discarded. You then have {rollbackSeconds} seconds to confirm
            the result. {rollbackNotice?.text}
          </Modal>
        )}
      </Bar>
    )
  }

  if (changes.length === 0) return <Bar tone="warning">{droppedSecretsNotice}</Bar>

  return (
    <Bar>
      <CommitProblems
        problems={impossible.map(
          ({ entry, missing }) =>
            `${describeEntry(entry).text}: this router has no ${missing.map((option) => `“${option}”`).join(', ')}.`,
        )}
      >
        <Text size="xs" mt="xs">
          Discarding {impossible.length === 1 ? 'it' : 'them'} also removes everything that was queued together with{' '}
          {impossible.length === 1 ? 'it' : 'them'}. The other changes stay.
        </Text>
        <Button
          variant="default"
          size="compact-xs"
          mt="xs"
          disabled={busy}
          onClick={() => removeMany(impossible.flatMap(({ entry }) => entry.map((c) => c.id)))}
        >
          Discard {impossible.length === 1 ? 'this change' : `these ${impossible.length} changes`}
        </Button>
      </CommitProblems>
      <Group justify="space-between" gap="xs">
        <ChangeCount expanded={expanded} onToggle={() => setExpanded((v) => !v)}>
          {entries.length} change{entries.length === 1 ? '' : 's'} queued
        </ChangeCount>

        <div className="sm:ml-auto">
          <SafeApplyField
            enabled={safeApply}
            onEnabledChange={safeApplyInput.setEnabled}
            seconds={confirmSeconds}
            onSecondsChange={safeApplyInput.setSeconds}
            valid={confirmSecondsValid}
          />
        </div>
        <Group gap="xs" wrap="nowrap">
          <Button variant="default" onClick={() => setAsking('discard')} disabled={busy}>
            Discard all
          </Button>
          <Button
            variant="default"
            onClick={() => void runCommit(false)}
            disabled={busy || blocked || !confirmSecondsValid || hasInvalidQuoteValue}
          >
            Commit
          </Button>
          <Button
            onClick={() => void runCommit(true)}
            disabled={busy || blocked || !confirmSecondsValid || hasInvalidQuoteValue}
          >
            Commit &amp; Save
          </Button>
        </Group>
      </Group>

      {safeApply && (
        <Text size="xs" c="dimmed" mt="xs">
          {undoNotice?.short}
        </Text>
      )}
      {blocked && <Note color="yellow">{confirm.blockedReason}</Note>}
      {!confirmSecondsValid && <Note color="red">{SAFE_APPLY_RANGE_MESSAGE}</Note>}
      {hasInvalidQuoteValue && (
        <Note color="red">
          {invalidQuoteChanges.length} queued change{invalidQuoteChanges.length === 1 ? ' contains' : 's contain'} a
          single quote (') character, which VyOS configuration values can't contain. Edit or discard{' '}
          {invalidQuoteChanges.length === 1 ? 'it' : 'them'} before committing.
        </Note>
      )}
      {confirm.unanswered && <Note color="yellow">{confirm.unanswered}</Note>}
      {error && <Note color="red">{error}</Note>}
      {notStored[QUEUE] && (
        <Note color="yellow">
          The queue is too long for the storage of this browser. It is lost if you reload or close this page.
        </Note>
      )}
      {droppedSecretsNotice}

      {expanded && <ChangeList entries={entries} onRemove={remove} />}

      {asking === 'discard' && (
        <Modal
          title="Discard all queued changes?"
          onClose={() => setAsking(null)}
          footer={
            <>
              <Button variant="default" data-autofocus onClick={() => setAsking(null)}>
                Cancel
              </Button>
              <Button
                color="red"
                onClick={() => {
                  flushSync(() => {
                    setAsking(null)
                    clear()
                  })
                  keepFocusVisible()
                }}
              >
                Discard all
              </Button>
            </>
          }
        >
          {entries.length === 1 ? 'The queued change' : `All ${entries.length} queued changes`} will be lost. The
          router's configuration stays as it is.
        </Modal>
      )}
    </Bar>
  )
}
