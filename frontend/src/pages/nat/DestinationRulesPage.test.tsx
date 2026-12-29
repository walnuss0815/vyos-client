import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import DestinationRulesPage from './DestinationRulesPage'

// What both kinds of rules have in common is tested in SourceRulesPage.test.tsx.

const NAT = {
  destination: {
    rule: {
      '10': {
        description: 'Web server',
        'inbound-interface': { name: 'eth0' },
        destination: { port: '80' },
        protocol: 'tcp',
        translation: { address: '192.168.0.100' },
      },
    },
  },
}

const rulePath = (number: string, ...rest: string[]) => ['nat', 'destination', 'rule', number, ...rest]
const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: NAT })))
})

it('lists the destination rules', async () => {
  renderWithProviders(<DestinationRulesPage />)
  expect(await screen.findByRole('row', { name: /10 Web server eth0 tcp any :80 192\.168\.0\.100/ })).toBeInTheDocument()
})

it('adds a rule that redirects to the router', async () => {
  const user = userEvent.setup()
  renderWithProviders(<DestinationRulesPage />)
  await screen.findByText('Web server')
  await user.click(screen.getByRole('button', { name: 'Add rule' }))
  await fill(choice('Inbound interface'), 'eth0')
  await fill(choice('Protocol'), 'tcp')
  await fill(field('Redirect to router port'), '22')
  await user.click(screen.getByRole('button', { name: 'Queue changes' }))

  expect(queuedOps()).toEqual([
    { op: 'set', path: rulePath('20', 'protocol'), value: 'tcp' },
    { op: 'set', path: rulePath('20', 'translation', 'redirect', 'port'), value: '22' },
    { op: 'set', path: rulePath('20', 'inbound-interface', 'name'), value: 'eth0' },
  ])
  expect(screen.getByText('redirect :22')).toBeInTheDocument()
})

it('does not offer masquerade', async () => {
  const user = userEvent.setup()
  renderWithProviders(<DestinationRulesPage />)
  await screen.findByText('Web server')
  await user.click(screen.getByRole('button', { name: 'Add rule' }))
  await fill(choice('Translation address'), 'masquerade')
  expect(screen.queryByRole('option')).not.toBeInTheDocument()
  expect(screen.getByText(/enter an address, a range or a prefix/i)).toBeInTheDocument()
})

it('spreads connections over several servers', async () => {
  const user = userEvent.setup()
  renderWithProviders(<DestinationRulesPage />)
  await screen.findByText('Web server')
  await user.click(screen.getByRole('button', { name: 'Add rule' }))
  await fill(choice('Protocol'), 'udp')
  await user.click(screen.getByRole('button', { name: 'Load balancing' }))
  expect(screen.getByRole('link', { name: 'HAProxy' })).toHaveAttribute('href', '/load-balancing/haproxy')
  const server = (number: number) => within(screen.getByRole('group', { name: `server ${number}` }))

  await user.click(screen.getByRole('button', { name: 'Add server' }))
  await user.click(screen.getByRole('button', { name: 'Queue changes' }))
  expect(screen.getByText('Enter an address.')).toBeInTheDocument()
  await fill(server(1).getByRole('textbox', { name: 'Address' }), '192.168.0.11')
  expect(server(1).getByRole('textbox', { name: 'Weight' })).toHaveValue('100')
  await user.click(screen.getByRole('button', { name: 'Add server' }))
  await fill(server(2).getByRole('textbox', { name: 'Address' }), '192.168.0.12')
  await fill(server(2).getByRole('textbox', { name: 'Weight' }), '20')
  expect(screen.getByText(/^The weights add up to 120 instead of 100/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Same share for all' }))
  expect(screen.queryByText(/^The weights add up/)).not.toBeInTheDocument()

  await user.click(screen.getByRole('checkbox', { name: 'source-port' }))
  await fill(choice('Protocol'), 'tcp_udp')
  expect(screen.getByText('Load balancing by port needs tcp or udp.')).toBeInTheDocument()
  await fill(choice('Protocol'), 'udp')
  await user.click(screen.getByRole('button', { name: 'Queue changes' }))

  const balance = rulePath('20', 'load-balance')
  expect(queuedOps()).toEqual([
    { op: 'set', path: rulePath('20', 'protocol'), value: 'udp' },
    { op: 'set', path: [...balance, 'backend', '192.168.0.11', 'weight'], value: '50' },
    { op: 'set', path: [...balance, 'backend', '192.168.0.12', 'weight'], value: '50' },
    { op: 'set', path: [...balance, 'hash'], value: 'source-port', additive: true },
  ])
  expect(screen.getByText('one of 192.168.0.11 (50), 192.168.0.12 (50) by source-port')).toBeInTheDocument()
}, 15_000)

it('warns only if the rule can catch the connection to this app', async () => {
  const user = userEvent.setup()
  renderWithProviders(<DestinationRulesPage />)
  await user.click(await screen.findByRole('button', { name: 'Edit destination NAT rule 10' }))
  const port = within(screen.getByRole('group', { name: 'Destination' })).getByRole('textbox', { name: 'Port' })
  await fill(port, '8443')
  expect(screen.queryByText(/you lose access/)).not.toBeInTheDocument()
  await fill(port, '')
  expect(screen.getByText(/you lose access/)).toBeInTheDocument()
})

it('accepts one kind of address and one of interface', async () => {
  const user = userEvent.setup()
  renderWithProviders(<DestinationRulesPage />)
  await user.click(await screen.findByRole('button', { name: 'Edit destination NAT rule 10' }))
  await user.click(screen.getByRole('button', { name: 'Interface group and packet type' }))
  await fill(choice('Inbound interface group'), 'WAN')
  expect(screen.getByText("Can't be combined with an interface.")).toBeInTheDocument()

  const destination = within(screen.getByRole('group', { name: 'Destination' }))
  await user.click(destination.getByRole('button', { name: 'Domain names and MAC addresses' }))
  await fill(destination.getByRole('textbox', { name: 'Domain name' }), '!example.com')
  expect(screen.getByText('Use only letters, digits, dots and -.')).toBeInTheDocument()
  await fill(destination.getByRole('textbox', { name: 'Domain name' }), 'example.com')
  await fill(destination.getByRole('combobox', { name: 'Domain group' }), 'SHOPS')
  expect(screen.getByText("Can't be combined with another address or group.")).toBeInTheDocument()
})

it('deletes a rule', async () => {
  const user = userEvent.setup()
  renderWithProviders(<DestinationRulesPage />)
  await user.click(await screen.findByRole('button', { name: 'Delete destination NAT rule 10' }))
  expect(queuedOps()).toEqual([{ op: 'delete', path: rulePath('10') }])
})
