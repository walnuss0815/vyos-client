import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import DnsDynamicPage from './DnsDynamicPage'

const SERVICE = {
  dns: {
    dynamic: {
      interval: '600',
      name: {
        home: {
          description: 'At home',
          protocol: 'cloudflare',
          address: { interface: 'eth0' },
          'host-name': 'home.example.com',
          password: 'hidden',
        },
        own: { protocol: 'nsupdate', address: { web: {} }, 'host-name': 'a.example.org', server: 'ns1', key: 'hidden' },
      },
    },
  },
}
const PATH = ['service', 'dns', 'dynamic']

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

async function open() {
  renderWithProviders(<DnsDynamicPage />)
  await screen.findByText('home.example.com')
}

describe('DnsDynamicPage', () => {
  it('lists the entries', async () => {
    await open()
    expect(row(/home home\.example\.com cloudflare eth0 At home/)).toBeInTheDocument()
    expect(row(/own a\.example\.org nsupdate a website/)).toBeInTheDocument()
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<DnsDynamicPage />)
    expect(await screen.findByText(/failed to load service configuration/i)).toBeInTheDocument()
  })

  it('adds an entry with everything VyOS needs', async () => {
    await open()
    await click('Add entry')
    await fill(field('Name'), 'office')
    await queueDrawer()
    expect(choice('Host names')).toHaveAccessibleDescription('Enter at least one host name.')
    expect(choice('Protocol')).toHaveAccessibleDescription('Enter a protocol.')
    expect(choice('Interface')).toHaveAccessibleDescription('Enter an interface.')
    expect(screen.getByLabelText(/^Password or token/)).toHaveAccessibleDescription('Enter a password or token.')

    await userEvent.type(choice('Host names'), 'office.example.com,')
    await fill(choice('Protocol'), 'duckdns')
    await fill(screen.getByLabelText(/^Password or token/), 'abc')
    await fill(choice('Interface'), 'eth0')
    await queueDrawer()
    const path = [...PATH, 'name', 'office']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path, 'host-name'], value: 'office.example.com', additive: true },
      { op: 'set', path: [...path, 'protocol'], value: 'duckdns' },
      { op: 'set', path: [...path, 'password'], value: 'abc' },
      { op: 'set', path: [...path, 'address', 'interface'], value: 'eth0' },
    ])
  })

  it('shows the key file as the path that it is', async () => {
    server.use(http.post('/api/config/reveal', () => HttpResponse.json({ value: '/config/auth/old.key' })))
    await open()
    await click('Edit dynamic DNS own')
    expect(screen.queryByLabelText(/^Password or token/)).not.toBeInTheDocument()
    expect(field('Key file')).toHaveAttribute('type', 'text')
    await click('Reveal Key file')
    expect(await screen.findByText('/config/auth/old.key')).toBeInTheDocument()
    await fill(field('Key file'), '/config/auth/new.key')
    await queueDrawer()
    expect(queuedOps()).toEqual([{ op: 'set', path: [...PATH, 'name', 'own', 'key'], value: '/config/auth/new.key' }])
  })

  it('takes the address from a website instead', async () => {
    await open()
    await click('Edit dynamic DNS home')
    await userEvent.click(screen.getByRole('radio', { name: /a website/ }))
    await fill(field('Skip until'), 'IP:')
    await queueDrawer()
    expect(field('Website')).toHaveAccessibleDescription('Needed if you skip a part of the answer.')
    await fill(field('Website'), 'https://ip.example.com')
    await queueDrawer()
    const path = [...PATH, 'name', 'home', 'address']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path, 'web'] },
      { op: 'delete', path: [...path, 'interface'] },
      { op: 'set', path: [...path, 'web', 'url'], value: 'https://ip.example.com' },
      { op: 'set', path: [...path, 'web', 'skip'], value: 'IP:' },
    ])
  })

  it('deletes an entry and changes the settings', async () => {
    await open()
    await click('Delete dynamic DNS own')
    await fill(field('Check every (seconds)'), '')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: [...PATH, 'name', 'own'] },
      { op: 'delete', path: [...PATH, 'interval'] },
    ])
  })
})
