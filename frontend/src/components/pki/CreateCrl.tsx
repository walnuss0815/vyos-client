import { Alert, Group, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { usePKIExpiry } from '../../hooks/usePKIExpiry'
import { requestErrorText } from '../../lib/api'
import { signingProblem } from '../../lib/pkiGenerateForm'
import { pkiCAPath } from '../../lib/pkiParse'
import { startsWith, type Queued } from '../../lib/queuedRows'
import { createRevocationList, type GeneratedCrl } from '../../lib/vyosApi'
import { usePendingChangesStore } from '../../store/pendingChanges'
import BusyButton from '../BusyButton'
import InfoTooltip from '../InfoTooltip'
import LoadError from '../LoadError'

interface CreateCrlProps {
  ca: Queued<{ name: string }>
  /** Whether it is being created. */
  busy: boolean
  onBusy: (busy: boolean) => void
  onCreated: (list: GeneratedCrl) => void
}

/** Lets a CA create a new revocation list, for the form of that CA. */
export default function CreateCrl({ ca, busy, onBusy, onCreated }: CreateCrlProps) {
  const changes = usePendingChangesStore((s) => s.changes)
  const { cas: expiry, isError } = usePKIExpiry()
  const entry = expiry.get(ca.name)
  const [state, setState] = useState<{ done?: true; error?: string }>({})

  const hasQueuedLists = changes.some(({ op }) => startsWith(op.path, pkiCAPath(ca.name, 'crl')))
  const problem =
    signingProblem(ca, entry, changes) ?? (hasQueuedLists ? 'It has queued changes. Commit them first.' : undefined)

  async function create() {
    setState({})
    onBusy(true)
    try {
      onCreated(await createRevocationList(ca.name))
      setState({ done: true })
    } catch (err) {
      setState({ error: requestErrorText(err) })
    } finally {
      onBusy(false)
    }
  }

  return (
    <Stack gap={4} align="flex-start">
      {isError && <LoadError>Failed to load which CAs can sign.</LoadError>}
      <Group gap={6}>
        <InfoTooltip text="With all certificates of this CA that are marked as revoked. Only committed marks count." />
        <BusyButton
          variant="default"
          size="xs"
          loading={busy}
          disabled={!entry || !!problem}
          // Unlike `disabled`, this keeps the focus on the button.
          data-disabled={state.done}
          aria-disabled={state.done}
          onClick={state.done ? undefined : () => void create()}
        >
          Create revocation list
        </BusyButton>
      </Group>
      {(state.done || problem) && (
        <Text size="xs" c="dimmed" role={state.done ? 'status' : undefined}>
          {state.done ? 'Created. It replaces the older one of this CA.' : `Can't be created here. ${problem}`}
        </Text>
      )}
      {state.error && (
        <Alert color="red" py="xs" role="alert">
          {state.error}
        </Alert>
      )}
    </Stack>
  )
}
