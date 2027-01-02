import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { get } from '../../lib/queuedRows'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import DummyPage from './DummyPage'
import InputPage from './InputPage'
import LoopbackPage from './LoopbackPage'
import TunnelsPage from './TunnelsPage'
import VtiPage from './VtiPage'
import WwanPage from './WwanPage'

const CONFIG = {
  interfaces: {
    ethernet: { eth0: { address: '192.0.2.1/24' } },
    tunnel: {
      tun0: {
        encapsulation: 'gre',
        'source-address': '192.0.2.1',
        remote: '198.51.100.1',
        address: '10.0.0.1/30',
        description: 'Branch',
        parameters: { ip: { key: '••••••••' } },
      },
      tun1: { encapsulation: 'sit', 'source-address': '192.0.2.1', remote: '198.51.100.2', vrf: 'red', disable: {} },
    },
    vti: { vti0: { address: '10.1.0.1/30' }, vti1: {} },
    loopback: { lo: {} },
  },
  vpn: { ipsec: { 'site-to-site': { peer: { dc: { vti: { bind: 'vti0' } } } } } },
  protocols: { static: { route: { '10.9.0.0/16': { interface: { tun0: {} } } } } },
  netns: { name: { lab: {} } },
}

const live = (name: string, adminState: string, addresses: object[] = []) => ({
  name,
  mtu: 1476,
  operState: adminState === 'up' ? 'unknown' : 'down',
  adminState,
  addresses,
  rxBytes: 2048,
  txBytes: 1024,
})
const address = (address: string, prefixLen: number, scope = 'global') => ({ family: 'inet', address, prefixLen, scope })

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
/** The button waits until the page knows what uses the interface. */
async function clickDelete(target: string) {
  const button = screen.getByRole('button', { name: `Delete ${target}` })
  await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled', 'true'))
  await userEvent.click(button)
}
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const cell = (name: string) => screen.findByRole('cell', { name: new RegExp(`^${name}`) })
const row = async (name: string) => (await cell(name)).closest('tr')!

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [], droppedSecretPaths: [] })
  sessionStorage.clear()
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      return HttpResponse.json({ data: path ? (get(CONFIG, path.split('/')) ?? {}) : CONFIG })
    }),
    http.get('/api/interfaces', () =>
      HttpResponse.json({
        interfaces: [
          live('eth0', 'up', [address('192.0.2.1', 24)]),
          live('tun0', 'up', [address('10.0.0.1', 30), address('fe80::1', 64, 'link')]),
          live('tun1', 'down'),
          live('vti0', 'down'),
          live('vti1', 'down'),
          live('lo', 'up', [address('127.0.0.1', 8, 'host')]),
        ],
      }),
    ),
  )
})

it('shows tunnels with their state, and says that they are not encrypted', async () => {
  renderWithProviders(<TunnelsPage />)
  await waitFor(async () => expect(await row('tun0')).toHaveTextContent('Up'))
  expect(await row('tun0')).toHaveTextContent(/GRE192\.0\.2\.1 → 198\.51\.100\.110\.0\.0\.1\/30.*2\.00 KB.*Branch/)
  expect(await row('tun1')).toHaveTextContent('Disabled')
  expect(await row('tun1')).not.toHaveTextContent(/Down/)
  expect(screen.getByText(/Nothing in these tunnels is encrypted/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'WireGuard' })).toHaveAttribute('href', '/interfaces/wireguard')
})

it('shows the VRF of an interface next to its name', async () => {
  renderWithProviders(<TunnelsPage />)
  await waitFor(async () => expect(await row('tun1')).toHaveTextContent('tun1DisabledVRF red'))
  expect(await row('tun0')).not.toHaveTextContent('VRF')
})

it('adds the tunnel of a broker', async () => {
  renderWithProviders(<TunnelsPage />)
  await cell('tun0')
  await click('Add tunnel')
  expect(field('Name')).toHaveValue('tun2')
  await click('Queue changes')
  expect(screen.getByText('Choose a kind.')).toBeInTheDocument()
  await userEvent.selectOptions(choice('Kind'), 'sit')
  expect(screen.getByRole('button', { name: /let protocol 41/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /With a tunnel broker/ })).toBeInTheDocument()
  expect(screen.getByText(/::\/0 through tun2/)).toBeInTheDocument()
  expect(screen.queryByRole('combobox', { name: 'Only through interface' })).not.toBeInTheDocument()
  await fill(choice('Local address'), '192.0.2.1')
  await fill(field('Remote address'), '198.51.100.2')
  await userEvent.type(choice('Addresses'), '2001:db8::2/64{Enter}')
  // tun1 is disabled, but it still exists on the router.
  expect(screen.getByText('tun1 already connects the same two ends.')).toBeInTheDocument()
  await fill(field('Remote address'), '198.51.100.3')
  await click('Queue changes')
  const path = ['interfaces', 'tunnel', 'tun2']
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...path, 'encapsulation'], value: 'sit' },
    { op: 'set', path: [...path, 'source-address'], value: '192.0.2.1' },
    { op: 'set', path: [...path, 'remote'], value: '198.51.100.3' },
    { op: 'set', path: [...path, 'address'], value: '2001:db8::2/64', additive: true },
  ])
})

it('changes a tunnel without sending the masked key', async () => {
  renderWithProviders(<TunnelsPage />)
  await cell('tun0')
  await click('Edit tunnel tun0')
  expect(screen.getByLabelText('Key')).toHaveAttribute('placeholder', 'Set, leave blank to keep')
  await click('Tunnel options')
  await userEvent.click(screen.getByRole('checkbox', { name: "Don't look for the largest packet size" }))
  await click('Queue changes')
  expect(field('Time to live (TTL)')).toHaveFocus()
  await fill(field('Time to live (TTL)'), '0')
  await userEvent.selectOptions(choice('Kind'), 'ipip')
  expect(screen.getByText('Not possible with IPIP. Remove it.')).toBeInTheDocument()
  await click('Remove Key')
  await click('Queue changes')
  const path = ['interfaces', 'tunnel', 'tun0']
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...path, 'encapsulation'], value: 'ipip' },
    { op: 'delete', path: [...path, 'parameters', 'ip', 'key'] },
    { op: 'set', path: [...path, 'parameters', 'ip', 'ttl'], value: '0' },
    { op: 'set', path: [...path, 'parameters', 'ip', 'no-pmtu-discovery'] },
  ])
})

it('asks before a tunnel is deleted that a route needs', async () => {
  renderWithProviders(<TunnelsPage />)
  await cell('tun0')
  await clickDelete('tunnel tun0')
  const dialog = await screen.findByRole('dialog')
  expect(dialog).toHaveTextContent('Still used by Protocols: Static route 10.9.0.0/16.')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
  await click('Delete tunnel tun1')
  expect(queuedOps()).toEqual([
    { op: 'delete', path: ['interfaces', 'tunnel', 'tun0'] },
    { op: 'delete', path: ['interfaces', 'tunnel', 'tun1'] },
  ])
})

it('shows which peer uses a VTI', async () => {
  renderWithProviders(<VtiPage />)
  expect(await screen.findByRole('link', { name: 'dc' })).toHaveAttribute('href', '/vpn/ipsec-site-to-site/dc')
  expect(await row('vti1')).toHaveTextContent('nothing')
  await waitFor(async () => expect(await row('vti0')).toHaveTextContent('Down'))
  await clickDelete('VTI interface vti0')
  expect(await screen.findByRole('dialog')).toHaveTextContent('Still used by VPN: IPsec peer dc.')
})

it('adds a dummy interface, with a namespace that exists', async () => {
  renderWithProviders(<DummyPage />)
  await screen.findByText('No dummy interfaces yet.')
  await userEvent.click(screen.getAllByRole('button', { name: 'Add dummy interface' })[0])
  await fill(field('MAC address'), '02:00:00:00:00:01')
  await click('Network namespace')
  await fill(choice('Namespace'), 'other')
  expect(await screen.findByText('There is no namespace other.')).toBeInTheDocument()
  await fill(choice('Namespace'), 'lab')
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'set', path: ['interfaces', 'dummy', 'dum0', 'netns'], value: 'lab' },
    { op: 'set', path: ['interfaces', 'dummy', 'dum0', 'mac'], value: '02:00:00:00:00:01' },
  ])
})

it('changes the addresses of the loopback interface, which always exists', async () => {
  renderWithProviders(<LoopbackPage />)
  await waitFor(async () => expect(await row('lo')).toHaveTextContent('127.0.0.1/8 (automatic)'))
  expect(screen.queryByRole('button', { name: /^(Add|Delete)/ })).not.toBeInTheDocument()
  await click('Edit loopback interface lo')
  expect(screen.queryByRole('textbox', { name: 'MTU' })).not.toBeInTheDocument()
  expect(screen.queryByRole('checkbox', { name: 'Disabled' })).not.toBeInTheDocument()
  await userEvent.type(choice('Addresses'), '10.0.0.9/32{Enter}')
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'set', path: ['interfaces', 'loopback', 'lo', 'address'], value: '10.0.0.9/32', additive: true },
  ])
  expect(await row('lo')).toHaveTextContent(/Changed.*10\.0\.0\.9\/32/)
})

it('waits with the deletion until it knows what uses the interface', async () => {
  let answer = () => {}
  const waits = new Promise<void>((resolve) => (answer = resolve))
  server.use(
    http.get('/api/config/tree', async ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      if (!path) await waits
      return HttpResponse.json({ data: path ? (get(CONFIG, path.split('/')) ?? {}) : CONFIG })
    }),
  )
  renderWithProviders(<TunnelsPage />)
  await cell('tun0')
  expect(screen.getByRole('button', { name: 'Delete tunnel tun0' })).toHaveAttribute('aria-disabled', 'true')
  answer()
  await clickDelete('tunnel tun0')
  expect(await screen.findByRole('dialog')).toHaveTextContent('Still used by')
})

it('disables and enables an interface from its row, but not the loopback', async () => {
  renderWithProviders(<TunnelsPage />)
  await cell('tun0')
  await click('Disable tunnel tun0')
  await click('Enable tunnel tun1')
  expect(queuedOps()).toEqual([
    { op: 'set', path: ['interfaces', 'tunnel', 'tun0', 'disable'] },
    { op: 'delete', path: ['interfaces', 'tunnel', 'tun1', 'disable'] },
  ])
})

it('has no button to disable the loopback interface', async () => {
  renderWithProviders(<LoopbackPage />)
  await cell('lo')
  expect(screen.queryByRole('button', { name: /^Disable/ })).not.toBeInTheDocument()
})

describe('disabling and enabling', () => {
  const config = {
    ...CONFIG,
    interfaces: {
      ...CONFIG.interfaces,
      ethernet: { eth0: { address: '192.0.2.1/24', redirect: 'ifb0' } },
      wwan: { wwan0: { address: 'dhcp', apn: 'internet' }, wwan1: { address: 'dhcp', apn: 'backup', disable: {} } },
      input: { ifb0: {}, ifb1: {} },
    },
  }
  const confirm = (action: string) => userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: action }))
  /** Waits until the page knows which interface the browser is connected through. */
  async function ready(name: string) {
    const button = await screen.findByRole('button', { name })
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled', 'true'))
    return button
  }

  beforeEach(() =>
    server.use(
      http.get('/api/config/tree', ({ request }) => {
        const path = new URL(request.url).searchParams.get('path')
        return HttpResponse.json({ data: path ? (get(config, path.split('/')) ?? {}) : config })
      }),
    ),
  )

  it('asks before the interface is disabled that brings the default route', async () => {
    renderWithProviders(<WwanPage />)
    await userEvent.click(await ready('Disable mobile connection wwan0'))
    expect(screen.getByRole('dialog')).toHaveTextContent('The router has a default route through wwan0.')
    expect(screen.getByRole('dialog')).not.toHaveTextContent('change more than its description')
    expect(queuedOps()).toEqual([])
    await confirm('Disable')
    expect(queuedOps()).toEqual([{ op: 'set', path: ['interfaces', 'wwan', 'wwan0', 'disable'] }])
  })

  it('asks before the interface is enabled that brings a default route', async () => {
    renderWithProviders(<WwanPage />)
    await userEvent.click(await ready('Enable mobile connection wwan1'))
    expect(screen.getByRole('dialog')).toHaveTextContent('This can change the default route of the router.')
    expect(queuedOps()).toEqual([])
    await confirm('Enable')
    expect(queuedOps()).toEqual([{ op: 'delete', path: ['interfaces', 'wwan', 'wwan1', 'disable'] }])
  })

  it('asks before the input interface is disabled that receives the traffic of a port', async () => {
    renderWithProviders(<InputPage />)
    await userEvent.click(await ready('Disable input interface ifb0'))
    expect(screen.getByRole('dialog')).toHaveTextContent('Everything that comes in through eth0 is redirected to it, and is lost')
    await confirm('Disable')
    // Nothing is redirected to the other one.
    await click('Disable input interface ifb1')
    expect(queuedOps()).toEqual([
      { op: 'set', path: ['interfaces', 'input', 'ifb0', 'disable'] },
      { op: 'set', path: ['interfaces', 'input', 'ifb1', 'disable'] },
    ])
  })

  /** What the backend says about the route to the browser. */
  const route = (answer: { clientInterface?: string; proxied?: boolean } = {}) =>
    server.use(
      http.get('/api/access-addresses', () =>
        HttpResponse.json({
          client: '203.0.113.9',
          clientRoute: '203.0.113.0/24',
          clientGateways: [],
          gateways: [],
          incomplete: false,
          proxied: false,
          ...answer,
        }),
      ),
    )
  const CANT_TELL = "The app can't tell which interface you are connected through."

  it('waits for the answers before it asks, and asks in general terms without them', async () => {
    route()
    server.use(http.get('/api/interfaces', () => new Promise(() => {})))
    const view = renderWithProviders(<WwanPage />)
    expect(await screen.findByRole('button', { name: 'Disable mobile connection wwan0' })).toHaveAttribute('aria-disabled', 'true')
    view.unmount()

    server.use(http.get('/api/interfaces', () => HttpResponse.json({ error: 'x' }, { status: 502 })))
    renderWithProviders(<WwanPage />)
    await userEvent.click(await ready('Disable mobile connection wwan0'))
    expect(screen.getByRole('dialog')).toHaveTextContent(CANT_TELL)
  })

  it('keeps the question open if the interfaces fail to load again', async () => {
    route()
    server.use(
      http.get('/api/interfaces', async () => {
        await delay(100)
        return HttpResponse.json({ error: 'x' }, { status: 502 })
      }),
    )
    const { queryClient } = renderWithProviders(<WwanPage />)
    await userEvent.click(await ready('Disable mobile connection wwan0'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    // Without any data, each new try sets the query back to pending.
    const retry = queryClient.refetchQueries({ queryKey: ['interfaces'] })
    await waitFor(() => expect(queryClient.getQueryState(['interfaces'])?.status).toBe('pending'))
    expect(screen.getByRole('dialog')).toHaveTextContent(CANT_TELL)
    await act(() => retry)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('locks the delete button until the answers are there, and asks without them', async () => {
    route()
    server.use(http.get('/api/interfaces', () => new Promise(() => {})))
    const view = renderWithProviders(<WwanPage />)
    expect(await screen.findByRole('button', { name: 'Delete mobile connection wwan1' })).toHaveAttribute('aria-disabled', 'true')
    view.unmount()

    server.use(http.get('/api/interfaces', () => HttpResponse.json({ error: 'x' }, { status: 502 })))
    renderWithProviders(<WwanPage />)
    await userEvent.click(await ready('Delete mobile connection wwan1'))
    expect(screen.getByRole('dialog')).toHaveTextContent(CANT_TELL)
  })

  describe('if the app is not opened by the address of an interface', () => {
    it('uses the interface that the backend names for the route to the browser', async () => {
      route({ clientInterface: 'tun0' })
      renderWithProviders(<TunnelsPage />)
      await userEvent.click(await ready('Disable tunnel tun0'))
      expect(screen.getByRole('dialog')).toHaveTextContent('You are connected to this app through tun0.')
      expect(screen.getByRole('dialog')).not.toHaveTextContent("can't tell")
      await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
      // Another interface: nothing to ask.
      await click('Enable tunnel tun1')
      expect(queuedOps()).toEqual([{ op: 'delete', path: ['interfaces', 'tunnel', 'tun1', 'disable'] }])
    })

    it('says that it can not tell if the backend names none', async () => {
      route()
      renderWithProviders(<TunnelsPage />)
      await userEvent.click(await ready('Disable tunnel tun0'))
      expect(screen.getByRole('dialog')).toHaveTextContent(CANT_TELL)
    })

    it('does not use the route behind a proxy, whatever it says', async () => {
      route({ clientInterface: 'tun0', proxied: true })
      renderWithProviders(<TunnelsPage />)
      await userEvent.click(await ready('Disable tunnel tun0'))
      expect(screen.getByRole('dialog')).toHaveTextContent(CANT_TELL)
      expect(screen.getByRole('dialog')).not.toHaveTextContent('through tun0')
    })

    it('trusts the address bar behind a proxy, if an interface has that address', async () => {
      route({ clientInterface: 'tun1', proxied: true })
      // jsdom's address is localhost.
      server.use(
        http.get('/api/interfaces', () =>
          HttpResponse.json({ interfaces: [{ ...live('tun0', 'up'), addresses: [address('localhost', 30)] }] }),
        ),
      )
      renderWithProviders(<TunnelsPage />)
      await userEvent.click(await ready('Disable tunnel tun0'))
      expect(screen.getByRole('dialog')).toHaveTextContent('You are connected to this app through tun0.')
    })

    // jsdom's address is localhost.
    const openedAtTun1 = () =>
      server.use(
        http.get('/api/interfaces', () =>
          HttpResponse.json({ interfaces: [live('tun0', 'up'), { ...live('tun1', 'up'), addresses: [address('localhost', 30)] }] }),
        ),
      )

    it('uses the address bar and the route, if they name different interfaces', async () => {
      route({ clientInterface: 'tun0' })
      openedAtTun1()
      renderWithProviders(<TunnelsPage />)
      await userEvent.click(await ready('Disable tunnel tun0'))
      expect(screen.getByRole('dialog')).toHaveTextContent('You are connected to this app through tun0.')
      await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
      await userEvent.click(await ready('Delete tunnel tun1'))
      expect(screen.getByRole('dialog')).toHaveTextContent('You are connected to this app through tun1.')
      expect(queuedOps()).toEqual([])
    })

    it('asks about the other interfaces if the address is known and the route is not', async () => {
      route()
      openedAtTun1()
      renderWithProviders(<TunnelsPage />)
      await userEvent.click(await ready('Delete tunnel tun1'))
      expect(screen.getByRole('dialog')).toHaveTextContent('through tun1')
      expect(screen.getByRole('dialog')).not.toHaveTextContent("can't tell")
      await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
      await userEvent.click(await ready('Disable tunnel tun0'))
      expect(screen.getByRole('dialog')).toHaveTextContent(CANT_TELL)
    })

    it('waits for the route too, although the address is known', async () => {
      server.use(http.get('/api/access-addresses', () => new Promise(() => {})))
      openedAtTun1()
      renderWithProviders(<TunnelsPage />)
      expect(await screen.findByRole('button', { name: 'Disable tunnel tun0' })).toHaveAttribute('aria-disabled', 'true')
    })

    it('can not tell if the address bar names an interface that is not in the configuration', async () => {
      route()
      server.use(
        http.get('/api/interfaces', () =>
          HttpResponse.json({ interfaces: [{ ...live('pod-web', 'up'), addresses: [address('localhost', 24)] }, live('tun0', 'up')] }),
        ),
      )
      renderWithProviders(<TunnelsPage />)
      await userEvent.click(await ready('Disable tunnel tun0'))
      expect(screen.getByRole('dialog')).toHaveTextContent(CANT_TELL)
    })

    it('has only a yellow line in the form instead of the question', async () => {
      route()
      renderWithProviders(<TunnelsPage />)
      await userEvent.click(await ready('Edit tunnel tun0'))
      expect(screen.getByText(/can't warn you about lost access/)).toBeInTheDocument()
      await userEvent.click(screen.getByRole('checkbox', { name: 'Disabled' }))
      expect(screen.queryByText(/If it is this one, you can lose access/)).not.toBeInTheDocument()
    })
  })

  it('does not ask again to enable what was only disabled in the queue', async () => {
    renderWithProviders(<WwanPage />)
    await userEvent.click(await ready('Disable mobile connection wwan0'))
    await confirm('Disable')
    await click('Enable mobile connection wwan0')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('warns in red at the checkbox of the form, as the button does', async () => {
    renderWithProviders(<InputPage />)
    await userEvent.click(await ready('Edit input interface ifb0'))
    expect(screen.queryByText(/is redirected to it/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Disabled' }))
    expect(screen.getByText(/Everything that comes in through eth0 is redirected to it/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Disabled' }))
    expect(screen.queryByText(/is redirected to it/)).not.toBeInTheDocument()
  })
})
