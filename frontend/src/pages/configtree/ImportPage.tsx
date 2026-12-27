import { Alert, Button, Checkbox, Code, Group, Paper, Radio, Stack, Text, TextInput } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import SafeApplyField, { SAFE_APPLY_RANGE_MESSAGE } from '../../components/SafeApplyField'
import { useCommitConfirm, useSafeApplyInput } from '../../hooks/useSafeApply'
import { useUndoNotice } from '../../hooks/useUndoNotice'
import { groupChanges } from '../../lib/describeChanges'
import { invalidateConfigQueries } from '../../lib/invalidateConfigQueries'
import { MASK_PLACEHOLDER } from '../../lib/masking'
import { importConfig, type ImportMode } from '../../lib/vyosApi'
import { usePendingChangesStore, type PendingChange } from '../../store/pendingChanges'
import { useUnsavedCommitStore } from '../../store/unsavedCommit'

/** Applies a configuration file at once. It doesn't use the queue, because
 * VyOS loads the whole file in one step, but it shares Safe apply with the
 * commit bar: VyOS has a single timer for both. */
export default function ImportPage() {
  const queryClient = useQueryClient()
  const [fileName, setFileName] = useState('')
  const [content, setContent] = useState('')
  const [mode, setMode] = useState<ImportMode>('merge')
  const [acknowledged, setAcknowledged] = useState(false)
  const [imports, setImports] = useState(0)
  const safeApply = useSafeApplyInput(true)
  const markCommitted = useUnsavedCommitStore((s) => s.markCommitted)
  const queuedChanges = usePendingChangesStore((s) => groupChanges(s.changes).length)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [done, setDone] = useState(false)
  const confirm = useCommitConfirm()
  const undoNotice = useUndoNotice('import')

  const isMasked = content.includes(MASK_PLACEHOLDER)
  const canImport =
    content.trim() !== '' &&
    !isMasked &&
    safeApply.valid &&
    (mode === 'merge' || acknowledged) &&
    confirm.blockedReason === null

  function chooseFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    setFileName(file?.name ?? '')
    // Nothing of the previous file may be left.
    setContent('')
    setAcknowledged(false)
    setDone(false)
    setError(undefined)
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => setContent(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => setError('Failed to read the file.')
    reader.readAsText(file)
  }

  async function run(action: () => Promise<void>, failure: string) {
    setBusy(true)
    setError(undefined)
    setDone(false)
    try {
      await action()
    } catch (err) {
      setError(err instanceof Error ? err.message : failure)
    } finally {
      setBusy(false)
    }
  }

  async function runImport() {
    // There are no queued ops to record. This entry still marks the
    // configuration as committed but not saved.
    const label = `import (${mode})`
    const imported: PendingChange = {
      id: crypto.randomUUID(),
      op: { op: 'comment', path: [label] },
      label,
      summary: { kind: 'changed', text: `Imported configuration (${mode})` },
    }
    const result = await importConfig(content, mode, safeApply.enabled ? safeApply.seconds : undefined)
    // So that the same file isn't imported again by accident.
    setFileName('')
    setContent('')
    setAcknowledged(false)
    setImports((n) => n + 1)
    if (result.pendingConfirm) {
      confirm.start(result, safeApply.seconds, { kind: 'import', changes: [imported], alsoSave: false })
      return
    }
    setDone(true)
    markCommitted([imported])
    invalidateConfigQueries(queryClient)
  }

  async function keep() {
    await confirm.keep()
    setDone(true)
  }

  const errorAlert = error && (
    <Alert color="red" py="xs">
      {error}
    </Alert>
  )

  if (confirm.active) {
    return (
      <Stack gap="md">
        <Alert color="yellow" title="Keep this imported configuration?">
          {undoNotice?.text} ({confirm.secondsLeft}s&nbsp;left)
          <Group mt="sm">
            <Button color="green" loading={busy} onClick={() => void run(keep, 'Failed to confirm the import.')}>
              Keep changes
            </Button>
          </Group>
        </Alert>
        {errorAlert}
      </Stack>
    )
  }

  return (
    <Paper withBorder p="md">
      <Stack gap="md">
        <TextInput
          key={imports}
          type="file"
          label="Configuration file"
          accept=".txt,.boot,.conf"
          onChange={chooseFile}
          description={fileName && !isMasked ? `${fileName}: ${content.length.toLocaleString()} characters` : undefined}
          inputWrapperOrder={['label', 'input', 'description', 'error']}
          error={
            isMasked &&
            "Passwords and keys are masked in this file, as in every download from this app. Importing it would replace the real ones. Use a copy of /config/config.boot from the router, or enter the real values."
          }
        />

        <Radio.Group
          label="How to import it"
          value={mode}
          onChange={(value) => {
            setMode(value as ImportMode)
            setAcknowledged(false)
          }}
        >
          <Stack gap="xs" mt={4}>
            <Radio
              size="xs"
              value="merge"
              label="Merge"
              description="Adds the file to the current configuration. Nothing is removed."
            />
            <Radio size="xs" value="load" label="Full replace" description="Removes everything that is not in the file." />
          </Stack>
        </Radio.Group>

        {mode === 'load' && (
          <Alert color="red">
            <Stack gap="xs">
              <span>
                This replaces the <strong>entire</strong> running configuration. If the file has no working HTTPS API (
                <Code>service https api</Code>), you lose access to this app. Keep Safe apply on, so that VyOS can undo
                the import then.
              </span>
              {queuedChanges > 0 && (
                <span>
                  {queuedChanges} queued change{queuedChanges === 1 ? ' was' : 's were'} made against the current
                  configuration; review or discard {queuedChanges === 1 ? 'it' : 'them'} after importing.
                </span>
              )}
              <Checkbox
                label="I understand this may lock me out and have reviewed the file."
                checked={acknowledged}
                onChange={(e) => setAcknowledged(e.target.checked)}
              />
            </Stack>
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

        {confirm.blockedReason && (
          <Alert color="yellow" py="xs">
            {confirm.blockedReason}
          </Alert>
        )}
        {done && (
          <Alert color="green" py="xs" role="status">
            Configuration imported successfully.
          </Alert>
        )}
        {errorAlert}

        <Group justify="flex-end">
          <Button
            disabled={!canImport}
            loading={busy}
            onClick={() => void run(runImport, 'Failed to import configuration.')}
          >
            Import configuration
          </Button>
        </Group>
      </Stack>
    </Paper>
  )
}
