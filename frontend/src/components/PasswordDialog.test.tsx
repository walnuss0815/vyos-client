import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { StrictMode } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { setUnauthorizedHandler } from '../lib/api'
import { revealValue } from '../lib/vyosApi'
import { useSessionStore } from '../store/session'
import { server } from '../test/mocks/server'
import { enterPassword, renderWithProviders } from '../test/testUtils'
import PasswordDialog from './PasswordDialog'

const onDone = vi.fn()
const onClose = vi.fn()

function renderDialog() {
  return renderWithProviders(
    <PasswordDialog
      title="Reveal Key?"
      confirmLabel="Reveal"
      note="The app logs it."
      request={(password) => revealValue(['key'], password)}
      onDone={onDone}
      onClose={onClose}
    />,
  )
}

const password = () => screen.getByLabelText('Your login password')

beforeEach(() => {
  onDone.mockClear()
  onClose.mockClear()
  sessionStorage.clear()
  useSessionStore.setState({ user: 'alice' })
})

it('asks for the password of the user who is signed in', async () => {
  renderDialog()
  await waitFor(() => expect(password()).toHaveFocus())
  expect(password()).toHaveAttribute('type', 'password')
  expect(password()).toHaveAttribute('autocomplete', 'current-password')
  expect(password()).toHaveAccessibleDescription('You are signed in as alice. The app logs it.')
  expect(screen.getByRole('button', { name: 'Reveal' })).toBeDisabled()
  await userEvent.keyboard('{Enter}')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('hands over the answer and closes, and keeps the password nowhere', async () => {
  server.use(http.post('/api/config/reveal', () => HttpResponse.json({ value: 'x' })))
  const { queryClient } = renderDialog()
  await enterPassword('hunter2')
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
  expect(onDone).toHaveBeenCalledExactlyOnceWith({ value: 'x' })
  expect(password()).toHaveValue('')
  const stored = JSON.stringify([{ ...sessionStorage }, { ...localStorage }, queryClient.getQueryCache().getAll()])
  expect(stored).not.toContain('hunter2')
})

it.each([
  [403, 'Wrong password.', 'Wrong password.'],
  [409, 'Nothing to back up.', 'Nothing to back up.'],
  [429, 'too many failed login attempts, try again later', 'Too many failed attempts. Please wait before trying again.'],
  [
    503,
    'unable to verify credentials right now, try again shortly',
    "Unable to verify credentials right now — the router's API might be unreachable. Please try again shortly.",
  ],
  [503, 'VyOS is still applying a change. Try again in a moment.', 'VyOS is still applying a change. Try again in a moment.'],
])('stays open with the message for a %i, for another try', async (status, error, shown) => {
  const unauthorized = vi.fn()
  setUnauthorizedHandler(unauthorized)
  server.use(http.post('/api/config/reveal', () => HttpResponse.json({ error }, { status })))
  renderDialog()
  await userEvent.type(password(), 'pw')
  await userEvent.click(screen.getByRole('button', { name: 'Reveal' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(shown)
  await waitFor(() => expect(password()).toHaveFocus())
  expect(password()).toHaveValue('')
  expect(unauthorized).not.toHaveBeenCalled()
  expect(onDone).not.toHaveBeenCalled()
  expect(onClose).not.toHaveBeenCalled()
  setUnauthorizedHandler(null)
})

it('says that the app is unreachable', async () => {
  server.use(http.post('/api/config/reveal', () => HttpResponse.error()))
  renderDialog()
  await enterPassword()
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to reach the server.')
})

it('drops an answer that arrives after it was closed', async () => {
  let answer = () => {}
  server.use(
    http.post('/api/config/reveal', async () => {
      await new Promise<void>((resolve) => (answer = resolve))
      return HttpResponse.json({ value: 'x' })
    }),
  )
  renderDialog()
  await enterPassword()
  await userEvent.keyboard('{Escape}')
  expect(onClose).toHaveBeenCalledOnce()
  answer()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Reveal' })).not.toHaveAttribute('data-loading'))
  expect(onDone).not.toHaveBeenCalled()
  expect(onClose).toHaveBeenCalledOnce()
})

it('drops an answer that arrives after the page was left', async () => {
  let answer: (value: object) => void = () => {}
  const request = () => new Promise<object>((resolve) => (answer = resolve))
  const dialog = (
    <PasswordDialog title="Download?" confirmLabel="Download" note="" request={request} onDone={onDone} onClose={onClose} />
  )
  const { unmount } = renderWithProviders(<StrictMode>{dialog}</StrictMode>)
  await enterPassword()
  unmount()
  await act(async () => answer({}))
  expect(onDone).not.toHaveBeenCalled()

  // StrictMode mounts twice: the dialog still has to work.
  renderWithProviders(<StrictMode>{dialog}</StrictMode>)
  await enterPassword()
  await act(async () => answer({}))
  expect(onDone).toHaveBeenCalledOnce()
})
