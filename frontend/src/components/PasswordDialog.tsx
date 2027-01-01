import { Alert, Button, Stack, TextInput } from '@mantine/core'
import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../lib/api'
import { passwordCheckMessage } from '../lib/loginErrors'
import { onEnter } from '../lib/onEnter'
import { useSessionStore } from '../store/session'
import Modal from './Modal'

interface PasswordDialogProps<T> {
  title: string
  /** The button that confirms it, such as "Reveal". */
  confirmLabel: string
  /** What the app logs about it. */
  note: string
  /** Asks the backend, which checks the password. If it fails, the dialog shows
   * the message of the error and asks again. */
  request: (password: string) => Promise<T>
  /** Gets the answer, unless the dialog was closed before. */
  onDone: (answer: T) => void
  onClose: () => void
}

/** Asks for the password of the login before something with secrets, each time. */
export default function PasswordDialog<T>({
  title,
  confirmLabel,
  note,
  request,
  onDone,
  onClose,
}: PasswordDialogProps<T>) {
  const user = useSessionStore((s) => s.user)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const field = useRef<HTMLInputElement>(null)
  const closed = useRef(false)
  // Also closed by leaving the page.
  useEffect(() => {
    closed.current = false
    return () => {
      closed.current = true
    }
  }, [])

  async function confirm() {
    if (password === '' || busy) return
    setBusy(true)
    setError(undefined)
    try {
      const answer = await request(password)
      if (closed.current) return
      onDone(answer)
      onClose()
    } catch (err) {
      setError(
        passwordCheckMessage(err) ??
          (err instanceof ApiError ? err.message : 'Unable to reach the server. Check your connection and try again.'),
      )
      field.current?.focus()
    } finally {
      setPassword('')
      setBusy(false)
    }
  }

  function close() {
    closed.current = true
    onClose()
  }

  return (
    <Modal
      title={title}
      onClose={close}
      footer={
        <>
          <Button variant="default" onClick={close}>
            Cancel
          </Button>
          <Button loading={busy} disabled={password === ''} onClick={() => void confirm()}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <Stack gap="sm">
        {/* Without a form: the dialog can be inside of one, and React would
            submit that too. */}
        <TextInput
          ref={field}
          data-autofocus
          type="password"
          name="password"
          autoComplete="current-password"
          label="Your login password"
          description={`You are signed in as ${user}. ${note}`}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => onEnter(() => void confirm())(e)}
        />
        {error && (
          <Alert color="red" py="xs" role="alert">
            {error}
          </Alert>
        )}
      </Stack>
    </Modal>
  )
}
