import { Group, Modal as MantineModal } from '@mantine/core'
import { useEffect, type ReactNode } from 'react'
import { useReturnFocus } from '../hooks/useReturnFocus'
import { useUnqueuedInputStore } from '../store/unqueuedInput'

interface ModalProps {
  title: string
  onClose: () => void
  children: ReactNode
  /** Action buttons, the main one last. */
  footer?: ReactNode
  /** The width, if it isn't the usual one. */
  size?: number
  /** Only closes with its buttons, for what can't be shown again. */
  persistent?: boolean
}

/** A dialog, open for as long as it is rendered. The focus starts on the
 * element with `data-autofocus`, otherwise on the close button. */
export default function Modal({ title, onClose, children, footer, size = 512, persistent }: ModalProps) {
  useReturnFocus()
  useEffect(() => {
    useUnqueuedInputStore.setState(({ dialogs }) => ({ dialogs: dialogs + 1 }))
    return () => useUnqueuedInputStore.setState(({ dialogs }) => ({ dialogs: dialogs - 1 }))
  }, [])

  return (
    <MantineModal
      opened
      onClose={onClose}
      title={title}
      centered
      closeOnEscape={!persistent}
      closeOnClickOutside={!persistent}
      size={size}
      transitionProps={{ duration: 0 }}
      closeButtonProps={{ 'aria-label': 'Close' }}
      styles={{ title: { fontWeight: 600, overflowWrap: 'anywhere' }, body: { fontSize: 'var(--mantine-font-size-sm)' } }}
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
