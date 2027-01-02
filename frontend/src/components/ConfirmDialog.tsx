import { Alert, Button } from '@mantine/core'
import Modal from './Modal'

interface ConfirmDialogProps {
  action: 'Delete' | 'Disable' | 'Enable'
  /** What it is about, such as "VRF mgmt". */
  target: string
  /** What stops working without it. */
  warning: string
  onConfirm: () => void
  onClose: () => void
}

/** Asks before something is queued that can lock out the user or that others
 * need. */
export default function ConfirmDialog({ action, target, warning, onConfirm, onClose }: ConfirmDialogProps) {
  return (
    <Modal
      title={`${action} ${target}?`}
      onClose={onClose}
      footer={
        <>
          <Button variant="default" data-autofocus onClick={onClose}>
            Cancel
          </Button>
          <Button color="red" onClick={onConfirm}>
            {action}
          </Button>
        </>
      }
    >
      <Alert color="red">{warning}</Alert>
    </Modal>
  )
}
