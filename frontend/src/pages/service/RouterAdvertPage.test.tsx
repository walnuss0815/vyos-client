import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import RouterAdvertPage from './RouterAdvertPage'

const SERVICE = {
  'router-advert': {
    interface: {
      eth1: { prefix: { '2001:db8::/64': {} }, 'name-server': '2001:db8::53', 'managed-flag': {} },
      eth2: { 'no-send-advert': {}, 'other-config-flag': {} },
    },
  },
}
const PATH = ['service', 'router-advert']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const row = (name: RegExp) => screen.getByRole('row', { name })
const drawer = () => within(screen.getByRole('dialog'))
const queueDrawer = () => userEvent.click(drawer().getByRole('button', { name: 'Queue changes' }))
const load = (data: unknown) =>
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'service' ? data : {} }),
    ),
  )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(SERVICE)
})

describe('RouterAdvertPage', () => {
  it('lists the interfaces with a link to their page', async () => {
    renderWithProviders(<RouterAdvertPage />)
    expect(await screen.findByRole('row', { name: /eth1 2001:db8::\/64 2001:db8::53 addresses/ })).toBeInTheDocument()
    expect(row(/eth2 Not sending other settings/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'eth1' })).toHaveAttribute('href', '/service/router-advert/eth1')
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<RouterAdvertPage />)
    expect(await screen.findByText(/failed to load service configuration/i)).toBeInTheDocument()
  })

  it('adds an interface with a prefix in one go', async () => {
    load({})
    renderWithProviders(<RouterAdvertPage />)
    await userEvent.click((await screen.findAllByRole('button', { name: 'Add interface' }))[0])
    await queueDrawer()
    expect(choice('Interface')).toHaveAccessibleDescription('Enter an interface.')
    await fill(choice('Interface'), 'eth1')
    await click('Add prefix')
    await fill(field('Prefix'), '2001:db8::1/64')
    expect(field('Prefix')).toHaveAccessibleDescription('Use 2001:db8::/64 for the whole network.')
    await fill(field('Prefix'), '2001:db8::/64')
    await fill(field('Valid for (seconds)'), '3600')
    expect(field('Preferred for (seconds)')).toHaveAccessibleDescription(
      "Can't be longer than the prefix is valid (3600).",
    )
    await fill(field('Valid for (seconds)'), 'infinity')
    await queueDrawer()
    const path = [...PATH, 'interface', 'eth1']
    expect(queuedOps()).toEqual([
      { op: 'set', path },
      { op: 'set', path: [...path, 'prefix', '2001:db8::/64', 'valid-lifetime'], value: 'infinity' },
    ])
  })

  it('deletes the service with the last interface', async () => {
    renderWithProviders(<RouterAdvertPage />)
    await screen.findByText('eth1')
    await click('Delete router advertisements on eth1')
    await click('Delete router advertisements on eth2')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: [...PATH, 'interface', 'eth1'] },
      { op: 'delete', path: PATH },
    ])
  })
})
