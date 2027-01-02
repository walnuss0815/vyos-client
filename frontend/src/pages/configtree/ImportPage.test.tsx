import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { server } from '../../test/mocks/server'
import { createTestQueryClient, renderWithProviders } from '../../test/testUtils'
import { useConfirmWindowStore } from '../../store/confirmWindow'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { useUnsavedCommitStore } from '../../store/unsavedCommit'
import ImportPage from './ImportPage'

function makeFile(content: string, name = 'config.txt') {
  return new File([content], name, { type: 'text/plain' })
}

beforeEach(() => {
  localStorage.clear()
  usePendingChangesStore.setState({ changes: [] })
  useUnsavedCommitStore.setState({ committedChanges: [] })
  useConfirmWindowStore.setState({ window: null })
  server.use(http.post('/api/config/import', () => HttpResponse.json({ pendingConfirm: false })))
})

describe('ImportPage', () => {
  it('disables the import button until a file is chosen', () => {
    renderWithProviders(<ImportPage />)
    expect(screen.getByRole('button', { name: /import configuration/i })).toBeDisabled()
  })

  it('imports a merge by default once a file is chosen', async () => {
    const user = userEvent.setup()
    let receivedBody: unknown
    server.use(
      http.post('/api/config/import', async ({ request }) => {
        receivedBody = await request.json()
        return HttpResponse.json({ pendingConfirm: false })
      }),
    )
    renderWithProviders(<ImportPage />)

    const input = screen.getByLabelText(/configuration file/i)
    await user.upload(input, makeFile("set system host-name 'r1'\n"))

    const importButton = screen.getByRole('button', { name: /import configuration/i })
    await waitFor(() => expect(importButton).not.toBeDisabled())
    await user.click(importButton)
    await user.click(screen.getByRole('button', { name: 'Import now' }))

    expect(await screen.findByText(/imported successfully/i)).toBeInTheDocument()
    expect(receivedBody).toMatchObject({ mode: 'merge', content: "set system host-name 'r1'\n" })
  })

  it('says how VyOS reads a file without a version, but only for a merge', async () => {
    const NOTE = /has no version line, so it is read as a file for the version of VyOS that runs on this router/
    const user = userEvent.setup()
    renderWithProviders(<ImportPage />)
    const input = screen.getByLabelText(/configuration file/i)
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument()
    await user.upload(input, makeFile('system {\n}\n'))
    expect(await screen.findByText(NOTE)).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /full replace/i }))
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: /merge/i }))
    await user.upload(input, makeFile('system {\n}\n// vyos-config-version: "system@33"\n// Release version: 2026.02\n'))
    await waitFor(() => expect(screen.queryByText(NOTE)).not.toBeInTheDocument())
  })

  it('invalidates every config-derived query after an import', async () => {
    const queryClient = createTestQueryClient()
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
    const user = userEvent.setup()
    renderWithProviders(<ImportPage />, { queryClient })

    await user.upload(screen.getByLabelText(/configuration file/i), makeFile("set system host-name 'r1'\n"))
    const importButton = screen.getByRole('button', { name: /import configuration/i })
    await waitFor(() => expect(importButton).not.toBeDisabled())
    await user.click(importButton)
    await user.click(screen.getByRole('button', { name: 'Import now' }))
    await screen.findByText(/imported successfully/i)

    for (const queryKey of [['config-tree'], ['set-commands'], ['system-info'], ['pki-expiry']]) {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey })
    }
  })

  it('warns in load mode that queued changes were made against the current configuration', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ImportPage />)
    await user.click(screen.getByRole('radio', { name: /full replace/i }))
    expect(screen.queryByText(/queued change/i)).not.toBeInTheDocument()

    // Counted like in the commit bar: everything from one action is one change.
    const store = usePendingChangesStore.getState()
    await act(async () => {
      store.add({ op: { op: 'delete', path: ['system', 'host-name'] }, label: 'a' })
      store.add({ op: { op: 'set', path: ['system', 'host-name'], value: 'r1' }, label: 'a' })
      await Promise.resolve()
      store.add({ op: { op: 'set', path: ['system', 'domain-name'], value: 'x.net' }, label: 'b' })
    })

    expect(
      screen.getByText(
        /2 queued changes were made against the current configuration; review or discard them after importing\./,
      ),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /merge/i }))
    expect(screen.queryByText(/queued change/i)).not.toBeInTheDocument()
  })

  it('records a merge import as committed but not saved', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ImportPage />)

    await user.upload(screen.getByLabelText(/configuration file/i), makeFile("set system host-name 'r1'\n"))
    const importButton = screen.getByRole('button', { name: /import configuration/i })
    await waitFor(() => expect(importButton).not.toBeDisabled())
    await user.click(importButton)
    await user.click(screen.getByRole('button', { name: 'Import now' }))
    await screen.findByText(/imported successfully/i)

    const committed = useUnsavedCommitStore.getState().committedChanges
    expect(committed).toHaveLength(1)
    expect(committed[0].label).toBe('import (merge)')
  })

  it('asks before a merge, which is applied at once, and imports nothing after Cancel', async () => {
    const user = userEvent.setup()
    const imports = vi.fn()
    server.use(
      http.post('/api/config/import', () => {
        imports()
        return HttpResponse.json({ pendingConfirm: false })
      }),
    )
    renderWithProviders(<ImportPage />)

    await user.upload(screen.getByLabelText(/configuration file/i), makeFile('interfaces {\n}\n'))
    await user.click(screen.getByRole('button', { name: /import configuration/i }))
    expect(screen.getByRole('dialog', { name: 'Import the configuration?' })).toHaveTextContent('added to the running configuration at once')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(imports).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: /import configuration/i }))
    await user.click(screen.getByRole('button', { name: 'Import now' }))
    expect(await screen.findByText(/imported successfully/i)).toBeInTheDocument()
    expect(imports).toHaveBeenCalledTimes(1)
  })

  it('keeps the error of a merge on the page, and clears it with the next try', async () => {
    const user = userEvent.setup()
    let fails = true
    server.use(
      http.post('/api/config/import', () =>
        fails ? HttpResponse.json({ error: 'malformed config' }, { status: 422 }) : HttpResponse.json({ pendingConfirm: false }),
      ),
    )
    renderWithProviders(<ImportPage />)
    await user.upload(screen.getByLabelText(/configuration file/i), makeFile('interfaces {\n}\n'))
    await user.click(screen.getByRole('button', { name: /import configuration/i }))
    await user.click(screen.getByRole('button', { name: 'Import now' }))
    // The dialog is closed, and the error is not lost with it.
    expect(await screen.findByText(/malformed config/)).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /full replace/i }))
    expect(screen.getByText(/malformed config/)).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /merge/i }))

    fails = false
    await user.click(screen.getByRole('button', { name: /import configuration/i }))
    await user.click(screen.getByRole('button', { name: 'Import now' }))
    expect(await screen.findByText(/imported successfully/i)).toBeInTheDocument()
    expect(screen.queryByText(/malformed config/)).not.toBeInTheDocument()
  })

  it('locks the mode, the file and the button while it imports', async () => {
    const user = userEvent.setup()
    let finish = () => {}
    server.use(
      http.post('/api/config/import', async () => {
        await new Promise<void>((resolve) => (finish = resolve))
        return HttpResponse.json({ pendingConfirm: false })
      }),
    )
    renderWithProviders(<ImportPage />)
    await user.upload(screen.getByLabelText(/configuration file/i), makeFile('interfaces {\n}\n'))
    await user.click(screen.getByRole('button', { name: /import configuration/i }))
    await user.click(screen.getByRole('button', { name: 'Import now' }))
    await waitFor(() => expect(screen.getByLabelText(/configuration file/i)).toBeDisabled())
    expect(screen.getByRole('radio', { name: /full replace/i })).toBeDisabled()
    expect(screen.getByRole('radio', { name: /merge/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /import configuration/i })).toBeDisabled()
    finish()
    expect(await screen.findByText(/imported successfully/i)).toBeInTheDocument()
  })

  it('records a load import as committed but not saved once the commit is kept', async () => {
    server.use(http.post('/api/config/import', () => HttpResponse.json({ pendingConfirm: true })))
    const user = userEvent.setup()
    renderWithProviders(<ImportPage />)

    await user.upload(screen.getByLabelText(/configuration file/i), makeFile("set system host-name 'r1'\n"))
    await user.click(screen.getByRole('radio', { name: /full replace/i }))
    await user.click(screen.getByRole('checkbox', { name: /i understand/i }))
    await user.click(screen.getByRole('button', { name: /import configuration/i }))
    await screen.findByText(/keep this imported configuration/i)
    expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: /keep changes/i }))
    await screen.findByText(/imported successfully/i)

    const committed = useUnsavedCommitStore.getState().committedChanges
    expect(committed).toHaveLength(1)
    expect(committed[0].label).toBe('import (load)')
  })

  it('leaves the confirm panel once the window runs out', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      server.use(http.post('/api/config/import', () => HttpResponse.json({ pendingConfirm: true })))
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      renderWithProviders(<ImportPage />)

      await user.upload(screen.getByLabelText(/configuration file/i), makeFile("set system host-name 'r1'\n"))
      const importButton = screen.getByRole('button', { name: /import configuration/i })
      await waitFor(() => expect(importButton).not.toBeDisabled())
      await user.click(importButton)
      await user.click(screen.getByRole('button', { name: 'Import now' }))
      await screen.findByText(/keep this imported configuration/i)

      await act(async () => {
        await vi.advanceTimersByTimeAsync(91_000)
      })

      expect(screen.queryByText(/keep this imported configuration/i)).not.toBeInTheDocument()
      expect(screen.getByText('Time is up. VyOS is undoing the change.')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('counts down the window VyOS reports, not the requested seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      server.use(
        http.post('/api/config/import', () => HttpResponse.json({ pendingConfirm: true, confirmSeconds: 120 })),
      )
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      renderWithProviders(<ImportPage />)

      await user.upload(screen.getByLabelText(/configuration file/i), makeFile("set system host-name 'r1'\n"))
      const importButton = screen.getByRole('button', { name: /import configuration/i })
      await waitFor(() => expect(importButton).not.toBeDisabled())
      await user.click(importButton)
      await user.click(screen.getByRole('button', { name: 'Import now' }))
      await screen.findByText(/keep this imported configuration/i)

      await act(async () => {
        await vi.advanceTimersByTimeAsync(100_000)
      })
      expect(screen.getByText(/keep this imported configuration/i)).toBeInTheDocument()

      await act(async () => {
        await vi.advanceTimersByTimeAsync(21_000)
      })
      expect(screen.queryByText(/keep this imported configuration/i)).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('starts the Safe apply seconds from the system info default', async () => {
    server.use(
      http.get('/api/system/info', () =>
        HttpResponse.json({ hostname: 'r', version: '1', loginBanner: '', safeApplyDefaultSeconds: 45 }),
      ),
    )
    renderWithProviders(<ImportPage />)

    await waitFor(() => expect(screen.getByRole('spinbutton')).toHaveValue(45))
  })

  it('requires acknowledgment before a full-replace (load) import is enabled', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ImportPage />)

    await user.upload(screen.getByLabelText(/configuration file/i), makeFile('interfaces {\n}\n'))
    await user.click(screen.getByRole('radio', { name: /full replace/i }))

    const importButton = screen.getByRole('button', { name: /import configuration/i })
    expect(importButton).toBeDisabled()

    await user.click(screen.getByRole('checkbox', { name: /i understand this may lock me out/i }))
    expect(importButton).not.toBeDisabled()
  })

  it('sends mode=load once acknowledged', async () => {
    const user = userEvent.setup()
    let receivedBody: unknown
    server.use(
      http.post('/api/config/import', async ({ request }) => {
        receivedBody = await request.json()
        return HttpResponse.json({ pendingConfirm: false })
      }),
    )
    renderWithProviders(<ImportPage />)

    await user.upload(screen.getByLabelText(/configuration file/i), makeFile('interfaces {\n}\n'))
    await user.click(screen.getByRole('radio', { name: /full replace/i }))
    await user.click(screen.getByRole('checkbox', { name: /i understand this may lock me out/i }))
    await user.click(screen.getByRole('button', { name: /import configuration/i }))

    expect(await screen.findByText(/imported successfully/i)).toBeInTheDocument()
    expect(receivedBody).toMatchObject({ mode: 'load' })
    // The same file is not imported twice by accident.
    expect(screen.getByRole('button', { name: /import configuration/i })).toBeDisabled()
  })

  it('resets the load acknowledgment when switching back to merge', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ImportPage />)

    await user.upload(screen.getByLabelText(/configuration file/i), makeFile('interfaces {\n}\n'))
    await user.click(screen.getByRole('radio', { name: /full replace/i }))
    await user.click(screen.getByRole('checkbox', { name: /i understand this may lock me out/i }))
    await user.click(screen.getByRole('radio', { name: /^merge/i }))
    await user.click(screen.getByRole('radio', { name: /full replace/i }))

    expect(screen.getByRole('checkbox', { name: /i understand this may lock me out/i })).not.toBeChecked()
  })

  it('shows a "Keep changes?" banner when the import starts a commit-confirm timer', async () => {
    const user = userEvent.setup()
    server.use(
      http.post('/api/config/import', () => HttpResponse.json({ pendingConfirm: true })),
      http.post('/api/config/commit/confirm', () => new HttpResponse(null, { status: 204 })),
    )
    renderWithProviders(<ImportPage />)

    await user.upload(screen.getByLabelText(/configuration file/i), makeFile('interfaces {\n}\n'))
    await user.click(screen.getByRole('button', { name: /import configuration/i }))
    await user.click(screen.getByRole('button', { name: 'Import now' }))

    expect(await screen.findByText(/keep this imported configuration/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /keep changes/i }))

    expect(await screen.findByText(/imported successfully/i)).toBeInTheDocument()
  })

  it('shows an error message when the import fails', async () => {
    const user = userEvent.setup()
    server.use(http.post('/api/config/import', () => HttpResponse.json({ error: 'malformed config' }, { status: 422 })))
    renderWithProviders(<ImportPage />)

    await user.upload(screen.getByLabelText(/configuration file/i), makeFile('bogus'))
    await user.click(screen.getByRole('button', { name: /import configuration/i }))
    await user.click(screen.getByRole('button', { name: 'Import now' }))

    expect(await screen.findByText(/malformed config/i)).toBeInTheDocument()
  })

  it('disables import when safe-apply seconds are out of range', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ImportPage />)

    await user.upload(screen.getByLabelText(/configuration file/i), makeFile('interfaces {\n}\n'))
    const secondsInput = screen.getByDisplayValue('90')
    await user.clear(secondsInput)
    await user.type(secondsInput, '5')

    expect(screen.getByRole('button', { name: /import configuration/i })).toBeDisabled()
    expect(screen.getByText(/must be between/i)).toBeInTheDocument()
  })

  it('refuses a masked file with an explanation', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ImportPage />)
    await user.upload(
      screen.getByLabelText(/configuration file/i),
      makeFile("set system login user a authentication encrypted-password '••••••••'\n"),
    )
    expect(await screen.findByText(/passwords and keys are masked in this file/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /import configuration/i })).toBeDisabled()

    await user.upload(screen.getByLabelText(/configuration file/i), makeFile("set system host-name 'r1'\n"))
    await waitFor(() => expect(screen.getByRole('button', { name: /import configuration/i })).toBeEnabled())
  })

  it('asks for the acknowledgment again for another file', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ImportPage />)
    await user.upload(screen.getByLabelText(/configuration file/i), makeFile('interfaces {\n}\n'))
    await user.click(screen.getByRole('radio', { name: /full replace/i }))
    await user.click(screen.getByRole('checkbox', { name: /i understand/i }))
    await user.upload(screen.getByLabelText(/configuration file/i), makeFile('system {\n}\n'))
    expect(screen.getByRole('checkbox', { name: /i understand/i })).not.toBeChecked()
  })
})
