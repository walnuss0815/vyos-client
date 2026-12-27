import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import SyslogPage from './SyslogPage'

const SYSTEM = {
  syslog: {
    local: { facility: { all: { level: 'info' }, auth: {} } },
    remote: { '10.0.0.1': { facility: { all: { level: 'debug' } }, protocol: 'tcp', port: '6514' } },
  },
}
const local = (...rest: string[]) => ['system', 'syslog', 'local', 'facility', ...rest]
const remote = (...rest: string[]) => ['system', 'syslog', 'remote', ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: SYSTEM })))
})

async function openForm(button: string) {
  renderWithProviders(<SyslogPage />)
  await userEvent.click(await screen.findByRole('button', { name: button }))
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
    await openForm('Add rule')
    await userEvent.selectOptions(choice('Facility'), 'auth')
    expect(choice('Facility')).toHaveAccessibleDescription('There already is a rule for auth.')
    await userEvent.selectOptions(choice('Facility'), 'kern')
    await userEvent.selectOptions(choice('Level'), 'warning')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: local('kern', 'level'), value: 'warning' }])
  })

  it('changes and deletes a local rule', async () => {
    await openForm('Edit local logging rule all')
    expect(choice('Facility')).toBeDisabled()
    await userEvent.selectOptions(choice('Level'), 'debug')
    await click('Queue changes')
    await click('Delete local logging rule auth')
    expect(queuedOps()).toEqual([
      { op: 'set', path: local('all', 'level'), value: 'debug' },
      { op: 'delete', path: local('auth') },
    ])
  })

  it('adds a server, which needs a rule', async () => {
    await openForm('Add server')
    await fill(screen.getByRole('textbox', { name: 'Address' }), 'logs.example.com')
    await click('Queue changes')
    expect(screen.getByText('Add a rule, or nothing is sent.')).toBeInTheDocument()
    expect(queuedOps()).toEqual([])

    await userEvent.click(screen.getAllByRole('button', { name: 'Add rule' }).at(-1)!)
    expect(choice('Facility')).toHaveValue('all')
    await click('Queue changes')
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
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: remote('10.0.0.1', 'protocol'), value: 'udp' },
      { op: 'set', path: remote('10.0.0.1', 'port'), value: '1514' },
      { op: 'set', path: remote('10.0.0.1', 'facility', 'all', 'level'), value: 'info' },
    ])
    await click('Delete syslog server 10.0.0.1')
    expect(queuedOps().at(-1)).toEqual({ op: 'delete', path: remote('10.0.0.1') })
  })
})
