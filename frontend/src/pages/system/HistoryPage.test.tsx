import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import PendingChangesBar from '../../components/PendingChangesBar'
import { useConfirmWindowStore } from '../../store/confirmWindow'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { useUnsavedCommitStore } from '../../store/unsavedCommit'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import HistoryPage from './HistoryPage'

const NOW = '2026-12-28 13:20:00'
const CLI = '2026-12-28 11:05:00'
const BOOT = '2026-12-26 22:15:00'
const REVISIONS = [
  { number: 0, time: NOW, user: 'root', via: 'vyos-http-api' },
  { number: 1, time: CLI, user: 'vyos', via: 'cli' },
  { number: 2, time: BOOT, user: 'root', via: 'init' },
]
const LINES = [
  { added: false, words: ['system', 'host-name', 'new name'] },
  { added: true, words: ['system', 'host-name', 'old'] },
  { added: true, words: ['vpn', 'ipsec', 'secret', '••••••••'] },
]

const list = (revisions: unknown[]) =>
  server.use(http.get('/api/config/revisions', () => HttpResponse.json({ revisions })))

/** Answers with these lines and returns the queries. */
function differences(lines: unknown[]) {
  const requests: string[] = []
  server.use(
    http.get('/api/config/revisions/:number/diff', ({ request, params }) => {
      const { searchParams } = new URL(request.url)
      requests.push([params.number, ...['time', 'newest', 'restore'].map((key) => searchParams.get(key))].join('|'))
      return HttpResponse.json({ lines })
    }),
  )
  return requests
}

const click = async (name: string | RegExp) => userEvent.click(await screen.findByRole('button', { name }))

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  usePendingChangesStore.setState({ changes: [] })
  useUnsavedCommitStore.setState({ committedChanges: [] })
  useConfirmWindowStore.setState({ window: null })
  list(REVISIONS)
  differences(LINES)
})

it('lists the commits, with the actions that make sense', async () => {
  renderWithProviders(<HistoryPage />)
  const rows = (await screen.findAllByRole('row')).slice(1)
  expect(rows.map((row) => row.textContent)).toEqual([
    `${NOW}CurrentrootAPIShow changes`,
    `${CLI}vyoscommand lineShow changesRestore`,
    `${BOOT}rootat startupRestore`,
  ])
  expect(screen.getByLabelText(/listed as root and API/)).toBeInTheDocument()
})

it('shows what a commit changed', async () => {
  const requests = differences(LINES)
  renderWithProviders(<HistoryPage />)
  await click(`Show changes of ${CLI}`)
  const dialog = await screen.findByRole('dialog', { name: `Changes of ${CLI}` })
  expect(await within(dialog).findByRole('region', { name: 'Differences' })).toHaveTextContent(
    "- system host-name 'new name'+ system host-name old+ vpn ipsec secret (hidden)",
  )
  expect(within(dialog).getByText(/passwords and keys are hidden/i)).toBeInTheDocument()
  expect(requests).toEqual([`1|${CLI}|${NOW}|`])
})

it('says that a commit changed no settings', async () => {
  differences([])
  renderWithProviders(<HistoryPage />)
  await click(`Show changes of ${CLI}`)
  expect(await screen.findByText(/changed no settings/)).toBeInTheDocument()
})

it('keeps long differences usable', async () => {
  differences(Array.from({ length: 1200 }, (_, i) => ({ added: true, words: ['line', `n${i}`] })))
  renderWithProviders(<HistoryPage />)
  await click(`Show changes of ${CLI}`)
  expect(await screen.findByText('+ line n499')).toBeInTheDocument()
  expect(screen.queryByText('+ line n500')).not.toBeInTheDocument()
  expect(screen.getByText(/first 500 of 1,200 lines/)).toBeInTheDocument()
  await click('Show all')
  expect(screen.getByText('+ line n1199')).toBeInTheDocument()
})

it('restores with Safe apply and leaves the confirmation to the commit bar', async () => {
  const requests = differences(LINES)
  let body: unknown
  server.use(
    http.post('/api/config/revisions/1/restore', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({ pendingConfirm: true, confirmSeconds: 120 })
    }),
    http.post('/api/config/commit/confirm', () => new HttpResponse(null, { status: 204 })),
  )
  renderWithProviders(
    <>
      <HistoryPage />
      <PendingChangesBar />
    </>,
  )
  await click(`Restore ${CLI}`)
  const dialog = await screen.findByRole('dialog', { name: `Restore the configuration of ${CLI}?` })
  expect(await within(dialog).findByText(/system host-name old/)).toBeInTheDocument()
  expect(within(dialog).getByRole('checkbox', { name: 'Safe apply' })).toBeChecked()
  expect(within(dialog).getByText(/isn't saved by itself/)).toBeInTheDocument()
  expect(within(dialog).queryByText(/lose access|queued change/)).not.toBeInTheDocument()
  expect(requests).toEqual([`1|${CLI}|${NOW}|true`])

  await click('Restore')
  expect(await screen.findByText('Keep the restored configuration?')).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(body).toEqual({ time: CLI, newest: NOW, confirmSeconds: 90 })
  // VyOS has a single timer.
  expect(screen.getByRole('button', { name: `Restore ${BOOT}` })).toBeDisabled()

  await click('Keep changes')
  expect(await screen.findByText(/1 change committed but not saved/)).toBeInTheDocument()
  await waitFor(() => expect(screen.getByRole('button', { name: `Restore ${BOOT}` })).toBeEnabled())
  expect(useUnsavedCommitStore.getState().committedChanges[0].summary?.text).toBe(
    `Restored the configuration of ${CLI}`,
  )
})

it('restores without Safe apply', async () => {
  let body: unknown
  server.use(
    http.post('/api/config/revisions/2/restore', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({ pendingConfirm: false })
    }),
  )
  renderWithProviders(<HistoryPage />)
  await click(`Restore ${BOOT}`)
  await userEvent.click(await screen.findByRole('checkbox', { name: 'Safe apply' }))
  list([{ number: 0, time: '2026-12-28 14:00:00', user: 'root', via: 'vyos-http-api' }, ...REVISIONS.slice(1)])
  await click('Restore')
  expect(await screen.findByText('2026-12-28 14:00:00')).toBeInTheDocument()
  expect(body).toEqual({ time: BOOT, newest: NOW })
  expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(1)
})

it('does not send an invalid Safe apply time', async () => {
  renderWithProviders(<HistoryPage />)
  await click(`Restore ${CLI}`)
  await fill(await screen.findByLabelText('Seconds to confirm'), '5')
  expect(screen.getByRole('button', { name: 'Restore' })).toBeDisabled()
})

it('warns about service https and queued changes', async () => {
  differences([{ added: false, words: ['service', 'https', 'listen-address', '192.0.2.1'] }])
  usePendingChangesStore.setState({
    changes: [{ id: 'a', op: { op: 'set', path: ['system', 'host-name'], value: 'x' }, label: '' }],
  })
  renderWithProviders(<HistoryPage />)
  await click(`Restore ${CLI}`)
  expect(await screen.findByText('You can lose access to this app')).toBeInTheDocument()
  expect(screen.getByText(/1 queued change was made against the current/)).toBeInTheDocument()
})

it("can't restore what is the same or can't be compared", async () => {
  differences([])
  renderWithProviders(<HistoryPage />)
  await click(`Restore ${CLI}`)
  expect(await screen.findByText(/nothing to restore/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Restore' })).toBeDisabled()
  await click('Cancel')

  server.use(
    http.get('/api/config/revisions/2/diff', () => HttpResponse.json({ error: "can't be compared" }, { status: 502 })),
  )
  await click(`Restore ${BOOT}`)
  expect(await screen.findByText("can't be compared")).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Restore' })).toBeDisabled()
})

it('shows an error and loads the list again if the numbers have shifted', async () => {
  server.use(
    http.post('/api/config/revisions/1/restore', () =>
      HttpResponse.json({ error: 'The configuration was changed in the meantime.' }, { status: 409 }),
    ),
  )
  renderWithProviders(<HistoryPage />)
  await click(`Restore ${CLI}`)
  await screen.findByText(/system host-name old/)
  list([{ number: 0, time: '2026-12-28 14:00:00', user: 'vyos', via: 'cli' }])
  await click('Restore')
  expect(await screen.findByText('The configuration was changed in the meantime.')).toBeInTheDocument()
  expect(await screen.findByText('2026-12-28 14:00:00')).toBeInTheDocument()
  expect(useConfirmWindowStore.getState().window).toBeNull()
})

it('says what to do if VyOS keeps no history, and shows other errors', async () => {
  server.use(http.get('/api/config/revisions', () => HttpResponse.json({ error: 'not configured' }, { status: 404 })))
  const { unmount } = renderWithProviders(<HistoryPage />)
  expect(await screen.findByText(/VyOS keeps no history/)).toBeInTheDocument()
  unmount()

  server.use(http.get('/api/config/revisions', () => HttpResponse.json({ error: 'x' }, { status: 502 })))
  renderWithProviders(<HistoryPage />)
  expect(await screen.findByText('Failed to load the history.')).toBeInTheDocument()
})
