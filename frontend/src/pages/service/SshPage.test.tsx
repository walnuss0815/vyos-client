import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import SshPage from './SshPage'

const SERVICE = {
  ssh: { port: ['22'], 'access-control': { allow: { user: 'alice' } }, loglevel: 'verbose', 'dynamic-protection': {} },
}
const PATH = ['service', 'ssh']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const check = (name: string) => userEvent.click(screen.getByRole('checkbox', { name }))
const drawer = () => within(screen.getByRole('dialog'))
const load = (data: unknown) =>
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'service' ? data : {} }),
    ),
  )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(SERVICE)
})

async function open() {
  renderWithProviders(<SshPage />)
  await screen.findByRole('form', { name: 'SSH settings' })
}

describe('SshPage', () => {
  it('shows the settings and warns about losing access', async () => {
    await open()
    expect(screen.getByText('22')).toBeInTheDocument()
    expect(screen.getByText('alice')).toBeInTheDocument()
    expect(choice('Log level')).toHaveValue('verbose')
    expect(screen.getByText(/can lock you out/)).toBeInTheDocument()
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<SshPage />)
    expect(await screen.findByText(/failed to load service configuration/i)).toBeInTheDocument()
  })

  it('queues changes of all kinds together', async () => {
    await open()
    await check('Only with a key, not with a password')
    await userEvent.type(choice('Ports'), '2222,')
    await fill(field('Points until blocked'), '50')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'port'], value: '2222', additive: true },
      { op: 'set', path: [...PATH, 'disable-password-authentication'] },
      { op: 'set', path: [...PATH, 'dynamic-protection', 'threshold'], value: '50' },
    ])
  })

  it('needs an amount of data for new session keys', async () => {
    await open()
    await click('Encryption')
    await fill(field('New session key after (minutes)'), '60')
    await click('Queue changes')
    expect(field('New session key after (MB)')).toHaveAccessibleDescription('Needed together with the minutes.')
    expect(queuedOps()).toEqual([])
  })

  it('shows the host keys, and the blocked addresses on request', async () => {
    const addresses = Array.from({ length: 12 }, (_, i) => `192.0.2.${i + 1}`)
    server.use(
      http.get('/api/service/ssh/host-keys', () =>
        HttpResponse.json({ keys: [{ type: 'ED25519', bits: '256', fingerprint: 'SHA256:abc' }] }),
      ),
      http.get('/api/service/ssh/blocked', () => HttpResponse.json({ addresses })),
    )
    await open()
    expect(await screen.findByRole('row', { name: 'ED25519 (256 bits) SHA256:abc' })).toBeInTheDocument()
    expect(screen.queryByText('192.0.2.12')).not.toBeInTheDocument()

    await click('Show blocked addresses')
    expect(await screen.findByText('192.0.2.12')).toBeInTheDocument()
    await fill(screen.getByRole('searchbox', { name: 'Filter' }), '.12')
    expect(screen.queryByText('192.0.2.1')).not.toBeInTheDocument()
    await fill(screen.getByRole('searchbox', { name: 'Filter' }), 'x')
    expect(screen.getByText('Nothing matches the filter.')).toBeInTheDocument()
  })

  it('says if no address is blocked, and if that is not known', async () => {
    server.use(http.get('/api/service/ssh/blocked', () => HttpResponse.json({ error: 'failed' }, { status: 502 })))
    await open()
    await click('Show blocked addresses')
    expect(await screen.findByText('Failed to load the blocked addresses.')).toBeInTheDocument()
    server.use(http.get('/api/service/ssh/blocked', () => HttpResponse.json({ addresses: [] })))
    await click('Show blocked addresses')
    expect(await screen.findByText('No address is blocked now.')).toBeInTheDocument()
  })

  it('has no blocked addresses without the protection', async () => {
    load({ ssh: {} })
    await open()
    expect(screen.getByRole('region', { name: 'Host keys' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Blocked addresses' })).not.toBeInTheDocument()
  })

  it('names the consequence before it is removed', async () => {
    await open()
    await click('Remove SSH')
    expect(drawer().getByText(/can't reach the command line/)).toBeInTheDocument()
    await userEvent.click(drawer().getByRole('button', { name: 'Remove' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: PATH }])
  })

  it('can be switched on', async () => {
    load({})
    renderWithProviders(<SshPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Switch on SSH' }))
    expect(queuedOps()).toEqual([{ op: 'set', path: PATH }])
  })
})
