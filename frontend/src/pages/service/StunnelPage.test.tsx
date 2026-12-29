import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import StunnelPage from './StunnelPage'

const PATH = ['service', 'stunnel']
const STUNNEL = {
  log: { level: 'info' },
  server: {
    web: {
      listen: { port: '8443' },
      connect: { address: '192.168.1.20', port: '80' },
      psk: { office: { id: 'office', secret: '••••••••' } },
    },
  },
}
const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const drawer = () => within(screen.getByRole('dialog'))
const queue = () => userEvent.click(drawer().getByRole('button', { name: 'Queue changes' }))

async function open(stunnel?: unknown) {
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'service' ? { stunnel } : {} }),
    ),
  )
  renderWithProviders(<StunnelPage />)
  await screen.findByText('Certificates are never checked')
}

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
})

describe('StunnelPage', () => {
  it('lists servers and says who they let in', async () => {
    await open(STUNNEL)
    const row = screen.getByText('web').closest('tr')!
    expect(row).toHaveTextContent('port 8443')
    expect(row).toHaveTextContent('192.168.1.20:80')
    expect(row).toHaveTextContent('only with a key')
    expect(screen.getByRole('combobox', { name: 'Log level' })).toHaveValue('info')
  })

  it('replaces a key without showing the old one', async () => {
    await open(STUNNEL)
    await userEvent.click(screen.getByRole('button', { name: 'Edit Stunnel server web' }))
    const key = drawer().getByLabelText(/^Key/)
    expect(key).toHaveValue('')
    await fill(key, '1234')
    await queue()
    expect(key).toHaveAccessibleDescription(/at least 32/)
    await fill(key, 'ab'.repeat(16))
    await queue()
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'server', 'web', 'psk', 'office', 'secret'], value: 'ab'.repeat(16) },
    ])
  })

  it('adds a client that goes through a web proxy', async () => {
    await open(STUNNEL)
    await userEvent.click(screen.getAllByRole('button', { name: 'Add client' })[0])
    const text = (name: string) => drawer().getByRole('textbox', { name })
    await fill(text('Name'), 'out')
    await fill(text('Listen port'), '8443')
    expect(text('Listen port')).toHaveAccessibleDescription('Already used by web.')
    await fill(text('Listen port'), '2525')
    expect(drawer().getByText(/Everyone who reaches the port/)).toBeInTheDocument()
    await fill(text('Target address'), 'proxy.example.com')
    await fill(text('Target port'), '3128')
    expect(drawer().queryByRole('textbox', { name: 'Final address' })).not.toBeInTheDocument()
    await userEvent.selectOptions(drawer().getByRole('combobox', { name: 'Protocol' }), 'connect')
    await queue()
    expect(text('Final address')).toHaveAccessibleDescription('Enter an address.')
    await fill(text('Final address'), 'vpn.example.com')
    await fill(text('Final port'), '443')
    await queue()
    expect(queuedOps().map(({ path, value }) => [path.slice(4).join(' '), value])).toEqual([
      ['listen port', '2525'],
      ['connect address', 'proxy.example.com'],
      ['connect port', '3128'],
      ['protocol', 'connect'],
      ['options host address', 'vpn.example.com'],
      ['options host port', '443'],
    ])
  })

  it('needs a certificate or a key for a server', async () => {
    await open()
    await userEvent.click(screen.getAllByRole('button', { name: 'Add server' })[0])
    await queue()
    expect(drawer().getByRole('combobox', { name: 'Certificate' })).toHaveAccessibleDescription(
      'Choose a certificate, or add a key below.',
    )
    await userEvent.selectOptions(drawer().getByRole('combobox', { name: 'Protocol' }), 'socks')
    expect(drawer().queryByRole('textbox', { name: 'Target port' })).not.toBeInTheDocument()
    expect(drawer().getByText(/can get to whatever the router reaches/)).toBeInTheDocument()
  })
})
