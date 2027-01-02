import { Alert, Button, Stack } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import BusyButton from './BusyButton'
import Modal from './Modal'

interface InstantActionProps {
  /** Does it. If it fails, the dialog shows the message of the error. */
  run: () => Promise<unknown>
  /** The question, such as "Delete image nginx:1.27?" */
  title: string
  /** The button that confirms it, such as "Delete". */
  confirmLabel: string
  /** Whether it destroys something. */
  danger?: boolean
  /** Whether it can't be confirmed yet, because `children` ask for something. */
  disabled?: boolean
  /** For `children` with a field: the focus starts on the one with `data-autofocus`. */
  hasField?: boolean
  /** The RowAction or Button that asks for it. */
  trigger: (props: { onClick: () => void; loading: boolean }) => ReactNode
  /** What will happen, and how long it can take. */
  children: ReactNode
}

/** An action that doesn't wait for a commit, such as deleting an image. It
 * asks first, and continues if the dialog is closed in the meantime. */
export default function InstantAction({
  run,
  title,
  confirmLabel,
  danger,
  disabled,
  hasField,
  trigger,
  children,
}: InstantActionProps) {
  const [asking, setAsking] = useState(false)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string>()

  async function confirm() {
    setRunning(true)
    setError(undefined)
    try {
      await run()
      setAsking(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The action failed.')
      setAsking(true)
    } finally {
      setRunning(false)
    }
  }

  function close() {
    setAsking(false)
    setError(undefined)
  }

  return (
    <>
      {trigger({ onClick: () => setAsking(true), loading: running })}
      {asking && (
        <Modal
          title={title}
          onClose={close}
          footer={
            <>
              <Button variant="default" data-autofocus={hasField ? undefined : true} onClick={close}>
                {running ? 'Close' : 'Cancel'}
              </Button>
              <BusyButton
                color={danger ? 'red' : undefined}
                disabled={disabled}
                loading={running}
                onClick={() => void confirm()}
              >
                {confirmLabel}
              </BusyButton>
            </>
          }
        >
          <Stack gap="xs">
            {error && <Alert color="red">{error}</Alert>}
            <div>{children}</div>
          </Stack>
        </Modal>
      )}
    </>
  )
}
