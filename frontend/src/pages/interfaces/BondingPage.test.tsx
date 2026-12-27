import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import BondingPage from './BondingPage'

const INTERFACES = {
  ethernet: { eth1: {}, eth2: {}, eth3: {} },
  bonding: {
    bond0: {
      member: { interface: ['eth1', 'eth2'] },
      mode: 'active-backup',
      primary: 'eth1',
      address: '192.0.2.1/24',
      vif: { '20': {} },
    },
  },
}
const path = (name: string, ...rest: string[]) => ['interfaces', 'bonding', name, ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const loadLive = (name: string, address: string) =>
  server.use(
    http.get('/api/interfaces', () =>
      HttpResponse.json({
        interfaces: [
          {
            name,
            mtu: 1500,
            operState: 'up',
            adminState: 'up',
            addresses: [{ family: 'inet', address, prefixLen: 24, scope: 'global' }],
          },
        ],
      }),
    ),
  )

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
  renderWithProviders(<BondingPage />)
  await userEvent.click(await screen.findByRole('button', { name: button }))
}

describe('BondingPage', () => {
  it('lists the bonds with their options and VLANs', async () => {
    renderWithProviders(<BondingPage />)
    const card = within(await screen.findByRole('group', { name: 'bond bond0' }))
    expect(card.getByText('192.0.2.1/24 · members eth1, eth2 · active-backup · primary eth1')).toBeInTheDocument()
    expect(card.getByRole('cell', { name: '20' })).toBeInTheDocument()
  })

  it('adds a bond with everything in one go and suggests its name', async () => {
    await open('Add bond')
    await waitFor(() => expect(field('Name')).toHaveFocus())
    expect(field('Name')).toHaveValue('bond1')
    await userEvent.type(choice('Members'), 'eth3{Enter}')
    await userEvent.selectOptions(choice('Mode'), 'xor-hash')
    await userEvent.type(choice('Addresses'), 'dhcp{Enter}')
    await click('Queue changes')

    expect(queuedOps()).toEqual([
      { op: 'set', path: path('bond1', 'address'), value: 'dhcp', additive: true },
      { op: 'set', path: path('bond1', 'member', 'interface'), value: 'eth3', additive: true },
      { op: 'set', path: path('bond1', 'mode'), value: 'xor-hash' },
    ])
    expect(screen.getByRole('group', { name: 'bond bond1' })).toHaveTextContent('New')
  })

  it.each([
    ['', 'Enter a name.'],
    ['bond0', 'bond0 already exists.'],
    ['uplink', 'Use "bond" and a number, like bond0.'],
  ])('rejects the name "%s" and asks for a member', async (name, error) => {
    await open('Add bond')
    await userEvent.clear(field('Name'))
    if (name) await fill(field('Name'), name)
    await click('Queue changes')
    expect(screen.getByText(error)).toBeInTheDocument()
    expect(screen.getByText('Add at least one member.')).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })

  it('changes members and needs another primary one then', async () => {
    await open('Edit bond bond0')
    await click('Remove eth1')
    await click('Queue changes')
    expect(screen.getByText('eth1 is not a member.')).toBeInTheDocument()

    await userEvent.selectOptions(choice('Primary member'), 'eth2')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: path('bond0', 'member', 'interface'), value: 'eth1' },
      { op: 'set', path: path('bond0', 'primary'), value: 'eth2' },
    ])
  })

  it('deletes a bond', async () => {
    await open('Delete bond bond0')
    expect(queuedOps()).toEqual([{ op: 'delete', path: path('bond0') }])
  })

  // jsdom's address is localhost.
  it.each(['bond0', 'bond0.20'])('asks before the deletion if the browser uses %s', async (name) => {
    loadLive(name, 'localhost')
    renderWithProviders(<BondingPage />)
    const button = await screen.findByRole('button', { name: 'Delete bond bond0' })
    await waitFor(async () => {
      await userEvent.click(button)
      expect(screen.getByRole('dialog')).toHaveTextContent(`through ${name}`)
    })
  })
})
