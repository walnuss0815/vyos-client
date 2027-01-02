import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { describeEntry } from '../../lib/describeChanges'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { loadClient } from '../../test/client'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import StaticRulesPage from './StaticRulesPage'

const NAT = {
  static: {
    rule: {
      '10': {
        description: 'Mail server',
        destination: { address: '192.0.2.30' },
        'inbound-interface': 'eth1',
        translation: { address: '192.168.1.10' },
      },
    },
  },
}

const rulePath = (number: string, ...rest: string[]) => ['nat', 'static', 'rule', number, ...rest]
const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: NAT })))
})

async function click(button: string) {
  const user = userEvent.setup()
  renderWithProviders(<StaticRulesPage />)
  await screen.findByText('Mail server')
  await user.click(screen.getByRole('button', { name: button }))
  return user
}

it('deletes a rule of another interface than that of the user at once', async () => {
  loadClient('203.0.113.9', { clientInterface: 'eth3' })
  renderWithProviders(<StaticRulesPage />)
  const button = await screen.findByRole('button', { name: 'Delete static NAT rule 10' })
  await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'))
  await userEvent.click(button)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(queuedOps()).toHaveLength(1)
})

it('lists the static rules', async () => {
  renderWithProviders(<StaticRulesPage />)
  expect(await screen.findByRole('row', { name: /10 Mail server eth1 192\.0\.2\.30 192\.168\.1\.10/ })).toBeInTheDocument()
})

it('shows an error message when the query fails', async () => {
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
  renderWithProviders(<StaticRulesPage />)
  expect(await screen.findByText(/failed to load nat configuration/i)).toBeInTheDocument()
})

it('adds a rule', async () => {
  const user = await click('Add rule')
  await fill(field('Description'), 'Web server')
  await fill(screen.getByRole('combobox', { name: 'Inbound interface' }), 'eth0')
  await fill(field('Destination address'), '198.51.100.5')
  await fill(field('Translation address'), '10.0.0.5')
  await user.click(screen.getByRole('button', { name: 'Queue changes' }))

  expect(queuedOps()).toEqual([
    { op: 'set', path: rulePath('20', 'description'), value: 'Web server' },
    { op: 'set', path: rulePath('20', 'destination', 'address'), value: '198.51.100.5' },
    { op: 'set', path: rulePath('20', 'inbound-interface'), value: 'eth0' },
    { op: 'set', path: rulePath('20', 'translation', 'address'), value: '10.0.0.5' },
  ])
  expect(describeEntry(usePendingChangesStore.getState().changes)).toEqual({
    kind: 'new',
    text: 'static NAT rule 20: Web server',
  })
  expect(screen.getByText('New')).toBeInTheDocument()
})

it('asks for the missing fields', async () => {
  const user = await click('Add rule')
  await user.click(screen.getByRole('button', { name: 'Queue changes' }))
  expect(screen.getByText('Enter an interface.')).toBeInTheDocument()
  expect(screen.getAllByText('Enter an address.')).toHaveLength(2)
  expect(queuedOps()).toEqual([])
})

it('edits a rule', async () => {
  const user = await click('Edit static NAT rule 10')
  await fill(field('Translation address'), '192.168.1.11')
  await user.click(screen.getByRole('button', { name: 'Queue changes' }))
  expect(queuedOps()).toEqual([{ op: 'set', path: rulePath('10', 'translation', 'address'), value: '192.168.1.11' }])
})

describe('a rule whose external address may be that of this app', () => {
  // It isn't known which interface the user comes in through.
  beforeEach(() => loadClient('203.0.113.9'))

  const reachedAs = (hostname: string) =>
    vi.stubGlobal(
      'location',
      new Proxy(window.location, {
        get: (target, key) => {
          const value = Reflect.get(target, key)
          return key === 'hostname' ? hostname : typeof value === 'function' ? value.bind(target) : value
        },
      }),
    )
  const unstub = () => vi.unstubAllGlobals()

  it('asks before it is deleted if the address bar has that address', async () => {
    reachedAs('192.0.2.30')
    try {
      await click('Delete static NAT rule 10')
      expect(screen.getByRole('dialog', { name: 'Delete static NAT rule 10?' })).toHaveTextContent(
        /If you reach this app through this rule, you lose access if you delete it/,
      )
      expect(queuedOps()).toEqual([])
      await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
      expect(queuedOps()).toEqual([{ op: 'delete', path: rulePath('10') }])
    } finally {
      unstub()
    }
  })

  it('asks too if the address bar has a name, which can stand for any address', async () => {
    await click('Delete static NAT rule 10')
    expect(screen.getByRole('dialog', { name: 'Delete static NAT rule 10?' })).toBeInTheDocument()
  })

  it.each(['192.0.2.31', '[2001:db8::1]'])('asks nothing if the address bar has %s', async (host) => {
    reachedAs(host)
    try {
      await click('Delete static NAT rule 10')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(queuedOps()).toEqual([{ op: 'delete', path: rulePath('10') }])
    } finally {
      unstub()
    }
  })

  it.each([
    ['192.0.2.30', true],
    ['192.0.2.31', false],
  ])('asks before new numbers if it is, with %s in the address bar', async (host, asks) => {
    reachedAs(host)
    try {
      await click('Renumber rules')
      await fill(field('First number'), '100')
      const queue = () => userEvent.click(screen.getByRole('button', { name: 'Queue changes' }))
      if (asks) {
        const alert = screen.getByRole('alert')
        expect(alert).toHaveTextContent(/carry your connection to this app.*Safe apply/)
        expect(alert.getAttribute('style')).toContain('--mantine-color-red-')
        await queue()
        expect(queuedOps()).toEqual([])
        await userEvent.click(screen.getByRole('checkbox', { name: 'Renumber the rules anyway' }))
      } else {
        expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      }
      await queue()
      expect(queuedOps()).toHaveLength(5)
    } finally {
      unstub()
    }
  })

  it('warns in red in the form if the address of the rule is changed', async () => {
    reachedAs('192.0.2.30')
    try {
      await click('Edit static NAT rule 10')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      await fill(field('Destination address'), '192.0.2.40')
      const alert = screen.getByRole('alert')
      expect(alert).toHaveTextContent(/you lose access if you change it/)
      expect(alert.getAttribute('style')).toContain('--mantine-color-red-')
    } finally {
      unstub()
    }
  })
})

it('renumbers the rules', async () => {
  const user = await click('Renumber rules')
  await fill(field('First number'), '100')
  await user.click(screen.getByRole('checkbox', { name: 'Renumber the rules anyway' }))
  await user.click(screen.getByRole('button', { name: 'Queue changes' }))
  expect(queuedOps()).toEqual([
    { op: 'delete', path: rulePath('10') },
    { op: 'set', path: rulePath('100', 'description'), value: 'Mail server' },
    { op: 'set', path: rulePath('100', 'destination', 'address'), value: '192.0.2.30' },
    { op: 'set', path: rulePath('100', 'inbound-interface'), value: 'eth1' },
    { op: 'set', path: rulePath('100', 'translation', 'address'), value: '192.168.1.10' },
  ])
  expect(screen.getByRole('button', { name: 'Add rule' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Edit static NAT rule 100' })).toHaveAttribute('aria-disabled', 'true')
})
