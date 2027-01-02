import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { server } from '../test/mocks/server'
import { createTestQueryClient, renderWithProviders, routerHas } from '../test/testUtils'
import { useConfirmWindowStore } from '../store/confirmWindow'
import { queueChanges, usePendingChangesStore } from '../store/pendingChanges'
import { useUnsavedCommitStore } from '../store/unsavedCommit'
import PendingChangesBar from './PendingChangesBar'

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [], droppedSecretPaths: [] })
  useUnsavedCommitStore.setState({ committedChanges: [] })
  useConfirmWindowStore.setState({ window: null })
  sessionStorage.clear()
  localStorage.clear()
})

describe('PendingChangesBar', () => {
  it('renders nothing when there are no pending changes', () => {
    renderWithProviders(<PendingChangesBar />)
    expect(screen.queryByText(/changes? queued/i)).not.toBeInTheDocument()
  })

  it('shows the number of queued changes', () => {
    usePendingChangesStore
      .getState()
      .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })

    renderWithProviders(<PendingChangesBar />)
    expect(screen.getByText(/1 change queued/i)).toBeInTheDocument()
  })

  it('names the secret changes that were not restored', async () => {
    usePendingChangesStore.setState({
      droppedSecretPaths: ['system login user bob authentication plaintext-password', 'interfaces wireguard wg0 private-key'],
    })
    const user = userEvent.setup()
    renderWithProviders(<PendingChangesBar />)

    expect(screen.getByText(/2 changes with secrets were not restored/i)).toBeInTheDocument()
    expect(screen.getByText(/re-enter them if still needed/i)).toBeInTheDocument()
    expect(screen.getByText('system login user bob authentication plaintext-password')).toBeInTheDocument()
    expect(screen.getByText('interfaces wireguard wg0 private-key')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /dismiss/i }))
    expect(screen.queryByText(/with secrets were not restored/i)).not.toBeInTheDocument()
  })

  it('uses singular wording for one dropped secret change', () => {
    usePendingChangesStore.setState({ droppedSecretPaths: ['interfaces wireguard wg0 private-key'] })
    renderWithProviders(<PendingChangesBar />)
    expect(screen.getByText(/1 change with secrets was not restored/i)).toBeInTheDocument()
    expect(screen.getByText(/re-enter it if still needed/i)).toBeInTheDocument()
  })

  it('says if the browser can not store the queue', () => {
    usePendingChangesStore.getState().add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: '' })
    renderWithProviders(<PendingChangesBar />)
    expect(screen.queryByText(/storage of this browser/)).not.toBeInTheDocument()

    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('', 'QuotaExceededError')
    })
    act(() => queueChanges([{ op: 'set', path: ['system', 'domain-name'], value: 'x' }], { kind: 'new', text: 'x' }))
    expect(screen.getByText(/queue is too long for the storage of this browser.*lost if you reload/i)).toBeInTheDocument()

    act(() => {
      const { changes, clear } = usePendingChangesStore.getState()
      useUnsavedCommitStore.getState().markCommitted(changes)
      clear()
    })
    expect(screen.getByText(/list is too long for the storage of this browser/i)).toBeInTheDocument()

    act(() =>
      useConfirmWindowStore.getState().open({ kind: 'commit', endsAt: Date.now() + 60_000, changes: [], alsoSave: false, owner: null }),
    )
    expect(screen.getByText(/don't reload this page/i)).toBeInTheDocument()
    full.mockRestore()
    act(() => useConfirmWindowStore.getState().close())
  })

  describe('Discard all', () => {
    async function openDialog() {
      usePendingChangesStore
        .getState()
        .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })
      const user = userEvent.setup()
      renderWithProviders(<PendingChangesBar />)
      await user.click(screen.getByRole('button', { name: 'Discard all' }))
      return { user, dialog: within(await screen.findByRole('dialog', { name: 'Discard all queued changes?' })) }
    }

    it('asks first and then clears the queue', async () => {
      const { user, dialog } = await openDialog()
      expect(usePendingChangesStore.getState().changes).toHaveLength(1)

      await user.click(dialog.getByRole('button', { name: 'Discard all' }))
      expect(usePendingChangesStore.getState().changes).toHaveLength(0)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('keeps the queue on Cancel', async () => {
      const { user, dialog } = await openDialog()
      await user.click(dialog.getByRole('button', { name: 'Cancel' }))
      expect(usePendingChangesStore.getState().changes).toHaveLength(1)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  describe('the list', () => {
    const { add } = usePendingChangesStore.getState()
    const commands = () => screen.queryAllByText(/^(set|delete) /).map((e) => e.textContent)

    /** Queues each group in an event of its own. */
    async function openList(...groups: Parameters<typeof add>[0][][]) {
      for (const group of groups) {
        group.forEach(add)
        await Promise.resolve()
      }
      const user = userEvent.setup()
      renderWithProviders(<PendingChangesBar />)
      await user.click(screen.getByRole('button', { name: /queued/ }))
      return user
    }

    const edit = [
      { op: { op: 'delete' as const, path: ['system', 'host-name'] }, label: '' },
      { op: { op: 'set' as const, path: ['system', 'host-name'], value: 'r1' }, label: '' },
    ]
    const ssh = [{ op: { op: 'set' as const, path: ['service', 'ssh'] }, label: '' }]

    it('shows and removes what one user action queued as one entry', async () => {
      const user = await openList(edit, ssh)
      expect(screen.getByRole('button', { name: /2 changes queued/ })).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Discard change: system host-name: r1' }))
      expect(usePendingChangesStore.getState().changes.map((c) => c.op)).toEqual([ssh[0].op])
    })

    it('shows the exact commands on request', async () => {
      const user = await openList(edit, ssh)
      expect(commands()).toEqual([])
      await user.click(screen.getByRole('button', { name: 'Show VyOS commands' }))
      expect(commands()).toEqual(['delete system host-name', "set system host-name 'r1'", 'set service ssh'])
    })

    it('uses the words of the page that queued the change', async () => {
      await openList([{ ...ssh[0], summary: { kind: 'new', text: 'SSH access' } }])
      expect(within(screen.getByRole('listitem')).getByText('New')).toBeInTheDocument()
      expect(screen.getByText('SSH access')).toBeInTheDocument()
    })
  })

  describe('changes that need an option the router lacks', () => {
    const problems = () => screen.findByRole('alert', { name: 'VyOS will reject the next commit' })
    const texts = () => usePendingChangesStore.getState().changes.map((c) => c.op.path.join(' '))
    const mtu = ['interfaces', 'ethernet', 'eth0', 'mtu']
    const speed = ['interfaces', 'ethernet', 'eth0', 'speed']

    /** Queues each of these in an event of its own. */
    async function queue(...actions: Parameters<typeof queueChanges>[]) {
      for (const action of actions) {
        queueChanges(...action)
        await Promise.resolve()
      }
      renderWithProviders(<PendingChangesBar />)
    }

    beforeEach(() => routerHas(['interfaces ethernet * mtu', 'system host-name']))

    it('are named, and discarded with all that was queued together with them', async () => {
      await queue(
        [[{ op: 'set', path: ['system', 'host-name', 'r1'] }], { kind: 'changed', text: 'host name' }],
        [
          [
            { op: 'delete', path: mtu },
            { op: 'set', path: speed, value: '1000' },
          ],
          { kind: 'changed', text: 'Ethernet port eth0' },
        ],
        [[{ op: 'set', path: ['service', 'stunnel', 'server', 'a'] }], { kind: 'new', text: 'Stunnel server a' }],
      )
      const alert = await problems()
      expect(alert).toHaveTextContent('Ethernet port eth0: this router has no “interfaces ethernet eth0 speed”.')
      expect(alert).toHaveTextContent('Stunnel server a: this router has no “service”.')
      expect(alert).not.toHaveTextContent('host name')
      expect(alert).toHaveTextContent('everything that was queued together with them')

      await userEvent.click(within(alert).getByRole('button', { name: 'Discard these 2 changes' }))
      expect(texts()).toEqual(['system host-name r1'])
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('never show a value', async () => {
      await queue([[{ op: 'set', path: ['pki', 'key'], value: 'secret' }], { kind: 'new', text: 'key' }])
      expect(await problems()).not.toHaveTextContent('secret')
      expect(screen.getByRole('button', { name: 'Discard this change' })).toBeInTheDocument()
    })

    it.each<[string, Parameters<typeof queueChanges>]>([
      ['a deletion', [[{ op: 'delete', path: ['service', 'stunnel'] }], { kind: 'deleted', text: 'x' }]],
      ['the Config Tree', [[{ op: 'set', path: ['service', 'stunnel'] }], { kind: 'new', text: 'x' }, { anyPath: true }]],
    ])('are not looked for in %s', async (_, action) => {
      await queue(action, [[{ op: 'set', path: speed, value: '10' }], { kind: 'changed', text: 'speed' }])
      expect(await problems()).toHaveTextContent('speed: ')
      expect(screen.getByRole('button', { name: 'Discard this change' })).toBeInTheDocument()
    })

    it('are not known without a list', async () => {
      routerHas(null)
      let loaded = false
      server.events.on('response:mocked', ({ request }) => {
        if (request.url.endsWith('/api/config/options')) loaded = true
      })
      await queue([[{ op: 'set', path: speed, value: '10' }], { kind: 'changed', text: 'speed' }])
      await waitFor(() => expect(loaded).toBe(true))
      server.events.removeAllListeners()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
  })

  it('commits changes and clears the changeset on success', async () => {
    usePendingChangesStore
      .getState()
      .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })
    const user = userEvent.setup()
    renderWithProviders(<PendingChangesBar />)

    await user.click(screen.getByRole('button', { name: /^commit$/i }))

    await waitFor(() => {
      expect(usePendingChangesStore.getState().changes).toHaveLength(0)
    })
  })

  it('invalidates config-tree queries after a successful commit, so every page (Config Tree, Firewall, ...) refetches', async () => {
    const queryClient = createTestQueryClient()
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
    usePendingChangesStore
      .getState()
      .add({ op: { op: 'set', path: ['firewall', 'zone', 'LAN', 'default-action'], value: 'drop' }, label: 'zone' })
    const user = userEvent.setup()
    renderWithProviders(<PendingChangesBar />, { queryClient })

    await user.click(screen.getByRole('button', { name: /^commit$/i }))

    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['config-tree'] })
    })
  })

  it('invalidates every config-derived query after a successful commit', async () => {
    const queryClient = createTestQueryClient()
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
    usePendingChangesStore
      .getState()
      .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })
    const user = userEvent.setup()
    renderWithProviders(<PendingChangesBar />, { queryClient })

    await user.click(screen.getByRole('button', { name: /^commit$/i }))

    await waitFor(() => {
      for (const queryKey of [['config-tree'], ['set-commands'], ['system-info'], ['pki-expiry']]) {
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey })
      }
    })
  })

  it('invalidates config-tree queries after confirming a commit-confirm', async () => {
    server.use(http.post('/api/config/commit', () => HttpResponse.json({ pendingConfirm: true })))
    const queryClient = createTestQueryClient()
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
    usePendingChangesStore
      .getState()
      .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })
    const user = userEvent.setup()
    renderWithProviders(<PendingChangesBar />, { queryClient })

    await user.click(screen.getByRole('button', { name: /^commit$/i }))
    await screen.findByText(/keep these changes/i)
    expect(invalidateSpy).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: /keep changes/i }))

    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['config-tree'] })
    })
  })

  it('keeps changes queued during the confirm window when the commit is kept', async () => {
    server.use(http.post('/api/config/commit', () => HttpResponse.json({ pendingConfirm: true })))
    const store = usePendingChangesStore.getState()
    store.add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })
    const user = userEvent.setup()
    renderWithProviders(<PendingChangesBar />)

    await user.click(screen.getByRole('button', { name: /^commit$/i }))
    await screen.findByText(/keep these changes/i)

    // Queued from another page while the confirm window is open.
    store.add({ op: { op: 'set', path: ['system', 'domain-name'], value: 'example.net' }, label: 'set domain-name' })
    await user.click(screen.getByRole('button', { name: /keep changes/i }))

    await waitFor(() => {
      expect(screen.queryByText(/keep these changes/i)).not.toBeInTheDocument()
    })
    const remaining = usePendingChangesStore.getState().changes
    expect(remaining).toHaveLength(1)
    expect(remaining[0].op.path).toEqual(['system', 'domain-name'])
  })

  it('leaves the confirm panel once the window runs out, keeping the reverted changes pending', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      server.use(http.post('/api/config/commit', () => HttpResponse.json({ pendingConfirm: true })))
      usePendingChangesStore
        .getState()
        .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      renderWithProviders(<PendingChangesBar />)

      await user.click(screen.getByRole('button', { name: /^commit$/i }))
      await screen.findByText(/keep these changes/i)

      await act(async () => {
        await vi.advanceTimersByTimeAsync(91_000)
      })

      expect(screen.queryByText(/keep these changes/i)).not.toBeInTheDocument()
      expect(screen.getByText('Time is up. VyOS is undoing the change.')).toBeInTheDocument()
      expect(screen.getByText(/1 change queued/i)).toBeInTheDocument()
      expect(usePendingChangesStore.getState().changes).toHaveLength(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('counts down the window VyOS reports, not the requested seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      server.use(
        http.post('/api/config/commit', () => HttpResponse.json({ pendingConfirm: true, confirmSeconds: 120 })),
      )
      usePendingChangesStore
        .getState()
        .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      const queryClient = createTestQueryClient()
      const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
      renderWithProviders(<PendingChangesBar />, { queryClient })

      await user.click(screen.getByRole('checkbox', { name: /safe apply/i }))
      await user.click(screen.getByRole('button', { name: /^commit$/i }))
      await screen.findByText(/keep these changes/i)

      await act(async () => {
        await vi.advanceTimersByTimeAsync(100_000)
      })
      expect(screen.getByText(/keep these changes/i)).toBeInTheDocument()

      await act(async () => {
        await vi.advanceTimersByTimeAsync(21_000)
      })
      expect(screen.queryByText(/keep these changes/i)).not.toBeInTheDocument()
      expect(invalidateSpy).not.toHaveBeenCalled()

      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000)
      })
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['system-info'] })
    } finally {
      vi.useRealTimers()
    }
  })

  it('starts the Safe apply seconds from the system info default, clamped to the allowed range', async () => {
    server.use(
      http.get('/api/system/info', () =>
        HttpResponse.json({ hostname: 'r', version: '1', loginBanner: '', safeApplyDefaultSeconds: 45 }),
      ),
    )
    usePendingChangesStore
      .getState()
      .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })
    const user = userEvent.setup()
    renderWithProviders(<PendingChangesBar />)

    await user.click(screen.getByRole('checkbox', { name: /safe apply/i }))
    await waitFor(() => expect(screen.getByRole('spinbutton')).toHaveValue(45))
  })

  it('clamps an out-of-range system info default into the allowed range', async () => {
    server.use(
      http.get('/api/system/info', () =>
        HttpResponse.json({ hostname: 'r', version: '1', loginBanner: '', safeApplyDefaultSeconds: 5000 }),
      ),
    )
    usePendingChangesStore
      .getState()
      .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })
    const user = userEvent.setup()
    renderWithProviders(<PendingChangesBar />)

    await user.click(screen.getByRole('checkbox', { name: /safe apply/i }))
    await waitFor(() => expect(screen.getByRole('spinbutton')).toHaveValue(600))
  })

  it('shows the keep/revert confirm panel when commit-confirm is pending', async () => {
    server.use(
      http.post('/api/config/commit', () => HttpResponse.json({ pendingConfirm: true })),
    )
    usePendingChangesStore
      .getState()
      .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })
    const user = userEvent.setup()
    renderWithProviders(<PendingChangesBar />)

    await user.click(screen.getByRole('button', { name: /^commit$/i }))

    expect(await screen.findByText(/keep these changes/i)).toBeInTheDocument()
  })

  // Regression test: the discard button's aria-label used to be built
  // from PendingChange.label, which every call site constructs from
  // the RAW, unmasked value (e.g. `set ... plaintext-password 'hunter2'`).
  // The visible text correctly masks the value via maskValue(), but the
  // aria-label attribute did not, meaning a secret typed into a form
  // but never committed was readable in the DOM/accessibility tree via
  // "Inspect Element" or a screen reader, even though it looked masked
  // on screen. The aria-label (and the visible text) must both be
  // derived from op+maskValue(), never from the raw label string.
  it('does not leak the raw secret value via aria-label for sensitive fields', async () => {
    usePendingChangesStore.getState().add({
      op: {
        op: 'set',
        path: ['system', 'login', 'user', 'admin', 'authentication', 'plaintext-password'],
        value: 'hunter2-super-secret',
      },
      label: "set system login user admin authentication plaintext-password 'hunter2-super-secret'",
    })
    const user = userEvent.setup()
    renderWithProviders(<PendingChangesBar />)

    await user.click(screen.getByText(/1 change queued/i))
    await user.click(screen.getByRole('button', { name: 'Show VyOS commands' }))
    expect(screen.getAllByText(/••••••••/)).toHaveLength(2)

    const discardRow = screen.getByRole('button', { name: /discard change:/i })
    expect(discardRow.getAttribute('aria-label')).not.toContain('hunter2-super-secret')
    expect(document.body.innerHTML).not.toContain('hunter2-super-secret')
  })

  // Regression test: clearing the confirmSeconds field entirely used
  // to silently produce Number('') === 0, which vyosApi.commit()
  // collapses to `undefined` (0 is falsy), sending no confirm_time at
  // all - i.e. commit-confirm protection silently disabled, with the
  // "Safe apply" checkbox still visibly checked. Given the whole point
  // of this feature is preventing lockout scenarios, that must be
  // impossible to do by accident: an invalid confirmSeconds value must
  // block committing, not silently degrade to "unsafe". Safe apply
  // defaults to unchecked (see PendingChangesBar.tsx), so this test
  // checks it first to construct the "checked" state it's actually
  // named for.
  it('disables committing when "Safe apply" is checked but confirmSeconds is cleared', async () => {
    usePendingChangesStore
      .getState()
      .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })
    const user = userEvent.setup()
    renderWithProviders(<PendingChangesBar />)

    await user.click(screen.getByRole('checkbox', { name: /safe apply/i }))
    const secondsInput = screen.getByRole('spinbutton')
    await user.clear(secondsInput)

    expect(screen.getByRole('button', { name: /^commit$/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /commit & save/i })).toBeDisabled()
  })

  it('disables committing when confirmSeconds is out of the 10-600 range', async () => {
    usePendingChangesStore
      .getState()
      .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })
    const user = userEvent.setup()
    renderWithProviders(<PendingChangesBar />)

    await user.click(screen.getByRole('checkbox', { name: /safe apply/i }))
    const secondsInput = screen.getByRole('spinbutton')
    await user.clear(secondsInput)
    await user.type(secondsInput, '5')

    expect(screen.getByRole('button', { name: /^commit$/i })).toBeDisabled()
  })

  it('re-enables committing once confirmSeconds is a valid value again', async () => {
    usePendingChangesStore
      .getState()
      .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })
    const user = userEvent.setup()
    renderWithProviders(<PendingChangesBar />)

    await user.click(screen.getByRole('checkbox', { name: /safe apply/i }))
    const secondsInput = screen.getByRole('spinbutton')
    await user.clear(secondsInput)
    expect(screen.getByRole('button', { name: /^commit$/i })).toBeDisabled()

    await user.type(secondsInput, '120')
    expect(screen.getByRole('button', { name: /^commit$/i })).not.toBeDisabled()
  })

  // Safe apply defaults to unchecked - no interaction needed to reach
  // the state this test is named for.
  it('does not block committing when "Safe apply" is unchecked, regardless of confirmSeconds', () => {
    usePendingChangesStore
      .getState()
      .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })
    renderWithProviders(<PendingChangesBar />)

    expect(screen.getByRole('button', { name: /^commit$/i })).not.toBeDisabled()
  })

  it('does not block committing when "Safe apply" is checked with a valid confirmSeconds value', async () => {
    usePendingChangesStore
      .getState()
      .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })
    const user = userEvent.setup()
    renderWithProviders(<PendingChangesBar />)

    await user.click(screen.getByRole('checkbox', { name: /safe apply/i }))

    expect(screen.getByRole('button', { name: /^commit$/i })).not.toBeDisabled()
  })

  // Regression test: a failed Save after a successful (non-confirm)
  // commit used to fall into the same generic catch as a failed
  // commit, showing "Failed to apply changes." - misleading, since the
  // commit DID succeed and is already live; only persisting it to disk
  // failed. The pending-changes list must also stay cleared (the
  // commit really did apply), unlike a genuine commit failure.
  it('shows a distinct message when Save fails after Commit succeeds', async () => {
    server.use(http.post('/api/config/save', () => HttpResponse.json({ error: 'disk full' }, { status: 500 })))
    usePendingChangesStore
      .getState()
      .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })
    const user = userEvent.setup()
    renderWithProviders(<PendingChangesBar />)

    // Safe apply defaults to unchecked - no confirm step to click
    // through here.
    await user.click(screen.getByRole('button', { name: /commit & save/i }))

    expect(await screen.findByText(/applied but not saved/i)).toBeInTheDocument()
    expect(screen.getByText(/disk full/i)).toBeInTheDocument()
    await waitFor(() => {
      expect(usePendingChangesStore.getState().changes).toHaveLength(0)
    })
  })

  // Regression test: "Commit & Save" with "Safe apply" checked used to
  // silently drop the "& Save" part entirely - handleKeep (the
  // confirm-step handler) never called api.save(), so clicking
  // "Commit & Save" while Safe apply was on never actually saved
  // anything. Safe apply defaults to unchecked now, so this test
  // explicitly checks it to construct the scenario it's named for.
  it('saves after confirming when "Commit & Save" was clicked with Safe apply on', async () => {
    server.use(http.post('/api/config/commit', () => HttpResponse.json({ pendingConfirm: true })))
    const saveSpy = vi.fn(() => new HttpResponse(null, { status: 204 }))
    server.use(http.post('/api/config/save', saveSpy))
    usePendingChangesStore
      .getState()
      .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })
    const user = userEvent.setup()
    renderWithProviders(<PendingChangesBar />)

    await user.click(screen.getByRole('checkbox', { name: /safe apply/i }))
    await user.click(screen.getByRole('button', { name: /commit & save/i }))
    await screen.findByText(/keep these changes/i)
    await user.click(screen.getByRole('button', { name: /keep changes/i }))

    await waitFor(() => {
      expect(saveSpy).toHaveBeenCalled()
    })
  })

  it('does not save after confirming when only "Commit" (not "Commit & Save") was clicked', async () => {
    server.use(http.post('/api/config/commit', () => HttpResponse.json({ pendingConfirm: true })))
    const saveSpy = vi.fn(() => new HttpResponse(null, { status: 204 }))
    server.use(http.post('/api/config/save', saveSpy))
    usePendingChangesStore
      .getState()
      .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })
    const user = userEvent.setup()
    renderWithProviders(<PendingChangesBar />)

    await user.click(screen.getByRole('button', { name: /^commit$/i }))
    await screen.findByText(/keep these changes/i)
    await user.click(screen.getByRole('button', { name: /keep changes/i }))

    await waitFor(() => {
      expect(usePendingChangesStore.getState().changes).toHaveLength(0)
    })
    expect(saveSpy).not.toHaveBeenCalled()
  })

  // Regression test: VyOS's own config value syntax has no escape
  // mechanism for an embedded single quote, so a value containing one
  // (e.g. a password with an apostrophe) used to sail straight through
  // to commit and fail with a confusing, VyOS-internals-flavored error
  // ("Cannot use the single quote (') character in a value string")
  // instead of being caught client-side with a clear explanation.
  it("disables committing when a pending change's value contains a single quote", async () => {
    usePendingChangesStore.getState().add({
      op: {
        op: 'set',
        path: ['system', 'login', 'user', 'alice', 'authentication', 'plaintext-password'],
        value: "it's-a-secret",
      },
      label: 'set password',
    })
    renderWithProviders(<PendingChangesBar />)

    expect(screen.getByRole('button', { name: /^commit$/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /commit & save/i })).toBeDisabled()
    expect(screen.getByText(/can't contain/i)).toBeInTheDocument()
  })

  it('highlights the specific pending change containing a single quote', async () => {
    usePendingChangesStore.getState().add({
      op: { op: 'set', path: ['system', 'host-name'], value: "o'brien-router" },
      label: 'set host-name',
    })
    const user = userEvent.setup()
    renderWithProviders(<PendingChangesBar />)

    await user.click(screen.getByRole('button', { name: /1 change queued/i }))

    expect(screen.getByText(/contains an unsupported single quote/i)).toBeInTheDocument()
  })

  // Regression test: a handful of form producers (such as
  // haVrrpForm.ts's vrrpGroupToOps) embed user-typed text directly into a
  // *path* segment - a tag-node value like `network <prefix>` or
  // `address <addr>` - rather than a scalar leaf's `value` field, so
  // the resulting op has no `value` at all for the offending text.
  // The value-only check above couldn't see a quote in that case.
  it("disables committing when a pending change's path (not value) contains a single quote", async () => {
    usePendingChangesStore.getState().add({
      op: {
        op: 'set',
        path: ['protocols', 'bgp', 'address-family', 'ipv4-unicast', 'network', "10.0.0.0/24'"],
      },
      label: 'add network',
    })
    renderWithProviders(<PendingChangesBar />)

    expect(screen.getByRole('button', { name: /^commit$/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /commit & save/i })).toBeDisabled()
    expect(screen.getByText(/can't contain/i)).toBeInTheDocument()
  })

  it('does not block committing when no pending change contains a single quote', async () => {
    usePendingChangesStore
      .getState()
      .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'router1' }, label: 'set host-name' })
    renderWithProviders(<PendingChangesBar />)

    expect(screen.getByRole('button', { name: /^commit$/i })).not.toBeDisabled()
  })

  it('re-enables committing once the offending change is discarded', async () => {
    usePendingChangesStore.getState().add({
      op: { op: 'set', path: ['system', 'host-name'], value: "o'brien-router" },
      label: 'set host-name',
    })
    renderWithProviders(<PendingChangesBar />)
    expect(screen.getByRole('button', { name: /^commit$/i })).toBeDisabled()

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Discard all' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Discard all' }))

    expect(usePendingChangesStore.getState().changes).toHaveLength(0)
  })

  it('says that the change of someone else waits for its confirmation, and keeps the queue', async () => {
    const error = 'Nothing was changed, because another change on this router still waits for its confirmation.'
    server.use(http.post('/api/config/commit', () => HttpResponse.json({ error }, { status: 409 })))
    usePendingChangesStore
      .getState()
      .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'x' }, label: 'host name' })
    const user = userEvent.setup()
    renderWithProviders(<PendingChangesBar />)
    await user.click(screen.getByRole('button', { name: 'Commit' }))
    expect(await screen.findByText(error)).toBeInTheDocument()
    expect(screen.getByText('1 change queued')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Commit' })).toBeEnabled()
    expect(useUnsavedCommitStore.getState().committedChanges).toEqual([])
  })

  it('shows an error message when commit fails', async () => {
    server.use(
      http.post('/api/config/commit', () =>
        HttpResponse.json({ error: 'Protocol must be defined if specifying a port' }, { status: 422 }),
      ),
    )
    usePendingChangesStore
      .getState()
      .add({ op: { op: 'set', path: ['firewall'], value: 'x' }, label: 'firewall' })
    const user = userEvent.setup()
    renderWithProviders(<PendingChangesBar />)

    await user.click(screen.getByRole('button', { name: /^commit$/i }))

    expect(await screen.findByText(/protocol must be defined/i)).toBeInTheDocument()
  })

  describe('committed but not saved', () => {
    it('shows a persistent message after a plain Commit (no Save)', async () => {
      usePendingChangesStore
        .getState()
        .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })
      const user = userEvent.setup()
      renderWithProviders(<PendingChangesBar />)

      await user.click(screen.getByRole('button', { name: /^commit$/i }))

      expect(await screen.findByText(/committed but not saved/i)).toBeInTheDocument()
      expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(1)
    })

    it('does not show the message after "Commit & Save"', async () => {
      usePendingChangesStore
        .getState()
        .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })
      const user = userEvent.setup()
      renderWithProviders(<PendingChangesBar />)

      // Safe apply defaults to unchecked - no confirm step to click
      // through here.
      await user.click(screen.getByRole('button', { name: /commit & save/i }))

      await waitFor(() => {
        expect(usePendingChangesStore.getState().changes).toHaveLength(0)
      })
      expect(screen.queryByText(/committed but not saved/i)).not.toBeInTheDocument()
      expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(0)
    })

    it('lists the actual committed changes, collapsed by default', async () => {
      useUnsavedCommitStore.setState({
        committedChanges: [
          { id: 'c1', op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' },
        ],
      })
      const user = userEvent.setup()
      renderWithProviders(<PendingChangesBar />)
      await screen.findByText(/committed but not saved/i)

      expect(screen.queryByText('system host-name')).not.toBeInTheDocument()

      await user.click(screen.getByText(/committed but not saved/i))

      expect(screen.getByText(/system host-name/)).toBeInTheDocument()
    })

    it('clicking Save clears the message on success', async () => {
      useUnsavedCommitStore.setState({
        committedChanges: [{ id: 'c1', op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: '' }],
      })
      const user = userEvent.setup()
      renderWithProviders(<PendingChangesBar />)
      await screen.findByText(/committed but not saved/i)

      await user.click(screen.getByRole('button', { name: 'Save configuration' }))

      await waitFor(() => {
        expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(0)
      })
      expect(screen.queryByText(/committed but not saved/i)).not.toBeInTheDocument()
    })

    it('shows an error (via the existing dismissible error bar) when Save fails', async () => {
      server.use(http.post('/api/config/save', () => HttpResponse.json({ error: 'disk full' }, { status: 500 })))
      useUnsavedCommitStore.setState({
        committedChanges: [{ id: 'c1', op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: '' }],
      })
      const user = userEvent.setup()
      renderWithProviders(<PendingChangesBar />)
      await screen.findByText(/committed but not saved/i)

      await user.click(screen.getByRole('button', { name: 'Save configuration' }))

      expect(await screen.findByText(/disk full/i)).toBeInTheDocument()
      // Must still be present - the config really is unsaved - so
      // dismissing this transient error falls through to the
      // persistent message again rather than vanishing entirely.
      expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(1)

      await user.click(screen.getByRole('button', { name: /dismiss/i }))
      expect(await screen.findByText(/committed but not saved/i)).toBeInTheDocument()
    })

    it('"Mark as saved" clears the message without calling the save API', async () => {
      const saveSpy = vi.fn(() => new HttpResponse(null, { status: 204 }))
      server.use(http.post('/api/config/save', saveSpy))
      useUnsavedCommitStore.setState({
        committedChanges: [{ id: 'c1', op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: '' }],
      })
      const user = userEvent.setup()
      renderWithProviders(<PendingChangesBar />)
      await screen.findByText(/committed but not saved/i)

      await user.click(screen.getByRole('button', { name: 'Mark as saved' }))
      expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(1)
      await user.click(
        within(await screen.findByRole('dialog', { name: 'Mark as saved?' })).getByRole('button', { name: 'Mark as saved' }),
      )

      expect(screen.queryByText(/committed but not saved/i)).not.toBeInTheDocument()
      expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(0)
      expect(saveSpy).not.toHaveBeenCalled()
    })

    it('keeps the flag true if Save fails after confirming a commit-confirm without "& Save"', async () => {
      server.use(http.post('/api/config/commit', () => HttpResponse.json({ pendingConfirm: true })))
      usePendingChangesStore
        .getState()
        .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })
      const user = userEvent.setup()
      renderWithProviders(<PendingChangesBar />)

      await user.click(screen.getByRole('button', { name: /^commit$/i }))
      await screen.findByText(/keep these changes/i)
      await user.click(screen.getByRole('button', { name: /keep changes/i }))

      expect(await screen.findByText(/committed but not saved/i)).toBeInTheDocument()
      expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(1)
    })

    it('accumulates across multiple commits made without an intervening save', async () => {
      usePendingChangesStore
        .getState()
        .add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'set host-name' })
      const user = userEvent.setup()
      renderWithProviders(<PendingChangesBar />)
      await user.click(screen.getByRole('button', { name: /^commit$/i }))
      await screen.findByText(/1 change committed but not saved/i)

      // The already-rendered bar reacts to the store directly - no
      // need to render a second instance.
      usePendingChangesStore
        .getState()
        .add({ op: { op: 'set', path: ['system', 'name-server'], value: '1.1.1.1' }, label: 'set name-server' })
      await user.click(await screen.findByRole('button', { name: /^commit$/i }))

      expect(await screen.findByText(/2 changes committed but not saved/i)).toBeInTheDocument()
    })
  })

  it('moves the focus on when what had it is discarded', async () => {
    for (const name of ['a', 'b', 'c']) {
      queueChanges([{ op: 'set', path: ['x', name] }], { kind: 'new', text: name })
      // What is queued at once is one change.
      await Promise.resolve()
    }
    const user = userEvent.setup()
    renderWithProviders(
      <>
        <main id="content" tabIndex={-1} />
        <PendingChangesBar />
      </>,
    )
    const discard = (name: string) => screen.getByRole('button', { name: `Discard change: ${name}` })
    await user.click(screen.getByRole('button', { name: /3 changes? queued/ }))
    await user.click(discard('b'))
    expect(discard('c')).toHaveFocus()
    await user.click(discard('c'))
    expect(discard('a')).toHaveFocus()
    await user.click(discard('a'))
    expect(screen.getByRole('main')).toHaveFocus()

    act(() => queueChanges([{ op: 'set', path: ['x', 'd'] }], { kind: 'new', text: 'd' }))
    await user.click(screen.getByRole('button', { name: 'Discard all' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Discard all' }))
    expect(screen.getByRole('main')).toHaveFocus()
  })

  describe('rollback', () => {
    async function rollBack(user: ReturnType<typeof userEvent.setup>) {
      await user.click(screen.getByRole('button', { name: 'Roll back' }))
      const dialog = within(screen.getByRole('dialog', { name: 'Roll back to the saved configuration?' }))
      await user.click(dialog.getByRole('button', { name: 'Roll back' }))
    }

    beforeEach(() => {
      useUnsavedCommitStore.setState({
        committedChanges: [{ id: 'c1', op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: '' }],
      })
    })

    it('discards the committed changes and invalidates config queries on success', async () => {
      const queryClient = createTestQueryClient()
      const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
      server.use(http.post('/api/config/rollback', () => HttpResponse.json({ pendingConfirm: false })))
      const user = userEvent.setup()
      renderWithProviders(<PendingChangesBar />, { queryClient })
      await screen.findByText(/committed but not saved/i)

      await rollBack(user)

      await waitFor(() => {
        expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(0)
      })
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['config-tree'] })
    })

    it('asks first, and does nothing after Cancel', async () => {
      const requested = vi.fn()
      server.use(
        http.post('/api/config/rollback', () => {
          requested()
          return HttpResponse.json({ pendingConfirm: true })
        }),
      )
      const user = userEvent.setup()
      renderWithProviders(<PendingChangesBar />)
      await user.click(await screen.findByRole('button', { name: 'Roll back' }))
      const dialog = screen.getByRole('dialog', { name: 'Roll back to the saved configuration?' })
      expect(dialog).toHaveTextContent(/committed but not saved is discarded. You then have \d+ seconds/)
      const cancel = within(dialog).getByRole('button', { name: 'Cancel' })
      await waitFor(() => expect(cancel).toHaveFocus())
      await user.click(cancel)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(requested).not.toHaveBeenCalled()
    })

    it('always requests a commit-confirm window, and shows a rollback-specific confirm prompt', async () => {
      let requestedConfirmSeconds: number | undefined
      server.use(
        http.post('/api/config/rollback', async ({ request }) => {
          const body = (await request.json()) as { confirmSeconds?: number }
          requestedConfirmSeconds = body.confirmSeconds
          return HttpResponse.json({ pendingConfirm: true })
        }),
      )
      const user = userEvent.setup()
      renderWithProviders(<PendingChangesBar />)
      await screen.findByText(/committed but not saved/i)

      await rollBack(user)

      expect(await screen.findByText(/keep this rollback\?/i)).toBeInTheDocument()
      expect(requestedConfirmSeconds).toBeGreaterThan(0)
    })

    it('confirming a rollback clears the committed changes and invalidates config queries', async () => {
      server.use(http.post('/api/config/rollback', () => HttpResponse.json({ pendingConfirm: true })))
      const queryClient = createTestQueryClient()
      const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
      const user = userEvent.setup()
      renderWithProviders(<PendingChangesBar />, { queryClient })
      await screen.findByText(/committed but not saved/i)

      await rollBack(user)
      await screen.findByText(/keep this rollback\?/i)
      await user.click(screen.getByRole('button', { name: /keep this rollback/i }))

      await waitFor(() => {
        expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(0)
      })
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['config-tree'] })
    })

    it('shows an error when the rollback request fails', async () => {
      server.use(http.post('/api/config/rollback', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
      const user = userEvent.setup()
      renderWithProviders(<PendingChangesBar />)
      await screen.findByText(/committed but not saved/i)

      await rollBack(user)

      expect(await screen.findByText(/unreachable/i)).toBeInTheDocument()
    })
  })
})
