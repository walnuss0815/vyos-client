import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import RegistriesPage from './RegistriesPage'

const CONTAINER = {
  registry: {
    'docker.io': { authentication: { username: 'alice', password: '••••••••' }, insecure: {} },
    'registry.example.com': { mirror: { 'host-name': 'mirror.example.com', port: '5000', path: '/v2' }, disable: {} },
  },
}
const registryPath = (name: string, ...rest: string[]) => ['container', 'registry', name, ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const load = (data: unknown) => server.use(http.get('/api/config/tree', () => HttpResponse.json({ data })))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(CONTAINER)
})
const cells = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .slice(0, -1)
        .map((cell) => cell.textContent),
    )
const password = () => screen.getByLabelText('Password')

async function openForm(button: string, focus: string) {
  renderWithProviders(<RegistriesPage />)
  await userEvent.click(await screen.findByRole('button', { name: button }))
  await waitFor(() => expect(field(focus)).toHaveFocus())
}

describe('RegistriesPage', () => {
  it('disables and enables a registry at once, with the option of that registry', async () => {
    renderWithProviders(<RegistriesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Disable registry docker.io' }))
    await click('Enable registry registry.example.com')
    expect(queuedOps()).toEqual([
      { op: 'set', path: registryPath('docker.io', 'disable') },
      { op: 'delete', path: registryPath('registry.example.com', 'disable') },
    ])
  })

  it('lists the registries', async () => {
    renderWithProviders(<RegistriesPage />)
    await screen.findByText('docker.io')
    expect(cells()).toEqual([
      ['docker.ioInsecure', 'alice', 'set', ''],
      ['registry.example.comDisabled', '', '', 'mirror.example.com:5000/v2'],
    ])
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<RegistriesPage />)
    expect(await screen.findByText(/failed to load container configuration/i)).toBeInTheDocument()
  })

  it('adds a registry without any options', async () => {
    await openForm('Add registry', 'Name')
    await fill(field('Name'), 'quay.io')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: registryPath('quay.io') }])
  })

  it('needs both a user name and a password, and never shows that again', async () => {
    await openForm('Add registry', 'Name')
    await fill(field('Name'), 'quay.io')
    await fill(field('User name'), 'bob')
    await click('Queue changes')
    expect(password()).toHaveAccessibleDescription('Enter a password, or clear the user name.')
    await fill(password(), 'secret123')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: registryPath('quay.io', 'authentication', 'username'), value: 'bob' },
      { op: 'set', path: registryPath('quay.io', 'authentication', 'password'), value: 'secret123' },
    ])
    expect(cells()[1]).toEqual(['quay.ioNew', 'bob', 'set', ''])
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('secret123')

    await click('Edit registry quay.io')
    expect(password()).toHaveValue('')
    expect(password()).toHaveAttribute('placeholder', 'New value queued, leave blank to keep')
  })

  it('removes the login', async () => {
    await openForm('Edit registry docker.io', 'User name')
    await userEvent.clear(field('User name'))
    await click('Queue changes')
    expect(field('User name')).toHaveAccessibleDescription('Enter a user name.')
    await click('Remove Password')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'delete', path: registryPath('docker.io', 'authentication') }])
  })

  it('checks the mirror', async () => {
    await openForm('Edit registry registry.example.com', 'User name')
    await fill(field('Address'), '192.0.2.1')
    expect(field('Address')).toHaveAccessibleDescription('Enter an address or a host name, not both.')
    await userEvent.clear(field('Host name'))
    await userEvent.clear(field('Address'))
    await fill(field('Path'), 'v2')
    expect(field('Path')).toHaveAccessibleDescription('Enter a path that starts with a slash (/).')
    await click('Queue changes')
    expect(field('Address')).toHaveAccessibleDescription('Enter an address or a host name.')
    expect(queuedOps()).toEqual([])
  })

  it('deletes a registry', async () => {
    renderWithProviders(<RegistriesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete registry docker.io' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: registryPath('docker.io') }])
  })
})
