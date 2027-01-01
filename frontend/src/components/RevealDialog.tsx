import { revealValue } from '../lib/vyosApi'
import PasswordDialog from './PasswordDialog'

interface RevealDialogProps {
  /** The full config path of the value. */
  path: string[]
  onRevealed: (value: string) => void
  onClose: () => void
}

/** Asks for the password to show a secret that is on the router. */
export default function RevealDialog({ path, onRevealed, onClose }: RevealDialogProps) {
  return (
    <PasswordDialog
      title={`Reveal ${path.join(' ')}?`}
      confirmLabel="Reveal"
      note="The app logs who has revealed it."
      request={(password) => revealValue(path, password)}
      onDone={({ value }) => onRevealed(value)}
      onClose={onClose}
    />
  )
}
