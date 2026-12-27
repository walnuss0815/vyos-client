import { Button } from '@mantine/core'
import Modal from './Modal'

interface DiscardDialogProps {
  onKeep: () => void
  onDiscard: () => void
}

/** Asks before input is lost that isn't queued yet. */
export default function DiscardDialog({ onKeep, onDiscard }: DiscardDialogProps) {
  return (
    <Modal
      title="Discard your input?"
      onClose={onKeep}
      footer={
        <>
          <Button variant="default" data-autofocus onClick={onKeep}>
            Keep editing
          </Button>
          <Button color="red" onClick={onDiscard}>
            Discard
          </Button>
        </>
      }
    >
      What you entered has not been queued yet.
    </Modal>
  )
}
