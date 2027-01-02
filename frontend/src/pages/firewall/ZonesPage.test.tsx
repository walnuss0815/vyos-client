import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { describeEntry } from '../../lib/describeChanges'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import ZonesPage from './ZonesPage'

const FIREWALL = {
  zone: {
    LAN: {
      description: 'Main LAN',
      member: { interface: ['eth1', 'eth2'] },
      'default-action': 'reject',
      'default-log': {},
      from: { WAN: { firewall: { name: 'WAN-LAN', 'ipv6-name': 'WAN-LAN' } } },
    },
    WAN: { member: { interface: 'eth0' }, from: { GONE: { firewall: { name: 'NOWHERE' } } } },
  },
  ipv4: { name: { 'WAN-LAN': {}, 'LAN-WAN': {} } },
  ipv6: { name: { 'WAN-LAN': {} } },
}

const zonePath = (name: string, ...rest: string[]) => ['firewall', 'zone', name, ...rest]
const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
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

async function open(button?: string) {
  renderWithProviders(<ZonesPage />)
  await screen.findByText('Main LAN')
  if (button) await click(button)
}
const matrix = () => within(screen.getByRole('region', { name: 'Traffic between zones' }))

describe('ZonesPage', () => {
  it('lists the zones', async () => {
    await open()
    const [, lan, wan] = within(screen.getAllByRole('table')[0]).getAllByRole('row')
    expect(lan).toHaveTextContent('LANeth1, eth2reject, loggedMain LAN')
    expect(wan).toHaveTextContent('WANeth0drop')
  })

  it('lets the keyboard scroll a matrix that is too wide', async () => {
    await open()
    expect(screen.getByRole('group', { name: /^Traffic between zones/ })).toHaveAttribute('tabindex', '0')
  })

  it('creates a zone with rulesets for both families in one go', async () => {
    await open('Add zone')
    await fill(field('Name'), 'DMZ')
    await userEvent.type(choice('Interfaces'), 'eth3{Enter}eth4')
    await click('Add source zone')
    await fill(choice('From zone'), 'LAN')
    await fill(choice('IPv4 ruleset'), 'LAN-DMZ')
    await fill(choice('IPv6 ruleset'), 'LAN-DMZ6')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: zonePath('DMZ', 'member', 'interface'), value: 'eth3', additive: true },
      { op: 'set', path: zonePath('DMZ', 'member', 'interface'), value: 'eth4', additive: true },
      { op: 'set', path: zonePath('DMZ', 'default-action'), value: 'drop' },
      { op: 'set', path: zonePath('DMZ', 'from', 'LAN', 'firewall', 'name'), value: 'LAN-DMZ' },
      { op: 'set', path: zonePath('DMZ', 'from', 'LAN', 'firewall', 'ipv6-name'), value: 'LAN-DMZ6' },
    ])
    expect(describeEntry(usePendingChangesStore.getState().changes)).toEqual({ kind: 'new', text: 'zone DMZ' })
  })

  it('rejects what VyOS rejects', async () => {
    await open('Add zone')
    await click('Queue changes')
    expect(field('Name')).toHaveAccessibleDescription('Enter a name.')
    expect(choice('Interfaces')).toHaveAccessibleDescription('Enter an interface.')
    await fill(field('Name'), 'LAN')
    expect(field('Name')).toHaveAccessibleDescription('LAN already exists. Enter another one.')
    await fill(field('Name'), 'a b')
    expect(field('Name')).toHaveAccessibleDescription(/^Use only letters/)
    await userEvent.type(choice('Interfaces'), 'eth1{Enter}')
    expect(choice('Interfaces')).toHaveAccessibleDescription('eth1: It is already in zone LAN.')
    await click('Add source zone')
    await click('Queue changes')
    expect(choice('From zone')).toHaveAccessibleDescription('Enter a zone.')
    expect(choice('IPv4 ruleset')).toHaveAccessibleDescription('Enter at least one ruleset.')
    expect(queuedOps()).toEqual([])
  })

  it('warns about the local zone, of which there is only one', async () => {
    await open('Add zone')
    await fill(field('Name'), 'ROUTER')
    await userEvent.type(choice('Interfaces'), 'eth5{Enter}')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Local zone' }))
    expect(screen.getByText(/blocks all traffic to and from the router by default, including this app/)).toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: zonePath('ROUTER', 'local-zone') },
      { op: 'set', path: zonePath('ROUTER', 'default-action'), value: 'drop' },
    ])

    await click('Edit zone ROUTER')
    expect(screen.getByText(/blocks all traffic to and from the router by default/)).toBeInTheDocument()
    await click('Cancel')
    await click('Edit traffic from ROUTER to LAN')
    expect(screen.getByText(/blocks all traffic to and from the router by default/)).toBeInTheDocument()
    await click('Cancel')
    await click('Add zone')
    expect(screen.queryByRole('checkbox', { name: 'Local zone' })).not.toBeInTheDocument()
  })

  it('changes a zone and unsets its default action', async () => {
    await open('Edit zone LAN')
    expect(field('Name')).toHaveAttribute('readonly')
    expect(choice('From zone')).toHaveAttribute('readonly')
    await fill(field('Description'), 'Office')
    await click('Remove eth1')
    await userEvent.selectOptions(choice('Default action'), '')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Log this traffic' }))
    await fill(choice('IPv4 ruleset'), ' ')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: zonePath('LAN', 'description'), value: 'Office' },
      { op: 'delete', path: zonePath('LAN', 'member', 'interface'), value: 'eth1' },
      { op: 'delete', path: zonePath('LAN', 'default-action') },
      { op: 'delete', path: zonePath('LAN', 'default-log') },
      { op: 'delete', path: zonePath('LAN', 'from', 'WAN', 'firewall', 'name') },
    ])
  })

  it('sets default rulesets, VRFs and a filter within the zone, and removes them again', async () => {
    server.use(
      http.get('/api/config/tree', ({ request }) => {
        const path = new URL(request.url).searchParams.get('path')
        return HttpResponse.json({ data: path === 'vrf' ? { name: { blue: { table: '100' } } } : FIREWALL })
      }),
    )
    await open('Edit zone LAN')
    await userEvent.type(choice('VRFs'), 'blue{Enter}')
    await fill(choice('Default IPv4 ruleset'), 'LAN-WAN')
    await click('Traffic within this zone')
    await userEvent.selectOptions(choice('Between its members'), 'ruleset')
    await click('Queue changes')
    expect(choice('Within IPv4 ruleset')).toHaveAccessibleDescription('Enter at least one ruleset.')
    await fill(choice('Within IPv6 ruleset'), 'WAN-LAN')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: zonePath('LAN', 'member', 'vrf'), value: 'blue', additive: true },
      { op: 'set', path: zonePath('LAN', 'default-firewall', 'name'), value: 'LAN-WAN' },
      { op: 'set', path: zonePath('LAN', 'intra-zone-filtering', 'firewall', 'ipv6-name'), value: 'WAN-LAN' },
    ])

    await click('Edit zone LAN')
    await userEvent.selectOptions(choice('Between its members'), 'drop')
    await fill(choice('Default IPv4 ruleset'), ' ')
    await click('Queue changes')
    expect(queuedOps().slice(3)).toEqual([
      { op: 'delete', path: zonePath('LAN', 'default-firewall') },
      { op: 'set', path: zonePath('LAN', 'intra-zone-filtering', 'action'), value: 'drop' },
      { op: 'delete', path: zonePath('LAN', 'intra-zone-filtering', 'firewall') },
    ])

    await click('Edit zone LAN')
    await userEvent.selectOptions(choice('Between its members'), '')
    await click('Queue changes')
    expect(queuedOps().at(-1)).toEqual({ op: 'delete', path: zonePath('LAN', 'intra-zone-filtering') })
  })

  it('asks before it deletes a zone that others refer to', async () => {
    await open('Delete zone WAN')
    expect(within(screen.getByRole('dialog')).getByText(/commit fails while .* from WAN: LAN\./)).toBeInTheDocument()
    await click('Delete')
    await click('Delete zone LAN')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: zonePath('WAN') },
      { op: 'delete', path: zonePath('LAN') },
    ])
  })
})

describe('the matrix', () => {
  it('links the rulesets of both families, and shows the default without one', async () => {
    await open()
    const links = matrix().getAllByRole('link', { name: 'WAN-LAN' })
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/firewall/rulesets/ipv4/custom/WAN-LAN',
      '/firewall/rulesets/ipv6/custom/WAN-LAN',
    ])
    const rows = matrix().getAllByRole('row').slice(1)
    expect(rows.map((row) => row.textContent)).toEqual([
      // A source that is no zone, with a ruleset that doesn't exist.
      'GONE MissingIPv4: rejectIPv6: rejectIPv4: NOWHERE MissingIPv6: drop',
      'LAN same zoneIPv4: dropIPv6: drop',
      'WAN IPv4: WAN-LAN IPv6: WAN-LAN same zone',
    ])
  })

  it('shows the default ruleset of a zone', async () => {
    load({
      ...FIREWALL,
      zone: { ...FIREWALL.zone, WAN: { member: { interface: 'eth0' }, 'default-firewall': { name: 'LAN-WAN' } } },
    })
    await open()
    expect(matrix().getByRole('link', { name: 'LAN-WAN' }).closest('p')).toHaveTextContent('IPv4: LAN-WAN (default)')
  })

  it('knows that traffic from the router ends with the default action of the local zone', async () => {
    const lan = { ...FIREWALL.zone.LAN, 'default-firewall': { name: 'LAN-WAN', 'ipv6-name': 'WAN-LAN' } }
    const from = { LOCAL: { firewall: { name: 'WAN-LAN' } } }
    load({
      ...FIREWALL,
      zone: { LAN: { ...lan, from }, LOCAL: { 'local-zone': {} }, WAN: { ...lan, description: '', member: { interface: 'eth0' }, from: {} } },
    })
    await open()
    const row = matrix().getByRole('row', { name: /^LOCAL/ })
    expect(row).toHaveTextContent('LOCAL IPv4: WAN-LAN IPv6: dropsame zoneIPv4: LAN-WAN (default) IPv6: WAN-LAN (default)')
  })

  it('shows what happens within a zone', async () => {
    const lan = { ...FIREWALL.zone.LAN, 'intra-zone-filtering': { firewall: { 'ipv6-name': 'WAN-LAN' } } }
    load({ ...FIREWALL, zone: { LAN: lan, WAN: { ...FIREWALL.zone.WAN, 'intra-zone-filtering': { action: 'drop' } } } })
    await open()
    expect(matrix().getByRole('row', { name: /^LAN/ })).toHaveTextContent('LAN same zoneIPv4: acceptIPv6: WAN-LAN')
    expect(matrix().getByRole('row', { name: /^WAN/ })).toHaveTextContent(/same zoneIPv4: dropIPv6: drop$/)
  })

  it('sets rulesets and shows them before the commit', async () => {
    await open('Edit traffic from LAN to WAN')
    await fill(choice('IPv4 ruleset'), 'LAN-WAN')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: zonePath('WAN', 'from', 'LAN', 'firewall', 'name'), value: 'LAN-WAN' },
    ])
    expect(matrix().getByRole('link', { name: 'LAN-WAN' })).toBeInTheDocument()
  })

  it('removes one ruleset without the other, and the entry with the last one', async () => {
    await open('Edit traffic from WAN to LAN')
    await fill(choice('IPv4 ruleset'), ' ')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'delete', path: zonePath('LAN', 'from', 'WAN', 'firewall', 'name') }])
    await click('Edit traffic from WAN to LAN')
    await fill(choice('IPv6 ruleset'), ' ')
    await click('Queue changes')
    expect(queuedOps()[1]).toEqual({ op: 'delete', path: zonePath('LAN', 'from', 'WAN') })
  })

  it('suggests only custom rulesets of the family', async () => {
    await open('Edit traffic from LAN to WAN')
    await userEvent.click(choice('IPv6 ruleset'))
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['WAN-LAN'])
  })
})

it('has no default rulesets on a router without them', async () => {
  routerHas(['default-action', 'default-log', 'member interface', 'from * firewall name'].map((option) => `firewall zone * ${option}`))
  await open('Edit zone LAN')
  expect(screen.queryByLabelText('Default IPv4 ruleset')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Default IPv6 ruleset')).not.toBeInTheDocument()
  expect(choice('Default action')).toBeInTheDocument()
  expect(choice('IPv4 ruleset')).toHaveValue('WAN-LAN')
  expect(screen.queryByText(/default ruleset/i)).not.toBeInTheDocument()
})
