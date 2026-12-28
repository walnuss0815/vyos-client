import { Alert, Button, Paper, Stack, TextInput } from '@mantine/core'
import { useState } from 'react'
import { useCommitConfirm } from '../../hooks/useSafeApply'
import { downloadTextFile } from '../../lib/downloadFile'
import { getBackup } from '../../lib/vyosApi'

/** Downloads the running configuration with all secrets. */
export default function BackupDownload() {
  const { blockedReason } = useCommitConfirm(true)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [saved, setSaved] = useState<string>()

  async function download(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(undefined)
    setSaved(undefined)
    try {
      const { fileName, content } = await getBackup(password)
      downloadTextFile(fileName, content)
      setSaved(fileName)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download the backup.')
    } finally {
      setPassword('')
      setBusy(false)
    }
  }

  return (
    <Paper withBorder p="md" component="form" onSubmit={(e) => void download(e)}>
      <Stack gap="md" align="flex-start">
        <Alert color="red" title="The file contains all passwords and keys in plain text">
          Whoever has it can get into the router and its VPNs. Store it encrypted, and don't send it to anyone.
        </Alert>
        <TextInput
          type="password"
          name="password"
          autoComplete="current-password"
          label="Your login password"
          description="The app logs who has downloaded a backup."
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full max-w-xs"
        />
        {error && (
          <Alert color="red" py="xs" role="alert">
            {error}
          </Alert>
        )}
        {saved && (
          <Alert color="green" py="xs" role="status">
            Downloaded {saved}.
          </Alert>
        )}
        <Button type="submit" loading={busy} disabled={password === '' || blockedReason !== null}>
          Download backup
        </Button>
      </Stack>
    </Paper>
  )
}
