import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { describeEntry } from '../../lib/describeChanges'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import Nat66Page from './Nat66Page'

const NAT66 = {
  source: {
    rule: {
      '10': {
        description: 'Guests',
        'outbound-interface': { name: 'eth0' },
        source: { prefix: 'fd00:1::/64' },
        destination: { group: { 'domain-group': 'VIDEO', 'mac-group': 'TV' } },
        translation: { address: 'masquerade' },
      },
    },
  },
  destination: {
    rule: {
      '10': {
        description: 'Web server',
        protocol: 'tcp',
        destination: { address: '2001:db8::80', port: '443' },
        translation: { address: 'fd00:1::80', port: '8443' },
      },
    },
  },
}

const rulePath = (side: string, number: string, ...rest: string[]) => ['nat66', side, 'rule', number, ...rest]
const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const group = (name: string) => within(screen.getByRole('group', { name }))

let paths: (string | null)[]
beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  paths = []
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      paths.push(new URL(request.url).searchParams.get('path'))
      return HttpResponse.json({ data: NAT66 })
    }),
  )
})

async function open(button: string) {
  renderWithProviders(<Nat66Page />)
  await screen.findByText('Guests')
  await click(button)
}

describe('the lists', () => {
  it('show the rules of both directions', async () => {
    renderWithProviders(<Nat66Page />)
    expect(
      await screen.findByRole('row', { name: /10 Guests eth0 all fd00:1::\/64 grp:TV grp:VIDEO masquerade/ }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('row', { name: /10 Web server any tcp any 2001:db8::80 :443 fd00:1::80 :8443/ }),
    ).toBeInTheDocument()
    expect(paths).toContain('nat66')
  })

  it('say that IPv6 normally needs no NAT', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: {} })))
    renderWithProviders(<Nat66Page />)
    expect(await screen.findByText(/No source NAT66 rules yet\. Normally, IPv6 needs none/)).toBeInTheDocument()
    expect(screen.getByText(/No destination NAT66 rules yet\./)).toBeInTheDocument()
  })

  it('show the hits of each direction', async () => {
    server.use(
      http.get('/api/nat66/destination/hits', () =>
        HttpResponse.json({ rules: { '10': { packets: 7, bytes: 560 } } }),
      ),
    )
    renderWithProviders(<Nat66Page />)
    await screen.findByText('Web server')
    const section = within(screen.getByRole('region', { name: 'Destination rules' }))
    await userEvent.click(section.getByRole('button', { name: 'Show hits' }))
    expect(await section.findByRole('cell', { name: /^7 \(560/ })).toBeInTheDocument()
  })

  it('delete a rule', async () => {
    await open('Delete destination NAT66 rule 10')
    expect(queuedOps()).toEqual([{ op: 'delete', path: rulePath('destination', '10') }])
  })
})

describe('a source rule', () => {
  it('translates a prefix', async () => {
    await open('Add source rule')
    await fill(field('Description'), 'LAN')
    await fill(choice('Outbound interface'), 'eth0')
    await click('Source')
    await fill(group('Source').getByRole('textbox', { name: 'Prefix' }), 'fd00:2::/64')
    await click('Destination')
    await fill(group('Destination').getByRole('textbox', { name: 'Prefix' }), '!fd00::/8')
    await fill(choice('Translation address'), '2001:db8:2::/64')
    await click('Queue changes')

    expect(queuedOps()).toEqual([
      { op: 'set', path: rulePath('source', '20', 'description'), value: 'LAN' },
      { op: 'set', path: rulePath('source', '20', 'source', 'prefix'), value: 'fd00:2::/64' },
      { op: 'set', path: rulePath('source', '20', 'destination', 'prefix'), value: '!fd00::/8' },
      { op: 'set', path: rulePath('source', '20', 'translation', 'address'), value: '2001:db8:2::/64' },
      { op: 'set', path: rulePath('source', '20', 'outbound-interface', 'name'), value: 'eth0' },
    ])
    expect(describeEntry(usePendingChangesStore.getState().changes)).toEqual({
      kind: 'new',
      text: 'source NAT66 rule 20: LAN',
    })
  })

  it('shows what VyOS rejects', async () => {
    await open('Add source rule')
    await click('Queue changes')
    expect(screen.getByText('Enter an address, a prefix or masquerade.')).toBeInTheDocument()
    await click('Source')
    const prefix = group('Source').getByRole('textbox', { name: 'Prefix' })
    await fill(prefix, '!fd00:2::/64')
    expect(prefix).toBeInvalid()
    await fill(prefix, 'fd00:2::1')
    expect(prefix).toBeInvalid()
    await fill(group('Source').getByRole('combobox', { name: 'Address group' }), 'A')
    await fill(group('Source').getByRole('combobox', { name: 'Domain group' }), 'B')
    expect(screen.getByText('Only one of address, network and domain group is possible.')).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })
})

describe('a destination rule', () => {
  it('warns if it can catch the connection to this app', async () => {
    await open('Add destination rule')
    expect(screen.queryByText(/you lose access/)).not.toBeInTheDocument()
    await fill(choice('Translation address'), 'fd00:1::80')
    expect(screen.getByText(/you lose access/)).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Redirect to router port' })).not.toBeInTheDocument()
  }, 15_000)

  it('leaves no empty translation behind', async () => {
    await open('Edit destination NAT66 rule 10')
    await fill(choice('Translation address'), '')
    await fill(field('Translation port'), '')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Exclude from NAT' }))
    await click('Queue changes')
    await waitFor(() =>
      expect(queuedOps()).toEqual([
        { op: 'delete', path: rulePath('destination', '10', 'translation') },
        { op: 'set', path: rulePath('destination', '10', 'exclude') },
      ]),
    )
  })
})

it('has no groups for the source on a router without them', async () => {
  routerHas(['source prefix', 'source port', 'destination group'].map((option) => `nat66 source rule * ${option}`))
  await open('Edit source NAT66 rule 10')
  expect(group('Source').getByRole('textbox', { name: 'Port' })).toBeInTheDocument()
  expect(group('Source').queryByRole('combobox')).not.toBeInTheDocument()
  expect(group('Destination').getAllByRole('combobox')).toHaveLength(5)
})

it('renumbers one of the two lists', async () => {
  await open('Renumber destination rules')
  await fill(field('First number'), '5')
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'delete', path: rulePath('destination', '10') },
    { op: 'set', path: rulePath('destination', '5', 'description'), value: 'Web server' },
    { op: 'set', path: rulePath('destination', '5', 'protocol'), value: 'tcp' },
    { op: 'set', path: rulePath('destination', '5', 'destination', 'address'), value: '2001:db8::80' },
    { op: 'set', path: rulePath('destination', '5', 'destination', 'port'), value: '443' },
    { op: 'set', path: rulePath('destination', '5', 'translation', 'address'), value: 'fd00:1::80' },
    { op: 'set', path: rulePath('destination', '5', 'translation', 'port'), value: '8443' },
  ])
  expect(screen.getByRole('button', { name: 'Add destination rule' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Add source rule' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Renumber source rules' })).not.toHaveAttribute('aria-disabled')
})

describe('a source rule without an outbound interface', () => {
  it('asks before it is enabled, because this app can lose its connection to VyOS', async () => {
    const data = { source: { rule: { '10': { disable: {}, translation: { address: '2001:db8::5' } } } } }
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data })))
    renderWithProviders(<Nat66Page />)
    await userEvent.click(await screen.findByRole('button', { name: 'Enable source NAT66 rule 10' }))
    expect(screen.getByRole('dialog', { name: 'Enable source NAT66 rule 10?' })).toHaveTextContent(
      /Without an outbound interface.*this app can lose its connection to VyOS/,
    )
    expect(queuedOps()).toEqual([])
    await click('Enable')
    expect(queuedOps()).toEqual([{ op: 'delete', path: rulePath('source', '10', 'disable') }])
  })

  it('is a lockout in the form', async () => {
    const data = { source: { rule: { '10': { translation: { address: '2001:db8::5' } } } } }
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data })))
    renderWithProviders(<Nat66Page />)
    await userEvent.click(await screen.findByRole('button', { name: 'Edit source NAT66 rule 10' }))
    expect(screen.getByRole('alert').getAttribute('style')).toContain('--mantine-color-red-')
  })
})
