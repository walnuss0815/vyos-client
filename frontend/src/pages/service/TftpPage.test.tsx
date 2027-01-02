import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import TftpPage from './TftpPage'

const TFTP = { 'tftp-server': { directory: '/config/tftp', 'listen-address': { '192.0.2.1': { vrf: 'red' } } } }
const PATH = ['service', 'tftp-server']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const load = (data: unknown) => server.use(http.get('/api/config/tree', () => HttpResponse.json({ data })))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(TFTP)
})
const address = (n: number) => within(screen.getByRole('group', { name: `listen address ${n}` }))

async function open() {
  renderWithProviders(<TftpPage />)
  await screen.findByRole('group', { name: 'TFTP server' })
}

describe('TftpPage', () => {
  it('shows the settings, and no pause, which VyOS does not have for it', async () => {
    await open()
    expect(field('Directory')).toHaveValue('/config/tftp')
    expect(address(1).getByRole('textbox', { name: 'Address' })).toHaveValue('192.0.2.1')
    expect(address(1).getByRole('combobox', { name: 'VRF' })).toHaveValue('red')
    expect(screen.queryByRole('button', { name: 'Pause TFTP server' })).not.toBeInTheDocument()
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<TftpPage />)
    expect(await screen.findByText(/failed to load service configuration/i)).toBeInTheDocument()
  })

  it('needs a directory and an address to be switched on', async () => {
    load({})
    await open()
    await click('Switch on TFTP server')
    await click('Queue changes')
    expect(field('Directory')).toHaveAccessibleDescription('Enter a directory.')
    expect(screen.getByText('Add an address of the router.')).toBeInTheDocument()

    await fill(field('Directory'), '/config/tftp')
    await click('Add listen address')
    await fill(address(1).getByRole('textbox', { name: 'Address' }), '192.0.2.1')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'directory'], value: '/config/tftp' },
      { op: 'set', path: [...PATH, 'listen-address', '192.0.2.1'] },
    ])
  })

  it('changes the listen addresses', async () => {
    await open()
    expect(address(1).getByRole('textbox', { name: 'Address' })).toHaveAttribute('readonly')
    await userEvent.clear(address(1).getByRole('combobox', { name: 'VRF' }))
    await click('Add listen address')
    const added = address(2).getByRole('textbox', { name: 'Address' })
    await fill(added, '192.0.2.1')
    expect(added).toHaveAccessibleDescription('Already in the list. Enter another one.')
    await fill(added, '2001:db8::1')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: [...PATH, 'listen-address', '192.0.2.1', 'vrf'] },
      { op: 'set', path: [...PATH, 'listen-address', '2001:db8::1'] },
    ])
    expect(address(2).getByRole('textbox', { name: 'Address' })).toHaveAttribute('readonly')
  })

  it('warns while uploads are allowed', async () => {
    await open()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Allow uploads' }))
    expect(screen.getByText(/everyone who reaches the server can write files/i)).toBeInTheDocument()
  })
})
