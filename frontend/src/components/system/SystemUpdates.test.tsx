import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import ImagesPage from '../../pages/system/ImagesPage'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'

const ADDRESS = 'https://example.com/version.json'
const ISO = 'https://example.com/vyos.iso'
const PATH = ['system', 'update-check']

let checks: number
const field = (name: string) => screen.getByRole('textbox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const load = (updateCheck?: object) =>
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { 'update-check': updateCheck } })))
const answer = (body: object, status = 200) =>
  server.use(
    http.post('/api/system/images/check-update', () => {
      checks++
      return HttpResponse.json(body, { status })
    }),
  )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  checks = 0
  load({ url: ADDRESS })
  answer({ installed: '2025.11', offered: '2026.12.24-0014-rolling', url: ISO })
  server.use(
    http.get('/api/system/images', () =>
      HttpResponse.json({ images: [{ name: '2025.11', isDefaultBoot: true, isRunning: true }] }),
    ),
  )
})

describe('SystemUpdates', () => {
  it('asks only with the button, and hands the address to the install dialog', async () => {
    renderWithProviders(<ImagesPage />)
    await screen.findByRole('button', { name: 'Check for updates' })
    expect(checks).toBe(0)
    await click('Check for updates')
    expect(await screen.findByText('VyOS offers version 2026.12.24-0014-rolling')).toBeInTheDocument()
    expect(screen.getByText('Installed: 2025.11')).toBeInTheDocument()
    expect(screen.getByText(/only compares whether the versions differ/)).toBeInTheDocument()
    expect(checks).toBe(1)

    await click('Install this version')
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByRole('textbox')).toHaveValue(ISO)
    expect(dialog.getByRole('button', { name: 'Install' })).toBeDisabled()
  })

  it('says if the offered version is the installed one', async () => {
    answer({ installed: '2025.11', offered: '2025.11' })
    renderWithProviders(<ImagesPage />)
    await screen.findByRole('button', { name: 'Check for updates' })
    await click('Check for updates')
    expect(await screen.findByText('This is the installed version.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Install this version' })).not.toBeInTheDocument()
  })

  it('shows that it is waiting, and then why it failed', async () => {
    let finish = () => {}
    server.use(
      http.post('/api/system/images/check-update', async () => {
        await new Promise<void>((resolve) => (finish = resolve))
        return HttpResponse.json({ error: 'The router could not reach the update address.' }, { status: 422 })
      }),
    )
    renderWithProviders(<ImagesPage />)
    await screen.findByRole('button', { name: 'Check for updates' })
    await click('Check for updates')
    expect(await screen.findByText(/can take several seconds/)).toBeInTheDocument()
    finish()
    expect(await screen.findByRole('alert')).toHaveTextContent('The router could not reach the update address.')
    expect(screen.queryByText(/can take several seconds/)).not.toBeInTheDocument()
  })

  it('needs an address, which can be queued here', async () => {
    load(undefined)
    renderWithProviders(<ImagesPage />)
    expect(await screen.findByText(/set the address and commit it/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Check for updates' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Check automatically' }))
    expect(field('Update address')).toHaveAccessibleDescription(/Enter an address/)
    await fill(field('Update address'), ADDRESS)
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'url'], value: ADDRESS },
      { op: 'set', path: [...PATH, 'auto-check'] },
    ])
  })

  it('never shows an address with a password, but can replace and remove it', async () => {
    load({ url: 'https://user:hunter2@example.com/version.json' })
    const { container } = renderWithProviders(<ImagesPage />)
    const address = await screen.findByLabelText('Update address')
    expect(address).toHaveValue('')
    expect(container.innerHTML).not.toContain('hunter2')
    await click('Remove Update address')
    await click('Keep Update address')
    await fill(address, ADDRESS)
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...PATH, 'url'], value: ADDRESS }])
    await waitFor(() => expect(field('Update address')).toHaveValue(ADDRESS))
  })
})
