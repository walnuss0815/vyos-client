import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import RulesetsPage from './RulesetsPage'

const FIREWALL = {
  zone: { LAN: { from: { WAN: { firewall: { name: 'WAN-LAN' } } } } },
  ipv4: {
    forward: { filter: { 'default-action': 'drop', rule: { '10': { action: 'accept' } } } },
    name: { 'WAN-LAN': { rule: { '10': { action: 'accept' } }, description: 'Into the LAN' } },
  },
  ipv6: { name: { 'WAN-LAN': { 'default-action': 'reject' } } },
}

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const rowsOf = (name: string) =>
  within(screen.getByRole('region', { name }))
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent)
        .slice(0, 5),
    )

beforeEach(async () => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: FIREWALL })))
  renderWithProviders(<RulesetsPage />)
  await screen.findByText('Into the LAN')
})

describe('RulesetsPage', () => {
  it('lists all base rulesets, and the default actions that apply', () => {
    expect(rowsOf('Base rulesets')).toEqual([
      ['forward', 'IPv4', 'drop', '1', ''],
      ['input', 'IPv4', 'accept', '0', ''],
      ['output', 'IPv4', 'accept', '0', ''],
      ['forward', 'IPv6', 'accept', '0', ''],
      ['input', 'IPv6', 'accept', '0', ''],
      ['output', 'IPv6', 'accept', '0', ''],
    ])
    expect(rowsOf('Custom rulesets')).toEqual([
      // Not set means drop here, unlike in a base ruleset.
      ['WAN-LAN', 'IPv4', 'drop', '1', 'Into the LAN'],
      ['WAN-LAN', 'IPv6', 'reject', '0', ''],
    ])
    expect(screen.getAllByRole('link', { name: 'WAN-LAN' })[1]).toHaveAttribute(
      'href',
      '/firewall/rulesets/ipv6/custom/WAN-LAN',
    )
  })

  it('keeps raw and bridge rulesets folded until they are used', async () => {
    const group = (name: string) => within(screen.getByRole('group', { name }))
    expect(screen.queryByRole('link', { name: 'prerouting' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^They apply before connection tracking and NAT/ })).toBeInTheDocument()
    expect(screen.getAllByText('Not used')).toHaveLength(2)
    await click('Raw rulesets')
    expect(group('Raw rulesets').getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/firewall/rulesets/ipv4/raw/prerouting',
      '/firewall/rulesets/ipv4/raw/output',
      '/firewall/rulesets/ipv6/raw/prerouting',
      '/firewall/rulesets/ipv6/raw/output',
    ])
    await click('Bridge rulesets')
    await click('Add bridge ruleset')
    expect(screen.queryByRole('combobox', { name: 'Family' })).not.toBeInTheDocument()
    await fill(field('Name'), 'CAMERAS')
    await click('Queue changes')
    const path = ['firewall', 'bridge', 'name', 'CAMERAS']
    expect(queuedOps()).toEqual([{ op: 'set', path: [...path, 'default-action'], value: 'drop' }])
    expect(group('Bridge rulesets').getByRole('link', { name: 'CAMERAS' })).toHaveAttribute(
      'href',
      '/firewall/rulesets/bridge/custom/CAMERAS',
    )
    expect(rowsOf('Custom rulesets')).toHaveLength(2)
    await click('Delete Bridge ruleset CAMERAS')
    expect(queuedOps()).toEqual([])
  })

  it('adds a ruleset that drops by default', async () => {
    await click('Add ruleset')
    await userEvent.selectOptions(choice('Family'), 'IPv6')
    await fill(field('Name'), ' DMZ ')
    await fill(field('Description'), 'To the DMZ')
    await click('Queue changes')
    const path = ['firewall', 'ipv6', 'name', 'DMZ']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path, 'description'], value: 'To the DMZ' },
      { op: 'set', path: [...path, 'default-action'], value: 'drop' },
    ])
    expect(rowsOf('Custom rulesets')[0]).toEqual(['DMZNew', 'IPv6', 'drop', '0', 'To the DMZ'])
  })

  it('adds a ruleset without any option', async () => {
    await click('Add ruleset')
    await fill(field('Name'), 'DMZ')
    await userEvent.selectOptions(choice('Default action'), '')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: ['firewall', 'ipv4', 'name', 'DMZ'] }])
  })

  it('rejects a bad or a used name', async () => {
    await click('Add ruleset')
    await fill(field('Name'), 'a b')
    expect(field('Name')).toHaveAccessibleDescription(/^Use only letters/)
    await fill(field('Name'), 'WAN-LAN')
    expect(field('Name')).toHaveAccessibleDescription('WAN-LAN already exists. Enter another one.')
  })

  it('names what uses a ruleset before it deletes it', async () => {
    await click('Delete IPv4 ruleset WAN-LAN')
    expect(screen.getByText(/commit fails while .*: zone LAN for traffic from WAN\./)).toBeInTheDocument()
    await click('Cancel')
    expect(queuedOps()).toEqual([])
    await click('Delete IPv6 ruleset WAN-LAN')
    expect(screen.getByText(/Nothing uses this ruleset/)).toBeInTheDocument()
    await click('Delete')
    expect(queuedOps()).toEqual([{ op: 'delete', path: ['firewall', 'ipv6', 'name', 'WAN-LAN'] }])
  })
})

it('counts queued uses, also of a new ruleset', async () => {
  await click('Add ruleset')
  await fill(field('Name'), 'NEW')
  await click('Queue changes')
  const jump = ['firewall', 'ipv4', 'input', 'filter', 'rule', '10', 'jump-target']
  usePendingChangesStore.getState().add({ op: { op: 'set', path: jump, value: 'NEW' }, label: '' })
  await click('Delete IPv4 ruleset NEW')
  expect(await screen.findByText(/commit fails while .*: rule 10 of input\./)).toBeInTheDocument()
})
