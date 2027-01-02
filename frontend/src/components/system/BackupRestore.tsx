import { Alert, Anchor, Button, Group, Paper, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useCommitConfirm, useSafeApplyInput } from '../../hooks/useSafeApply'
import { useSystemInfo } from '../../hooks/useSystemInfo'
import { useUndoNotice } from '../../hooks/useUndoNotice'
import { backupFileError, backupHttpsApi, backupRelease } from '../../lib/backupFile'
import { importConfig } from '../../lib/vyosApi'
import { wholeConfigChange } from '../../lib/wholeConfigChange'
import ConfigFileInput, { type ConfigFile } from '../ConfigFileInput'
import ReplaceWarning from '../ReplaceWarning'
import SafeApplySettings from '../SafeApplySettings'

/** Replaces the whole configuration with a backup. The commit bar then asks
 * whether to keep it. */
export default function BackupRestore() {
  const version = useSystemInfo().data?.version
  const [file, setFile] = useState<ConfigFile>()
  const [restores, setRestores] = useState(0)
  const [acknowledged, setAcknowledged] = useState(false)
  const safeApply = useSafeApplyInput(true)
  const undoNotice = useUndoNotice('restore')
  const confirm = useCommitConfirm(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ message: string; partlyApplied: boolean }>()
  const [done, setDone] = useState(false)

  const fileError = file && backupFileError(file.content)
  const release = file && backupRelease(file.content)

  async function restore({ name, content }: ConfigFile) {
    setBusy(true)
    setError(undefined)
    try {
      const restored = wholeConfigChange('restore', `Restored the backup ${name}`)
      const outcome = await confirm.apply(
        importConfig(content, 'load', safeApply.enabled ? safeApply.seconds : undefined),
        safeApply.enabled ? safeApply.seconds : undefined,
        { kind: 'restore', changes: [restored], alsoSave: false },
      )
      if (outcome === 'failed') return
      setFile(undefined)
      setAcknowledged(false)
      setRestores((n) => n + 1)
      setDone(outcome === 'applied')
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to restore the backup.'
      setError({ message, partlyApplied: /Commit failed|rejected this configuration/.test(message) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Paper withBorder p="md">
      <Stack gap="md">
        <ConfigFileInput
          key={restores}
          file={file}
          onChange={(chosen) => {
            setFile(chosen)
            setAcknowledged(false)
            setDone(false)
            setError(undefined)
          }}
          error={fileError}
        />
        {file && !fileError && (
          <>
            {version && release !== version && (
              <Alert color="red" py="xs">
                It is from {release}, and the router runs {version}. VyOS leaves out settings that this version doesn't
                know, without a message: look at the changes in the{' '}
                <Anchor component={Link} to="/system/history" inherit>
                  history
                </Anchor>{' '}
                afterwards.
              </Alert>
            )}
            <ReplaceWarning
              action="restoring"
              label="I understand that this replaces everything and may lock me out."
              acknowledged={acknowledged}
              onAcknowledgedChange={setAcknowledged}
            />
            <SafeApplySettings safeApply={safeApply} notice={undoNotice?.short} />
            <Alert color="red" py="xs" title="You can lose access to this app">
              {backupHttpsApi(file.content) === 'api' ? (
                <>
                  The file has <code>service https api</code>, which this app needs to reach the router. If its settings
                  are different, the router can be unreachable for half a minute, and with another API key than this
                  app uses, it stays cut off too. Keep Safe apply on, and confirm the restore after that.
                </>
              ) : (
                <>
                  The file has no <code>service https api</code>, which this app needs to reach the router. Restoring it
                  cuts this app off: add it to the file first.
                </>
              )}
            </Alert>
          </>
        )}
        {confirm.unanswered && (
          <Alert color="yellow" py="xs">
            {confirm.unanswered}
          </Alert>
        )}
        {done && (
          <Alert color="green" py="xs" role="status">
            Backup restored.
          </Alert>
        )}
        {error && (
          <Alert color="red" py="xs" role="alert">
            <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {error.message}
            </Text>
            {error.partlyApplied && (
              <Text size="sm" mt="xs">
                VyOS can have applied parts of the file, and keeps them.
              </Text>
            )}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button
            color="red"
            loading={busy}
            disabled={!file || !!fileError || !acknowledged || !safeApply.valid || confirm.blockedReason !== null}
            onClick={() => file && void restore(file)}
          >
            Restore backup
          </Button>
        </Group>
      </Stack>
    </Paper>
  )
}
