import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { loadClient } from '../../test/client'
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

it('asks only about the rules of the interface that the user comes in through', async () => {
  const rule = { protocol: 'tcp', translation: { address: '192.168.0.100' } }
  const data: Record<string, unknown> = {
    nat: {
      destination: {
        rule: {
          '10': { ...rule, 'inbound-interface': { name: 'eth1' } },
          '20': { ...rule, 'inbound-interface': { group: 'WAN' } },
          '30': { ...rule, 'inbound-interface': { group: 'LAN' } },
          '40': { ...rule, 'inbound-interface': { name: 'eth*' } },
        },
      },
    },
    interfaces: { ethernet: { eth1: {}, eth3: {} } },
    firewall: { group: { 'interface-group': { WAN: { interface: 'eth1' }, LAN: { interface: ['eth2', 'eth3'] } } } },
  }
  server.use(
    http.get('/api/config/tree', ({ request }) => HttpResponse.json({ data: data[new URL(request.url).searchParams.get('path') ?? ''] ?? null })),
  )
  loadClient('203.0.113.9', { clientInterface: 'eth3' })
  renderWithProviders(<DestinationRulesPage />)
  for (const [number, asks] of [['10', false], ['20', false], ['30', true], ['40', true]] as const) {
    const button = await screen.findByRole('button', { name: `Delete destination NAT rule ${number}` })
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'))
    await userEvent.click(button)
    expect(screen.queryAllByRole('dialog')).toHaveLength(asks ? 1 : 0)
    if (asks) await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  }
  expect(queuedOps()).toHaveLength(2)
})

it.each([
  ['a rule can carry the connection to this app', { protocol: 'tcp', translation: { address: '192.168.0.100' } }, true],
  ['no rule can', { protocol: 'udp', translation: { address: '192.168.0.100' } }, false],
])('asks for a confirmation of new numbers only if %s', async (_, rule, asks) => {
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { destination: { rule: { '5': rule } } } })))
  const user = userEvent.setup()
  renderWithProviders(<DestinationRulesPage />)
  await user.click(await screen.findByRole('button', { name: 'Renumber rules' }))
  const warning = screen.queryByText(/carry your connection to this app.*Safe apply/)
  if (!asks) {
    expect(warning).not.toBeInTheDocument()
  } else {
    expect(warning).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Queue changes' }))
    expect(queuedOps()).toEqual([])
    await user.click(screen.getByRole('checkbox', { name: 'Renumber the rules anyway' }))
  }
  await user.click(screen.getByRole('button', { name: 'Queue changes' }))
  expect(queuedOps()).toHaveLength(3)
})

it('asks before a rule is enabled that takes the connection to this app', async () => {
  const rule = { protocol: 'tcp', translation: { address: '192.168.0.100' } }
  const data = {
    destination: {
      rule: {
        '10': { ...rule, disable: {} },
        '20': { ...rule, disable: {}, destination: { port: '8080' } },
        '30': rule,
      },
    },
  }
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data })))
  renderWithProviders(<DestinationRulesPage />)
  await userEvent.click(await screen.findByRole('button', { name: 'Enable destination NAT rule 10' }))
  expect(screen.getByRole('dialog', { name: 'Enable destination NAT rule 10?' })).toHaveTextContent(
    /If you reach this app over IPv4.*you lose access/,
  )
  expect(queuedOps()).toEqual([])
  await userEvent.click(screen.getByRole('button', { name: 'Enable' }))
  expect(queuedOps()).toEqual([{ op: 'delete', path: rulePath('10', 'disable') }])
})

it('enables a rule for another port, and disables a rule, without a question', async () => {
  const rule = { protocol: 'tcp', translation: { address: '192.168.0.100' } }
  const data = { destination: { rule: { '20': { ...rule, disable: {}, destination: { port: '8080' } }, '30': rule } } }
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data })))
  renderWithProviders(<DestinationRulesPage />)
  await userEvent.click(await screen.findByRole('button', { name: 'Enable destination NAT rule 20' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(queuedOps()).toEqual([{ op: 'delete', path: rulePath('20', 'disable') }])
})

it('disables a rule', async () => {
  renderWithProviders(<DestinationRulesPage />)
  await userEvent.click(await screen.findByRole('button', { name: 'Disable destination NAT rule 10' }))
  expect(queuedOps()).toEqual([{ op: 'set', path: rulePath('10', 'disable') }])
})

it('spreads connections over several servers', async () => {
  const user = userEvent.setup()
  renderWithProviders(<DestinationRulesPage />)
  await screen.findByText('Web server')
  await user.click(screen.getByRole('button', { name: 'Add rule' }))
  await fill(choice('Protocol'), 'udp')
  await user.click(screen.getByRole('button', { name: 'Load balancing' }))
  expect(screen.getByRole('button', { name: /^Spreads connections over several servers.*Unlike HAProxy/ })).toBeInTheDocument()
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
  // It isn't known which interface the user comes in through.
  loadClient('203.0.113.9')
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

describe('the rules that carry the connection to this app', () => {
  // The address of the browser is a name here, so any rule for this port could carry it.
  const forward = { protocol: 'tcp', translation: { address: '192.168.0.100' } }
  const load = (rule: object) =>
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { destination: { rule } } })))
  const twoRules = { '10': { ...forward, destination: { port: '8080' } }, '30': forward }

  it('ask before they are disabled', async () => {
    load(twoRules)
    renderWithProviders(<DestinationRulesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Disable destination NAT rule 30' }))
    expect(screen.getByRole('dialog', { name: 'Disable destination NAT rule 30?' })).toHaveTextContent(
      /If you reach this app through this rule, you lose access if you disable it/,
    )
    expect(queuedOps()).toEqual([])
    await userEvent.click(screen.getByRole('button', { name: 'Disable' }))
    expect(queuedOps()).toEqual([{ op: 'set', path: rulePath('30', 'disable') }])
  })

  it('ask before they are deleted', async () => {
    load(twoRules)
    renderWithProviders(<DestinationRulesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete destination NAT rule 30' }))
    expect(screen.getByRole('dialog', { name: 'Delete destination NAT rule 30?' })).toHaveTextContent(/if you delete it/)
  })

  it('ask nothing for a rule of another port', async () => {
    load(twoRules)
    renderWithProviders(<DestinationRulesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Disable destination NAT rule 10' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(queuedOps()).toEqual([{ op: 'set', path: rulePath('10', 'disable') }])
  })

  it('ask before a rule is deleted that keeps the connection out of the rules after it', async () => {
    load({ '10': { protocol: 'tcp', exclude: {} }, '20': forward })
    renderWithProviders(<DestinationRulesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete destination NAT rule 10' }))
    expect(screen.getByRole('dialog', { name: 'Delete destination NAT rule 10?' })).toHaveTextContent(
      /keeps the connection to this app out of the rules after it.*another host/,
    )
  })

  it('ask before the form takes a rule away from the connection, in red', async () => {
    load(twoRules)
    renderWithProviders(<DestinationRulesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Edit destination NAT rule 30' }))
    expect(screen.getByRole('alert')).toHaveTextContent(/^If you reach this app over IPv4/)
    await userEvent.click(screen.getByRole('checkbox', { name: 'Disable this rule' }))
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent(/you lose access if you change it/)
    expect(alert.getAttribute('style')).toContain('--mantine-color-red-')
  })
})
