import { Button, Drawer, Group } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import { useCheckedSubmit } from '../hooks/useCheckedSubmit'
import { useReturnFocus } from '../hooks/useReturnFocus'
import { useUnloadQuestion } from '../hooks/useUnloadQuestion'
import Modal from './Modal'

interface FormDrawerProps {
  title: string
  /** Whether closing would lose input. */
  dirty: boolean
  /** Queues the changes; the drawer closes afterwards. Not called while a
   * field shows an `error`: the first of them gets the focus instead. */
  onSubmit: () => void
  /** Has to stop rendering the drawer. */
  onClose: () => void
  /** The fields. `submitted` turns true with the first attempt to submit:
   * from then on, empty required fields should show their error too. */
  children: (submitted: boolean) => ReactNode
}

/** A form in a drawer on the right, open for as long as it is rendered.
 * The focus starts on the field with `data-autofocus`. */
export default function FormDrawer({ title, dirty, onSubmit, onClose, children }: FormDrawerProps) {
  const { submitted, onSubmit: submit } = useCheckedSubmit(() => {
    onSubmit()
    onClose()
  })
  const [asking, setAsking] = useState(false)
  useReturnFocus()
  useUnloadQuestion(dirty)

  function close() {
    if (dirty) setAsking(true)
    else onClose()
  }

  return (
    <>
      <Drawer
        opened
        onClose={close}
        closeOnEscape={!asking}
        position="right"
        size={520}
        title={title}
        closeButtonProps={{ 'aria-label': 'Close' }}
        transitionProps={{ duration: 0 }}
        classNames={{
          // A field that gets the focus must not end up below the header or the
          // buttons, which stay in place.
          content:
            'flex flex-col scroll-py-24 motion-safe:transition-[translate] motion-safe:duration-200 motion-safe:starting:translate-x-full',
          body: 'flex grow flex-col',
        }}
        styles={{ title: { fontWeight: 600 }, body: { paddingBottom: 0 } }}
      >
        <form noValidate onSubmit={submit} className="flex grow flex-col">
          <div className="grow">{children(submitted)}</div>
          <Group
            pos="sticky"
            bottom={0}
            justify="flex-end"
            gap="xs"
            py="sm"
            mt="sm"
            mx="calc(var(--mantine-spacing-md) * -1)"
            px="md"
            bg="var(--mantine-color-body)"
            style={{ borderTop: '1px solid var(--mantine-color-default-border)', zIndex: 1 }}
          >
            <Button variant="default" onClick={close}>
              Cancel
            </Button>
            <Button type="submit">Queue changes</Button>
          </Group>
        </form>
      </Drawer>

      {asking && (
        <Modal
          title="Discard your input?"
          onClose={() => setAsking(false)}
          footer={
            <>
              <Button variant="default" data-autofocus onClick={() => setAsking(false)}>
                Keep editing
              </Button>
              <Button color="red" onClick={onClose}>
                Discard
              </Button>
            </>
          }
        >
          What you entered has not been queued yet.
        </Modal>
      )}
    </>
  )
}
