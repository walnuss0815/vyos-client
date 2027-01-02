import { Alert, Anchor, Button, Group, Paper, Radio, Stack } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import ConfigFileInput, { type ConfigFile } from '../../components/ConfigFileInput'
import InstantAction from '../../components/InstantAction'
import ReplaceWarning from '../../components/ReplaceWarning'
import SafeApplySettings from '../../components/SafeApplySettings'
import { useCommitConfirm, useSafeApplyInput } from '../../hooks/useSafeApply'
import { useUndoNotice } from '../../hooks/useUndoNotice'
import { MASK_PLACEHOLDER } from '../../lib/masking'
import { importConfig, type ImportMode } from '../../lib/vyosApi'
import { wholeConfigChange } from '../../lib/wholeConfigChange'

/** Applies a configuration file at once. It doesn't use the queue, because
 * VyOS loads the whole file in one step, but it shares Safe apply with the
 * commit bar: VyOS has a single timer for both. */
export default function ImportPage() {
  const [file, setFile] = useState<ConfigFile>()
  const content = file?.content ?? ''
  const [mode, setMode] = useState<ImportMode>('merge')
  const [acknowledged, setAcknowledged] = useState(false)
  const [imports, setImports] = useState(0)
  const safeApply = useSafeApplyInput(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [done, setDone] = useState(false)
  const confirm = useCommitConfirm()
  const undoNotice = useUndoNotice('import')

  const isMasked = content.includes(MASK_PLACEHOLDER)
  const canImport =
    content.trim() !== '' &&
    !isMasked &&
    !busy &&
    safeApply.valid &&
    (mode === 'merge' || acknowledged) &&
    confirm.blockedReason === null

  function chooseFile(chosen?: ConfigFile) {
    setFile(chosen)
    setAcknowledged(false)
    setDone(false)
    setError(undefined)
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
    const imported = wholeConfigChange(`import (${mode})`, `Imported configuration (${mode})`)
    const outcome = await confirm.apply(
      importConfig(content, mode, safeApply.enabled ? safeApply.seconds : undefined),
      safeApply.enabled ? safeApply.seconds : undefined,
      { kind: 'import', changes: [imported], alsoSave: false },
    )
    if (outcome === 'failed') return
    // So that the same file isn't imported again by accident.
    setFile(undefined)
    setAcknowledged(false)
    setImports((n) => n + 1)
    setDone(outcome === 'applied')
  }

  async function keep() {
    setDone((await confirm.keep()) !== 'lost')
  }

  const unansweredAlert = confirm.unanswered && (
    <Alert color="yellow" py="xs">
      {confirm.unanswered}
    </Alert>
  )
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
        {unansweredAlert}
        {errorAlert}
      </Stack>
    )
  }

  return (
    <Paper withBorder p="md">
      <Stack gap="md">
        <ConfigFileInput
          key={imports}
          file={file}
          onChange={chooseFile}
          disabled={busy}
          error={
            isMasked && (
              <>
                Passwords and keys are masked in this file, as in every download from the Config Tree. Importing it
                would replace the real ones. Use a{' '}
                <Anchor component={Link} to="/system/backup" inherit>
                  backup
                </Anchor>{' '}
                or enter the real values.
              </>
            )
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
              disabled={busy}
              value="merge"
              label="Merge"
              description="Adds the file to the current configuration. Nothing is removed."
            />
            <Radio size="xs" disabled={busy} value="load" label="Full replace" description="Removes everything that is not in the file." />
          </Stack>
        </Radio.Group>

        {/* The backend adds the version, see runningVersions in config_handlers.go. */}
        {mode === 'merge' && content.trim() !== '' && !isMasked && !content.includes('config-version:') && (
          <Alert color="yellow" py="xs">
            This file has no version line, so it is read as a file for the version of VyOS that runs on this router. If
            it was written for an older one, VyOS doesn't convert it: settings that have changed since then can fail or
            be wrong.
          </Alert>
        )}

        {mode === 'load' && (
          <ReplaceWarning
            action="importing"
            label="I understand this may lock me out and have reviewed the file."
            acknowledged={acknowledged}
            onAcknowledgedChange={setAcknowledged}
          />
        )}

        <SafeApplySettings safeApply={safeApply} notice={undoNotice?.short} />

        {confirm.blockedReason && (
          <Alert color="yellow" py="xs">
            {confirm.blockedReason}
          </Alert>
        )}
        {unansweredAlert}
        {done && (
          <Alert color="green" py="xs" role="status">
            Configuration imported successfully.
          </Alert>
        )}
        {errorAlert}

        <Group justify="flex-end">
          {mode === 'merge' ? (
            <InstantAction
              title="Import the configuration?"
              confirmLabel="Import now"
              run={() => run(runImport, 'Failed to import configuration.')}
              trigger={(props) => (
                <Button disabled={!canImport} {...props}>
                  Import configuration
                </Button>
              )}
            >
              The file is added to the running configuration at once. It can cut off your access: keep Safe apply on.
            </InstantAction>
          ) : (
            <Button
              color="red"
              disabled={!canImport}
              loading={busy}
              onClick={() => void run(runImport, 'Failed to import configuration.')}
            >
              Import configuration
            </Button>
          )}
        </Group>
      </Stack>
    </Paper>
  )
}
