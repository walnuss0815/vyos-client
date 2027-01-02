import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import WebproxyPage from './WebproxyPage'

const PATH = ['service', 'webproxy']
const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const text = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))

async function open(webproxy?: unknown) {
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'service' ? { webproxy } : {} }),
    ),
  )
  renderWithProviders(<WebproxyPage />)
  await screen.findByRole('group', { name: 'Web proxy' })
}

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
})

describe('WebproxyPage', () => {
  it('needs an address, and warns about one on the internet', async () => {
    await open()
    await click('Switch on Web proxy')
    await click('Queue changes')
    expect(screen.getByText('Add at least one address.')).toBeInTheDocument()
    await click('Add address')
    await fill(choice('Address'), '203.0.113.1')
    expect(screen.getByText(/Strangers look for open proxies/)).toBeInTheDocument()
    await fill(choice('Address'), '192.168.1.1')
    expect(screen.queryByText(/Strangers look for open proxies/)).not.toBeInTheDocument()
    expect(screen.getByText(/everyone who reaches the proxy can get through it/)).toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'listen-address', '192.168.1.1', 'disable-transparent'] },
    ])
  })

  it('says which NAT rule a transparent address needs, and rejects a login with it', async () => {
    await open({ 'listen-address': { '192.168.1.1': { port: '8080' } } })
    expect(screen.getByText(/redirect to port 8080/)).toBeInTheDocument()
    await click('Login')
    await userEvent.selectOptions(choice('Check user names with'), 'ldap')
    expect(screen.getByText(/Only works without transparent addresses/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Transparent' }))
    expect(screen.queryByText(/redirect to port/)).not.toBeInTheDocument()
    await fill(text('Search as (bind DN)'), 'cn=proxy')
    await click('Queue changes')
    expect(queuedOps()).toEqual([])
    expect(screen.getByLabelText(/^Password/)).toHaveAccessibleDescription('Enter the password of this account.')
    await fill(text('LDAP server'), 'ldap.example.com')
    await fill(text('Base DN'), 'dc=example')
    await fill(screen.getByLabelText(/^Password/), 'secret')
    await click('Queue changes')
    expect(queuedOps().map(({ path }) => path.slice(2).join(' '))).toEqual([
      'listen-address 192.168.1.1 disable-transparent',
      'authentication method',
      'authentication ldap server',
      'authentication ldap base-dn',
      'authentication ldap bind-dn',
      'authentication ldap password',
    ])
  })

  it('warns about other proxies without a parent', async () => {
    await open({
      'listen-address': { '192.168.1.1': { 'disable-transparent': {} } },
      'cache-peer': { office: { address: '192.0.2.8', type: 'sibling' } },
    })
    expect(screen.getByText(/Without a parent, no website works/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open the access log' })).toHaveAttribute('href', '/files/var/log/squid/access.log')
  })
})
