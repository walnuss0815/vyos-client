import { Alert, Checkbox, Code, Stack } from '@mantine/core'
import { useQueuedChangeCount } from '../hooks/useQueuedChangeCount'
import QueuedChangesNote from './QueuedChangesNote'

interface ReplaceWarningProps {
  /** What does it, such as "importing". */
  action: string
  /** What the user has to agree to. */
  label: string
  acknowledged: boolean
  onAcknowledgedChange: (acknowledged: boolean) => void
}

/** The warning before a file replaces the whole configuration. */
export default function ReplaceWarning({ action, label, acknowledged, onAcknowledgedChange }: ReplaceWarningProps) {
  const queuedChanges = useQueuedChangeCount()
  return (
    <Alert color="red">
      <Stack gap="xs">
        <span>
          This replaces the <strong>entire</strong> running configuration, also the users and their passwords. If the
          file has no working HTTPS API (<Code>service https api</Code>) with the key that this app uses, you lose
          access to this app. Keep Safe apply on, so that VyOS can undo it then.
        </span>
        {queuedChanges > 0 && <QueuedChangesNote count={queuedChanges} after={action} />}
        <Checkbox label={label} checked={acknowledged} onChange={(e) => onAcknowledgedChange(e.target.checked)} />
      </Stack>
    </Alert>
  )
}
