import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import RouterAdvertInterfacePage from './RouterAdvertInterfacePage'

const SERVICE = {
  'router-advert': {
    interface: {
      eth1: { prefix: { '2001:db8::/64': {} }, 'no-send-advert': {}, interval: { max: '300' }, 'captive-portal': 'x' },
    },
  },
}
const PATH = ['service', 'router-advert', 'interface', 'eth1']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const check = (name: string) => userEvent.click(screen.getByRole('checkbox', { name }))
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

async function open(name = 'eth1') {
  renderWithProviders(
    <Routes>
      <Route path="/service/router-advert" element="The list" />
      <Route path="/service/router-advert/:name" element={<RouterAdvertInterfacePage />} />
    </Routes>,
    { route: `/service/router-advert/${name}` },
  )
  await screen.findByRole('link', { name: 'Router advertisements' })
}

describe('RouterAdvertInterfacePage', () => {
  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<RouterAdvertInterfacePage />)
    expect(await screen.findByText(/failed to load service configuration/i)).toBeInTheDocument()
  })

  it('queues everything of the page together', async () => {
    await open()
    expect(screen.getByText('Not sending')).toBeInTheDocument()
    await check("Don't send advertisements")
    await click('Add route')
    await fill(field('Destination'), '2001:db8:1::/48')
    await userEvent.type(choice('Name servers'), '2001:db8::53,')
    await fill(field('Use them for (seconds)'), '200')
    expect(field('Use them for (seconds)')).toHaveAccessibleDescription(
      'Enter 0 or at least 300, the longest interval.',
    )
    await fill(field('Use them for (seconds)'), '0')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'name-server'], value: '2001:db8::53', additive: true },
      { op: 'set', path: [...PATH, 'name-server-lifetime'], value: '0' },
      { op: 'delete', path: [...PATH, 'no-send-advert'] },
      { op: 'set', path: [...PATH, 'route', '2001:db8:1::/48'] },
    ])
    expect(screen.queryByText('Not sending')).not.toBeInTheDocument()
  })

  it('allows another interface only for the prefix ::/64', async () => {
    await open()
    expect(screen.queryByRole('combobox', { name: 'Addresses of' })).not.toBeInTheDocument()
    await click('Add prefix')
    await fill(screen.getAllByRole('textbox', { name: 'Prefix' })[1], '::/64')
    await fill(choice('Addresses of'), 'eth2')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...PATH, 'prefix', '::/64', 'base-interface'], value: 'eth2' }])
  })

  it('deletes the interface and goes back to the list', async () => {
    await open()
    await click('Delete interface eth1')
    expect(queuedOps()).toEqual([{ op: 'delete', path: PATH }])
    expect(screen.getByText('The list')).toBeInTheDocument()
  })

  it('says so if there is no such interface', async () => {
    await open('eth9')
    expect(screen.getByText('There is no interface eth9.')).toBeInTheDocument()
  })
})
