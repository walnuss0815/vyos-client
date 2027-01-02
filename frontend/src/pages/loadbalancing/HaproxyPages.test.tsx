import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import HaproxyBackendPage from './HaproxyBackendPage'
import HaproxyPage from './HaproxyPage'
import HaproxyServicePage from './HaproxyServicePage'

const HAPROXY = {
  service: {
    web: {
      port: '443',
      backend: 'app',
      'listen-address': { '192.0.2.1': {} },
      ssl: { certificate: 'router' },
      rule: { '10': { 'domain-name': 'a.example.com', 'url-path': { end: '/x' }, set: { 'redirect-location': '/y' } } },
      logging: { facility: { local0: {} } },
    },
  },
  backend: {
    app: { server: { a: { address: '192.0.2.5', port: '80' } } },
    db: { mode: 'tcp', server: { b: { address: '192.0.2.6', port: '5432', backup: {} } } },
  },
}
const path = (...rest: string[]) => ['load-balancing', 'haproxy', ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
// An empty list has its add button twice.
const click = (name: string) => userEvent.click(screen.getAllByRole('button', { name })[0])
const queue = () => userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Queue changes' }))
const cells = (name: string) =>
  within(screen.getByRole('region', { name }))
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    )
const load = (haproxy?: unknown) =>
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const isOwn = new URL(request.url).searchParams.get('path') === 'load-balancing'
      return HttpResponse.json({ data: isOwn && haproxy ? { haproxy } : {} })
    }),
  )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(HAPROXY)
  server.use(
    http.get('/api/load-balancing/haproxy/status', () =>
      HttpResponse.json({
        rows: [
          { proxyName: 'web', role: 'FRONTEND', status: 'OPEN', reqRate: '3', respTime: '', lastChange: '' },
          { proxyName: 'buildin_acme_certbot', role: 'BACKEND', status: 'UP', respTime: '0 ms', lastChange: '5s' },
          { proxyName: 'app', role: 'a', status: 'DOWN', reqRate: '', respTime: '2 ms', lastChange: '5s' },
        ],
      }),
    ),
  )
})

async function open(page = '', button?: string) {
  renderWithProviders(
    <Routes>
      <Route path="/load-balancing/haproxy" element={<HaproxyPage />} />
      <Route path="/load-balancing/haproxy/services/:name" element={<HaproxyServicePage />} />
      <Route path="/load-balancing/haproxy/backends/:name" element={<HaproxyBackendPage />} />
    </Routes>,
    { route: `/load-balancing/haproxy${page}` },
  )
  await screen.findByRole('form')
  if (button) await click(button)
}

describe('HaproxyPage', () => {
  it('lists services and backends', async () => {
    await open()
    expect(cells('Services').map((row) => row.slice(0, -1))).toEqual([
      ['web', '443 on 192.0.2.1', 'https', 'app', 'a.example.com, */x → redirect to /y', ''],
    ])
    expect(cells('Backends').map((row) => row.slice(0, -1))).toEqual([
      ['app', 'a 192.0.2.5:80', 'http, round-robin', 'service web', ''],
      ['db', 'b 192.0.2.6:5432 (backup)', 'tcp, round-robin', 'nothing', ''],
    ])
  })

  it('shows the live status without the backend of VyOS itself', async () => {
    await open()
    await waitFor(() =>
      expect(cells('Live status')).toEqual([
        ['web', 'service', 'Open', '3', '', ''],
        ['app', 'server a', 'Down', '', '2 ms', '5s ago'],
      ]),
    )
  })

  it('says what is still missing before the first commit', async () => {
    load()
    await open('', 'Add backend')
    await fill(field('Name'), 'app')
    await queue()
    expect(screen.getByText('Add at least one server.')).toBeInTheDocument()
    await click('Add server')
    await fill(screen.getAllByRole('textbox', { name: 'Name' })[1], 'a')
    await fill(field('Address'), '192.0.2.5')
    await fill(field('Port'), '80')
    await queue()
    expect(screen.getByText('HAProxy needs at least one service.')).toBeInTheDocument()

    await click('Add service')
    await fill(field('Name'), 'web')
    await queue()
    expect(field('Port')).toHaveAccessibleDescription('Enter a port.')
    await fill(field('Port'), '443')
    await userEvent.type(choice('Backends'), 'app')
    await queue()
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('backend', 'app', 'server', 'a', 'address'), value: '192.0.2.5' },
      { op: 'set', path: path('backend', 'app', 'server', 'a', 'port'), value: '80' },
      { op: 'set', path: path('service', 'web', 'port'), value: '443' },
      { op: 'set', path: path('service', 'web', 'backend'), value: 'app', additive: true },
    ])
    expect(screen.queryByText('VyOS will reject the next commit')).not.toBeInTheDocument()
  }, 15_000)

  it('removes HAProxy as a whole when nothing is left', async () => {
    await open('', 'Delete HAProxy service web')
    expect(screen.getByText('HAProxy needs at least one service.')).toBeInTheDocument()
    await click('Remove HAProxy')
    expect(queuedOps().at(-1)).toEqual({ op: 'delete', path: path() })
    expect(screen.queryByText('VyOS will reject the next commit')).not.toBeInTheDocument()
  })

  it('names the services that use a backend before it is deleted', async () => {
    await open('', 'Delete HAProxy backend app')
    expect(screen.getByText(/Still used by service web/)).toBeInTheDocument()
    await click('Delete')
    expect(cells('Backends')[0][0]).toBe('appStill in useTo be deleted')
  })

  it('changes the settings', async () => {
    await open()
    await userEvent.selectOptions(choice('Lowest TLS version'), '1.2')
    await fill(choice('VRF'), 'red')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('global-parameters', 'tls-version-min'), value: '1.2' },
      { op: 'set', path: path('vrf'), value: 'red' },
    ])
  })
})

describe('HaproxyServicePage', () => {
  it('says so if the state of the service cannot be loaded', async () => {
    server.use(http.get('/api/load-balancing/haproxy/status', () => HttpResponse.json({ error: 'x' }, { status: 502 })))
    await open('/services/web')
    expect(await screen.findByText(/Failed to load the HAProxy status/)).toBeInTheDocument()
  })

  it('shows the state of the service next to its name', async () => {
    await open('/services/web')
    expect(await screen.findByText('Open')).toBeInTheDocument()
  })

  it('changes rules and removes the last log', async () => {
    await open('/services/web')
    await click('Remove log 1')
    await click('Add rule')
    const rule = within(screen.getByRole('group', { name: 'rule 2' }))
    expect(rule.getByRole('textbox', { name: 'Number' })).toHaveValue('20')
    await userEvent.selectOptions(rule.getByRole('combobox', { name: 'Backend' }), 'app')
    await click('Queue changes')
    expect(rule.getByRole('combobox', { name: 'Domains' })).toHaveAccessibleDescription(/Enter a domain or a path/)
    await userEvent.type(rule.getByRole('combobox', { name: 'Path starts with' }), '/app')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: path('service', 'web', 'logging') },
      { op: 'set', path: path('service', 'web', 'rule', '20', 'url-path', 'begin'), value: '/app', additive: true },
      { op: 'set', path: path('service', 'web', 'rule', '20', 'set', 'backend'), value: 'app' },
    ])
  }, 15_000)

  it('refuses backends with which HAProxy does not start', async () => {
    await open('/services/web')
    await userEvent.type(choice('Backends'), 'db{Enter}')
    expect(choice('Backends')).toHaveAccessibleDescription(/db: It is in tcp mode/)
    await click('Remove db')
    await userEvent.type(choice('Backends'), 'none{Enter}')
    expect(choice('Backends')).toHaveAccessibleDescription('none: There is no backend none.')
  })

  it('needs an algorithm and types for the compression', async () => {
    await open('/services/web', 'Compression')
    await userEvent.type(choice('MIME types'), 'text/css')
    await click('Queue changes')
    expect(choice('Algorithm')).toHaveAccessibleDescription('Choose one, or remove the types.')
    expect(queuedOps()).toEqual([])
  })
})

describe('HaproxyBackendPage', () => {
  it('shows the state of its servers', async () => {
    await open('/backends/app')
    await waitFor(() => expect(cells('Servers')).toEqual([['a', 'Down', '2 ms', '5s ago']]))
  })

  it('edits a server and the health check', async () => {
    await open('/backends/app')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Check the server' }))
    await fill(field('Port'), '8080')
    await userEvent.selectOptions(choice('PROXY protocol'), 'version 2')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Send an HTTP request' }))
    await fill(field('Path'), '/health')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('backend', 'app', 'http-check') },
      { op: 'set', path: path('backend', 'app', 'http-check', 'uri'), value: '/health' },
      { op: 'set', path: path('backend', 'app', 'server', 'a', 'port'), value: '8080' },
      { op: 'set', path: path('backend', 'app', 'server', 'a', 'check') },
      { op: 'set', path: path('backend', 'app', 'server', 'a', 'send-proxy-v2') },
    ])
  })

  it('refuses a mode that the services cannot use', async () => {
    await open('/backends/app')
    await userEvent.selectOptions(choice('Mode'), 'tcp')
    expect(choice('Mode')).toHaveAccessibleDescription('Service web uses http mode. Change it first.')
  })

  it('warns about encryption without checks', async () => {
    await open('/backends/app')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Encrypt without checking the certificates' }))
    expect(screen.getByText(/could read and change the traffic/)).toBeInTheDocument()
  })

  it('encrypts only the health checks, which needs one', async () => {
    await open('/backends/app')
    expect(screen.queryByRole('checkbox', { name: 'Only for the health checks' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Encrypt without checking the certificates' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Only for the health checks' }))
    expect(screen.getByText(/Switch on “Check the server”/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Check the server' }))
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('backend', 'app', 'ssl', 'no-verify') },
      { op: 'set', path: path('backend', 'app', 'ssl', 'checks-only') },
      { op: 'set', path: path('backend', 'app', 'server', 'a', 'check') },
    ])
  })
})

it('leaves out the options of a backend that the router lacks', async () => {
  const options = ['ssl no-verify', 'timeout connect', 'timeout server', 'http-check']
  routerHas([...options.map((option) => `load-balancing haproxy backend * ${option}`), 'load-balancing haproxy timeout client'])
  await open('/backends/app')
  await userEvent.click(screen.getByRole('checkbox', { name: 'Encrypt without checking the certificates' }))
  expect(screen.queryByLabelText('Only for the health checks')).not.toBeInTheDocument()
  await click('Connections')
  expect(field('Server (seconds)')).toBeInTheDocument()
  expect(screen.queryByLabelText('Tunnel (seconds)')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Close the connection to the server after each answer')).not.toBeInTheDocument()
})
