import { Alert, Stack } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { useCommitConfirm } from '../../hooks/useSafeApply'
import { requestErrorText } from '../../lib/api'
import { save } from '../../lib/vyosApi'
import { useUnsavedCommitStore } from '../../store/unsavedCommit'
import BusyButton from '../BusyButton'

interface UnsavedChangesProps {
  color: 'red' | 'yellow'
  /** What that means here. */
  children: ReactNode
}

/** Says that the running configuration has more than the saved one, and saves it. */
export default function UnsavedChanges({ color, children }: UnsavedChangesProps) {
  const queryClient = useQueryClient()
  const markSaved = useUnsavedCommitStore((s) => s.markSaved)
  const { blockedReason } = useCommitConfirm(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  async function saveConfig() {
    setBusy(true)
    setError(undefined)
    try {
      await save()
      markSaved()
      await queryClient.invalidateQueries({ queryKey: ['system-images', 'changes'] })
    } catch (err) {
      setError(requestErrorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Alert color={color} py="xs">
      <Stack gap="xs" align="flex-start">
        <span>The running configuration has changes that aren't saved. {children}</span>
        {error && <span role="alert">{error}</span>}
        <BusyButton variant="default" loading={busy} disabled={blockedReason !== null} onClick={() => void saveConfig()}>
          Save configuration
        </BusyButton>
      </Stack>
    </Alert>
  )
}
