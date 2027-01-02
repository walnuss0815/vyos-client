import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ImportPage from '../pages/configtree/ImportPage'
import PendingChangesBar from '../components/PendingChangesBar'
import BackupRestore from '../components/system/BackupRestore'
import { RestoreRevisionDialog } from '../components/system/RevisionDialogs'
import PowerPage from '../pages/system/PowerPage'
import { useConfigVersionStore } from '../store/configVersion'
import { useConfirmWindowStore, type ConfirmWindow } from '../store/confirmWindow'
import { useLostChangeStore } from '../store/lostChange'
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
  useLostChangeStore.setState({ lost: null })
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
  await user.click(screen.getByRole('button', { name: 'Import now' }))
}

async function startImport() {
  renderWithProviders(<ImportPage />)
  await clickImport()
}

async function clickRollback() {
  await user.click(screen.getByRole('button', { name: 'Roll back' }))
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Roll back' }))
}

async function startRollback() {
  renderWithProviders(<PowerPage />)
  await clickRollback()
}

describe('without an answer', () => {
  it.each([
    ['commit', startCommit, '/api/config/commit'],
    ['import', startImport, '/api/config/import'],
    ['rollback', startRollback, '/api/config/rollback'],
  ])('says for a %s that the connection is lost, and when VyOS undoes the change', async (_, start, path) => {
    let lose = () => {}
    server.use(http.post(path, () => new Promise<HttpResponse<null>>((resolve) => (lose = () => resolve(HttpResponse.error() as HttpResponse<null>)))))
    vi.setSystemTime(new Date('2027-01-02T14:00:00'))
    await start()
    await advance(20_000)
    expect(screen.queryByText(/There is no answer|connection to the app/)).not.toBeInTheDocument()
    await advance(15_000)
    // The window is 90 seconds, so VyOS counts 2 minutes, and then needs up to one to undo it.
    const at = new Date('2027-01-02T14:03:00').toLocaleTimeString([], { timeStyle: 'short' })
    expect(screen.getByText(`There is no answer yet. The change may be active. If it is, VyOS undoes it at about ${at}.`)).toBeInTheDocument()
    await advance(30_000)
    expect(screen.getByText(`There is no answer, so the connection to the app is probably lost. The change may be active. If it is, VyOS undoes it at about ${at}.`)).toBeInTheDocument()

    await advance(200_000)
    lose()
    expect(
      await screen.findByText(`The connection to the app was lost. The change may have been active. If it was, VyOS has undone it at about ${at}.`),
    ).toBeInTheDocument()
    expect(screen.queryByText(/There is no answer/)).not.toBeInTheDocument()
  })

  it('says nothing about an undo without Safe apply', async () => {
    server.use(http.post('/api/config/commit', () => HttpResponse.error()))
    usePendingChangesStore.getState().add(hostName)
    renderWithProviders(<PendingChangesBar />)
    await user.click(screen.getByRole('button', { name: 'Commit' }))
    expect(await screen.findByText('Failed to apply changes.')).toBeInTheDocument()
  })
})

const REBOOT =
  "If you don't confirm, the router reboots with the last saved configuration. Earlier unsaved commits are lost too."
const RELOAD = "If you don't confirm, VyOS restores the previous configuration without a reboot."
const UNKNOWN =
  "If you don't confirm, VyOS undoes the change. Unless configured otherwise, the router reboots for this."

it.each([
  { action: 'a commit, which the queue still shows', start: startCommit, loads: 0 },
  { action: 'an import', start: startImport, loads: 1 },
  { action: 'a rollback', start: startRollback, loads: 1 },
])('loads the configuration again as soon as $action waits for a confirmation: $loads', async ({ start, loads }) => {
  const before = useConfigVersionStore.getState().version
  await start()
  await waitFor(() => expect(useConfirmWindowStore.getState().window).not.toBeNull())
  expect(useConfigVersionStore.getState().version - before).toBe(loads)
})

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

    await screen.findByRole('button', { name: /^keep (changes|this rollback)/i })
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
    expect(screen.getByRole('button', { name: 'Roll back' })).toBeDisabled()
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

    expect(screen.getByRole('button', { name: 'Roll back' })).toBeDisabled()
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
    expect(screen.getByRole('button', { name: 'Roll back' })).toBeDisabled()

    await advance(57_000)
    expect(screen.getByRole('button', { name: 'Commit' })).toBeDisabled()
    expect(invalidateSpy).not.toHaveBeenCalled()

    await advance(3_000)
    expect(screen.queryByText(TIME_UP)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Commit' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Roll back' })).toBeEnabled()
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

describe('"Keep" while the change has cut off the browser', () => {
  const NO_ANSWER = /^There is no answer yet\. .*VyOS undoes it when the time is up/
  const LOST = /^The connection to the app is lost\. .*VyOS undoes the change when the time is up/
  let answer: (response: HttpResponse<null>) => void
  beforeEach(() => {
    const answered = new Promise<HttpResponse<null>>((resolve) => (answer = resolve))
    server.use(http.post('/api/config/commit/confirm', () => answered))
  })

  it.each([
    { name: 'the commit bar', ui: <PendingChangesBar />, start: () => openWindow({ owner: null }), button: 'Keep changes' },
    {
      name: 'the commit bar after a failed commit',
      ui: <PendingChangesBar />,
      start: () => openWindow({ owner: null, failed: { certain: true } }),
      button: 'Keep the router as it is',
    },
    { name: 'the import', ui: <ImportPage />, start: clickImport, button: 'Keep changes' },
    { name: 'the rollback', ui: <PowerPage />, start: clickRollback, button: 'Keep this rollback' },
  ])('says so in $name, and forgets it after the undo', async ({ ui, start, button }) => {
    renderWithProviders(ui)
    await start()
    await user.click(await screen.findByRole('button', { name: button }))
    await advance(5_000)
    expect(screen.getByText(NO_ANSWER)).toBeInTheDocument()

    answer(HttpResponse.error() as HttpResponse<null>)
    expect(await screen.findByText(LOST)).toBeInTheDocument()
    expect(screen.queryByText(/Failed to|imported successfully|Rolled back/)).not.toBeInTheDocument()
    // It can be tried again.
    expect(screen.getByRole('button', { name: button })).toBeEnabled()

    await advance(61_000)
    expect(screen.queryByText(LOST)).not.toBeInTheDocument()
    await advance(60_000)
    expect(screen.queryByText(LOST)).not.toBeInTheDocument()
    expect(useUnsavedCommitStore.getState().committedChanges).toEqual([])
  })

  it.each([
    ['no answer comes at all', () => {}],
    ['VyOS has undone it when the request arrives', () => answer(HttpResponse.json({ error: 'nothing to confirm' }, { status: 409 }) as unknown as HttpResponse<null>)],
  ])('leaves nothing behind if %s', async (_, respond) => {
    usePendingChangesStore.getState().add(hostName)
    renderWithProviders(<PendingChangesBar />)
    openWindow({ owner: null })
    await user.click(screen.getByRole('button', { name: 'Keep changes' }))
    await advance(61_000)
    respond()
    await advance(60_000)
    expect(screen.queryByText(/nothing to confirm|answer|lost|Failed/)).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Commit' })).toBeEnabled())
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

describe('a change that failed, but that VyOS will undo', () => {
  const REASON = '[[container]] failed Commit failed'
  const HINT = /Parts of the change may already be active/
  const stopButton = () => screen.findByRole('button', { name: 'Stop the reboot' })
  const queued = () => usePendingChangesStore.getState().changes
  const committed = () => useUnsavedCommitStore.getState().committedChanges

  function fail(undo?: { seconds: number; certain: boolean }, action: string | null = null) {
    const failed = () => HttpResponse.json({ error: '[[container]] failed\nCommit failed\n', undo }, { status: 422 })
    server.use(
      http.get('/api/config/tree', () => HttpResponse.json({ data: action })),
      http.post('/api/config/commit', failed),
      http.post('/api/config/import', failed),
      http.post('/api/config/rollback', failed),
      http.post('/api/config/revisions/:number/restore', failed),
    )
  }
  const answerStop = (status: number) =>
    server.use(
      http.post('/api/config/commit/confirm', () =>
        status === 204 ? new HttpResponse(null, { status }) : HttpResponse.json({ error: 'x' }, { status }),
      ),
    )
  const running = { seconds: 118, certain: true }

  async function restoreBackup() {
    const content = 'system {\n}\n\n// vyos-config-version: "system@33"\n// Release version: 1.5-rolling\n'
    await user.upload(screen.getByLabelText('Configuration file'), new File([content], 'r1.boot'))
    await user.click(await screen.findByRole('checkbox', { name: /^I understand/ }))
    await user.click(screen.getByRole('button', { name: 'Restore backup' }))
  }

  async function restoreRevision() {
    await user.click(await screen.findByRole('button', { name: 'Restore' }))
  }

  const closeDialog = vi.fn()
  const revision = { number: 1, time: '2026-12-28 12:00:00', newest: '2026-12-28 13:00:00' }
  const actions = [
    { action: 'import', title: 'The import failed', page: <ImportPage />, start: clickImport },
    { action: 'backup', title: 'The restore failed', page: <BackupRestore />, start: restoreBackup },
    { action: 'rollback', title: 'The rollback failed', page: <PowerPage />, start: clickRollback },
    {
      action: 'revision',
      title: 'The restore failed',
      page: <RestoreRevisionDialog revision={revision} onClose={closeDialog} />,
      start: restoreRevision,
    },
  ]

  it.each(actions)('shows it in the commit bar after a failed $action', async ({ title, page, start }) => {
    fail(running)
    server.use(
      http.get('/api/config/revisions/1/diff', () =>
        HttpResponse.json({ lines: [{ added: true, words: ['system', 'host-name', 'x'] }] }),
      ),
    )
    answerStop(204)
    renderWithProviders(
      <>
        <PendingChangesBar />
        {page}
      </>,
    )
    await start()

    expect(await screen.findByText(title)).toBeInTheDocument()
    expect(screen.getAllByText(REASON)).toHaveLength(1)
    // The dialog would cover the bar. This test keeps it open, so the button has no role.
    expect(closeDialog).toHaveBeenCalledTimes(page.type === RestoreRevisionDialog ? 1 : 0)
    await user.click(await screen.findByText('Stop the reboot'))
    await waitFor(() => expect(useConfirmWindowStore.getState().window).toBeNull())
    expect(committed()).toEqual([])
  })

  it('counts down after a failed commit and keeps the queue after stopping', async () => {
    fail(running)
    answerStop(204)
    await startCommit()

    const stop = await stopButton()
    expect(screen.getByText('The commit failed')).toBeInTheDocument()
    expect(screen.getByText(REASON)).toBeInTheDocument()
    expect(
      screen.getByText(/The router will still reboot with the last saved configuration.*\(\d+s\sleft\)/),
    ).toBeInTheDocument()
    expect(screen.getByText(HINT)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /commit|keep/i })).not.toBeInTheDocument()

    await user.click(stop)
    expect(await screen.findByRole('button', { name: 'Commit' })).toBeEnabled()
    expect(screen.getByText(`The commit failed: ${REASON}`)).toBeInTheDocument()
    expect(queued()).toHaveLength(1)
    expect(committed()).toEqual([])
  })

  it('shows only the error if no timer runs', async () => {
    fail()
    await startCommit()
    expect(await screen.findByText(REASON)).toBeInTheDocument()
    expect(screen.queryByText(HINT)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Commit' })).toBeEnabled()
  })

  it('names the button after what VyOS does, and only promises what is certain', async () => {
    fail({ seconds: 65, certain: false }, 'reload')
    answerStop(409)
    await startCommit()
    expect(await screen.findByText(/VyOS can still restore the previous configuration, without a reboot/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Keep the router as it is' }))
    expect(await screen.findByText(/^No timer is running on the router. If it is still working/)).toBeInTheDocument()
  })

  it('closes the window if there is nothing to stop', async () => {
    fail(running)
    answerStop(409)
    await startCommit()
    await user.click(await stopButton())
    expect(await screen.findByText(/^No timer is running on the router, so it doesn't undo anything/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Commit' })).toBeEnabled()
    expect(queued()).toHaveLength(1)
  })

  it.each([
    ['fails', 502, {}],
    ['is refused because somebody else has signed in', 409, { otherUser: true }],
  ])('stays open if stopping %s', async (_, status, reason) => {
    fail(running)
    server.use(http.post('/api/config/commit/confirm', () => HttpResponse.json({ error: 'x', ...reason }, { status })))
    await startCommit()
    await user.click(await stopButton())
    expect(await screen.findByText('x')).toBeInTheDocument()
    expect(await stopButton()).toBeEnabled()
  })

  it('blocks other changes until VyOS has undone it', async () => {
    fail(running)
    renderWithProviders(<PowerPage />)
    await startCommit()
    await stopButton()
    expect(screen.getByRole('button', { name: 'Save now' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Roll back' })).toBeDisabled()

    await advance(119_000)
    expect(screen.queryByRole('button', { name: 'Stop the reboot' })).not.toBeInTheDocument()
    expect(screen.getAllByText(TIME_UP)).not.toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Commit' })).toBeDisabled()
    await advance(60_000)
    expect(screen.getByRole('button', { name: 'Commit' })).toBeEnabled()
    expect(queued()).toHaveLength(1)
  })

  it('goes on after a page reload, without the error, which can quote a secret', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: null })))
    openWindow({ owner: null, failed: { certain: true, error: "'hunter2' is invalid" } })
    const stored = sessionStorage.getItem('vyos-client-confirm-window')!
    expect(stored).not.toContain('hunter2')
    useConfirmWindowStore.setState({ window: null })
    sessionStorage.setItem('vyos-client-confirm-window', stored)
    await useConfirmWindowStore.persist.rehydrate()
    renderWithProviders(<PendingChangesBar />)
    expect(screen.getByText('The commit failed')).toBeInTheDocument()
    expect(await stopButton()).toBeEnabled()
  })
})
