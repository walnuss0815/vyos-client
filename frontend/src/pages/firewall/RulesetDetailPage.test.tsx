import { act, createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { describeEntry } from '../../lib/describeChanges'
import { invalidateConfigQueries } from '../../lib/invalidateConfigQueries'
import { MASK_PLACEHOLDER } from '../../lib/masking'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import { loadClient } from '../../test/client'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import RulesetDetailPage from './RulesetDetailPage'

const FIREWALL = {
  zone: { LAN: { from: { WAN: { firewall: { 'ipv6-name': 'V6' } } } } },
  group: { 'address-group': { V4HOSTS: {} }, 'ipv6-address-group': { V6HOSTS: {} } },
  ipv4: {
    forward: {
      filter: {
        'default-action': 'drop',
        rule: {
          '10': {
            action: 'accept',
            protocol: 'tcp',
            description: 'allow web',
            destination: { port: '443' },
            state: ['new'],
            limit: { rate: '5/minute' },
          },
          '20': { action: 'jump', 'jump-target': 'CHAIN', 'inbound-interface': { name: 'eth1' } },
          '30': { action: 'offload', 'offload-target': 'FT', source: { geoip: { 'something-new': 'de' } }, disable: {} },
        },
      },
    },
    input: { filter: { rule: { '10': { action: 'accept' } } } },
    name: { CHAIN: {}, OTHER: {} },
  },
  ipv6: { name: { V6: { rule: { '10': { action: 'accept' } } } } },
}

const FORWARD = ['firewall', 'ipv4', 'forward', 'filter']
const rulePath = (number: string, ...rest: string[]) => [...FORWARD, 'rule', number, ...rest]
const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
// The settings of the ruleset stay on the page behind the drawer of a rule.
const scope = () => (screen.queryByRole('dialog') ? drawer() : screen)
const button = (name: string | RegExp) => scope().getByRole('button', { name })
const click = (name: string) => userEvent.click(button(name))
const field = (name: string) => scope().getByRole('textbox', { name })
const choice = (name: string) => scope().getByRole('combobox', { name })
const drawer = () => within(screen.getByRole('dialog'))
const rows = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .slice(0, -1)
        .map((cell) => cell.textContent),
    )
const load = (firewall: unknown) =>
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      return HttpResponse.json({ data: path === 'firewall' ? firewall : {} })
    }),
  )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(FIREWALL)
})

const show = (ruleset: string) =>
  renderWithProviders(
    <Routes>
      <Route path="/firewall/rulesets" element="the list" />
      <Route path="/firewall/rulesets/:family/:kind/:id" element={<RulesetDetailPage />} />
    </Routes>,
    { route: `/firewall/rulesets/${ruleset}` },
  )

async function open(ruleset = 'ipv4/base/forward') {
  const result = show(ruleset)
  await screen.findByRole('link', { name: 'Rulesets' })
  return result
}

const FORWARD_RULE = 'IPv4 ruleset forward rule'

describe('RulesetDetailPage', () => {
  it('shows the rules in their order with everything they match', async () => {
    await open()
    expect(rows()).toEqual([
      ['10', 'accept', 'allow web', 'tcp', 'any', ':443', 'state new, at most 5/minute'],
      ['20', 'jumpCHAIN', '', 'all', 'any', 'any', 'from eth1'],
      ['30', 'offloadto flowtable FTDisabled', '', 'all', 'other conditions', 'any', ''],
    ])
  })

  it.each(['ipv4/nonsense/forward', 'ipv5/base/forward'])('leads from %s to the list', async (ruleset) => {
    renderWithProviders(
      <Routes>
        <Route path="/firewall/rulesets" element="the list" />
        <Route path="/firewall/rulesets/:family/:kind/:id" element={<RulesetDetailPage />} />
      </Routes>,
      { route: `/firewall/rulesets/${ruleset}` },
    )
    expect(await screen.findByText('the list')).toBeInTheDocument()
  })

  it('says that a ruleset does not exist', async () => {
    await open('ipv4/custom/NOPE')
    expect(screen.getByText('There is no IPv4 ruleset NOPE.')).toBeInTheDocument()
  })

  it('sets up a base ruleset without configuration', async () => {
    await open('ipv6/base/forward')
    expect(screen.getByText(/^No rules yet/)).toBeInTheDocument()
    expect(choice('Default action')).toHaveDisplayValue('Default (accept)')
    expect(screen.queryByRole('button', { name: 'Delete IPv6 ruleset forward' })).not.toBeInTheDocument()
    await userEvent.selectOptions(choice('Default action'), 'drop')
    await fill(field('Description'), 'Passing through')
    await click('Queue changes')
    const path = ['firewall', 'ipv6', 'forward', 'filter']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path, 'description'], value: 'Passing through' },
      { op: 'set', path: [...path, 'default-action'], value: 'drop' },
    ])
  })

  it('offers other default actions for a custom ruleset', async () => {
    await open('ipv6/custom/V6')
    expect(within(choice('Default action')).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Default (drop)',
      'accept',
      'drop: discard silently',
      'reject: discard and tell the sender',
      'return: go back to where the ruleset was used',
      'continue: go back to where the ruleset was used',
      'jump: go on in another ruleset',
    ])
  })

  it('sets a jump as the default action, and logs it', async () => {
    await open('ipv4/custom/CHAIN')
    await userEvent.selectOptions(choice('Default action'), 'jump')
    await click('Queue changes')
    expect(choice('Default jump target')).toHaveAccessibleDescription('Enter a ruleset.')
    await fill(choice('Default jump target'), 'CHAIN')
    expect(choice('Default jump target')).toHaveAccessibleDescription('Choose another ruleset.')
    await fill(choice('Default jump target'), 'OTHER')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Log the default action' }))
    await click('Queue changes')
    const path = ['firewall', 'ipv4', 'name', 'CHAIN']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path, 'default-action'], value: 'jump' },
      { op: 'set', path: [...path, 'default-jump-target'], value: 'OTHER' },
      { op: 'set', path: [...path, 'default-log'] },
    ])
  })

  it('warns before connections are not tracked', async () => {
    load({ ipv4: { input: { filter: { rule: { '10': { action: 'accept', state: 'established' } } } } } })
    await open('ipv4/base/input')
    await userEvent.click(screen.getByRole('checkbox', { name: "Don't track connections" }))
    expect(screen.getByText(/^Connection states no longer match.*you lose access/)).toBeInTheDocument()
    await click('Queue changes')
    expect(await screen.findByText(/^Rules of input match a connection state \(10\)/)).toBeInTheDocument()
  })

  it('warns for a custom ruleset that the traffic of the router passes', async () => {
    load({
      ipv4: {
        input: { filter: { rule: { '10': { action: 'jump', 'jump-target': 'CHAIN' } } } },
        name: { CHAIN: { rule: { '10': { action: 'accept' } } } },
      },
    })
    await open('ipv4/custom/CHAIN')
    expect(screen.getByText(/^Traffic of the router itself passes this ruleset.*Safe apply/)).toBeInTheDocument()
    await click('Edit IPv4 ruleset CHAIN rule 10')
    expect(drawer().getByText(/can decide whether you reach the router/)).toBeInTheDocument()
  })

  it('deletes a custom ruleset after it named what uses it', async () => {
    await open('ipv6/custom/V6')
    await click('Delete IPv6 ruleset V6')
    expect(screen.getByText(/commit fails while .*: zone LAN for traffic from WAN\./)).toBeInTheDocument()
    await click('Delete')
    expect(queuedOps()).toEqual([{ op: 'delete', path: ['firewall', 'ipv6', 'name', 'V6'] }])
    expect(screen.getByText('the list')).toBeInTheDocument()
  })

  it('warns where a change can lock the user out', async () => {
    const { unmount } = await open('ipv4/base/input')
    expect(screen.getByText(/decides who reaches the router itself, including this app.*Safe apply/)).toBeInTheDocument()
    await click('Delete IPv4 ruleset input rule 10')
    expect(drawer().getByText(/You can lose access/)).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
    await click('Cancel')
    await click('Edit IPv4 ruleset input rule 10')
    expect(drawer().getByText(/can decide whether you reach the router/)).toBeInTheDocument()
    unmount()
    await open()
    expect(screen.queryByText(/lose access/)).not.toBeInTheDocument()
  })
})

describe('disabling and enabling a rule', () => {
  const INPUT = ['firewall', 'ipv4', 'input', 'filter', 'rule']
  const RULES = {
    ipv4: {
      input: { filter: { rule: { '10': { action: 'accept' }, '20': { action: 'drop', disable: {} }, '30': { action: 'accept', disable: {} } } } },
      forward: { filter: { rule: { '10': { action: 'drop' } } } },
    },
  }
  const asked = (name: string) => screen.getByRole('dialog', { name })

  it('asks before a rule that can let the user in is disabled', async () => {
    load(RULES)
    await open('ipv4/base/input')
    await click('Disable IPv4 ruleset input rule 10')
    expect(asked('Disable IPv4 ruleset input rule 10?')).toHaveTextContent(/You can lose access/)
    expect(queuedOps()).toEqual([])
    await click('Disable')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...INPUT, '10', 'disable'] }])
  })

  it('asks before a rule that blocks is enabled', async () => {
    load(RULES)
    await open('ipv4/base/input')
    await click('Enable IPv4 ruleset input rule 20')
    expect(asked('Enable IPv4 ruleset input rule 20?')).toHaveTextContent(/can decide whether you reach the router/)
    expect(queuedOps()).toEqual([])
    await click('Enable')
    expect(queuedOps()).toEqual([{ op: 'delete', path: [...INPUT, '20', 'disable'] }])
  })

  it('enables a rule that accepts at once', async () => {
    load(RULES)
    await open('ipv4/base/input')
    await click('Enable IPv4 ruleset input rule 30')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(queuedOps()).toEqual([{ op: 'delete', path: [...INPUT, '30', 'disable'] }])
  })

  it('asks nothing about rules that the connection to this app never meets', async () => {
    const config: Record<string, unknown> = {
      interfaces: { ethernet: { eth1: {}, eth3: {} } },
      firewall: {
        ipv4: {
          input: {
            filter: {
              rule: {
                '10': { action: 'accept', protocol: 'icmp' },
                '20': { action: 'accept', 'inbound-interface': { name: 'eth1' } },
                '30': { action: 'accept', protocol: 'tcp', destination: { port: '22' } },
                '40': { action: 'accept', state: ['established'] },
                '50': { action: 'accept', 'inbound-interface': { name: 'eth3' } },
              },
            },
          },
        },
      },
    }
    server.use(
      http.get('/api/config/tree', ({ request }) => HttpResponse.json({ data: config[new URL(request.url).searchParams.get('path') ?? ''] ?? null })),
    )
    loadClient('203.0.113.9', { clientInterface: 'eth3' })
    vi.stubGlobal('location', new URL('https://192.0.2.1:8443/'))
    await open('ipv4/base/input')
    await waitFor(() => expect(button('Delete IPv4 ruleset input rule 10')).not.toHaveAttribute('aria-disabled'))
    await click('Edit IPv4 ruleset input rule 10')
    expect(drawer().queryByText(/can decide whether you reach the router/)).not.toBeInTheDocument()
    await userEvent.clear(choice('Protocol'))
    expect(drawer().getByText(/can decide whether you reach the router/)).toBeInTheDocument()
    await fill(choice('Protocol'), 'icmp')
    await click('Cancel')
    for (const number of ['40', '50']) {
      await click(`Disable IPv4 ruleset input rule ${number}`)
      await click('Cancel')
      await click(`Delete IPv4 ruleset input rule ${number}`)
      await click('Cancel')
    }
    expect(queuedOps()).toEqual([])
    for (const number of ['10', '20', '30']) await click(`Delete IPv4 ruleset input rule ${number}`)
    expect(queuedOps()).toHaveLength(3)
    vi.unstubAllGlobals()
  })

  it('asks about a group that the interface of the user joins in the same commit', async () => {
    const config: Record<string, unknown> = {
      interfaces: { ethernet: { eth1: {}, eth3: {} } },
      firewall: {
        group: { 'interface-group': { LAN: { interface: 'eth1' } } },
        ipv4: { input: { filter: { rule: { '10': { action: 'drop', 'inbound-interface': { group: 'LAN' }, disable: {} } } } } },
      },
    }
    server.use(
      http.get('/api/config/tree', ({ request }) => HttpResponse.json({ data: config[new URL(request.url).searchParams.get('path') ?? ''] ?? null })),
    )
    loadClient('203.0.113.9', { clientInterface: 'eth3' })
    queueChanges([{ op: 'set', path: ['firewall', 'group', 'interface-group', 'LAN', 'interface'], value: 'eth3', additive: true }], { kind: 'changed', text: 'x' })
    await open('ipv4/base/input')
    await waitFor(() => expect(button('Enable IPv4 ruleset input rule 10')).not.toHaveAttribute('aria-disabled'))
    await click('Enable IPv4 ruleset input rule 10')
    expect(asked('Enable IPv4 ruleset input rule 10?')).toHaveTextContent(/can decide whether you reach the router/)
    expect(queuedOps()).toHaveLength(1)
  })

  it('asks nothing where no rule can lock the user out', async () => {
    load(RULES)
    await open('ipv4/base/forward')
    await click('Disable IPv4 ruleset forward rule 10')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(queuedOps()).toEqual([{ op: 'set', path: [...FORWARD, 'rule', '10', 'disable'] }])
  })
})

describe('the default action of a ruleset that guards the router', () => {
  const asked = () => screen.queryByText(/What no rule accepts/)

  it.each([
    ['ipv4/base/input', 'drop', /is dropped, also the connection to this app/],
    ['ipv4/custom/CHAIN', 'reject', /is dropped/],
    ['ipv4/custom/OTHER', 'jump', /goes on in another ruleset, where it can be dropped/],
  ])('warns in red in %s if it is %s', async (ruleset, action, text) => {
    load({
      ipv4: {
        input: { filter: { rule: { '10': { action: 'jump', 'jump-target': 'CHAIN' }, '20': { action: 'jump', 'jump-target': 'OTHER' } } } },
        forward: { filter: {} },
        name: { CHAIN: {}, OTHER: {} },
      },
    })
    await open(ruleset)
    expect(asked()).not.toBeInTheDocument()
    await userEvent.selectOptions(choice('Default action'), action)
    expect(screen.getByText(text).closest('[role="alert"]')!.getAttribute('style')).toContain('--mantine-color-red-')
  })

  const SECURED = {
    ipv4: {
      input: { filter: { 'default-action': 'drop', rule: { '10': { action: 'jump', 'jump-target': 'CHAIN' } } } },
      name: { CHAIN: { 'default-action': 'accept' } },
    },
  }

  it('says nothing about a default action that was drop already', async () => {
    load(SECURED)
    await open('ipv4/base/input')
    expect(asked()).not.toBeInTheDocument()
    await userEvent.selectOptions(choice('Default action'), 'accept')
    expect(asked()).not.toBeInTheDocument()
    await userEvent.selectOptions(choice('Default action'), 'drop')
    expect(asked()).not.toBeInTheDocument()
  })

  it('warns if a custom ruleset goes from accept to the default, which is drop', async () => {
    load(SECURED)
    await open('ipv4/custom/CHAIN')
    expect(asked()).not.toBeInTheDocument()
    await userEvent.selectOptions(choice('Default action'), '')
    expect(screen.getByText(/What no rule accepts is dropped/).closest('[role="alert"]')!.getAttribute('style')).toContain(
      '--mantine-color-red-',
    )
    await userEvent.selectOptions(choice('Default action'), 'accept')
    expect(asked()).not.toBeInTheDocument()
  })

  it('says nothing for accept, or where no rule can lock the user out', async () => {
    load(FIREWALL)
    const { unmount } = await open('ipv4/base/input')
    await userEvent.selectOptions(choice('Default action'), 'accept')
    expect(asked()).not.toBeInTheDocument()
    unmount()
    await open('ipv4/base/forward')
    await userEvent.selectOptions(choice('Default action'), 'drop')
    expect(asked()).not.toBeInTheDocument()
  })
})

describe('the hits', () => {
  const HITS = {
    'ipv4 forward filter': {
      '10': { packets: 4251, bytes: 3005791 },
      '20': { packets: 0, bytes: 0 },
      '30': { packets: 7, bytes: 7 },
      default: { packets: 2, bytes: 120 },
    },
    'ipv6 name V6': { default: { packets: 1, bytes: 80 } },
  }
  let requests = 0
  const answer = (rulesets: unknown) =>
    server.use(
      http.get('/api/firewall/hits', () => {
        requests++
        return HttpResponse.json({ rulesets })
      }),
    )
  // The column is the last one before the buttons.
  const hits = () => rows().map((cells) => [cells[0], cells[cells.length - 1]])
  beforeEach(() => {
    requests = 0
    answer(HITS)
  })

  it('are loaded with a button only, and forgotten after a commit', async () => {
    const { queryClient } = await open()
    expect(screen.queryByRole('columnheader', { name: 'Hits' })).not.toBeInTheDocument()
    act(() => invalidateConfigQueries(queryClient))
    expect(requests).toBe(0)

    await click('Show hits')
    expect(await screen.findByRole('columnheader', { name: 'Hits' })).toBeInTheDocument()
    expect(hits()).toEqual([
      ['10', '4,251 (2.87\u00a0MB)'],
      ['20', '0 (0\u00a0B)'],
      ['30', ''],
      ['default', '2 (120\u00a0B)'],
    ])
    expect(rows()[3][1]).toBe('drop')
    expect(button('Counted since the last firewall change.')).toBeInTheDocument()
    // The (i) belongs to the button that it explains: it follows it.
    expect(button('Refresh').nextElementSibling).toContainElement(button('Counted since the last firewall change.'))
    await click('Refresh')
    expect(requests).toBe(2)

    act(() => invalidateConfigQueries(queryClient))
    expect(await screen.findByRole('button', { name: 'Show hits' })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Hits' })).not.toBeInTheDocument()
    expect(rows()).toHaveLength(3)
    expect(requests).toBe(2)
  })

  it('that arrive after a commit are dropped', async () => {
    let send = () => {}
    const sent = new Promise<void>((resolve) => (send = resolve))
    server.use(
      http.get('/api/firewall/hits', async () => {
        await sent
        return HttpResponse.json({ rulesets: HITS })
      }),
    )
    const { queryClient } = await open()
    await click('Show hits')
    act(() => invalidateConfigQueries(queryClient))
    await act(async () => {
      send()
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    expect(button('Show hits')).toBeEnabled()
    expect(screen.queryByRole('columnheader', { name: 'Hits' })).not.toBeInTheDocument()
  })

  it('are left out for what is changed in the queue or unknown', async () => {
    answer({ 'ipv4 forward filter': { '10': HITS['ipv4 forward filter']['10'], default: { packets: 2, bytes: 120 } } })
    await open()
    await click('Show hits')
    await screen.findByRole('columnheader', { name: 'Hits' })
    await click(`Delete ${FORWARD_RULE} 10`)
    expect(hits()).toEqual([
      ['10', ''],
      ['20', ''],
      ['30', ''],
      ['default', '2 (120\u00a0B)'],
    ])
    await userEvent.selectOptions(choice('Default action'), 'accept')
    await click('Queue changes')
    expect(rows()).toHaveLength(3)
  })

  it('disappear while a move is queued', async () => {
    await open()
    await click('Show hits')
    await screen.findByRole('columnheader', { name: 'Hits' })
    expect(button(`Move down ${FORWARD_RULE} 30`)).toHaveAttribute('aria-disabled', 'true')
    await click(`Move down ${FORWARD_RULE} 10`)
    expect(screen.queryByRole('columnheader', { name: 'Hits' })).not.toBeInTheDocument()
    expect(screen.queryByText(/returned no hits/)).not.toBeInTheDocument()
    expect(rows()).toHaveLength(3)
    expect(button('Refresh')).toBeDisabled()
  })

  it('say what is counted elsewhere', async () => {
    load({ ...FIREWALL, 'global-options': { 'state-policy': { established: { action: 'accept' } } } })
    await open()
    expect(button(/^Counted since.*connection states in Global Options already accept/)).toBeInTheDocument()
  })

  it('are not offered for a ruleset that VyOS does not have yet', async () => {
    await open('ipv6/base/forward')
    expect(screen.queryByRole('button', { name: 'Show hits' })).not.toBeInTheDocument()
  })

  it('can be missing or fail to load', async () => {
    answer({})
    await open()
    await click('Show hits')
    expect(await screen.findByText('VyOS returned no hits for these rules.')).toBeInTheDocument()
    server.use(http.get('/api/firewall/hits', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    await click('Refresh')
    expect(await screen.findByText('Failed to load the hits.')).toBeInTheDocument()
    expect(rows()).toHaveLength(3)
  })
})

describe('the rule form', () => {
  it('adds rules with different numbers before a commit', async () => {
    await open()
    for (const number of ['40', '50']) {
      await click('Add rule')
      expect(field('Rule number')).toHaveValue(number)
      await userEvent.selectOptions(choice('Action'), 'accept')
      await click('Queue changes')
    }
    expect(queuedOps()).toEqual([
      { op: 'set', path: rulePath('40', 'action'), value: 'accept' },
      { op: 'set', path: rulePath('50', 'action'), value: 'accept' },
    ])
    expect(describeEntry([usePendingChangesStore.getState().changes[0]])).toEqual({
      kind: 'new',
      text: 'IPv4 ruleset forward rule 40',
    })
  })

  it('has everything in one form', async () => {
    await open()
    await click('Add rule')
    await userEvent.selectOptions(choice('Action'), 'drop')
    await fill(choice('Protocol'), 'tcp')
    await click('Source')
    const source = within(screen.getByRole('group', { name: 'Source' }))
    await userEvent.click(source.getByRole('button', { name: 'MAC address and masks' }))
    await fill(source.getByRole('textbox', { name: 'MAC address' }), '!00:11:22:33:44:55')
    await userEvent.click(source.getByRole('combobox', { name: 'Address group' }))
    await userEvent.click(await screen.findByRole('option', { name: 'V4HOSTS' }))
    await click('Destination')
    await fill(within(screen.getByRole('group', { name: 'Destination' })).getByRole('textbox', { name: 'Port' }), '22')
    await userEvent.click(screen.getByRole('checkbox', { name: 'new' }))
    await fill(choice('Inbound interface group'), '!LAN')
    await fill(choice('Outbound interface'), 'eth0')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Log matches' }))
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: rulePath('40', 'action'), value: 'drop' },
      { op: 'set', path: rulePath('40', 'protocol'), value: 'tcp' },
      { op: 'set', path: rulePath('40', 'state'), value: 'new', additive: true },
      { op: 'set', path: rulePath('40', 'inbound-interface', 'group'), value: '!LAN' },
      { op: 'set', path: rulePath('40', 'outbound-interface', 'name'), value: 'eth0' },
      { op: 'set', path: rulePath('40', 'log') },
      { op: 'set', path: rulePath('40', 'source', 'mac-address'), value: '!00:11:22:33:44:55' },
      { op: 'set', path: rulePath('40', 'source', 'group', 'address-group'), value: 'V4HOSTS' },
      { op: 'set', path: rulePath('40', 'destination', 'port'), value: '22' },
    ])
  })

  it('rejects what VyOS rejects', async () => {
    await open()
    await click('Add rule')
    await click('Queue changes')
    expect(choice('Action')).toHaveAccessibleDescription('Choose an action.')
    await userEvent.selectOptions(choice('Action'), 'jump')
    expect(choice('Jump target')).toHaveAccessibleDescription('Enter a ruleset.')
    await fill(field('Rule number'), '20')
    expect(field('Rule number')).toHaveAccessibleDescription('Rule 20 already exists. Enter another one.')
    await fill(choice('Protocol'), 'ipv6-icmp')
    expect(choice('Protocol')).toHaveAccessibleDescription('Use icmp for IPv4.')
    await fill(choice('Protocol'), 'gre')
    await click('Source')
    await fill(field('Address'), '192.0.2.1')
    await fill(choice('Network group'), 'NETS')
    expect(choice('Network group')).toHaveAccessibleDescription(/^Can't be combined/)
    await fill(field('Port'), '80')
    expect(choice('Protocol')).toHaveAccessibleDescription(/^Ports need tcp/)
    await fill(choice('Port group'), 'WEB')
    expect(choice('Port group')).toHaveAccessibleDescription("Can't be combined with a port.")
  })

  it('uses IPv6 addresses, groups and message types for an IPv6 ruleset', async () => {
    await open('ipv6/custom/V6')
    await click('Edit IPv6 ruleset V6 rule 10')
    await fill(choice('Protocol'), 'icmp')
    expect(choice('Protocol')).toHaveAccessibleDescription('Use ipv6-icmp for IPv6.')
    await fill(choice('Protocol'), 'ipv6-icmp')
    await click('Source')
    await userEvent.click(choice('Address group'))
    expect(await screen.findByRole('option', { name: 'V6HOSTS' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'V4HOSTS' })).not.toBeInTheDocument()
    await fill(field('Address'), '192.0.2.1')
    expect(field('Address')).toHaveAccessibleDescription(/like 2001:db8/)
    await fill(field('Address'), '!2001:db8::1/64')
    await click('ICMP and TCP flags')
    await fill(choice('ICMPv6 type'), 'echo-request')
    await click('Queue changes')
    const path = ['firewall', 'ipv6', 'name', 'V6', 'rule', '10']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path, 'protocol'], value: 'ipv6-icmp' },
      { op: 'set', path: [...path, 'icmpv6', 'type-name'], value: 'echo-request' },
      { op: 'set', path: [...path, 'source', 'address'], value: '!2001:db8::1/64' },
    ])
  })

  it('guides to what the options need', async () => {
    await open()
    await click('Add rule')
    await userEvent.selectOptions(choice('Action'), 'drop')
    await click('ICMP and TCP flags')
    const flags = (name: string) => within(screen.getByRole('group', { name }))
    await userEvent.click(flags('TCP flags that are set').getByRole('checkbox', { name: 'syn' }))
    expect(choice('Protocol')).toHaveAccessibleDescription('TCP flags need tcp.')
    await fill(choice('Protocol'), 'tcp')
    await userEvent.click(flags('TCP flags that are not set').getByRole('checkbox', { name: 'syn' }))
    expect(screen.getByText("Can't be set and not set: syn.")).toBeInTheDocument()
    await userEvent.click(flags('TCP flags that are not set').getByRole('checkbox', { name: 'syn' }))
    await fill(field('ICMP code'), '1')
    expect(choice('Protocol')).toHaveAccessibleDescription('An ICMP type or code needs icmp.')
    await fill(field('ICMP code'), '')

    await click('Limits and time')
    await fill(field('At most'), '0/minute')
    expect(field('At most')).toHaveAccessibleDescription(/like 5\/minute/)
    await fill(field('At most'), '5/minute')
    await fill(field('Address sends more than'), '9')
    expect(choice('In one')).toHaveAccessibleDescription('Choose a time.')
    await userEvent.selectOptions(choice('In one'), 'minute')
    await fill(field('Start time'), '24:00')
    expect(field('Start time')).toHaveAccessibleDescription(/^Enter a time/)
    await fill(field('Start time'), '08:00')
    await fill(field('Start date'), '2026-13-01')
    expect(field('Start date')).toHaveAccessibleDescription(/^Enter a date/)
    await fill(field('Start date'), '')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Monday' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Friday' }))

    expect(screen.queryByRole('button', { name: 'Log options' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Log matches' }))
    await click('Log options')
    await fill(field('Bytes of each packet'), '100')
    expect(field('Bytes of each packet')).toHaveAccessibleDescription('Only possible with a log group.')
    await fill(field('Bytes of each packet'), '')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: rulePath('40', 'action'), value: 'drop' },
      { op: 'set', path: rulePath('40', 'protocol'), value: 'tcp' },
      { op: 'set', path: rulePath('40', 'limit', 'rate'), value: '5/minute' },
      { op: 'set', path: rulePath('40', 'recent', 'count'), value: '9' },
      { op: 'set', path: rulePath('40', 'recent', 'time'), value: 'minute' },
      { op: 'set', path: rulePath('40', 'time', 'starttime'), value: '08:00' },
      { op: 'set', path: rulePath('40', 'time', 'weekdays'), value: 'Monday,Friday' },
      { op: 'set', path: rulePath('40', 'log') },
      { op: 'set', path: rulePath('40', 'tcp', 'flags', 'syn') },
    ])
    expect(rows()[3]).toEqual([
      '40',
      'droploggedNew',
      '',
      'tcp',
      'any',
      'any',
      'TCP flags syn, at most 5/minute, over 9/minute from the same address, Mon Fri from 08:00',
    ])
  }, 20_000)

  it('asks for what synproxy, queue and GRE keys need', async () => {
    await open()
    await click('Add rule')
    await userEvent.selectOptions(choice('Action'), 'synproxy')
    await userEvent.click(screen.getByRole('checkbox', { name: 'new' }))
    expect(choice('Protocol')).toHaveAccessibleDescription('synproxy needs tcp.')
    expect(screen.getByText("synproxy can't match a connection state.")).toBeInTheDocument()
    await fill(choice('Protocol'), 'tcp')
    await userEvent.click(screen.getByRole('checkbox', { name: 'new' }))
    await click('Queue changes')
    expect(field('Segment size (MSS)')).toHaveAccessibleDescription('Enter a size.')

    await userEvent.selectOptions(choice('Action'), 'queue')
    await fill(field('Queue number'), '3')
    await userEvent.click(screen.getByRole('checkbox', { name: /^Spread packets/ }))
    expect(field('Queue number')).toHaveAccessibleDescription(/enter a range/)
    await fill(field('Queue number'), '0-3')

    await fill(choice('Protocol'), 'gre')
    await click('GRE')
    await fill(field('Tunnel key'), '7')
    expect(field('Tunnel key')).toHaveAccessibleDescription(/^Also choose whether there is a checksum/)
    await userEvent.selectOptions(choice('Checksum'), 'no')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: rulePath('40', 'action'), value: 'queue' },
      { op: 'set', path: rulePath('40', 'queue'), value: '0-3' },
      { op: 'set', path: rulePath('40', 'queue-options'), value: 'fanout', additive: true },
      { op: 'set', path: rulePath('40', 'protocol'), value: 'gre' },
      { op: 'set', path: rulePath('40', 'gre', 'key'), value: '7' },
      { op: 'set', path: rulePath('40', 'gre', 'flags', 'checksum', 'unset') },
      { op: 'set', path: rulePath('40', 'gre', 'flags', 'checksum') },
    ])
  }, 20_000)

  it('offers only what the ruleset can do', async () => {
    const { unmount } = await open('ipv4/base/input')
    await click('Add rule')
    expect(screen.queryByRole('combobox', { name: 'Outbound interface' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Change matching packets' })).not.toBeInTheDocument()
    unmount()
    await open('ipv6/base/output')
    await userEvent.click(screen.getAllByRole('button', { name: 'Add rule' })[0])
    expect(screen.queryByRole('combobox', { name: 'Inbound interface' })).not.toBeInTheDocument()
    expect(within(choice('Action')).queryByRole('option', { name: 'synproxy' })).not.toBeInTheDocument()
    await click('Change matching packets')
    expect(field('Set hop limit')).toBeInTheDocument()
  })

  it('matches countries, and warns about private addresses', async () => {
    server.use(http.get('/api/firewall/geoip-database', () => HttpResponse.json({ present: false })))
    await open('ipv4/base/input')
    await click('Add rule')
    await userEvent.selectOptions(choice('Action'), 'drop')
    await click('Source')
    await click('Countries (GeoIP)')
    expect(screen.queryByRole('checkbox', { name: 'Match everything except these' })).not.toBeInTheDocument()
    await userEvent.type(choice('Countries'), 'DE{Enter}')
    await userEvent.type(choice('Countries'), 'austria{Enter}')
    expect(await screen.findByText(/no country database, so the rule matches nothing/)).toBeInTheDocument()
    expect(screen.queryByText(/Private addresses/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Match everything except these' }))
    expect(screen.getByText(/Private addresses.*Accept your own networks.*lose access.*Safe apply/)).toBeInTheDocument()
    expect(screen.getByText(/no country database, so the rule matches all addresses/)).toBeInTheDocument()
    await fill(choice('AS numbers'), '13335')
    await userEvent.tab()
    expect(choice('AS numbers')).toHaveAccessibleDescription("Can't be combined with countries.")
    await click('Remove 13335')
    await fill(choice('Remote group'), 'LIST')
    expect(choice('Countries')).toHaveAccessibleDescription("Can't be combined with another address or group.")
    await fill(choice('Remote group'), '')
    await click('Queue changes')
    const geoip = ['firewall', 'ipv4', 'input', 'filter', 'rule', '20', 'source', 'geoip']
    expect(queuedOps()).toEqual([
      { op: 'set', path: ['firewall', 'ipv4', 'input', 'filter', 'rule', '20', 'action'], value: 'drop' },
      { op: 'set', path: [...geoip, 'country-code'], value: 'de', additive: true },
      { op: 'set', path: [...geoip, 'country-code'], value: 'at', additive: true },
      { op: 'set', path: [...geoip, 'inverse-match'] },
    ])

    // An inversion alone would match everything.
    await click('Edit IPv4 ruleset input rule 20')
    await click('Remove Germany (DE)')
    await click('Remove Austria (AT)')
    await click('Queue changes')
    expect(queuedOps().at(-1)).toEqual({ op: 'delete', path: geoip.slice(0, -1) })
  })

  it('adds addresses to a dynamic group, and says which groups are missing', async () => {
    await open()
    await click('Add rule')
    await userEvent.selectOptions(choice('Action'), 'continue')
    await click('Remember addresses in a dynamic group')
    await fill(field('Remove source after'), '1h30m')
    expect(field('Remove source after')).toHaveAccessibleDescription(/^Enter a time like/)
    await fill(field('Remove source after'), '1h')
    expect(choice('Add source to')).toHaveAccessibleDescription('Choose a group.')
    await fill(choice('Add source to'), 'SEEN')
    await click('Source')
    await fill(choice('Dynamic group'), 'SEEN')
    await fill(choice('Domain group'), 'NAMES')
    expect(screen.getByText(/VyOS ignores the domain group/)).toBeInTheDocument()
    await fill(choice('Domain group'), '')
    await click('Queue changes')
    expect(queuedOps().slice(1)).toEqual([
      { op: 'set', path: rulePath('40', 'add-address-to-group', 'source-address', 'address-group'), value: 'SEEN' },
      { op: 'set', path: rulePath('40', 'add-address-to-group', 'source-address', 'timeout'), value: '1h' },
      { op: 'set', path: rulePath('40', 'source', 'group', 'dynamic-address-group'), value: 'SEEN' },
    ])
    expect(screen.getByText("IPv4 rule 40 of forward uses the dynamic group SEEN, which doesn't exist.")).toBeInTheDocument()
  })

  it('drops the jump target with another action', async () => {
    await open()
    await click(`Edit ${FORWARD_RULE} 20`)
    expect(choice('Jump target')).toHaveValue('CHAIN')
    await userEvent.selectOptions(choice('Action'), 'accept')
    expect(screen.queryByRole('combobox', { name: 'Jump target' })).not.toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: rulePath('20', 'action'), value: 'accept' },
      { op: 'delete', path: rulePath('20', 'jump-target') },
    ])
  })

  it('keeps an unknown action and says that there are other conditions', async () => {
    await open()
    await click(`Edit ${FORWARD_RULE} 30`)
    expect(choice('Action')).toHaveValue('offload')
    expect(screen.getByText(/other conditions that this form doesn't show/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Disable this rule' }))
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'delete', path: rulePath('30', 'disable') }])
  })

  it('continues from what is queued', async () => {
    await open()
    await click(`Edit ${FORWARD_RULE} 10`)
    await fill(field('Description'), 'changed')
    await click('Queue changes')
    await click(`Edit ${FORWARD_RULE} 10`)
    expect(field('Description')).toHaveValue('changed')
    await fill(field('Description'), 'allow web')
    await click('Queue changes')
    expect(queuedOps()[1]).toEqual({ op: 'set', path: rulePath('10', 'description'), value: 'allow web' })
  })
})

describe('moving rules', () => {
  const isLocked = (name: string) => button(name).getAttribute('aria-disabled') === 'true'

  it('replays the whole rule under its new number and then locks the rules', async () => {
    await open()
    expect(isLocked(`Move up ${FORWARD_RULE} 10`)).toBe(true)
    expect(isLocked(`Move down ${FORWARD_RULE} 30`)).toBe(true)
    button(`Move down ${FORWARD_RULE} 10`).focus()
    await userEvent.keyboard('{Enter}')

    expect(queuedOps()).toEqual([
      { op: 'delete', path: rulePath('10') },
      { op: 'set', path: rulePath('25', 'action'), value: 'accept' },
      { op: 'set', path: rulePath('25', 'protocol'), value: 'tcp' },
      { op: 'set', path: rulePath('25', 'description'), value: 'allow web' },
      { op: 'set', path: rulePath('25', 'destination', 'port'), value: '443' },
      { op: 'set', path: rulePath('25', 'state'), value: 'new', additive: true },
      { op: 'set', path: rulePath('25', 'limit', 'rate'), value: '5/minute' },
    ])
    expect(describeEntry(usePendingChangesStore.getState().changes)).toEqual({
      kind: 'changed',
      text: 'order of IPv4 ruleset forward: rule 10 moved',
    })
    expect(rows().map(([number, action]) => [number, action])).toEqual([
      ['20', 'jumpCHAIN'],
      ['25', 'acceptChanged'],
      ['30', 'offloadto flowtable FTDisabled'],
    ])
    expect(screen.getByText(/^The rules have new numbers/).closest('[role="alert"]')).toHaveFocus()

    for (const kind of ['Move up', 'Move down', 'Edit', 'Delete']) expect(isLocked(`${kind} ${FORWARD_RULE} 25`)).toBe(true)
    expect(button('Add rule')).toBeDisabled()
    await click(`Delete ${FORWARD_RULE} 20`)
    await click(`Edit ${FORWARD_RULE} 20`)
    expect(queuedOps()).toHaveLength(7)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    act(() => usePendingChangesStore.getState().clear())
    expect(isLocked(`Move down ${FORWARD_RULE} 10`)).toBe(false)
    expect(button('Add rule')).toBeEnabled()
  })

  it('moves by dragging', async () => {
    await open()
    const row = (number: string) => screen.getAllByRole('row').find((r) => r.textContent?.startsWith(number))!
    const dataTransfer = { setData: () => {}, setDragImage: () => {} }
    fireEvent.dragStart(row('30').querySelector('[draggable]')!, { dataTransfer })
    const over = createEvent.dragOver(row('10'), { dataTransfer })
    fireEvent(row('10'), over)
    expect(over.defaultPrevented).toBe(true)
    fireEvent.drop(row('10'), { dataTransfer })
    expect(rows().map(([number]) => number)).toEqual(['5', '10', '20'])
  })

  it('only swaps the numbers of neighbors without room, and says what gets lost', async () => {
    load({ ipv4: { forward: { filter: { rule: { '1': { action: 'accept' }, '2': { action: 'drop' }, '3': { action: 'reject' } } } } } })
    await open()
    expect(screen.getByRole('button', { name: /move it.*comments that were added to them on the command line get lost/i })).toBeInTheDocument()
    await click(`Move down ${FORWARD_RULE} 1`)
    expect(queuedOps()).toEqual([
      { op: 'delete', path: rulePath('2') },
      { op: 'delete', path: rulePath('1') },
      { op: 'set', path: rulePath('1', 'action'), value: 'drop' },
      { op: 'set', path: rulePath('2', 'action'), value: 'accept' },
    ])
    expect(rows().map(([number, action]) => [number, action])).toEqual([
      ['1', 'dropChanged'],
      ['2', 'acceptChanged'],
      ['3', 'reject'],
    ])
    expect(screen.queryByText(/longer than the app waits/)).not.toBeInTheDocument()
  })

  it('warns if moving a rule writes so many others that the commit takes long', async () => {
    const rule = Object.fromEntries(Array.from({ length: 101 }, (_, i) => [String(i + 1), { action: 'accept', description: `r${i}` }]))
    load({ ipv4: { forward: { filter: { rule } } } })
    await open()
    const row = (number: string) => screen.getAllByRole('row').find((r) => r.textContent?.startsWith(`${number}accept`))!
    const dataTransfer = { setData: () => {}, setDragImage: () => {} }
    fireEvent.dragStart(row('101').querySelector('[draggable]')!, { dataTransfer })
    fireEvent.drop(row('1'), { dataTransfer })
    expect(screen.getByText(/^The rules have new numbers.*longer than the app waits/)).toBeInTheDocument()
  })

  it('does not move while other changes to the rules are queued', async () => {
    await open()
    await click(`Delete ${FORWARD_RULE} 20`)
    expect(isLocked(`Move down ${FORWARD_RULE} 10`)).toBe(true)
    expect(screen.getByText(/before you move or renumber rules/)).toBeInTheDocument()
    expect(isLocked(`Edit ${FORWARD_RULE} 10`)).toBe(false)
    expect(isLocked(`Restore ${FORWARD_RULE} 20`)).toBe(false)
  })

  it('does not write a hidden value back', async () => {
    load({
      ipv4: {
        forward: {
          filter: { rule: { '10': { action: 'accept', gre: { key: MASK_PLACEHOLDER } }, '20': { action: 'drop' } } },
        },
      },
    })
    await open()
    await click(`Move down ${FORWARD_RULE} 10`)
    expect(queuedOps()).toEqual([])
    expect(screen.getByText(/hidden value/)).toBeInTheDocument()
  })
})

describe('a long list of rules', () => {
  const RULES: Record<string, unknown> = Object.fromEntries(
    Array.from({ length: 250 }, (_, i) => [String((i + 1) * 10), { action: 'accept', description: i % 100 === 99 ? 'every hundredth' : 'x' }]),
  )
  RULES['70'] = { action: 'drop', source: { address: '192.0.2.7' } }
  // Looking for roles in such a long table takes seconds.
  const tableRows = () => [...document.querySelectorAll('tbody tr')]
  const numbers = () => tableRows().map((row) => row.querySelector('td')?.textContent)
  const filterBy = (text: string) =>
    fireEvent.change(screen.getByPlaceholderText(/^Part of a number/), { target: { value: text } })
  const clickLabel = (label: string) => fireEvent.click(screen.getByLabelText(label))

  async function openLong() {
    load({ ipv4: { forward: { filter: { rule: RULES } } } })
    show('ipv4/base/forward')
    await waitFor(() => expect(numbers()).toHaveLength(200))
  }

  it('shows a part, and moves a rule across its edge', async () => {
    await openLong()
    expect(screen.getByText('Only the first 200 of 250 are shown. Use the filter to find the others.')).toBeInTheDocument()
    clickLabel(`Move down ${FORWARD_RULE} 2000`)
    expect(queuedOps().slice(0, 2)).toEqual([
      { op: 'delete', path: rulePath('2000') },
      { op: 'set', path: rulePath('2015', 'action'), value: 'accept' },
    ])
    expect(numbers().slice(-2)).toEqual(['1990', '2010'])
  })

  it('moves by one place in the whole list with a filter, and says so', async () => {
    await openLong()
    expect(screen.queryByText(/that the filter hides/)).not.toBeInTheDocument()
    filterBy('hundredth')
    expect(numbers()).toEqual(['1000', '2000'])
    expect(screen.getByText(/one place in the whole list, also past rules that the filter hides/)).toBeInTheDocument()
    clickLabel(`Move up ${FORWARD_RULE} 2000`)
    expect(queuedOps()[1]).toEqual({ op: 'set', path: rulePath('1985', 'action'), value: 'accept' })
    expect(numbers()).toEqual(['1000', '1985'])
  })

  it('drops a dragged rule at the place that the other one has in the whole list', async () => {
    await openLong()
    filterBy('hundredth')
    const [first, second] = tableRows()
    const dataTransfer = { setData: () => {}, setDragImage: () => {} }
    fireEvent.dragStart(second.querySelector('[draggable]')!, { dataTransfer })
    fireEvent.drop(first, { dataTransfer })
    expect(queuedOps()[1]).toEqual({ op: 'set', path: rulePath('995', 'action'), value: 'accept' })
  })

  it('finds rules by what they match', async () => {
    await openLong()
    filterBy('192.0.2')
    expect(numbers()).toEqual(['70'])
    filterBy('nothing like this')
    expect(screen.getByText('Nothing matches the filter.')).toBeInTheDocument()
  })
})

describe('renumbering rules', () => {
  const SPARSE = {
    ipv4: {
      forward: {
        filter: {
          rule: {
            '5': { action: 'accept', description: 'first', 'something-new': { deep: 'x' } },
            '10': { action: 'drop', description: 'second' },
            '30': { action: 'accept', description: 'third' },
          },
        },
      },
      input: { filter: { rule: { '5': { action: 'accept' } } } },
      output: { filter: { rule: { '10': { action: 'accept', gre: { key: MASK_PLACEHOLDER } } } } },
    },
  }
  const numbers = () => rows().map(([number]) => number)
  const isLocked = (name: string) => button(name).getAttribute('aria-disabled') === 'true'

  it('shows the new numbers, queues them and locks the list', async () => {
    load(SPARSE)
    await open()
    await click('Renumber rules')
    const table = () => drawer().getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))
    expect(table()).toEqual([
      ['5', '10', 'first'],
      ['10', '20', 'second'],
    ])
    await fill(field('First number'), '100')
    await fill(field('Step'), '5')
    expect(table()).toEqual([
      ['5', '100', 'first'],
      ['10', '105', 'second'],
      ['30', '110', 'third'],
    ])
    await fill(field('First number'), '10')
    await fill(field('Step'), '10')
    expect(drawer().queryByRole('checkbox')).not.toBeInTheDocument()
    await click('Queue changes')

    expect(queuedOps()).toEqual([
      { op: 'delete', path: rulePath('5') },
      { op: 'delete', path: rulePath('10') },
      { op: 'set', path: rulePath('10', 'action'), value: 'accept' },
      { op: 'set', path: rulePath('10', 'description'), value: 'first' },
      { op: 'set', path: rulePath('10', 'something-new', 'deep'), value: 'x' },
      { op: 'set', path: rulePath('20', 'action'), value: 'drop' },
      { op: 'set', path: rulePath('20', 'description'), value: 'second' },
    ])
    const { changes, remove } = usePendingChangesStore.getState()
    expect(describeEntry(changes)).toEqual({ kind: 'changed', text: 'new numbers for the rules of IPv4 ruleset forward' })
    expect(numbers()).toEqual(['10', '20', '30'])
    expect(screen.getByRole('alert')).toHaveTextContent(/new numbers.*Commit or discard/)
    for (const name of ['Renumber rules', `Edit ${FORWARD_RULE} 10`, `Delete ${FORWARD_RULE} 30`, `Move down ${FORWARD_RULE} 10`]) {
      expect(isLocked(name)).toBe(true)
    }
    expect(button('Add rule')).toBeDisabled()
    await click('Renumber rules')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    act(() => remove(changes[3].id))
    expect(queuedOps()).toEqual([])
    expect(numbers()).toEqual(['5', '10', '30'])
    expect(isLocked('Renumber rules')).toBe(false)
  })

  it('queues nothing if all numbers are right', async () => {
    await open()
    await click('Renumber rules')
    expect(drawer().getByText('All rules already have these numbers.')).toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('refuses numbers that are missing, wrong or too high', async () => {
    load(SPARSE)
    await open()
    await click('Renumber rules')
    await fill(field('First number'), '0')
    expect(field('First number')).toHaveAccessibleDescription('Enter a number from 1 to 999999.')
    await fill(field('First number'), '')
    await click('Queue changes')
    expect(field('First number')).toHaveAccessibleDescription('Enter a number from 1 to 999999.')
    await fill(field('First number'), '999979')
    expect(field('Step')).toHaveAccessibleDescription('')
    await fill(field('First number'), '999980')
    expect(field('Step')).toHaveAccessibleDescription('The last rule would get the number 1000000. The highest possible is 999999.')
    expect(drawer().queryByRole('table')).not.toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([])
  })

  it('refuses to write a hidden value back, and says why', async () => {
    load(SPARSE)
    await open('ipv4/base/output')
    await click('Renumber rules')
    // As long as the rule keeps its number, nothing is in the way.
    expect(field('Step')).toBeValid()
    await fill(field('First number'), '20')
    expect(field('Step')).toHaveAccessibleDescription(/^Rule 10 has a hidden value/)
    await userEvent.click(drawer().getByRole('checkbox'))
    await click('Queue changes')
    expect(queuedOps()).toEqual([])
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('asks for a confirmation if the access to the router depends on the ruleset', async () => {
    load(SPARSE)
    await open('ipv4/base/input')
    await click('Renumber rules')
    expect(drawer().getByRole('alert')).toHaveTextContent(/reach the router.*Use Safe apply/)
    await click('Queue changes')
    expect(queuedOps()).toEqual([])
    const confirm = drawer().getByRole('checkbox')
    expect(confirm).toBeInvalid()
    await userEvent.click(confirm)
    await click('Queue changes')
    expect(queuedOps()).toHaveLength(2)
  })

  it('waits until other changes to the rules are committed', async () => {
    await open()
    await click(`Delete ${FORWARD_RULE} 20`)
    expect(isLocked('Renumber rules')).toBe(true)
    expect(screen.getByText(/before you move or renumber rules/)).toBeInTheDocument()
  })
})

describe('raw and bridge rulesets', () => {
  // Without any rules, there is a second button in the table.
  const addRule = () => userEvent.click(screen.getAllByRole('button', { name: 'Add rule' })[0])

  it('leave traffic untracked before it reaches the input ruleset', async () => {
    await open('ipv4/raw/prerouting')
    expect(screen.getByText(/^This ruleset sees everything that reaches the router.*Safe apply/)).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Log the default action' })).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: "Don't track connections" })).not.toBeInTheDocument()
    await addRule()
    expect(drawer().queryByRole('checkbox', { name: 'established' })).not.toBeInTheDocument()
    expect(drawer().queryByRole('combobox', { name: 'Outbound interface' })).not.toBeInTheDocument()
    await userEvent.selectOptions(choice('Action'), 'notrack')
    expect(drawer().getByText(/^Add the same rule for the opposite direction/)).toBeInTheDocument()
    await fill(choice('Inbound interface'), 'eth1')
    await click('Queue changes')
    const path = ['firewall', 'ipv4', 'prerouting', 'raw', 'rule', '10']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path, 'action'], value: 'notrack' },
      { op: 'set', path: [...path, 'inbound-interface', 'name'], value: 'eth1' },
    ])
  })

  it('warn about connection states that are not known yet', async () => {
    load({
      ipv4: {
        prerouting: { raw: { rule: { '10': { action: 'jump', 'jump-target': 'CHAIN' } } } },
        name: { CHAIN: { rule: { '10': { action: 'drop', state: 'invalid' } } } },
      },
    })
    await open('ipv4/raw/prerouting')
    expect(screen.getByText(/^Rules here lead to CHAIN.*invalid matches all traffic/)).toBeInTheDocument()
  })

  it('match frames of a bridge', async () => {
    load({ bridge: { name: { PORTS: {} } }, group: FIREWALL.group })
    await open('bridge/base/forward')
    expect(screen.queryByText(/lose access/)).not.toBeInTheDocument()
    await addRule()
    await userEvent.selectOptions(choice('Action'), 'jump')
    await userEvent.click(choice('Jump target'))
    await userEvent.click(await screen.findByRole('option', { name: 'PORTS' }))
    await fill(field('VLAN ID'), '10')
    await click('Source')
    await fill(field('Address'), '2001:db8::1')
    expect(choice('Ethernet type')).toHaveAccessibleDescription(/^Choose 802\.1q/)
    await fill(choice('Ethernet type'), '802.1q')
    expect(choice('Ethernet type')).not.toHaveAccessibleDescription()
    await fill(field('Address'), '')
    await fill(choice('IPv6 address group'), 'V6HOSTS')
    expect(choice('Jump target')).toHaveAccessibleDescription(/^VyOS can't jump in a rule with an IPv6 group/)
    await userEvent.selectOptions(choice('Action'), 'drop')
    await click('Queue changes')
    const path = ['firewall', 'bridge', 'forward', 'filter', 'rule', '10']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path, 'action'], value: 'drop' },
      { op: 'set', path: [...path, 'ethernet-type'], value: '802.1q' },
      { op: 'set', path: [...path, 'vlan', 'id'], value: '10' },
      { op: 'set', path: [...path, 'source', 'group', 'ipv6-address-group'], value: 'V6HOSTS' },
    ])
  })

  it('warn if a bridge can cut off this app', async () => {
    await open('bridge/base/input')
    expect(screen.getByText(/^If you reach the router through a bridge.*Safe apply/)).toBeInTheDocument()
    await addRule()
    expect(drawer().getByText(/can decide whether you reach the router/)).toBeInTheDocument()
  })

  it('offloads connections to a flowtable that exists', async () => {
    await open()
    expect(screen.getByText("Rule 30 uses the flowtable FT, which doesn't exist.")).toBeInTheDocument()
    await addRule()
    await userEvent.selectOptions(choice('Action'), 'offload')
    await click('Queue changes')
    expect(choice('Flowtable')).toHaveAccessibleDescription('Enter a flowtable.')
    await fill(choice('Flowtable'), 'FAST')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: rulePath('40', 'action'), value: 'offload' },
      { op: 'set', path: rulePath('40', 'offload-target'), value: 'FAST' },
    ])
  })
})

describe('on a router without some options', () => {
  const RULE = ['action', 'description', 'ipsec match-ipsec-in', 'connection-status nat', 'conntrack-helper', 'log']
  const MATCH = ['address', 'address-mask', 'geoip country-code', 'group domain-group', 'mac-address']
  const has = (ruleset: string, ...others: string[]) =>
    routerHas(
      [...RULE, ...MATCH.map((option) => `source ${option}`), ...others]
        .map((option) => `firewall ${ruleset} rule * ${option}`)
        .concat(`firewall ${ruleset} default-action`),
    )

  it('leaves out their fields in a rule', async () => {
    has('ipv6 name *')
    await open('ipv6/custom/V6')
    await click('Add rule')
    expect(drawer().queryByLabelText('Remember the last match')).not.toBeInTheDocument()
    expect(drawer().getByLabelText('Log matches')).toBeInTheDocument()
    await click('IPsec, NAT and other matches')
    expect(drawer().queryByLabelText('Look up a route for')).not.toBeInTheDocument()
    expect(drawer().queryByLabelText('Route type')).not.toBeInTheDocument()
    expect(choice('Came through IPsec')).toBeInTheDocument()

    await click('Source')
    expect(drawer().queryByLabelText('Remote group')).not.toBeInTheDocument()
    expect(choice('Domain group')).toBeInTheDocument()
    await click('Countries (GeoIP)')
    expect(drawer().queryByLabelText('AS numbers')).not.toBeInTheDocument()
    expect(choice('Countries')).toBeInTheDocument()
    await click('MAC address and masks')
    expect(drawer().queryByLabelText('MAC address mask')).not.toBeInTheDocument()
    expect(field('MAC address')).toBeInTheDocument()
    expect(field('Address mask')).toBeInTheDocument()
  })

  it('goes by the options of this ruleset', async () => {
    has('ipv4 forward filter', 'last-used', 'source group remote-group')
    await open()
    expect(screen.queryByLabelText("Don't track connections")).not.toBeInTheDocument()
    expect(choice('Default action')).toBeInTheDocument()
    await click('Add rule')
    expect(drawer().getByLabelText('Remember the last match')).toBeInTheDocument()
    await click('Source')
    expect(choice('Remote group')).toBeInTheDocument()
  })

  it('can add a rule, and leaves alone what has no field', async () => {
    has('ipv4 forward filter')
    load({ ipv4: { forward: { filter: { rule: { '10': { action: 'accept', 'last-used': {} } } } } } })
    await open()
    await click('Edit IPv4 ruleset forward rule 10')
    await fill(field('Description'), 'web')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: rulePath('10', 'description'), value: 'web' }])
  })
})
