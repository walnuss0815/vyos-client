import { Alert, Anchor, Button, Group, Paper, Stack, Text } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useCommitConfirm, useSafeApplyInput } from '../../hooks/useSafeApply'
import { useSystemInfo } from '../../hooks/useSystemInfo'
import { useUndoNotice } from '../../hooks/useUndoNotice'
import { backupFileError, backupRelease } from '../../lib/backupFile'
import { invalidateConfigQueries } from '../../lib/invalidateConfigQueries'
import { importConfig } from '../../lib/vyosApi'
import { wholeConfigChange } from '../../lib/wholeConfigChange'
import { useUnsavedCommitStore } from '../../store/unsavedCommit'
import ConfigFileInput, { type ConfigFile } from '../ConfigFileInput'
import ReplaceWarning from '../ReplaceWarning'
import SafeApplySettings from '../SafeApplySettings'

/** Replaces the whole configuration with a backup. The commit bar then asks
 * whether to keep it. */
export default function BackupRestore() {
  const queryClient = useQueryClient()
  const version = useSystemInfo().data?.version
  const [file, setFile] = useState<ConfigFile>()
  const [restores, setRestores] = useState(0)
  const [acknowledged, setAcknowledged] = useState(false)
  const safeApply = useSafeApplyInput(true)
  const undoNotice = useUndoNotice('restore')
  const confirm = useCommitConfirm(true)
  const markCommitted = useUnsavedCommitStore((s) => s.markCommitted)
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
      const result = await importConfig(content, 'load', safeApply.enabled ? safeApply.seconds : undefined)
      setFile(undefined)
      setAcknowledged(false)
      setRestores((n) => n + 1)
      if (result.pendingConfirm) {
        confirm.start(result, safeApply.seconds, { kind: 'restore', changes: [restored], alsoSave: false })
        return
      }
      setDone(true)
      markCommitted([restored])
      invalidateConfigQueries(queryClient)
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
              <Alert color="yellow" title="The backup is from another version of VyOS">
                It is from {release}, and the router runs {version}. VyOS converts the file, but leaves out settings
                that this version doesn't know, without a message. After restoring, look at the changes in the{' '}
                <Anchor component={Link} to="/system/history" inherit>
                  history
                </Anchor>
                .
              </Alert>
            )}
            <ReplaceWarning
              action="restoring"
              label="I understand that this replaces everything and may lock me out."
              acknowledged={acknowledged}
              onAcknowledgedChange={setAcknowledged}
            />
            <SafeApplySettings safeApply={safeApply} notice={undoNotice?.short} />
            <Text size="sm">
              If <code>service https</code> is different in the file, the router can be unreachable for half a minute.
              You can confirm the restore after that. A restore isn't saved by itself.
            </Text>
          </>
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
                VyOS can have applied parts of the file.{' '}
                {safeApply.enabled && (
                  <>
                    Newer versions undo them when the time for Safe apply is over, by default with a reboot. To prevent
                    that, enter <code>confirm</code> in the configuration mode of the router's command line. Older
                    versions keep them.
                  </>
                )}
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
