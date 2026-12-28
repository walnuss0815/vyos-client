import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ImportPage from '../pages/configtree/ImportPage'
import PendingChangesBar from '../components/PendingChangesBar'
import PowerPage from '../pages/system/PowerPage'
import { useConfirmWindowStore, type ConfirmWindow } from '../store/confirmWindow'
import { usePendingChangesStore } from '../store/pendingChanges'
import { useUnsavedCommitStore } from '../store/unsavedCommit'
import { server } from '../test/mocks/server'
import { createTestQueryClient, renderWithProviders } from '../test/testUtils'
import { useRuleHits } from './useRuleHits'

const WAITING = 'Waiting for your confirmation of the last change.'
const TIME_UP = 'Time is up. VyOS is undoing the change.'
const hostName = { op: { op: 'set' as const, path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' }

let user: ReturnType<typeof userEvent.setup>

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  usePendingChangesStore.setState({ changes: [], droppedSecretPaths: [] })
  useUnsavedCommitStore.setState({ committedChanges: [] })
  useConfirmWindowStore.setState({ window: null })
  sessionStorage.clear()
  localStorage.clear()
  const pending = () => HttpResponse.json({ pendingConfirm: true, confirmSeconds: 60 })
  server.use(
    http.post('/api/config/commit', pending),
    http.post('/api/config/import', pending),
    http.post('/api/config/rollback', pending),
  )
})

afterEach(() => {
  vi.useRealTimers()
})

function advance(ms: number) {
  return act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

function openWindow(window: Partial<ConfirmWindow> = {}) {
  act(() =>
    useConfirmWindowStore.getState().open({
      kind: 'commit',
      endsAt: Date.now() + 60_000,
      changes: [],
      alsoSave: false,
      owner: 'elsewhere',
      ...window,
    }),
  )
}

function Hits() {
  const { data, refetch } = useRuleHits(['hits'], () => Promise.resolve('Loaded hits'))
  return <button onClick={() => void refetch()}>{data ?? 'No hits'}</button>
}

async function startCommit() {
  usePendingChangesStore.getState().add(hostName)
  renderWithProviders(<PendingChangesBar />)
  await user.click(screen.getByRole('checkbox', { name: /safe apply/i }))
  await user.click(screen.getByRole('button', { name: 'Commit' }))
}

async function chooseFile() {
  await user.upload(screen.getByLabelText(/configuration file/i), new File(['x'], 'c.txt', { type: 'text/plain' }))
}

async function clickImport() {
  await chooseFile()
  const button = screen.getByRole('button', { name: /import configuration/i })
  await waitFor(() => expect(button).toBeEnabled())
  await user.click(button)
}

async function startImport() {
  renderWithProviders(<ImportPage />)
  await clickImport()
}

async function clickRollback() {
  await user.click(screen.getByRole('button', { name: 'Rollback' }))
  await user.click(screen.getByRole('button', { name: 'Roll back' }))
}

async function startRollback() {
  renderWithProviders(<PowerPage />)
  await clickRollback()
}

const REBOOT =
  "If you don't confirm, the router reboots with the last saved configuration. Earlier unsaved commits are lost too."
const RELOAD = "If you don't confirm, VyOS restores the previous configuration without a reboot."
const UNKNOWN =
  "If you don't confirm, VyOS undoes the change. Unless configured otherwise, the router reboots for this."

describe('what happens without a confirmation', () => {
  const settings = [
    { setting: 'not set', respond: () => HttpResponse.json({ data: null }), text: REBOOT },
    { setting: 'reboot', respond: () => HttpResponse.json({ data: 'reboot' }), text: REBOOT },
    { setting: 'reload', respond: () => HttpResponse.json({ data: 'reload' }), text: RELOAD },
    { setting: 'unreadable', respond: () => HttpResponse.json({ error: 'x' }, { status: 502 }), text: UNKNOWN },
  ]
  const actions = [
    { action: 'commit', start: startCommit },
    { action: 'import', start: startImport },
    { action: 'rollback', start: startRollback },
  ]
  const cases = settings.flatMap((s) => actions.map((a) => ({ ...s, ...a })))

  it.each(cases)('says it during the countdown of a $action with the setting $setting', async ({ respond, text, start }) => {
    let path: string | null = null
    server.use(
      http.get('/api/config/tree', ({ request }) => {
        path = new URL(request.url).searchParams.get('path')
        return respond()
      }),
    )
    await start()

    await screen.findByRole('button', { name: /^keep/i })
    expect(await screen.findByText((content) => content.includes(text) && /\(\d+s left\)$/.test(content))).toBeInTheDocument()
    expect(path).toBe('system,config-management,commit-confirm,action')
  })

  it('shows a short version as soon as Safe apply is turned on', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: null })))
    usePendingChangesStore.getState().add(hostName)
    renderWithProviders(<PendingChangesBar />)
    expect(screen.queryByText(/if you don't confirm/i)).not.toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: /safe apply/i }))

    expect(
      await screen.findByText("If you don't confirm, the router reboots and all unsaved commits are lost."),
    ).toBeInTheDocument()
  })
})

describe('one confirm window at a time', () => {
  it('blocks committing while a window started elsewhere is open, but not queueing', async () => {
    usePendingChangesStore.getState().add(hostName)
    renderWithProviders(<PendingChangesBar />)
    openWindow()

    expect(screen.getByText(WAITING)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Commit' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Commit & Save' })).toBeDisabled()

    await Promise.resolve()
    act(() => usePendingChangesStore.getState().add({ ...hostName, op: { ...hostName.op, path: ['a'] } }))
    expect(screen.getByText(/2 changes queued/i)).toBeInTheDocument()
  })

  it("blocks the commit bar's Rollback and Save", () => {
    useUnsavedCommitStore.setState({ committedChanges: [{ id: 'c1', ...hostName }] })
    renderWithProviders(<PendingChangesBar />)
    openWindow()

    expect(screen.getByText(WAITING)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Rollback' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save configuration' })).toBeDisabled()
  })

  it('blocks importing', async () => {
    renderWithProviders(<ImportPage />)
    await chooseFile()
    const button = screen.getByRole('button', { name: /import configuration/i })
    await waitFor(() => expect(button).toBeEnabled())
    openWindow()

    expect(button).toBeDisabled()
    expect(screen.getByText(WAITING)).toBeInTheDocument()
  })

  it('blocks Rollback and Save now on the Power page', () => {
    renderWithProviders(<PowerPage />)
    openWindow()

    expect(screen.getByRole('button', { name: 'Rollback' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save now' })).toBeDisabled()
    expect(screen.getAllByText(WAITING)).toHaveLength(2)
  })

  it('ends the block at once after a confirmation', async () => {
    renderWithProviders(
      <>
        <PendingChangesBar />
        <ImportPage />
      </>,
    )
    act(() => usePendingChangesStore.getState().add(hostName))
    await clickImport()
    const keep = await screen.findByRole('button', { name: 'Keep changes' })
    expect(screen.getByRole('button', { name: 'Commit' })).toBeDisabled()

    await user.click(keep)

    await waitFor(() => expect(screen.getByRole('button', { name: 'Commit' })).toBeEnabled())
    expect(screen.queryByText(WAITING)).not.toBeInTheDocument()
  })
})

describe('after the countdown', () => {
  it('stays blocked for 60 seconds, then reloads the configuration once', async () => {
    const queryClient = createTestQueryClient()
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
    usePendingChangesStore.getState().add(hostName)
    renderWithProviders(
      <>
        <PendingChangesBar />
        <PowerPage />
      </>,
      { queryClient },
    )
    openWindow()

    await advance(61_000)
    expect(screen.getAllByText(TIME_UP)).toHaveLength(3)
    expect(screen.getByRole('button', { name: 'Commit' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Rollback' })).toBeDisabled()

    await advance(57_000)
    expect(screen.getByRole('button', { name: 'Commit' })).toBeDisabled()
    expect(invalidateSpy).not.toHaveBeenCalled()

    await advance(3_000)
    expect(screen.queryByText(TIME_UP)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Commit' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Rollback' })).toBeEnabled()
    expect(invalidateSpy.mock.calls.filter(([f]) => f?.queryKey?.[0] === 'config-tree')).toHaveLength(1)
  })

  it('says so in the commit bar even with nothing queued', async () => {
    renderWithProviders(<PendingChangesBar />)
    openWindow({ owner: null })
    await advance(61_000)
    expect(screen.getByText(TIME_UP)).toBeInTheDocument()

    await advance(60_000)
    expect(screen.queryByText(TIME_UP)).not.toBeInTheDocument()
  })

  it('ends a window that ran out while nothing was mounted', () => {
    openWindow({ endsAt: Date.now() - 61_000 })
    usePendingChangesStore.getState().add(hostName)
    renderWithProviders(<PendingChangesBar />)
    expect(screen.getByRole('button', { name: 'Commit' })).toBeEnabled()
    expect(useConfirmWindowStore.getState().window).toBeNull()
  })
})

describe('after a page reload', () => {
  const KEY = 'vyos-client-confirm-window'
  const secret = {
    op: { op: 'set' as const, path: ['interfaces', 'wireguard', 'wg0', 'private-key'], value: 'hunter2' },
    label: "set private-key 'hunter2'",
  }

  /** Reads the stores from sessionStorage again, as a new page does. */
  async function reload() {
    const stored = { ...sessionStorage }
    usePendingChangesStore.setState({ changes: [], droppedSecretPaths: [] })
    useConfirmWindowStore.setState({ window: null })
    for (const [key, value] of Object.entries(stored)) sessionStorage.setItem(key, value)
    await usePendingChangesStore.persist.rehydrate()
    await useConfirmWindowStore.persist.rehydrate()
  }

  function queueAndOpen(...changes: (typeof hostName)[]) {
    changes.forEach(usePendingChangesStore.getState().add)
    openWindow({ changes: usePendingChangesStore.getState().changes })
  }

  it('goes on with the countdown and records what was kept', async () => {
    queueAndOpen(hostName)
    await reload()
    renderWithProviders(<PendingChangesBar />)

    await user.click(screen.getByRole('button', { name: 'Keep changes' }))
    expect(await screen.findByText(/1 change committed but not saved/i)).toBeInTheDocument()
    expect(usePendingChangesStore.getState().changes).toEqual([])
    expect(JSON.parse(sessionStorage.getItem(KEY)!).state.window).toBeNull()
  })

  it('stores no secret, and does not call a committed one lost', async () => {
    queueAndOpen(hostName, secret)
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('hunter2')
    await reload()
    expect(usePendingChangesStore.getState().droppedSecretPaths).toHaveLength(1)
    renderWithProviders(<PendingChangesBar />)

    await user.click(screen.getByRole('button', { name: 'Keep changes' }))
    expect(await screen.findByText(/1 change committed but not saved/i)).toBeInTheDocument()
    expect(usePendingChangesStore.getState().droppedSecretPaths).toEqual([])
  })

  it('still knows a committed secret after a second reload', async () => {
    queueAndOpen(secret)
    await reload()
    await reload()
    expect(useConfirmWindowStore.getState().window?.secretPaths).toEqual([secret.op.path.join(' ')])
  })

  it.each([
    ['ran out', 61_000, true],
    ['ran out long ago', 121_000, false],
  ])('ends if the time %s meanwhile', async (_, ms, undoing) => {
    queueAndOpen(hostName)
    await advance(ms)
    await reload()
    renderWithProviders(<PendingChangesBar />)

    expect(screen.queryByRole('button', { name: 'Keep changes' })).not.toBeInTheDocument()
    expect(screen.queryAllByText(TIME_UP)).toHaveLength(undoing ? 1 : 0)
    expect(screen.getByText(/1 change queued/i)).toBeInTheDocument()
  })

  it('does not come back once the user has left', async () => {
    openWindow()
    act(() => useConfirmWindowStore.getState().abandon())
    await reload()
    expect(useConfirmWindowStore.getState().window).toBeNull()
  })
})

it('only blocks commits while the change of a user who left is pending', () => {
  openWindow({ owner: null })
  act(() => useConfirmWindowStore.getState().abandon())
  usePendingChangesStore.getState().add(hostName)
  renderWithProviders(<PendingChangesBar />)

  expect(screen.queryByRole('button', { name: /^keep/i })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Commit' })).toBeDisabled()
  expect(screen.getByText(/never confirmed/)).toBeInTheDocument()
})

describe('leaving the page that started the window', () => {
  const withPage = (page: React.ReactNode) => (
    <>
      <PendingChangesBar />
      {page}
    </>
  )

  it('lets the commit bar confirm an import', async () => {
    const { rerender } = renderWithProviders(withPage(<ImportPage />))
    await clickImport()
    expect(await screen.findAllByRole('button', { name: 'Keep changes' })).toHaveLength(1)

    rerender(withPage(null))
    expect(screen.getByText('Keep this imported configuration?')).toBeInTheDocument()

    // Coming back must not offer a second import.
    rerender(withPage(<ImportPage />))
    expect(screen.getByText(WAITING)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Keep changes' }))
    expect(await screen.findByText(/1 change committed but not saved/i)).toBeInTheDocument()
    expect(useUnsavedCommitStore.getState().committedChanges[0].label).toBe('import (merge)')
    expect(useConfirmWindowStore.getState().window).toBeNull()
  })

  it('lets the commit bar confirm a rollback', async () => {
    const { rerender } = renderWithProviders(withPage(<PowerPage />))
    await clickRollback()
    await screen.findByRole('button', { name: 'Keep this rollback' })
    act(() => useUnsavedCommitStore.setState({ committedChanges: [{ id: 'c1', ...hostName }] }))

    rerender(withPage(null))
    await user.click(screen.getByRole('button', { name: 'Keep this rollback' }))

    await waitFor(() => expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(0))
  })

  it('hands over a window whose request was still running when the page was left', async () => {
    let answer = () => {}
    const answered = new Promise<void>((resolve) => (answer = resolve))
    server.use(
      http.post('/api/config/import', async () => {
        await answered
        return HttpResponse.json({ pendingConfirm: true, confirmSeconds: 60 })
      }),
    )
    const { rerender } = renderWithProviders(withPage(<ImportPage />))
    await clickImport()
    rerender(withPage(null))
    answer()

    expect(await screen.findByText('Keep this imported configuration?')).toBeInTheDocument()
  })
})

it('forgets the hits of rules when the window opens, because the change is applied then', async () => {
  usePendingChangesStore.getState().add(hostName)
  renderWithProviders(
    <>
      <PendingChangesBar />
      <Hits />
    </>,
  )
  await user.click(screen.getByRole('button', { name: 'No hits' }))
  expect(await screen.findByRole('button', { name: 'Loaded hits' })).toBeInTheDocument()
  await user.click(screen.getByRole('checkbox', { name: /safe apply/i }))
  await user.click(screen.getByRole('button', { name: 'Commit' }))
  expect(await screen.findByRole('button', { name: 'No hits' })).toBeInTheDocument()
  expect(useConfirmWindowStore.getState().window).not.toBeNull()
})
