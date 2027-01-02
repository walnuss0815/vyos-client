import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { server } from '../../test/mocks/server'
import { createTestQueryClient, renderWithProviders } from '../../test/testUtils'
import { useConfirmWindowStore } from '../../store/confirmWindow'
import { useUnsavedCommitStore } from '../../store/unsavedCommit'
import PowerPage from './PowerPage'

beforeEach(() => {
  localStorage.clear()
  useUnsavedCommitStore.setState({ committedChanges: [] })
  useConfirmWindowStore.setState({ window: null })
})

describe('PowerPage - reboot', () => {
  it('asks first, then sends the reboot command', async () => {
    const user = userEvent.setup()
    let rebootCallCount = 0
    server.use(http.post('/api/system/reboot', () => {
      rebootCallCount++
      return new HttpResponse(null, { status: 204 })
    }))
    renderWithProviders(<PowerPage />)

    await user.click(screen.getByRole('button', { name: 'Reboot' }))
    expect(screen.getByRole('dialog', { name: 'Reboot the router?' })).toBeInTheDocument()
    expect(rebootCallCount).toBe(0)

    await user.click(screen.getByRole('button', { name: 'Reboot now' }))
    await waitFor(() => expect(rebootCallCount).toBe(1))
    expect(await screen.findByText(/router is restarting/i)).toBeInTheDocument()
  })

  it('shows an error message when the reboot request fails', async () => {
    const user = userEvent.setup()
    server.use(
      http.post('/api/system/reboot', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })),
    )
    renderWithProviders(<PowerPage />)

    await user.click(screen.getByRole('button', { name: 'Reboot' }))
    await user.click(screen.getByRole('button', { name: 'Reboot now' }))

    expect(await screen.findByText(/unreachable/i)).toBeInTheDocument()
  })

  it('says if the next start brings another version of VyOS', async () => {
    const user = userEvent.setup()
    const image = (name: string, isRunning: boolean) => ({ name, isRunning, isDefaultBoot: !isRunning })
    server.use(
      http.get('/api/system/images', () =>
        HttpResponse.json({ images: [image('2026.02', true), image('2026.11', false)], install: null }),
      ),
    )
    renderWithProviders(<PowerPage />)
    for (const name of ['Reboot', 'Power off']) {
      await user.click(screen.getByRole('button', { name }))
      expect(await screen.findByText(/runs 2026\.02 now, and starts 2026\.11 next/)).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Cancel' }))
    }
  })

  it.each([
    ['waits for an install of VyOS', undefined],
    ['allows a restart if the installer hangs', 'The installer of VyOS hangs'],
  ])('%s', async (_, error) => {
    const user = userEvent.setup()
    let install: object | null = { since: '2027-01-02T10:00:00Z', running: true, error }
    server.use(
      http.get('/api/system/info', () => HttpResponse.json({ hostname: 'router1', version: '2026.02' })),
      http.get('/api/system/images', () =>
        HttpResponse.json({ images: [{ name: '2026.02', isRunning: true, isDefaultBoot: true }], install }),
      ),
    )
    renderWithProviders(<PowerPage />)
    for (const [name, now] of [['Reboot', 'Reboot now'], ['Power off', 'Power off now']]) {
      await user.click(screen.getByRole('button', { name }))
      const field = screen.queryByLabelText(/host name of the router/i)
      if (field) await user.type(field, 'router1')
      const button = screen.getByRole('button', { name: now })
      if (error) {
        await waitFor(() => expect(button).toBeEnabled())
        expect(screen.queryByText(/is installing an image/)).not.toBeInTheDocument()
      } else {
        expect(await screen.findByText(/is installing an image/)).toBeInTheDocument()
        expect(button).toBeDisabled()
      }
      await user.click(screen.getByRole('button', { name: 'Cancel' }))
    }
    if (error) return
    // It is over while the question is open.
    await user.click(screen.getByRole('button', { name: 'Reboot' }))
    expect(screen.getByRole('button', { name: 'Reboot now' })).toBeDisabled()
    install = null
    await waitFor(() => expect(screen.getByRole('button', { name: 'Reboot now' })).toBeEnabled(), { timeout: 5_000 })
  })

  it('warns about committed changes that are not saved, on the page only at Save and again in the question', async () => {
    const c = (id: string) => ({ id, op: { op: 'set' as const, path: ['system', 'host-name'], value: id }, label: id })
    useUnsavedCommitStore.setState({ committedChanges: [c('a'), c('b')] })
    renderWithProviders(<PowerPage />)
    const warning = /2 committed changes aren't saved and will be lost/i
    expect(screen.getAllByText(warning)).toHaveLength(1)
    expect(screen.getByRole('alert')).toHaveTextContent(warning)

    await userEvent.click(screen.getByRole('button', { name: 'Reboot' }))
    expect(within(screen.getByRole('dialog')).getByText(warning)).toBeInTheDocument()
  })

  it('does not warn when nothing committed is unsaved', () => {
    renderWithProviders(<PowerPage />)
    expect(screen.queryByText(/aren't saved and will be lost|isn't saved and will be lost/i)).not.toBeInTheDocument()
  })
})

describe('PowerPage - poweroff', () => {
  it('disables the confirm button until the router hostname is typed exactly', async () => {
    const user = userEvent.setup()
    let poweroffCallCount = 0
    server.use(
      http.get('/api/system/info', () => HttpResponse.json({ hostname: 'router1', version: '1.5-rolling' })),
      http.post('/api/system/poweroff', () => {
        poweroffCallCount++
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderWithProviders(<PowerPage />)

    await user.click(screen.getByRole('button', { name: 'Power off' }))
    expect(await screen.findByText('Enter router1 to confirm.')).toBeInTheDocument()
    const confirmButton = screen.getByRole('button', { name: 'Power off now' })
    expect(confirmButton).toBeDisabled()

    await user.type(screen.getByLabelText(/host name of the router/i), 'wrong-name')
    expect(confirmButton).toBeDisabled()
    expect(poweroffCallCount).toBe(0)

    await user.clear(screen.getByLabelText(/host name of the router/i))
    await user.type(screen.getByLabelText(/host name of the router/i), 'router1')
    expect(confirmButton).not.toBeDisabled()

    await user.click(confirmButton)
    await waitFor(() => expect(poweroffCallCount).toBe(1))
    expect(await screen.findByText(/router is shutting down/i)).toBeInTheDocument()
  })

  it('shows an error message when the poweroff request fails', async () => {
    const user = userEvent.setup()
    server.use(
      http.get('/api/system/info', () => HttpResponse.json({ hostname: 'router1', version: '1.5-rolling' })),
      http.post('/api/system/poweroff', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })),
    )
    renderWithProviders(<PowerPage />)

    await user.click(screen.getByRole('button', { name: 'Power off' }))
    await screen.findByLabelText(/host name of the router/i)
    await user.type(screen.getByLabelText(/host name of the router/i), 'router1')
    await user.click(screen.getByRole('button', { name: 'Power off now' }))

    expect(await screen.findByText(/unreachable/i)).toBeInTheDocument()
  })

  it('closes the modal on cancel without powering off', async () => {
    const user = userEvent.setup()
    let poweroffCallCount = 0
    server.use(
      http.get('/api/system/info', () => HttpResponse.json({ hostname: 'router1', version: '1.5-rolling' })),
      http.post('/api/system/poweroff', () => {
        poweroffCallCount++
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderWithProviders(<PowerPage />)

    await user.click(screen.getByRole('button', { name: 'Power off' }))
    await screen.findByRole('dialog')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(poweroffCallCount).toBe(0)
  })
})

describe('PowerPage - save configuration', () => {
  it('is always available and repeatable, independent of any pending changes', async () => {
    const user = userEvent.setup()
    let saveCallCount = 0
    server.use(
      http.post('/api/config/save', () => {
        saveCallCount++
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderWithProviders(<PowerPage />)

    await user.click(screen.getByRole('button', { name: 'Save now' }))
    await waitFor(() => expect(saveCallCount).toBe(1))
    expect(await screen.findByText(/configuration saved/i)).toBeInTheDocument()

    // Repeatable - unlike Reboot/Poweroff, a successful save doesn't
    // permanently replace the button with a done-state message.
    await user.click(screen.getByRole('button', { name: 'Save now' }))
    await waitFor(() => expect(saveCallCount).toBe(2))
  })

  it('clears a pending "committed but not saved" flag on success', async () => {
    server.use(http.post('/api/config/save', () => new HttpResponse(null, { status: 204 })))
    useUnsavedCommitStore.setState({
      committedChanges: [{ id: 'c1', op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: '' }],
    })
    const user = userEvent.setup()
    renderWithProviders(<PowerPage />)

    await user.click(screen.getByRole('button', { name: 'Save now' }))

    await waitFor(() => {
      expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(0)
    })
  })

  it('shows an error message when the save request fails', async () => {
    const user = userEvent.setup()
    server.use(http.post('/api/config/save', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<PowerPage />)

    await user.click(screen.getByRole('button', { name: 'Save now' }))

    expect(await screen.findByText(/unreachable/i)).toBeInTheDocument()
  })
})

describe('PowerPage - rollback', () => {
  it('asks first, then always requests a commit-confirm window', async () => {
    const user = userEvent.setup()
    let requestedConfirmSeconds: number | undefined
    server.use(
      http.post('/api/config/rollback', async ({ request }) => {
        const body = (await request.json()) as { confirmSeconds?: number }
        requestedConfirmSeconds = body.confirmSeconds
        return HttpResponse.json({ pendingConfirm: false })
      }),
    )
    renderWithProviders(<PowerPage />)

    await user.click(screen.getByRole('button', { name: 'Roll back' }))
    expect(screen.getByRole('dialog', { name: 'Roll back to the saved configuration?' })).toBeInTheDocument()
    expect(requestedConfirmSeconds).toBeUndefined()

    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Roll back' }))
    expect(await screen.findByText(/rolled back to the last saved configuration/i)).toBeInTheDocument()
    expect(requestedConfirmSeconds).toBeGreaterThan(0)
  })

  it('invalidates config queries after a rollback and after keeping one', async () => {
    const queryClient = createTestQueryClient()
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
    server.use(http.post('/api/config/rollback', () => HttpResponse.json({ pendingConfirm: true })))
    const user = userEvent.setup()
    renderWithProviders(<PowerPage />, { queryClient })

    await user.click(screen.getByRole('button', { name: 'Roll back' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Roll back' }))
    await user.click(await screen.findByRole('button', { name: /keep this rollback/i }))
    await screen.findByText(/rolled back to the last saved configuration/i)

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['config-tree'] })
  })

  it('invalidates config queries after an immediate rollback', async () => {
    const queryClient = createTestQueryClient()
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
    server.use(http.post('/api/config/rollback', () => HttpResponse.json({ pendingConfirm: false })))
    const user = userEvent.setup()
    renderWithProviders(<PowerPage />, { queryClient })

    await user.click(screen.getByRole('button', { name: 'Roll back' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Roll back' }))
    await screen.findByText(/rolled back to the last saved configuration/i)

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['config-tree'] })
  })

  it('clears a pending "committed but not saved" flag on success', async () => {
    server.use(http.post('/api/config/rollback', () => HttpResponse.json({ pendingConfirm: false })))
    useUnsavedCommitStore.setState({
      committedChanges: [{ id: 'c1', op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: '' }],
    })
    const user = userEvent.setup()
    renderWithProviders(<PowerPage />)

    await user.click(screen.getByRole('button', { name: 'Roll back' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Roll back' }))

    await waitFor(() => {
      expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(0)
    })
  })

  it('shows a "Keep this rollback" prompt when VyOS starts a commit-confirm timer, then confirms it', async () => {
    server.use(
      http.post('/api/config/rollback', () => HttpResponse.json({ pendingConfirm: true })),
      http.post('/api/config/commit/confirm', () => new HttpResponse(null, { status: 204 })),
    )
    const user = userEvent.setup()
    renderWithProviders(<PowerPage />)

    await user.click(screen.getByRole('button', { name: 'Roll back' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Roll back' }))

    const keepButton = await screen.findByRole('button', { name: /keep this rollback/i })
    await user.click(keepButton)

    expect(await screen.findByText(/rolled back to the last saved configuration/i)).toBeInTheDocument()
  })

  it('counts down the window VyOS reports, then blocks another rollback while VyOS undoes it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      server.use(
        http.post('/api/config/rollback', () => HttpResponse.json({ pendingConfirm: true, confirmSeconds: 120 })),
      )
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      renderWithProviders(<PowerPage />)

      await user.click(screen.getByRole('button', { name: 'Roll back' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Roll back' }))
      await screen.findByRole('button', { name: /keep this rollback/i })
      expect(screen.getByText(/\ds left/)).toBeInTheDocument()

      await act(async () => {
        await vi.advanceTimersByTimeAsync(100_000)
      })
      expect(screen.getByRole('button', { name: /keep this rollback/i })).toBeInTheDocument()

      await act(async () => {
        await vi.advanceTimersByTimeAsync(21_000)
      })
      expect(screen.queryByRole('button', { name: /keep this rollback/i })).not.toBeInTheDocument()
      expect(screen.getAllByText('Time is up. VyOS is undoing the change.')).not.toHaveLength(0)
      expect(screen.getByRole('button', { name: 'Roll back' })).toBeDisabled()

      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000)
      })
      expect(screen.queryByText(/time is up/i)).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Roll back' })).toBeEnabled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows an error message when the rollback request fails', async () => {
    const user = userEvent.setup()
    server.use(http.post('/api/config/rollback', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<PowerPage />)

    await user.click(screen.getByRole('button', { name: 'Roll back' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Roll back' }))

    expect(await screen.findByText(/unreachable/i)).toBeInTheDocument()
  })
})
