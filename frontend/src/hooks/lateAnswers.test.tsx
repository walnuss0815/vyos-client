import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import PendingChangesBar from '../components/PendingChangesBar'
import { useAppUpdateStore } from '../store/appUpdate'
import { useConfirmWindowStore } from '../store/confirmWindow'
import { usePendingChangesStore } from '../store/pendingChanges'
import { useSessionStore } from '../store/session'
import { useUnsavedCommitStore } from '../store/unsavedCommit'
import { CHANGE, changeFlows, click, revisionHandlers } from '../test/changeFlows'
import { server } from '../test/mocks/server'
import { renderWithProviders } from '../test/testUtils'

const session = () => useSessionStore.getState()
const committed = () => useUnsavedCommitStore.getState().committedChanges
const confirmWindow = () => useConfirmWindowStore.getState().window
const NEVER_CONFIRMED = 'An earlier change was never confirmed. VyOS is about to undo it.'
const BOBS_CHANGE = { ...CHANGE, id: 'b', op: { ...CHANGE.op, value: 'bobs' } }

const PENDING = { body: { pendingConfirm: true, confirmSeconds: 60 }, status: 200 }
const APPLIED = { body: { pendingConfirm: false }, status: 200 }
const FAILED = { body: { error: "'hunter2' is invalid", undo: { seconds: 60, certain: true } }, status: 422 }

async function login(user: string) {
  server.use(http.post('/api/auth/login', () => HttpResponse.json({ user })))
  await act(() => session().login(user, 'pw'))
}

const leaving: [string, () => Promise<void> | void][] = [
  ['a sign-out', () => session().logout()],
  ['an expired session', () => session().handleUnauthorized(session().generation)],
]

/** Holds back the answers to changes and confirmations. Returns the paths of
 * all requests, and what lets the answers arrive. */
function holdBack({ body, status }: { body: object; status: number }) {
  const requests: string[] = []
  let arrive = () => {}
  const arrived = new Promise<void>((resolve) => (arrive = resolve))
  const held = (path: string, answer: () => HttpResponse<object | null>) =>
    http.post(`/api/config/${path}`, async () => {
      requests.push(path)
      await arrived
      return answer()
    })
  server.use(
    ...['commit', 'import', 'rollback', 'revisions/1/restore'].map((path) =>
      held(path, () => HttpResponse.json(body, { status })),
    ),
    held('commit/confirm', () => new HttpResponse(null, { status: 204 })),
    http.post('/api/config/save', () => {
      requests.push('save')
      return new HttpResponse(null, { status: 204 })
    }),
    ...revisionHandlers,
  )
  return { requests, arrive }
}

/** Long enough for the answer and everything after it. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)))

beforeEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  usePendingChangesStore.setState({ changes: [], droppedSecretPaths: [] })
  useUnsavedCommitStore.setState({ committedChanges: [] })
  useConfirmWindowStore.setState({ window: null })
  useAppUpdateStore.setState({ update: null })
  useSessionStore.setState({ user: null, lastUser: null, status: 'unknown', sessionExpired: false, generation: 0 })
  await login('alice')
})

describe.each(leaving)('an answer that arrives for someone else after %s', (_, leave) => {
  async function swapUsers(unmount: () => void) {
    unmount()
    await act(async () => leave())
    await login('bob')
    // What bob has done since then.
    act(() => {
      usePendingChangesStore.setState({ changes: [BOBS_CHANGE] })
      useUnsavedCommitStore.setState({ committedChanges: [BOBS_CHANGE] })
    })
    renderWithProviders(<PendingChangesBar />)
  }

  const undone = changeFlows.flatMap(([name, Page, change]) => [
    { name, answer: PENDING, Page, change },
    { name: `${name} that failed`, answer: FAILED, Page, change },
  ])

  it.each(undone)('only blocks commits while VyOS waits to undo $name', async ({ answer, Page, change }) => {
    const { requests, arrive } = holdBack(answer)
    const { unmount } = renderWithProviders(
      <>
        {Page && <Page />}
        <PendingChangesBar />
      </>,
    )
    await change()
    await waitFor(() => expect(requests).toHaveLength(1))
    await swapUsers(unmount)
    arrive()

    expect(await screen.findByText(NEVER_CONFIRMED)).toBeInTheDocument()
    expect(confirmWindow()).toMatchObject({ abandoned: true, changes: [], alsoSave: false })
    expect(confirmWindow()?.failed).toBeUndefined()
    expect(screen.getByRole('button', { name: 'Commit' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: /^(keep|stop)/i })).not.toBeInTheDocument()
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('r1')
    expect(committed()).toEqual([BOBS_CHANGE])
  })

  it.each(changeFlows)('records nothing of %s', async (_, Page, change) => {
    const { requests, arrive } = holdBack(APPLIED)
    const { unmount } = renderWithProviders(
      <>
        {Page && <Page />}
        <PendingChangesBar />
      </>,
    )
    await change()
    await waitFor(() => expect(requests).toHaveLength(1))
    await swapUsers(unmount)
    arrive()
    await settle()

    expect(committed()).toEqual([BOBS_CHANGE])
    expect(confirmWindow()).toBeNull()
  })

  it('does not save after "Commit & Save"', async () => {
    const { requests, arrive } = holdBack(APPLIED)
    usePendingChangesStore.setState({ changes: [CHANGE] })
    const { unmount } = renderWithProviders(<PendingChangesBar />)
    await click('Commit & Save')
    await waitFor(() => expect(requests).toEqual(['commit']))
    await swapUsers(unmount)
    arrive()
    await settle()

    expect(requests).toEqual(['commit'])
    expect(committed()).toEqual([BOBS_CHANGE])
  })

  it.each(['commit', 'rollback'] as const)('does not save or record a %s that was just kept', async (kind) => {
    const { requests, arrive } = holdBack(APPLIED)
    useConfirmWindowStore
      .getState()
      .open({ kind, endsAt: Date.now() + 60_000, changes: [CHANGE], alsoSave: true, owner: null })
    const { unmount } = renderWithProviders(<PendingChangesBar />)
    await userEvent.click(await screen.findByRole('button', { name: /^keep/i }))
    await waitFor(() => expect(requests).toEqual(['commit/confirm']))
    await swapUsers(unmount)
    arrive()
    await waitFor(() => expect(confirmWindow()).toBeNull())
    await settle()

    expect(requests).toEqual(['commit/confirm'])
    expect(committed()).toEqual([BOBS_CHANGE])
  })
})

describe.each([
  ['the same user', 'alice', true],
  ['someone else', 'bob', false],
])('after an expired session, %s', (_, next, sees) => {
  it.each([
    ['before the session expired', true],
    ['before the next sign-in', false],
  ])(`${sees ? 'still sees' : "doesn't see"} an unsaved commit whose answer came %s`, async (_, answerFirst) => {
    const { requests, arrive } = holdBack(APPLIED)
    usePendingChangesStore.setState({ changes: [CHANGE] })
    const { unmount } = renderWithProviders(<PendingChangesBar />)
    await click('Commit')
    await waitFor(() => expect(requests).toEqual(['commit']))
    const answer = async () => {
      arrive()
      await waitFor(() => expect(committed()).toEqual([CHANGE]))
    }
    if (answerFirst) await answer()
    unmount()
    act(() => session().handleUnauthorized(session().generation))
    if (!answerFirst) await answer()
    await login(next)

    expect(committed()).toEqual(sees ? [CHANGE] : [])
    expect(JSON.stringify({ ...localStorage }).includes('host-name')).toBe(sees)
  })
})

it('goes on for the same user after an expired session', async () => {
  const { requests, arrive } = holdBack(PENDING)
  usePendingChangesStore.setState({ changes: [CHANGE] })
  const { unmount } = renderWithProviders(<PendingChangesBar />)
  await userEvent.click(screen.getByRole('checkbox', { name: 'Safe apply' }))
  await click('Commit & Save')
  await waitFor(() => expect(requests).toEqual(['commit']))
  unmount()
  act(() => session().handleUnauthorized(session().generation))
  await login('alice')
  renderWithProviders(<PendingChangesBar />)
  arrive()

  await click('Keep changes')
  await waitFor(() => expect(requests).toEqual(['commit', 'commit/confirm', 'save']))
})
