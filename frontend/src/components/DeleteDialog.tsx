import { Alert, Button } from '@mantine/core'
import Modal from './Modal'

interface DeleteDialogProps {
  /** What is deleted, such as "VRF mgmt". */
  target: string
  /** What stops working without it. */
  warning: string
  onDelete: () => void
  onClose: () => void
}

/** Asks before something is queued for deletion. */
export default function DeleteDialog({ target, warning, onDelete, onClose }: DeleteDialogProps) {
  return (
    <Modal
      title={`Delete ${target}?`}
      onClose={onClose}
      footer={
        <>
          <Button variant="default" data-autofocus onClick={onClose}>
            Cancel
          </Button>
          <Button color="red" onClick={onDelete}>
            Delete
          </Button>
        </>
      }
    >
      <Alert color="red">{warning}</Alert>
    </Modal>
  )
}
