import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { describeEntry } from '../../lib/describeChanges'
import { invalidateConfigQueries } from '../../lib/invalidateConfigQueries'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import SourceRulesPage from './SourceRulesPage'

const NAT = {
  source: {
    rule: {
      '100': {
        description: 'LAN to WAN',
        'outbound-interface': { name: 'eth0' },
        source: { address: '192.168.0.0/24' },
        translation: { address: 'masquerade' },
      },
      '20': {
        description: 'To the branch office',
        destination: { group: { 'network-group': 'BRANCH' } },
        exclude: {},
        disable: {},
      },
    },
  },
}

const rulePath = (number: string, ...rest: string[]) => ['nat', 'source', 'rule', number, ...rest]
const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const group = (name: string) => within(screen.getByRole('group', { name }))
const queueForm = () => userEvent.click(screen.getByRole('button', { name: 'Queue changes' }))
const cells = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .slice(0, -1)
        .map((cell) => cell.textContent),
    )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: NAT })))
})

async function openForm(button: string) {
  const user = userEvent.setup()
  renderWithProviders(<SourceRulesPage />)
  await user.click(await screen.findByRole('button', { name: button }))
  await waitFor(() => expect(field('Description')).toHaveFocus())
  return user
}

describe('the list', () => {
  it('shows the rules by number, with their match and translation', async () => {
    renderWithProviders(<SourceRulesPage />)
    await screen.findByText('LAN to WAN')
    expect(cells()).toEqual([
      ['20', 'To the branch officeDisabled', 'any', 'all', 'any', 'grp:BRANCH', 'not translated'],
      ['100', 'LAN to WAN', 'eth0', 'all', '192.168.0.0/24', 'any', 'masquerade'],
    ])
  })

  it('says that a rule has conditions the form does not know', async () => {
    const rule = { 'outbound-interface': { group: 'WAN' }, mark: '5', source: { geoip: {} }, exclude: {} }
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { source: { rule: { '10': rule } } } })))
    renderWithProviders(<SourceRulesPage />)
    await screen.findByText('not translated')
    expect(cells()).toEqual([
      ['10', '', 'grp:WAN, other conditions', 'all', 'other conditions', 'any', 'not translated'],
    ])
  })

  it('shows all conditions and what the translation does besides', async () => {
    const rule = {
      'outbound-interface': { name: 'eth0' },
      'packet-type': 'host',
      protocol: 'tcp',
      source: { fqdn: 'nas.example.com', group: { 'mac-group': 'NAS' } },
      destination: { group: { 'domain-group': 'VIDEO' } },
      log: {},
      translation: { address: '203.0.113.5-203.0.113.9', options: { 'address-mapping': 'persistent', 'port-mapping': 'random' } },
    }
    const balanced = {
      protocol: 'tcp',
      'load-balance': { hash: 'source-address', backend: { '203.0.113.5': { weight: '60' }, '203.0.113.6': { weight: '40' } } },
    }
    server.use(
      http.get('/api/config/tree', () => HttpResponse.json({ data: { source: { rule: { '10': rule, '20': balanced } } } })),
    )
    renderWithProviders(<SourceRulesPage />)
    await screen.findByText('eth0, packet type host')
    expect(cells()).toEqual([
      [
        '10',
        '',
        'eth0, packet type host',
        'tcp',
        'nas.example.com grp:NAS',
        'grp:VIDEO',
        '203.0.113.5-203.0.113.9, random port, same address for each client, logged',
      ],
      ['20', '', 'any', 'tcp', 'any', 'any', 'one of 203.0.113.5 (60), 203.0.113.6 (40) by source-address'],
    ])
  })

  it('offers to add a rule when there are none', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: {} })))
    renderWithProviders(<SourceRulesPage />)
    const cell = await screen.findByRole('cell', { name: /no source nat rules yet/i })
    expect(within(cell).getByRole('button', { name: 'Add rule' })).toBeInTheDocument()
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<SourceRulesPage />)
    expect(await screen.findByText(/failed to load nat configuration/i)).toBeInTheDocument()
  })

  it('queues a deletion, which can be undone', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SourceRulesPage />)
    await user.click(await screen.findByRole('button', { name: 'Delete source NAT rule 100' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: rulePath('100') }])
    expect(screen.getByText('To be deleted')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit source NAT rule 100' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Restore source NAT rule 100' }))
    expect(queuedOps()).toEqual([])
  })
})

describe('the hits', () => {
  it('are shown for committed and enabled rules after a click', async () => {
    let requests = 0
    server.use(
      http.get('/api/nat/source/hits', () => {
        requests++
        return HttpResponse.json({ rules: { '20': { packets: 3, bytes: 3 }, '100': { packets: 1204, bytes: 72240 } } })
      }),
    )
    const { queryClient } = renderWithProviders(<SourceRulesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Show hits' }))
    expect(await screen.findByText(/^Counted since the last firewall or NAT change/)).toBeInTheDocument()
    expect(cells().map((row) => row[7])).toEqual(['', '1,204 (70.55\u00a0KB)'])

    await userEvent.click(screen.getByRole('button', { name: 'Delete source NAT rule 100' }))
    expect(cells().map((row) => row[7])).toEqual(['', ''])
    act(() => invalidateConfigQueries(queryClient))
    expect(await screen.findByRole('button', { name: 'Show hits' })).toBeInTheDocument()
    expect(cells()[0]).toHaveLength(7)
    expect(requests).toBe(1)
  })

  it('are not offered without committed rules', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: {} })))
    queueChanges([{ op: 'set', path: rulePath('10', 'exclude') }], { kind: 'new', text: '' })
    renderWithProviders(<SourceRulesPage />)
    await screen.findByText('not translated')
    expect(screen.queryByRole('button', { name: 'Show hits' })).not.toBeInTheDocument()
  })
})

describe('a new rule', () => {
  it('is queued with what was entered and marked in the list', async () => {
    const user = await openForm('Add rule')
    expect(field('Rule number')).toHaveValue('110')

    await fill(field('Description'), 'Guests to WAN')
    await fill(choice('Outbound interface'), 'eth1')
    await user.click(screen.getByRole('button', { name: 'Source' }))
    await fill(group('Source').getByRole('textbox', { name: 'Address' }), '10.0.0.0/24')
    await fill(choice('Translation address'), 'masquerade')
    await queueForm()

    expect(queuedOps()).toEqual([
      { op: 'set', path: rulePath('110', 'description'), value: 'Guests to WAN' },
      { op: 'set', path: rulePath('110', 'source', 'address'), value: '10.0.0.0/24' },
      { op: 'set', path: rulePath('110', 'translation', 'address'), value: 'masquerade' },
      { op: 'set', path: rulePath('110', 'outbound-interface', 'name'), value: 'eth1' },
    ])
    expect(describeEntry(usePendingChangesStore.getState().changes)).toEqual({
      kind: 'new',
      text: 'source NAT rule 110: Guests to WAN',
    })
    expect(cells()[2]).toEqual(['110', 'Guests to WANNew', 'eth1', 'all', '10.0.0.0/24', 'any', 'masquerade'])
  })

  it('needs a free number and a translation', async () => {
    await openForm('Add rule')
    await fill(field('Rule number'), '100')
    expect(screen.getByText('Rule 100 already exists.')).toBeInTheDocument()

    await queueForm()
    expect(screen.getByText('Enter an address or a port.')).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })

  it('needs no translation if it is excluded from NAT', async () => {
    const user = await openForm('Add rule')
    await user.click(screen.getByRole('checkbox', { name: 'Exclude from NAT' }))
    await queueForm()
    expect(queuedOps()).toEqual([{ op: 'set', path: rulePath('110', 'exclude') }])
  })

  it('shows what is wrong with a value while typing', async () => {
    const user = await openForm('Add rule')
    await user.click(screen.getByRole('button', { name: 'Source' }))
    await fill(group('Source').getByRole('textbox', { name: 'Address' }), '10.0.0.1/24')
    expect(screen.getByText('Use 10.0.0.0/24 for the whole network.')).toBeInTheDocument()

    await fill(group('Source').getByRole('textbox', { name: 'Port' }), '70000')
    expect(screen.getByText(/enter ports from 1 to 65535/i)).toBeInTheDocument()
  })

  it('rejects combinations that VyOS rejects', async () => {
    const user = await openForm('Add rule')
    await user.click(screen.getByRole('button', { name: 'Destination' }))
    await fill(group('Destination').getByRole('textbox', { name: 'Port' }), '443')
    expect(screen.getByText('Ports need tcp, udp or tcp_udp.')).toBeInTheDocument()
    await fill(choice('Protocol'), 'tcp')
    expect(screen.queryByText('Ports need tcp, udp or tcp_udp.')).not.toBeInTheDocument()

    await fill(group('Destination').getByRole('textbox', { name: 'Address' }), '192.0.2.1')
    await fill(choice('Address group'), 'SERVERS')
    expect(screen.getByText("Can't be combined with another address or group.")).toBeInTheDocument()
  })
})

describe('editing', () => {
  it('queues only what was changed', async () => {
    await openForm('Edit source NAT rule 100')
    expect(field('Rule number')).toBeDisabled()
    await fill(field('Description'), 'Everyone to WAN')
    await queueForm()

    expect(queuedOps()).toEqual([{ op: 'set', path: rulePath('100', 'description'), value: 'Everyone to WAN' }])
    expect(describeEntry(usePendingChangesStore.getState().changes)).toEqual({
      kind: 'changed',
      text: 'source NAT rule 100: Everyone to WAN',
    })
    expect(cells()[1][1]).toBe('Everyone to WANChanged')
  })

  it('continues from what is queued for the rule', async () => {
    queueChanges(
      [
        { op: 'set', path: rulePath('110', 'outbound-interface', 'name'), value: 'eth1' },
        { op: 'set', path: rulePath('110', 'translation', 'address'), value: 'masquerade' },
      ],
      { kind: 'new', text: '' },
    )
    const user = await openForm('Edit source NAT rule 110')
    expect(choice('Translation address')).toHaveValue('masquerade')
    await user.clear(choice('Outbound interface'))
    await fill(choice('Translation address'), '203.0.113.5')
    await queueForm()

    expect(queuedOps().slice(2)).toEqual([
      { op: 'set', path: rulePath('110', 'translation', 'address'), value: '203.0.113.5' },
      { op: 'delete', path: rulePath('110', 'outbound-interface') },
    ])
    expect(cells()[2]).toEqual(['110', 'New', 'any', 'all', 'any', 'any', '203.0.113.5'])
  })

  it('keeps a rule usable whose translation the form does not cover', async () => {
    const rule = { translation: { redirect: {} } }
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { source: { rule: { '10': rule } } } })))
    await openForm('Edit source NAT rule 10')
    expect(cells()[0][6]).toBe('redirect')
    await fill(field('Description'), 'Redirected')
    await queueForm()
    expect(queuedOps()).toEqual([{ op: 'set', path: rulePath('10', 'description'), value: 'Redirected' }])
  })
})
