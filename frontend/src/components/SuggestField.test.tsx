import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { queueChanges, usePendingChangesStore } from '../store/pendingChanges'
import { server } from '../test/mocks/server'
import { renderWithProviders } from '../test/testUtils'
import FirewallGroupField from './FirewallGroupField'
import InterfaceField from './InterfaceField'
import SuggestField from './SuggestField'

const CONFIG: Record<string, unknown> = {
  interfaces: { ethernet: { eth0: { vif: { '10': {} } }, eth1: {} } },
  firewall: {
    group: {
      'address-group': { SERVERS: {}, PRINTERS: {} },
      'port-group': { WEB: {} },
    },
  },
}

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: CONFIG[new URL(request.url).searchParams.get('path') ?? ''] }),
    ),
    http.get('/api/interfaces', () => HttpResponse.json({ interfaces: [{ name: 'eth0' }, { name: 'tun5' }] })),
  )
})

function TestField({ field: Field }: { field: (props: { value: string; onChange: (v: string) => void }) => React.ReactNode }) {
  const [value, setValue] = useState('')
  return <Field value={value} onChange={setValue} />
}

const options = () => screen.queryAllByRole('option').map((option) => option.textContent)

describe('SuggestField', () => {
  it('suggests matching values and takes any other text', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <TestField field={(props) => <SuggestField label="Protocol" suggestions={['tcp', 'udp', 'icmp']} {...props} />} />,
    )
    const field = screen.getByRole('combobox', { name: 'Protocol' })

    await user.type(field, 'dp')
    expect(options()).toEqual(['udp'])
    await user.click(screen.getByRole('option', { name: 'udp' }))
    expect(field).toHaveValue('udp')

    await user.clear(field)
    await user.type(field, 'sctp')
    expect(options()).toEqual([])
    expect(field).toHaveValue('sctp')
  })

  it('suggests values after a "!" too', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <TestField field={(props) => <SuggestField label="Protocol" suggestions={['tcp', 'udp']} {...props} />} />,
    )
    await user.type(screen.getByRole('combobox', { name: 'Protocol' }), '!t')
    expect(options()).toEqual(['!tcp'])
  })
})

describe('InterfaceField', () => {
  const open = async () => {
    renderWithProviders(<TestField field={(props) => <InterfaceField label="Interface" {...props} />} />)
    await userEvent.click(screen.getByRole('combobox', { name: 'Interface' }))
  }

  it('suggests live, configured and queued interfaces', async () => {
    queueChanges(
      [
        { op: 'set', path: ['interfaces', 'wireguard', 'wg0', 'port'], value: '51820' },
        { op: 'delete', path: ['interfaces', 'ethernet', 'eth1'] },
      ],
      { kind: 'changed', text: '' },
    )
    await open()
    await waitFor(() => expect(options()).toEqual(['eth0', 'eth0.10', 'tun5', 'wg0']))
  })

  it('stays a plain text field if nothing can be loaded', async () => {
    const failure = () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })
    server.use(http.get('/api/config/tree', failure), http.get('/api/interfaces', failure))
    await open()

    await userEvent.keyboard('eth7')
    expect(screen.getByRole('combobox', { name: 'Interface' })).toHaveValue('eth7')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(options()).toEqual([])
  })
})

describe('FirewallGroupField', () => {
  it('suggests groups of its type, also queued ones', async () => {
    queueChanges(
      [
        { op: 'set', path: ['firewall', 'group', 'address-group', 'GUESTS', 'address'], value: '192.0.2.1' },
        { op: 'delete', path: ['firewall', 'group', 'address-group', 'PRINTERS'] },
      ],
      { kind: 'changed', text: '' },
    )
    renderWithProviders(<TestField field={(props) => <FirewallGroupField type="address-group" {...props} />} />)
    await userEvent.click(screen.getByRole('combobox', { name: 'Address group' }))
    await waitFor(() => expect(options()).toEqual(['GUESTS', 'SERVERS']))
  })
})
