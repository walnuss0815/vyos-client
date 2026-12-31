import { screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import { useCommitMessagesStore } from '../store/commitMessages'
import { useConfirmWindowStore } from '../store/confirmWindow'
import { usePendingChangesStore } from '../store/pendingChanges'
import { useUnsavedCommitStore } from '../store/unsavedCommit'
import { CHANGE, changeFlows, click, revisionHandlers } from '../test/changeFlows'
import { server } from '../test/mocks/server'
import { renderWithProviders } from '../test/testUtils'
import CommitMessages from './CommitMessages'
import PendingChangesBar from './PendingChangesBar'

const WARNING = 'WARNING: No "system name-server" configured'

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  usePendingChangesStore.setState({ changes: [], droppedSecretPaths: [] })
  useUnsavedCommitStore.setState({ committedChanges: [] })
  useConfirmWindowStore.setState({ window: null })
  useCommitMessagesStore.setState({ messages: [] })
})

/** Answers all changes, and returns the paths of the requests. */
function answer(message?: string, pendingConfirm = false) {
  const requests: string[] = []
  const change = ({ request }: { request: Request }) => {
    requests.push(new URL(request.url).pathname)
    return HttpResponse.json({ pendingConfirm, message })
  }
  server.use(
    ...['commit', 'import', 'rollback', 'revisions/1/restore'].map((path) => http.post(`/api/config/${path}`, change)),
    http.post('/api/config/save', ({ request }) => {
      requests.push(new URL(request.url).pathname)
      return new HttpResponse(null, { status: 204 })
    }),
    ...revisionHandlers,
  )
  return requests
}

it.each(changeFlows)('shows what VyOS says to %s until it is dismissed', async (_, Page, change) => {
  // Also while the change waits for its confirmation.
  answer(WARNING, true)
  renderWithProviders(
    <>
      {Page && <Page />}
      <CommitMessages />
      <PendingChangesBar />
    </>,
  )
  await change()
  expect(await screen.findByText(WARNING)).toBeInTheDocument()
  await click('Dismiss')
  expect(screen.queryByText(WARNING)).not.toBeInTheDocument()
})

it('shows nothing if VyOS says nothing, and keeps earlier messages', async () => {
  answer()
  useCommitMessagesStore.getState().add('earlier')
  usePendingChangesStore.setState({ changes: [CHANGE] })
  renderWithProviders(
    <>
      <CommitMessages />
      <PendingChangesBar />
    </>,
  )
  await click('Commit')
  expect(await screen.findByText(/committed but not saved/)).toBeInTheDocument()
  expect(screen.getByText('earlier')).toBeInTheDocument()
  await click('Dismiss')
  expect(screen.queryByText('Message from VyOS')).not.toBeInTheDocument()
})

it('still saves after "Commit & Save", and stores the message nowhere', async () => {
  const requests = answer(WARNING)
  usePendingChangesStore.setState({ changes: [CHANGE] })
  renderWithProviders(
    <>
      <CommitMessages />
      <PendingChangesBar />
    </>,
  )
  await click('Commit & Save')
  await waitFor(() => expect(requests).toEqual(['/api/config/commit', '/api/config/save']))
  await waitFor(() => expect(useUnsavedCommitStore.getState().committedChanges).toEqual([]))
  expect(screen.getByText(WARNING)).toBeInTheDocument()
  expect(JSON.stringify({ ...sessionStorage, ...localStorage })).not.toContain('WARNING')
})

it('shows several blank lines between warnings as one', () => {
  useCommitMessagesStore.getState().add('WARNING: one\n\n\n\n\nWARNING: two\n \n\t\nWARNING: three\n\nend\n\n')
  renderWithProviders(<CommitMessages />)
  expect(screen.getByText(/WARNING: one/).textContent).toBe('WARNING: one\n\nWARNING: two\n\nWARNING: three\n\nend')
})
