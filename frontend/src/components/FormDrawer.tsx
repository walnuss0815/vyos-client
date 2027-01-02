import { Alert, Box, Button, Drawer, Group } from '@mantine/core'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useCheckedSubmit } from '../hooks/useCheckedSubmit'
import { useReturnFocus } from '../hooks/useReturnFocus'
import { useUnqueuedInput } from '../hooks/useUnqueuedInput'
import { requestErrorText } from '../lib/api'
import { firstField } from '../lib/firstField'
import { useConfigVersionStore } from '../store/configVersion'
import { inputIsKept, useUnqueuedInputStore } from '../store/unqueuedInput'
import DiscardDialog from './DiscardDialog'
import { GeneratedSecrets } from './generatedSecrets'

interface FormDrawerProps {
  title: string
  /** Whether closing would lose input. */
  dirty: boolean
  /** While a part of the form is still loading: it can't be submitted without
   * that, and closing would lose it. */
  waiting?: boolean
  /** A warning about what was entered, always in view above the buttons. */
  warning?: ReactNode
  /** Shows the warning in red: what was entered can cost the user access or data. */
  danger?: boolean
  /** For an entry with a number, which can be that of another one after a
   * commit: nothing can be queued anymore if there was one since the form opened. */
  numbered?: boolean
  /** Queues the changes; the drawer closes afterwards. Not called while a
   * field shows an `error`: the first of them gets the focus instead. If it
   * has to ask the backend first, it returns a promise of what queues them: the
   * drawer waits, shows the error if it fails, and queues nothing if it was
   * closed in the meantime. While a dialog asks about closing it, the answer
   * is held. */
  onSubmit: () => void | Promise<() => void>
  /** Has to stop rendering the drawer. */
  onClose: () => void
  /** The fields. `submitted` turns true with the first attempt to submit:
   * from then on, empty required fields should show their error too. */
  children: (submitted: boolean) => ReactNode
}

/** Mantine looks for `data-autofocus` once the drawer is there. */
function markFirstField(fields: HTMLElement | null) {
  if (!fields?.querySelector('[data-autofocus]')) firstField(fields)?.setAttribute('data-autofocus', 'true')
}

/** A form in a drawer on the right, open for as long as it is rendered.
 * The focus starts on the field with `data-autofocus`, or otherwise on the first
 * that can be changed. */
export default function FormDrawer({
  title,
  dirty,
  waiting = false,
  warning,
  danger,
  numbered,
  onSubmit,
  onClose,
  children,
}: FormDrawerProps) {
  const version = useConfigVersionStore((s) => s.version)
  const [openedAt] = useState(version)
  const outdated = numbered && version !== openedAt
  const [generated] = useState(() => new Set<string>())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const closed = useRef(false)
  useEffect(() => {
    closed.current = false
    return () => {
      closed.current = true
    }
  }, [])

  const { submitted, onSubmit: submit } = useCheckedSubmit(() => {
    if (busy || waiting || outdated) return
    const result = onSubmit()
    if (result) void waitFor(result)
    else onClose()
  })

  async function waitFor(result: Promise<() => void>) {
    setBusy(true)
    setError(undefined)
    try {
      const queue = await result
      if (!(await inputIsKept()) || closed.current) return
      queue()
      onClose()
    } catch (err) {
      setError(requestErrorText(err))
    } finally {
      setBusy(false)
    }
  }

  const [asking, setAsking] = useState(false)
  useReturnFocus()
  const losesInput = dirty || busy || waiting
  useUnqueuedInput(losesInput)
  const covered = useUnqueuedInputStore((s) => s.dialogs > 0)

  // The warning must not cover the field that caused it.
  const hasWarning = !!warning
  useEffect(() => {
    if (hasWarning) document.activeElement?.scrollIntoView({ block: 'nearest' })
  }, [hasWarning])

  function close() {
    if (losesInput) setAsking(true)
    else onClose()
  }

  return (
    <>
      <Drawer
        opened
        onClose={close}
        // Escape is for a dialog on top of it.
        closeOnEscape={!covered}
        position="right"
        size={520}
        title={title}
        closeButtonProps={{ 'aria-label': 'Close' }}
        transitionProps={{ duration: 0 }}
        classNames={{
          // A field that gets the focus must not end up below the header or the
          // buttons, which stay in place.
          content:
            `flex flex-col scroll-pt-24 ${warning ? 'scroll-pb-48' : 'scroll-pb-24'} motion-safe:transition-[translate] motion-safe:duration-200 motion-safe:starting:translate-x-full`,
          body: 'flex grow flex-col',
        }}
        styles={{ title: { fontWeight: 600 }, body: { paddingBottom: 0 } }}
      >
        <form noValidate onSubmit={submit} className="flex grow flex-col">
          <div ref={markFirstField} className="grow" inert={busy}>
            <GeneratedSecrets value={generated}>{children(submitted)}</GeneratedSecrets>
          </div>
          <Box
            pos="sticky"
            bottom={0}
            py="sm"
            mt="sm"
            mx="calc(var(--mantine-spacing-md) * -1)"
            px="md"
            bg="var(--mantine-color-body)"
            style={{ borderTop: '1px solid var(--mantine-color-default-border)', zIndex: 1 }}
          >
            {warning && (
              <Alert color={danger ? 'red' : 'yellow'} py="xs" mb="sm">
                {warning}
              </Alert>
            )}
            {error && (
              <Alert color="red" py="xs" mb="sm" role="alert">
                {error}
              </Alert>
            )}
            {outdated && (
              <Alert color="red" py="xs" mb="sm">
                The configuration was changed after you opened this form, and the rules can have other numbers now. Close
                the form and open it again.
              </Alert>
            )}
            <Group justify="flex-end" gap="xs">
              <Button variant="default" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" loading={busy || waiting} disabled={outdated}>
                Queue changes
              </Button>
            </Group>
          </Box>
        </form>
      </Drawer>

      {asking && <DiscardDialog onKeep={() => setAsking(false)} onDiscard={onClose} />}
    </>
  )
}
