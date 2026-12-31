import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { ComponentType } from 'react'
import { beforeEach, expect, it } from 'vitest'
import ImportPage from '../pages/configtree/ImportPage'
import BackupPage from '../pages/system/BackupPage'
import HistoryPage from '../pages/system/HistoryPage'
import PowerPage from '../pages/system/PowerPage'
import { useCommitMessagesStore } from '../store/commitMessages'
import { useConfirmWindowStore } from '../store/confirmWindow'
import { usePendingChangesStore } from '../store/pendingChanges'
import { useUnsavedCommitStore } from '../store/unsavedCommit'
import { server } from '../test/mocks/server'
import { renderWithProviders } from '../test/testUtils'
import CommitMessages from './CommitMessages'
import PendingChangesBar from './PendingChangesBar'

const WARNING = 'WARNING: No "system name-server" configured'
const CHANGE = { id: 'a', op: { op: 'set' as const, path: ['system', 'host-name'], value: 'r1' }, label: '' }

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  usePendingChangesStore.setState({ changes: [], droppedSecretPaths: [] })
  useUnsavedCommitStore.setState({ committedChanges: [] })
  useConfirmWindowStore.setState({ window: null })
  useCommitMessagesStore.setState({ messages: [] })
})

const click = async (name: string) => userEvent.click(await screen.findByRole('button', { name }))
const choose = async (content: string) =>
  userEvent.upload(await screen.findByLabelText('Configuration file'), new File([content], 'r1.boot'))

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
    http.get('/api/config/revisions', () =>
      HttpResponse.json({
        revisions: [
          { number: 0, time: '2026-12-28 13:20:00', user: 'root', via: 'cli' },
          { number: 1, time: '2026-12-28 11:05:00', user: 'root', via: 'cli' },
        ],
      }),
    ),
    http.get('/api/config/revisions/:number/diff', () =>
      HttpResponse.json({ lines: [{ added: true, words: ['system', 'host-name', 'old'] }] }),
    ),
  )
  return requests
}

const flows: [string, ComponentType | null, () => Promise<void>][] = [
  [
    'a commit',
    null,
    async () => {
      usePendingChangesStore.setState({ changes: [CHANGE] })
      await click('Commit')
    },
  ],
  [
    'a rollback from the commit bar',
    null,
    async () => {
      useUnsavedCommitStore.setState({ committedChanges: [CHANGE] })
      await click('Rollback')
    },
  ],
  [
    'a rollback',
    PowerPage,
    async () => {
      await click('Rollback')
      await click('Roll back')
    },
  ],
  [
    'an import',
    ImportPage,
    async () => {
      await choose('system {\n}\n')
      await waitFor(() => expect(screen.getByRole('button', { name: 'Import configuration' })).toBeEnabled())
      await click('Import configuration')
    },
  ],
  [
    'the restore of a revision',
    HistoryPage,
    async () => {
      await click('Restore 2026-12-28 11:05:00')
      await waitFor(() => expect(screen.getByRole('button', { name: 'Restore' })).toBeEnabled())
      await click('Restore')
    },
  ],
  [
    'the restore of a backup',
    BackupPage,
    async () => {
      await choose('system {\n}\n\n// vyos-config-version: "system@30"\n// Release version: 1.5-rolling\n')
      await userEvent.click(await screen.findByRole('checkbox', { name: /I understand/ }))
      await click('Restore backup')
    },
  ],
]

it.each(flows)('shows what VyOS says to %s until it is dismissed', async (_, Page, change) => {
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
