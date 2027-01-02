import { Alert, Button, Group, Paper, Stack } from '@mantine/core'
import { useState } from 'react'
import { useCommitConfirm } from '../../hooks/useSafeApply'
import { downloadTextFile } from '../../lib/downloadFile'
import { getBackup } from '../../lib/vyosApi'
import PasswordDialog from '../PasswordDialog'

/** Downloads the running configuration with all secrets. */
export default function BackupDownload() {
  const { blockedReason } = useCommitConfirm(true)
  const [asking, setAsking] = useState(false)
  const [saved, setSaved] = useState<string>()

  return (
    <Paper withBorder p="md">
      <Stack gap="md">
        <Alert color="red" title="The file contains all passwords and keys in plain text">
          Whoever has it can get into the router and its VPNs. Store it encrypted, and don't send it to anyone.
        </Alert>
        <Alert color="yellow" py="xs">
          Not in the backup: scripts and other files, VPN files in /config/auth, and the data and images of containers.
        </Alert>
        {saved && (
          <Alert color="green" py="xs" role="status">
            Downloaded {saved}.
          </Alert>
        )}
        <Group justify="flex-end">
          <Button
            disabled={blockedReason !== null}
            onClick={() => {
              setSaved(undefined)
              setAsking(true)
            }}
          >
            Download backup
          </Button>
        </Group>
      </Stack>
      {asking && (
        <PasswordDialog
          title="Download a backup?"
          confirmLabel="Download"
          note="The app logs who has downloaded a backup."
          request={getBackup}
          onDone={({ fileName, content }) => {
            downloadTextFile(fileName, content)
            setSaved(fileName)
          }}
          onClose={() => setAsking(false)}
        />
      )}
    </Paper>
  )
}
