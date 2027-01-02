import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import SyslogPage from './SyslogPage'

const SYSTEM = {
  syslog: {
    local: { facility: { all: { level: 'info' }, auth: {} } },
    console: { facility: { kern: {} } },
    remote: { '10.0.0.1': { facility: { all: { level: 'debug' } }, protocol: 'tcp', port: '6514' } },
  },
}
const local = (...rest: string[]) => ['system', 'syslog', 'local', 'facility', ...rest]
const remote = (...rest: string[]) => ['system', 'syslog', 'remote', ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const queue = () => userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Queue changes' }))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: SYSTEM })))
})

async function openForm(button: string) {
  renderWithProviders(<SyslogPage />)
  await userEvent.click((await screen.findAllByRole('button', { name: button }))[0])
  await screen.findByRole('dialog')
}

describe('SyslogPage', () => {
  it('lists local rules and servers', async () => {
    renderWithProviders(<SyslogPage />)
    const rules = within(await screen.findByRole('region', { name: 'Local logging' }))
    expect(rules.getByRole('row', { name: /^all info/ })).toBeInTheDocument()
    expect(rules.getByRole('row', { name: /^auth err/ })).toBeInTheDocument()
    expect(screen.getByRole('row', { name: /^10\.0\.0\.1 tcp 6514 all: debug/ })).toBeInTheDocument()
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<SyslogPage />)
    expect(await screen.findByText(/failed to load system configuration/i)).toBeInTheDocument()
  })

  it('adds a local rule', async () => {
    await openForm('Add local logging rule')
    await userEvent.selectOptions(choice('Facility'), 'auth')
    expect(choice('Facility')).toHaveAccessibleDescription('There already is a rule for auth.')
    await userEvent.selectOptions(choice('Facility'), 'kern')
    await userEvent.selectOptions(choice('Level'), 'warning')
    await queue()
    expect(queuedOps()).toEqual([{ op: 'set', path: local('kern', 'level'), value: 'warning' }])
  })

  it('changes and deletes a local rule', async () => {
    await openForm('Edit local logging rule all')
    expect(screen.getByRole('textbox', { name: 'Facility' })).toHaveAttribute('readonly')
    await userEvent.selectOptions(choice('Level'), 'debug')
    await queue()
    await click('Delete local logging rule auth')
    expect(queuedOps()).toEqual([
      { op: 'set', path: local('all', 'level'), value: 'debug' },
      { op: 'delete', path: local('auth') },
    ])
  })

  it('adds a server, which needs a rule', async () => {
    await openForm('Add server')
    await fill(screen.getByRole('textbox', { name: 'Address' }), 'logs.example.com')
    await queue()
    expect(screen.getByText('Add a rule, or nothing is sent.')).toBeInTheDocument()
    expect(queuedOps()).toEqual([])

    await userEvent.click(screen.getAllByRole('button', { name: 'Add rule' }).at(-1)!)
    expect(choice('Facility')).toHaveValue('all')
    await queue()
    expect(queuedOps()).toEqual([{ op: 'set', path: remote('logs.example.com', 'facility', 'all') }])
  })

  // The port could only be changed next to "Add rule", and only with Enter.
  it('changes protocol, port and rules of a server together', async () => {
    await openForm('Edit syslog server 10.0.0.1')
    await userEvent.selectOptions(choice('Protocol'), 'udp')
    await fill(screen.getByRole('textbox', { name: 'Port' }), '99999')
    expect(screen.getByRole('textbox', { name: 'Port' })).toHaveAccessibleDescription(/from 1 to 65535/)
    await fill(screen.getByRole('textbox', { name: 'Port' }), '1514')
    await userEvent.selectOptions(choice('Level'), 'info')
    await queue()
    expect(queuedOps()).toEqual([
      { op: 'set', path: remote('10.0.0.1', 'protocol'), value: 'udp' },
      { op: 'set', path: remote('10.0.0.1', 'port'), value: '1514' },
      { op: 'set', path: remote('10.0.0.1', 'facility', 'all', 'level'), value: 'info' },
    ])
    await click('Delete syslog server 10.0.0.1')
    expect(queuedOps().at(-1)).toEqual({ op: 'delete', path: remote('10.0.0.1') })
  })

  it('encrypts what is sent to a server', async () => {
    await openForm('Edit syslog server 10.0.0.1')
    await click('Encryption (TLS)')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Encrypt the messages' }))
    await userEvent.selectOptions(choice('Check of the server'), 'certvalid')
    expect(choice('CA')).toHaveAccessibleDescription(/Needed to check/)
    await fill(choice('CA'), 'example-root')
    await queue()
    expect(queuedOps()).toEqual([
      { op: 'set', path: remote('10.0.0.1', 'tls') },
      { op: 'set', path: remote('10.0.0.1', 'tls', 'auth-mode'), value: 'certvalid' },
      { op: 'set', path: remote('10.0.0.1', 'tls', 'ca-certificate'), value: 'example-root' },
    ])
  })

  it('has rules for the console and settings', async () => {
    await openForm('Edit console logging rule kern')
    await userEvent.selectOptions(choice('Level'), 'crit')
    await queue()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Send the full host name' }))
    await fill(screen.getByRole('textbox', { name: 'A mark every (seconds)' }), '60')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: ['system', 'syslog', 'console', 'facility', 'kern', 'level'], value: 'crit' },
      { op: 'set', path: ['system', 'syslog', 'preserve-fqdn'] },
      { op: 'set', path: ['system', 'syslog', 'marker', 'interval'], value: '60' },
    ])
  })
})

it('has no encryption on a router without it', async () => {
  routerHas(['protocol', 'source-address', 'facility * level'].map((option) => `system syslog remote * ${option}`))
  await openForm('Edit syslog server 10.0.0.1')
  expect(screen.getByText('Other options')).toBeInTheDocument()
  expect(screen.queryByText('Encryption (TLS)')).not.toBeInTheDocument()
})
