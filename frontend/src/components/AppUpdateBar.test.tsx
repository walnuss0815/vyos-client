import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { reloadPage } from '../lib/reloadPage'
import { useAppUpdateStore } from '../store/appUpdate'
import { queueChanges, usePendingChangesStore } from '../store/pendingChanges'
import { useSessionStore } from '../store/session'
import { useUnsavedCommitStore } from '../store/unsavedCommit'
import { server } from '../test/mocks/server'
import { createTestQueryClient, renderWithProviders } from '../test/testUtils'
import PendingChangesBar from './PendingChangesBar'

vi.mock('../lib/reloadPage', () => ({ reloadPage: vi.fn() }))

const OLD = 'ghcr.io/walnuss0815/vyos-client:2.9.0'
const NEW = 'ghcr.io/walnuss0815/vyos-client:2.9.1'
const SAVED = vi.fn(() => new HttpResponse(null, { status: 204 }))

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
/** How long the answers take differs, so nothing is done at an exact time. */
const eventually = (done: () => void) => waitFor(done, { timeout: 4_000 })

async function nextCheck(done: () => void) {
  await wait(2_000)
  await eventually(done)
}
const waiting = () => screen.queryByText('Waiting for the new version of this app')

/** What the app answers when asked for the containers. */
function answer(image: string | 'down' | 'no VyOS') {
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      if (image === 'down') return HttpResponse.error()
      if (image === 'no VyOS') return HttpResponse.json({ error: 'timeout' }, { status: 502 })
      const container = { name: { 'vyos-client': { image } } }
      return HttpResponse.json({ data: new URL(request.url).searchParams.has('path') ? container : { container } })
    }),
  )
}

/** Commits, and loses the answer. */
async function commit(button: 'Commit' | 'Commit & Save') {
  queueChanges([{ op: 'set', path: ['container', 'name', 'vyos-client', 'image'], value: NEW }], {
    kind: 'changed',
    text: 'upgrade',
  })
  const view = renderWithProviders(<PendingChangesBar />)
  await userEvent.setup({ advanceTimers: vi.advanceTimersByTimeAsync }).click(screen.getByRole('button', { name: button }))
  return view
}

beforeEach(() => {
  sessionStorage.clear()
  vi.useFakeTimers({ shouldAdvanceTime: true })
  // The simulated clock starts now, but the page was opened before the update.
  vi.advanceTimersByTime(1_000)
  vi.mocked(reloadPage).mockClear()
  SAVED.mockClear()
  usePendingChangesStore.setState({ changes: [], droppedSecretPaths: [] })
  useUnsavedCommitStore.setState({ committedChanges: [] })
  useAppUpdateStore.setState({ update: null })
  server.use(
    http.post('/api/config/commit', () => HttpResponse.error()),
    http.post('/api/config/save', SAVED),
  )
  answer('down')
})

afterEach(() => {
  vi.useRealTimers()
})

it('saves and loads the new version after "Commit & Save"', async () => {
  await commit('Commit & Save')
  expect(waiting()).toBeInTheDocument()
  await wait(4_000)
  expect(SAVED).not.toHaveBeenCalled()

  answer(NEW)
  await nextCheck(() => expect(SAVED).toHaveBeenCalledTimes(1))
  await eventually(() => expect(reloadPage).toHaveBeenCalledTimes(1))
  expect(usePendingChangesStore.getState().changes).toHaveLength(0)
  expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(0)
})

it('only marks the update as unsaved after "Commit"', async () => {
  await commit('Commit')
  answer(NEW)
  await nextCheck(() => expect(screen.getByText('1 change committed but not saved')).toBeInTheDocument())
  // The last step, so nothing else follows.
  await eventually(() => expect(reloadPage).toHaveBeenCalledTimes(1))
  expect(SAVED).not.toHaveBeenCalled()
})

it('stays on the page if saving fails', async () => {
  server.use(http.post('/api/config/save', () => HttpResponse.json({ error: 'disk full' }, { status: 500 })))
  await commit('Commit & Save')
  answer(NEW)
  await nextCheck(() => expect(screen.getByText(/Applied but not saved: disk full/)).toBeInTheDocument())
  expect(reloadPage).not.toHaveBeenCalled()
})

it('reloads for a certificate warning, and finishes afterwards without another reload', async () => {
  const { unmount } = await commit('Commit & Save')
  await wait(28_000)
  expect(reloadPage).not.toHaveBeenCalled()
  await wait(4_000)
  await eventually(() => expect(reloadPage).toHaveBeenCalledTimes(1))

  unmount()
  await useAppUpdateStore.persist.rehydrate()
  vi.spyOn(performance, 'timeOrigin', 'get').mockReturnValue(Date.now())
  answer(NEW)
  renderWithProviders(<PendingChangesBar />)
  await nextCheck(() => expect(SAVED).toHaveBeenCalledTimes(1))
  expect(waiting()).not.toBeInTheDocument()
  await eventually(() => expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(0))
  await wait(0)
  expect(reloadPage).toHaveBeenCalledTimes(1)
  vi.restoreAllMocks()
})

it.each([
  [OLD, /doesn't have the new image/],
  ['no VyOS', /Can't check whether the update is active: timeout/],
])('gives up after 2 minutes if the answer is %s', async (image, message) => {
  await commit('Commit & Save')
  answer(image)
  await wait(118_000)
  expect(waiting()).toBeInTheDocument()
  await wait(4_000)
  await eventually(() => expect(screen.getByText(message)).toBeInTheDocument())
  expect(usePendingChangesStore.getState().changes).toHaveLength(1)
  expect(SAVED).not.toHaveBeenCalled()
})

it('does not wait if VyOS rejects the update', async () => {
  server.use(http.post('/api/config/commit', () => HttpResponse.json({ error: 'invalid image' }, { status: 422 })))
  await commit('Commit & Save')
  expect(await screen.findByText('invalid image')).toBeInTheDocument()
  expect(waiting()).not.toBeInTheDocument()
})

it('does not wait after a lost answer to any other change', async () => {
  queueChanges([{ op: 'set', path: ['system', 'host-name'], value: 'r1' }], { kind: 'changed', text: 'host name' })
  renderWithProviders(<PendingChangesBar />)
  await userEvent.setup({ advanceTimers: vi.advanceTimersByTimeAsync }).click(screen.getByRole('button', { name: 'Commit' }))
  expect(await screen.findByText('Failed to apply changes.')).toBeInTheDocument()
  expect(waiting()).not.toBeInTheDocument()
})

it('leaves nothing to the next user if someone signs out during the commit', async () => {
  let lose = () => {}
  server.use(
    http.post(
      '/api/config/commit',
      () => new Promise<HttpResponse<null>>((resolve) => (lose = () => resolve(HttpResponse.error() as HttpResponse<null>))),
    ),
    http.post('/api/auth/logout', () => new HttpResponse(null, { status: 204 })),
  )
  useSessionStore.setState({ user: 'alice', lastUser: 'alice', status: 'authenticated' })
  const { unmount } = await commit('Commit & Save')
  await act(() => useSessionStore.getState().logout())
  unmount()
  lose()
  await wait(500)
  expect(useAppUpdateStore.getState().update).toBeNull()
})

it('keeps the whole commit queued if a part of it is not active, and does not save', async () => {
  const others = [
    { op: 'delete' as const, path: ['system', 'name-server'] },
    { op: 'set' as const, path: ['system', 'name-server'], value: '1.1.1.1' },
    { op: 'set' as const, path: ['system', 'host-name'], value: 'r1' },
  ]
  queueChanges(others, { kind: 'changed', text: 'system' })
  await commit('Commit & Save')
  answer(NEW)
  await nextCheck(() => expect(screen.getByText(/not all changes of this commit/)).toBeInTheDocument())
  expect(usePendingChangesStore.getState().changes.map((c) => c.op)).toEqual([
    ...others,
    { op: 'set', path: ['container', 'name', 'vyos-client', 'image'], value: NEW },
  ])
  expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(0)
  expect(SAVED).not.toHaveBeenCalled()
  expect(reloadPage).not.toHaveBeenCalled()
})

it('goes on waiting if the user cancels the reload', async () => {
  await commit('Commit & Save')
  await wait(34_000)
  await eventually(() => expect(reloadPage).toHaveBeenCalledTimes(1))
  answer(NEW)
  await nextCheck(() => expect(SAVED).toHaveBeenCalledTimes(1))
  await eventually(() => expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(0))
})

it('does not hang with a request that gets no answer', async () => {
  server.use(http.get('/api/config/tree', () => new Promise<HttpResponse<null>>(() => {})))
  await commit('Commit & Save')
  await wait(140_000)
  await eventually(() => expect(screen.getByText(/new version of this app doesn't answer/)).toBeInTheDocument())
})

it('waits 2 minutes again after a certificate that took long to accept', async () => {
  const { unmount } = await commit('Commit & Save')
  unmount()
  await wait(180_000)
  answer('no VyOS')
  renderWithProviders(<PendingChangesBar />)
  await wait(2_000)
  expect(waiting()).toBeInTheDocument()
  answer(NEW)
  await nextCheck(() => expect(SAVED).toHaveBeenCalledTimes(1))
  await eventually(() => expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(0))
})

it('does not save a day later', async () => {
  const { unmount } = await commit('Commit & Save')
  unmount()
  await wait(24 * 60 * 60 * 1000)
  answer(NEW)
  renderWithProviders(<PendingChangesBar />)
  await nextCheck(() => expect(screen.getByText('1 change committed but not saved')).toBeInTheDocument())
  await eventually(() => expect(reloadPage).toHaveBeenCalledTimes(1))
  expect(SAVED).not.toHaveBeenCalled()
})

it('also waits behind a proxy that answers for the app', async () => {
  const proxyError = () => new HttpResponse('<h1>Bad Gateway</h1>', { status: 502, headers: { 'Content-Type': 'text/html' } })
  server.use(http.post('/api/config/commit', proxyError), http.get('/api/config/tree', proxyError))
  await commit('Commit & Save')
  await wait(40_000)
  expect(waiting()).toBeInTheDocument()
  // It would only show the error page of the proxy.
  expect(reloadPage).not.toHaveBeenCalled()
  answer(NEW)
  await nextCheck(() => expect(SAVED).toHaveBeenCalledTimes(1))
  await eventually(() => expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(0))
})

it('does not wait for another container if its own is known', async () => {
  queueChanges([{ op: 'set', path: ['container', 'name', 'web', 'image'], value: 'nginx:2' }], { kind: 'changed', text: 'web' })
  const queryClient = createTestQueryClient()
  queryClient.setQueryDefaults(['self-upgrade'], { gcTime: Infinity })
  queryClient.setQueryData(['self-upgrade'], { enabled: false, containerName: 'vyos-client' })
  renderWithProviders(<PendingChangesBar />, { queryClient })
  await userEvent.setup({ advanceTimers: vi.advanceTimersByTimeAsync }).click(screen.getByRole('button', { name: 'Commit' }))
  expect(await screen.findByText('Failed to apply changes.')).toBeInTheDocument()
  expect(waiting()).not.toBeInTheDocument()
})

it('stores no secrets of the same commit', async () => {
  queueChanges([{ op: 'set', path: ['system', 'login', 'user', 'bob', 'authentication', 'plaintext-password'], value: 'hunter2' }], {
    kind: 'changed',
    text: 'password',
  })
  await commit('Commit & Save')
  expect(sessionStorage.getItem('vyos-client-app-update')).toContain('plaintext-password')
  expect(sessionStorage.getItem('vyos-client-app-update')).not.toContain('hunter2')
})

it('saves a replaced secret of the same commit, also after a reload', async () => {
  const password = ['system', 'login', 'user', 'bob', 'authentication', 'plaintext-password']
  queueChanges([{ op: 'delete', path: password }, { op: 'set', path: password, value: 'hunter2' }], { kind: 'changed', text: 'password' })
  const { unmount } = await commit('Commit & Save')
  unmount()
  await usePendingChangesStore.persist.rehydrate()
  await useAppUpdateStore.persist.rehydrate()
  expect(useAppUpdateStore.getState().update?.changes).toHaveLength(2)

  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const container = { name: { 'vyos-client': { image: NEW } } }
      const system = { login: { user: { bob: { authentication: { 'plaintext-password': '••••••••' } } } } }
      return HttpResponse.json({ data: new URL(request.url).searchParams.has('path') ? container : { container, system } })
    }),
  )
  renderWithProviders(<PendingChangesBar />)
  await nextCheck(() => expect(SAVED).toHaveBeenCalledTimes(1))
  expect(usePendingChangesStore.getState()).toMatchObject({ changes: [], droppedSecretPaths: [] })
})

it('gives each request of a check its own time limit', async () => {
  queueChanges([{ op: 'set', path: ['system', 'host-name'], value: 'r1' }], { kind: 'changed', text: 'host name' })
  await commit('Commit & Save')
  server.use(
    http.get('/api/config/tree', async ({ request }) => {
      await new Promise((resolve) => setTimeout(resolve, 6_000))
      const container = { name: { 'vyos-client': { image: NEW } } }
      const config = { container, system: { 'host-name': 'r1' } }
      return HttpResponse.json({ data: new URL(request.url).searchParams.has('path') ? container : config })
    }),
  )
  await wait(16_000)
  await eventually(() => expect(SAVED).toHaveBeenCalledTimes(1))
})
