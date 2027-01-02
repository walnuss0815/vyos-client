import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import type { NetworkInterface } from '../lib/vyosApi'
import { useLiveChartsStore } from '../store/liveCharts'
import { renderWithProviders as render } from '../test/testUtils'
import InterfacesTable from './InterfacesTable'

beforeEach(() => {
  useLiveChartsStore.setState({ enabled: true, throughput: {}, baselines: {} })
})

/** Reads the "Interface" (name) column of every data row, in the
 * order they're currently rendered - for asserting sort order. */
function renderedNames() {
  const rows = screen.getAllByRole('row').slice(1) // drop the header row
  return rows.map((row) => within(row).getAllByRole('cell')[0].textContent)
}

const eth0: NetworkInterface = {
  name: 'eth0',
  mac: '52:54:00:12:34:56',
  description: 'WAN',
  mtu: 1500,
  operState: 'up',
  adminState: 'up',
  addresses: [
    { family: 'inet', address: '203.0.113.5', prefixLen: 24, scope: 'global' },
    { family: 'inet6', address: '2001:db8::5', prefixLen: 64, scope: 'global' },
  ],
}

const eth1: NetworkInterface = {
  name: 'eth1',
  mac: '52:54:00:65:43:21',
  mtu: 1500,
  operState: 'down',
  adminState: 'down',
  addresses: [],
}

describe('InterfacesTable', () => {
  it('renders each interface with its MAC, addresses, MTU, and description', () => {
    render(<InterfacesTable interfaces={[eth0]} />)

    expect(screen.getByText('eth0')).toBeInTheDocument()
    expect(screen.getByText('52:54:00:12:34:56')).toBeInTheDocument()
    expect(screen.getByText('203.0.113.5/24')).toBeInTheDocument()
    expect(screen.getByText('2001:db8::5/64')).toBeInTheDocument()
    expect(screen.getByText('MTU 1500')).toBeInTheDocument()
    expect(screen.getByText('WAN')).toBeInTheDocument()
    expect(screen.getByText('Up')).toBeInTheDocument()
  })

  it('shows a part of hundreds, and finds the others', async () => {
    const many = Array.from({ length: 250 }, (_, i) => ({ ...eth1, name: `eth${i}`, description: i === 240 ? 'Printer' : undefined }))
    render(<InterfacesTable interfaces={many} />)
    expect(renderedNames()).toHaveLength(200)
    expect(screen.getByRole('status')).toHaveTextContent('Only the first 200 of 250 are shown.')
    await userEvent.type(screen.getByRole('searchbox', { name: 'Filter' }), 'print')
    expect(renderedNames()).toEqual(['eth240'])
  })

  it('leaves empty what an interface does not have', () => {
    render(<InterfacesTable interfaces={[eth1]} />)
    expect(screen.getAllByRole('cell').map((cell) => cell.textContent)).toEqual([
      'eth1',
      'Disabled',
      '52:54:00:65:43:21',
      '',
      '',
      '',
      'MTU 1500',
      '',
    ])
  })

  it('shows the scope of addresses that are not global', () => {
    render(
      <InterfacesTable
        interfaces={[
          {
            ...eth1,
            adminState: 'up',
            addresses: [{ family: 'inet6', address: 'fe80::1', prefixLen: 64, scope: 'link' }],
          },
        ]}
      />,
    )
    expect(screen.getByText('fe80::1/64 (link)')).toBeInTheDocument()
  })

  it('shows a tunnel as up and a mobile connection by its address', () => {
    const global = { family: 'inet', address: '10.64.0.2', prefixLen: 30, scope: 'global' }
    render(
      <InterfacesTable
        interfaces={[
          { ...eth0, name: 'wg0', operState: 'unknown', addresses: [] },
          { ...eth0, name: 'wwan0', operState: 'unknown', addresses: [global] },
          { ...eth0, name: 'wwan1', operState: 'unknown', addresses: [] },
          { ...eth1, name: 'wwan2', operState: 'unknown', addresses: [] },
        ]}
      />,
    )
    const states = screen.getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell')[1].textContent)
    expect(states).toEqual(['Up', 'Up', 'Not connected', 'Disabled'])
  })

  it('marks an address with a time limit and says for how long it is valid', () => {
    const [ipv4, ipv6] = eth0.addresses
    render(<InterfacesTable interfaces={[{ ...eth0, addresses: [{ ...ipv4, validSeconds: 82800 }, ipv6] }]} />)
    expect(screen.getByRole('button', { name: 'Assigned for a limited time, valid for another 23 h.' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /valid for/ })).toHaveLength(1)
  })

  it('shows errors and drops of both directions together, and nothing without any', () => {
    const state = (counters: Partial<NetworkInterface>) => {
      const { unmount } = render(<InterfacesTable interfaces={[{ ...eth0, ...counters }]} />)
      const text = screen.getAllByRole('cell')[1].textContent
      unmount()
      return text
    }
    expect(state({ rxErrors: 10, txErrors: 2, rxDropped: 300, txDropped: 40 })).toBe('Up 12 errors340 dropped')
    expect(state({ rxErrors: 1, txErrors: 0, rxDropped: 0, txDropped: 0 })).toBe('Up 1 error')
    expect(state({ rxErrors: 1234567, txErrors: 0 })).toBe('Up 1.2M errors')
    expect(state({ rxErrors: 0, txErrors: 0, rxDropped: 0, txDropped: 0 })).toBe('Up')
    expect(state({})).toBe('Up')
  })

  it('shows an empty-state message when there are no interfaces', () => {
    render(<InterfacesTable interfaces={[]} />)
    expect(screen.getByText(/no interfaces found/i)).toBeInTheDocument()
  })
})

describe('InterfacesTable sorting', () => {
  const base = { operState: 'up', adminState: 'up', addresses: [] }
  // Names and link speeds are inversely correlated, so a sort by link
  // speed gives another row order than the default sort by name.
  const aaa: NetworkInterface = { ...base, name: 'aaa', mtu: 1500 }
  const mmm: NetworkInterface = { ...base, name: 'mmm', mtu: 1500 }
  const zzz: NetworkInterface = { ...base, name: 'zzz', mtu: 1500 }
  const interfaces = [aaa, mmm, zzz]
  const links = { aaa: { speedMbps: 10000 }, mmm: { speedMbps: 100 }, zzz: { speedMbps: 1000 } }

  it('sorts names by their number', () => {
    render(<InterfacesTable interfaces={['eth10', 'eth2', 'eth1'].map((name) => ({ ...base, name, mtu: 1500 }))} />)
    expect(renderedNames()).toEqual(['eth1', 'eth2', 'eth10'])
  })

  it('sorts by name ascending by default', () => {
    render(<InterfacesTable interfaces={interfaces} />)
    expect(renderedNames()).toEqual(['aaa', 'mmm', 'zzz'])
  })

  it('sorts by link speed when that column is clicked, then reverses on a second click', async () => {
    const user = userEvent.setup()
    render(<InterfacesTable interfaces={interfaces} links={links} />)

    await user.click(screen.getByRole('button', { name: 'Link' }))
    expect(renderedNames()).toEqual(['mmm', 'zzz', 'aaa']) // 100, 1000, 10000

    await user.click(screen.getByRole('button', { name: 'Link' }))
    expect(renderedNames()).toEqual(['aaa', 'zzz', 'mmm']) // 10000, 1000, 100
  })

  it('switching to a different column starts it ascending again', async () => {
    const user = userEvent.setup()
    render(<InterfacesTable interfaces={interfaces} links={links} />)

    await user.click(screen.getByRole('button', { name: 'Link' }))
    await user.click(screen.getByRole('button', { name: 'Interface' }))
    expect(renderedNames()).toEqual(['aaa', 'mmm', 'zzz'])
  })
})

/** The Link column's cell for one interface (columns: Interface, State,
 * MAC, Addresses, Rate, Since up, Link, Description). */
function linkCell(name: string) {
  const row = screen.getAllByRole('row').find((r) => within(r).queryAllByRole('cell')[0]?.textContent === name)
  return within(row as HTMLElement).getAllByRole('cell')[6]
}

describe('InterfacesTable traffic and link columns', () => {
  const base = { mtu: 1500, operState: 'up', adminState: 'up', addresses: [] }

  it('shows totals since the interface came up', () => {
    render(<InterfacesTable interfaces={[{ ...base, name: 'eth0', rxBytes: 1073741824, txBytes: 1048576 }]} />)
    expect(screen.getByText('1.00 GB')).toBeInTheDocument()
    expect(screen.getByText('1.00 MB')).toBeInTheDocument()
    expect(screen.getByText('Received')).toBeInTheDocument()
    expect(screen.getByText('Sent')).toBeInTheDocument()
  })

  it('shows the latest rate while live charts are on', () => {
    useLiveChartsStore.setState({ throughput: { eth0: [{ t: 1, rxBps: 2048, txBps: 1024 }] } })
    render(<InterfacesTable interfaces={[{ ...base, name: 'eth0' }]} />)
    expect(screen.getByText('2.00 KB/s')).toBeInTheDocument()
    expect(screen.getByText('1.00 KB/s')).toBeInTheDocument()
  })

  it('shows no rate while live charts are off', () => {
    useLiveChartsStore.setState({ enabled: false, throughput: { eth0: [{ t: 1, rxBps: 2048, txBps: 1024 }] } })
    render(<InterfacesTable interfaces={[{ ...base, name: 'eth0' }]} />)
    expect(screen.queryByText('2.00 KB/s')).not.toBeInTheDocument()
    expect(screen.queryByText('1.00 KB/s')).not.toBeInTheDocument()
  })

  it('shows link speed and duplex only for ports listed in links', () => {
    render(
      <InterfacesTable
        interfaces={[{ ...base, name: 'eth0' }, { ...base, name: 'eth0.10' }, { ...base, name: 'ens1' }]}
        links={{ eth0: { speedMbps: 1000, duplex: 'full' }, ens1: { speedMbps: 2500 } }}
      />,
    )
    expect(linkCell('eth0')).toHaveTextContent('1 Gbit/s full')
    expect(linkCell('ens1')).toHaveTextContent('2.5 Gbit/s')
    expect(linkCell('eth0.10')).toHaveTextContent(/^MTU 1500$/)
  })

  it('shows a loading mark for Ethernet ports while links load, and nothing for everything else', () => {
    render(<InterfacesTable interfaces={[{ ...base, name: 'eth0' }, { ...base, name: 'eth0.10' }]} linksLoading />)
    expect(linkCell('eth0')).toHaveTextContent('…')
    expect(linkCell('eth0.10')).toHaveTextContent(/^MTU 1500$/)
  })

  it('shows only the MTU for a link with no known speed', () => {
    render(<InterfacesTable interfaces={[{ ...base, name: 'eth0' }]} links={{ eth0: { duplex: 'full' } }} />)
    expect(linkCell('eth0')).toHaveTextContent(/^MTU 1500$/)
  })

  it('sorts numerically by link speed', async () => {
    const user = userEvent.setup()
    render(
      <InterfacesTable
        interfaces={[{ ...base, name: 'a' }, { ...base, name: 'b' }, { ...base, name: 'c' }]}
        links={{ a: { speedMbps: 25000 }, b: { speedMbps: 2500 }, c: { speedMbps: 10000 } }}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Link' }))
    // A string sort would give c ("10000"), b ("2500"), a ("25000").
    expect(renderedNames()).toEqual(['b', 'c', 'a'])
  })
})
