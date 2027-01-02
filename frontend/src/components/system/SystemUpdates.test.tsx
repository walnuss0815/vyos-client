import { screen, waitFor } from '@testing-library/react'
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
  server.use(
    http.get('/api/config/options', () =>
      HttpResponse.json({ version: '2026.11', options: null, updateCheckSafe: true }),
    ),
  )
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
    expect(screen.getByRole('button', { name: /only compares whether the versions differ/ })).toBeInTheDocument()
    expect(checks).toBe(1)

    await click('Install this version')
    expect(await screen.findByRole('textbox', { name: 'Address of the ISO file' })).toHaveValue(ISO)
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
    expect(await screen.findByText(/choose an update source below and commit it/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Check for updates' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Check automatically' }))
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Update source' }), 'Own address')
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

it('keeps the hidden login of the address when something else changes', async () => {
  load({ url: 'https://••••••••@example.com/version.json' })
  renderWithProviders(<ImagesPage />)
  expect(await screen.findByLabelText('Update address')).toHaveValue('')
  await userEvent.click(screen.getByRole('checkbox', { name: 'Check automatically' }))
  await click('Queue changes')
  expect(queuedOps()).toEqual([{ op: 'set', path: [...PATH, 'auto-check'] }])
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Update source' }), 'Stream')
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Update source' }), 'Own address')
  await click('Queue changes')
  expect(queuedOps()).toHaveLength(1)
})

describe('the source of the update file', () => {
  const ROLLING = 'https://raw.githubusercontent.com/vyos/vyos-nightly-build/current/version.json'
  const STREAM = 'https://raw.githubusercontent.com/walnuss0815/vyos-client/main/vyos-stream/version.json'
  const source = () => screen.getByRole('combobox', { name: 'Update source' })

  it('shows each known address as its choice, and any other as an own address', async () => {
    for (const [url, choice] of [
      [ROLLING, 'rolling'],
      ['https://raw.githubusercontent.com/vyos/vyos-nightly-build/refs/heads/rolling/version.json', 'rolling'],
      [STREAM, 'stream'],
      [ADDRESS, 'own'],
    ]) {
      load({ url })
      const { unmount } = renderWithProviders(<ImagesPage />)
      await screen.findByRole('button', { name: 'Check for updates' })
      expect(source()).toHaveValue(choice)
      expect(screen.queryByRole('textbox', { name: 'Update address' }) !== null).toBe(choice === 'own')
      unmount()
    }
  })

  it('only queues the address of the choice', async () => {
    renderWithProviders(<ImagesPage />)
    await screen.findByRole('button', { name: 'Check for updates' })
    await userEvent.selectOptions(source(), 'Stream')
    expect(screen.queryByRole('textbox', { name: 'Update address' })).not.toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...PATH, 'url'], value: STREAM }])
  })

  it('keeps the address when it changes to an own one, and asks for one if there is none', async () => {
    load({ url: ROLLING })
    renderWithProviders(<ImagesPage />)
    await screen.findByRole('button', { name: 'Check for updates' })
    await userEvent.selectOptions(source(), 'Own address')
    expect(field('Update address')).toHaveValue(ROLLING)
    await fill(field('Update address'), ADDRESS)
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...PATH, 'url'], value: ADDRESS }])
  })

  it('shows the error of an empty address at the choice', async () => {
    load(undefined)
    renderWithProviders(<ImagesPage />)
    await screen.findByText(/choose an update source below and commit it/)
    await userEvent.click(screen.getByRole('checkbox', { name: 'Check automatically' }))
    expect(source()).toHaveAccessibleDescription(/Enter an address/)
  })
})

describe('the warning about the automatic check', () => {
  const options = (updateCheckSafe?: boolean) =>
    server.use(
      http.get('/api/config/options', () => HttpResponse.json({ version: '2026.11', options: null, updateCheckSafe })),
    )
  const warning = () => screen.queryByText(/may run text from the update file as a command/)

  it('shows for a router whose script runs the text, or which is unknown', async () => {
    for (const updateCheckSafe of [false, undefined]) {
      options(updateCheckSafe)
      const { unmount } = renderWithProviders(<ImagesPage />)
      await screen.findByRole('button', { name: 'Check for updates' })
      expect(warning()).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'T8497' })).toHaveAttribute('href', 'https://vyos.dev/T8497')
      unmount()
    }
  })

  it('is left out for a router whose script is safe', async () => {
    options(true)
    renderWithProviders(<ImagesPage />)
    await screen.findByRole('button', { name: 'Check for updates' })
    expect(warning()).not.toBeInTheDocument()
  })
})
