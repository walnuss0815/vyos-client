import { Group, Modal as MantineModal } from '@mantine/core'
import type { ReactNode } from 'react'
import { useReturnFocus } from '../hooks/useReturnFocus'

interface ModalProps {
  title: string
  onClose: () => void
  children: ReactNode
  /** Action buttons, the main one last. */
  footer?: ReactNode
  /** The width, if it isn't the usual one. */
  size?: number
}

/** A dialog, open for as long as it is rendered. The focus starts on the
 * element with `data-autofocus`, otherwise on the close button. */
export default function Modal({ title, onClose, children, footer, size = 512 }: ModalProps) {
  useReturnFocus()

  return (
    <MantineModal
      opened
      onClose={onClose}
      title={title}
      centered
      size={size}
      transitionProps={{ duration: 0 }}
      closeButtonProps={{ 'aria-label': 'Close' }}
      styles={{ title: { fontWeight: 600 }, body: { fontSize: 'var(--mantine-font-size-sm)' } }}
    >
      {children}
      {footer && (
        <Group justify="flex-end" gap="xs" mt="md">
          {footer}
        </Group>
      )}
    </MantineModal>
  )
}
