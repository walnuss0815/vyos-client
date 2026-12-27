import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import BridgePage from './BridgePage'

const INTERFACES = {
  bridge: {
    br0: {
      member: { interface: { eth1: { priority: '10', cost: '5' }, eth2: {} } },
      stp: {},
    },
    br1: { 'enable-vlan': {}, protocol: '802.1ad' },
  },
}
const path = (name: string, ...rest: string[]) => ['interfaces', 'bridge', name, ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const check = (name: string) => userEvent.click(screen.getByRole('checkbox', { name }))
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const member = (number: number) => within(screen.getByRole('group', { name: `member ${number}` }))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'interfaces' ? INTERFACES : {} }),
    ),
  )
})

async function open(button: string) {
  renderWithProviders(<BridgePage />)
  await userEvent.click(await screen.findByRole('button', { name: button }))
}

describe('BridgePage', () => {
  it('lists the bridges with their members and options', async () => {
    renderWithProviders(<BridgePage />)
    const br0 = within(await screen.findByRole('group', { name: 'bridge br0' }))
    expect(br0.getByText('No addresses · members eth1 (priority 10, cost 5), eth2 · STP')).toBeInTheDocument()
    expect(screen.getByText('No addresses · no members · VLAN-aware (802.1ad)')).toBeInTheDocument()
  })

  it('adds a bridge with members in one go', async () => {
    await open('Add bridge')
    await waitFor(() => expect(field('Name')).toHaveFocus())
    expect(field('Name')).toHaveValue('br2')
    expect(choice('VLAN protocol')).toBeDisabled()
    await click('Add member')
    await fill(member(1).getByRole('combobox', { name: 'Interface' }), 'eth3')
    await fill(member(1).getByRole('textbox', { name: 'STP cost' }), '7')
    await check('VLAN-aware')
    await userEvent.selectOptions(choice('VLAN protocol'), '802.1ad')
    await click('Queue changes')

    expect(queuedOps()).toEqual([
      { op: 'set', path: path('br2', 'enable-vlan') },
      { op: 'set', path: path('br2', 'protocol'), value: '802.1ad' },
      { op: 'set', path: path('br2', 'member', 'interface', 'eth3', 'cost'), value: '7' },
    ])
  })

  it('queues nothing for members that stay the same', async () => {
    await open('Edit bridge br0')
    await userEvent.click(member(1).getByRole('textbox', { name: 'STP priority' }))
    await userEvent.tab()
    await click('Queue changes')
    expect(queuedOps()).toEqual([])
  })

  it('changes and removes members', async () => {
    await open('Edit bridge br0')
    await fill(member(1).getByRole('textbox', { name: 'STP priority' }), '20')
    await click('Remove member 2')
    await check('Spanning tree (STP)')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: path('br0', 'stp') },
      { op: 'delete', path: path('br0', 'member', 'interface', 'eth2') },
      { op: 'set', path: path('br0', 'member', 'interface', 'eth1', 'priority'), value: '20' },
    ])
  })

  it.each([
    ['', 'Enter an interface.'],
    ['lo', "The loopback interface can't be a member."],
    ['eth2', 'Already in the list.'],
  ])('rejects the member "%s"', async (name, error) => {
    await open('Edit bridge br0')
    await click('Add member')
    if (name) await fill(member(3).getByRole('combobox', { name: 'Interface' }), name)
    await click('Queue changes')
    expect(screen.getByText(error)).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })

  it('says what a bridge needs before it can have VLANs', async () => {
    await open('Add VLAN to br0')
    expect(screen.getByRole('alert')).toHaveTextContent(/only accepts vlans/i)
    await click('Cancel')
    await click('Add VLAN to br1')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await fill(field('VLAN ID'), '1')
    expect(screen.getByText(/enter a number from 2 to 4094/i)).toBeInTheDocument()
  })

  it('deletes a bridge', async () => {
    await open('Delete bridge br0')
    expect(queuedOps()).toEqual([{ op: 'delete', path: path('br0') }])
  })
})
