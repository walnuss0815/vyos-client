import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Link, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AreaLayout from '../components/AreaLayout'
import LiveChartsRecorder from '../components/LiveChartsRecorder'
import { LIVE_CHART_REFETCH_MS, SLOW_REFETCH_MS, useLiveChartsStore } from '../store/liveCharts'
import { useRefreshSettingsStore } from '../store/refreshSettings'
import { server } from '../test/mocks/server'
import { createTestQueryClient, renderWithProviders } from '../test/testUtils'
import DashboardPage from './DashboardPage'

const GB = 1024 ** 3

const RESOURCES = {
  uptime: { uptime: '3w 2d 5h 12m 45s', load1: 12.3, load5: 8.7, load15: 5.2 },
  cpu: { cores: 8, model: 'AMD Ryzen 7' },
  memory: { totalBytes: 16 * GB, freeBytes: 10 * GB, usedBytes: 6 * GB },
  storage: { filesystem: '/dev/sda1', sizeBytes: 100 * GB, usedBytes: 25 * GB, availBytes: 75 * GB },
}

const iface = (name: string) => ({
  name,
  mac: '52:54:00:00:00:00',
  mtu: 1500,
  operState: 'up',
  adminState: 'up',
  addresses: [],
  rxBytes: 1000,
  txBytes: 2000,
})

const failure = () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })

const mockInfo = (info: object) =>
  server.use(
    http.get('/api/system/info', () =>
      HttpResponse.json({ hostname: 'test-router', version: '2026.02-rolling', loginBanner: '', ...info }),
    ),
  )
const mockResources = (resources: object = RESOURCES) =>
  server.use(
    http.get('/api/system/resources', () => HttpResponse.json({ ...resources, measuredAt: Date.now() })),
  )
const mockInterfaces = (...names: string[]) =>
  server.use(http.get('/api/interfaces', () => HttpResponse.json({ interfaces: names.map(iface), measuredAt: 1 })))

const region = (name: string) => within(screen.getByRole('region', { name }))
const fact = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement

function renderDashboard(queryClient = createTestQueryClient()) {
  return renderWithProviders(
    <>
      <Routes>
        <Route element={<AreaLayout title="Dashboard" />}>
          <Route index element={<DashboardPage />} />
        </Route>
        <Route path="/other" element="Another page" />
      </Routes>
      <Link to="/other">Leave</Link>
      <Link to="/">Return</Link>
      {/* Part of the layout around every page. */}
      <LiveChartsRecorder />
    </>,
    { queryClient },
  )
}

beforeEach(() => {
  useLiveChartsStore.setState({ enabled: true })
  useLiveChartsStore.getState().clear()
  useRefreshSettingsStore.setState({ enabled: true, intervalSeconds: 30 })
})

describe('system summary', () => {
  it('shows placeholders until something is loaded', () => {
    const pending = () => new Promise<never>(() => {})
    server.use(http.get('/api/system/info', pending), http.get('/api/system/resources', pending))
    server.use(http.get('/api/system/connections', pending))
    renderDashboard()
    expect(screen.getAllByText('…')).toHaveLength(4)
  })

  it('shows what the router is, without what the menu and the charts show', async () => {
    mockInfo({})
    mockResources()
    renderDashboard()

    expect(await screen.findByRole('link', { name: '2026.02-rolling' })).toHaveAttribute('href', '/system/images')
    await screen.findByText('3w 2d 5h 12m 45s')
    expect(fact('Uptime')).toHaveTextContent('Load 12% / 9% / 5%')
    expect(fact('CPU')).toHaveTextContent('8 coresAMD Ryzen 7')
    expect(screen.queryByText('test-router')).not.toBeInTheDocument()
    expect(screen.queryByText('Host name')).not.toBeInTheDocument()
  })

  it('says if VyOS does not report the CPU cores or the storage', async () => {
    mockResources({ ...RESOURCES, cpu: { cores: 0 }, storage: undefined })
    renderDashboard()
    await screen.findByText('3w 2d 5h 12m 45s')
    expect(fact('CPU')).toHaveTextContent('Unavailable')
    expect(region('Storage').getByText('Unavailable')).toBeInTheDocument()
  })

  it('shows how many connections there are and can be', async () => {
    server.use(http.get('/api/system/connections', () => HttpResponse.json({ count: 1843 })))
    renderDashboard()
    await screen.findByText('1,843')
    await waitFor(() => expect(fact('Connections')).toHaveTextContent('1,843of 262,144'))
  })

  it('takes the maximum of the connections from the configuration, if it is known', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { 'table-size': '500000' } })))
    const { unmount } = renderDashboard()
    expect(await screen.findByText('of 500,000')).toBeInTheDocument()
    unmount()

    server.use(http.get('/api/config/tree', failure), http.get('/api/system/connections', failure))
    renderDashboard()
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load the number of connections.')
    expect(fact('Connections')).toHaveTextContent('Connections—')
  })

  it('shows the login banner as plain text', async () => {
    mockInfo({ loginBanner: 'Authorized access only.\n<b>All activity is logged.</b>' })
    renderDashboard()
    const banner = await screen.findByText(/Authorized access only\./)
    expect(banner.textContent).toBe('Authorized access only.\n<b>All activity is logged.</b>')
  })
})

describe('failed requests', () => {
  it('keeps the rest if the version fails', async () => {
    server.use(http.get('/api/system/info', failure))
    mockResources()
    mockInterfaces('eth0')
    renderDashboard()

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load the VyOS version.')
    expect(fact('VyOS version')).toHaveTextContent('—')
    expect(await screen.findByText('3w 2d 5h 12m 45s')).toBeInTheDocument()
    expect(await screen.findByRole('cell', { name: 'eth0' })).toBeInTheDocument()
  })

  it('keeps the rest if the resources fail', async () => {
    server.use(http.get('/api/system/resources', failure))
    mockInterfaces('eth0')
    renderDashboard()

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load uptime, CPU, memory and storage.')
    // The message above says it: the charts show neither a text nor a loader.
    for (const name of ['CPU load', 'Memory', 'Storage']) {
      expect(region(name).queryByText('Unable to load')).not.toBeInTheDocument()
      expect(region(name).queryByRole('status')).not.toBeInTheDocument()
    }
    expect(await screen.findByText('1.5-rolling')).toBeInTheDocument()
    expect(await region('Throughput').findByText('Collecting data…')).toBeInTheDocument()
  })

  it('keeps the rest if the interfaces fail', async () => {
    server.use(http.get('/api/interfaces', failure))
    mockResources()
    renderDashboard()

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load interfaces.')
    expect(region('Throughput').queryByText('Unable to load')).not.toBeInTheDocument()
    expect(await screen.findByText('3w 2d 5h 12m 45s')).toBeInTheDocument()
  })

  it('shows a loader in the charts while the data loads', async () => {
    server.use(http.get('/api/system/resources', () => new Promise(() => {})))
    mockInterfaces('eth0')
    renderDashboard()

    expect(await region('Memory').findByRole('status', { name: 'Loading' })).toBeInTheDocument()
    expect(region('Memory').queryByText('Loading…')).not.toBeInTheDocument()
  })

  it('keeps the last values if a refresh fails', async () => {
    mockResources()
    const { queryClient } = renderDashboard()
    await screen.findByText('3w 2d 5h 12m 45s')

    server.use(http.get('/api/system/resources', failure))
    await act(() => queryClient.refetchQueries({ queryKey: ['system-resources'] }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByText('3w 2d 5h 12m 45s')).toBeInTheDocument()
  })
})

describe('interfaces', () => {
  it('shows the first 10 and links to the others', async () => {
    mockInterfaces(...Array.from({ length: 15 }, (_, i) => `eth${i}`))
    renderDashboard()
    const section = region('Interfaces')

    expect(await section.findByRole('cell', { name: 'eth9' })).toBeInTheDocument()
    expect(section.queryByRole('cell', { name: 'eth10' })).not.toBeInTheDocument()
    expect(section.getByText('Showing 10 of 15.')).toBeInTheDocument()
    expect(section.getByRole('link', { name: 'All interfaces' })).toHaveAttribute('href', '/interfaces')
  })

  it('shows only physical and VLAN interfaces, also in the choice for the throughput', async () => {
    mockInterfaces('eth0', 'eth0.10', 'wlan0', 'bond0', 'br0', 'wg0')
    renderDashboard()
    const section = region('Interfaces')

    await section.findByRole('cell', { name: 'eth0' })
    expect(section.getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell')[0].textContent)).toEqual([
      'eth0',
      'eth0.10',
      'wlan0',
    ])
    expect(screen.queryByText(/^Showing/)).not.toBeInTheDocument()
    const picker = screen.getByRole('combobox', { name: 'Throughput interface' })
    expect(within(picker).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'eth0',
      'eth0.10',
      'wlan0',
    ])
  })

  it('does not request the routing tables', async () => {
    const requested = vi.fn()
    server.use(
      http.get('/api/routes', () => {
        requested()
        return HttpResponse.json({ ipv4: [], ipv6: [] })
      }),
    )
    const { queryClient } = renderDashboard()
    await screen.findByText('1.5-rolling')
    await waitFor(() => expect(queryClient.isFetching()).toBe(0))
    expect(requested).not.toHaveBeenCalled()
  })
})

describe('charts', () => {
  const chartsToggle = () => screen.getByRole('checkbox', { name: /live charts/i })

  it('collects data first', async () => {
    mockInterfaces('eth0')
    renderDashboard()
    // CPU, memory, storage and throughput.
    await waitFor(() => expect(screen.getAllByText('Collecting data…')).toHaveLength(4))
    expect(region('Throughput').getByText('Download: —')).toBeInTheDocument()
  })

  it('draws CPU, memory and storage after two polls', async () => {
    mockResources()
    const { queryClient } = renderDashboard()
    await screen.findByText('3w 2d 5h 12m 45s')
    await act(() => queryClient.refetchQueries({ queryKey: ['system-resources'] }))

    expect(await region('CPU load').findByRole('img')).toHaveAccessibleName(
      'Last 5 minutes. CPU load: latest 12%, lowest 12%, highest 12%',
    )
    expect(region('Memory').getByText('Memory used: 38% (6.00 / 16.00 GB)')).toBeInTheDocument()
    // The top of the scale is the total.
    expect(region('Memory').getByText('100% (16.00 GB)')).toBeInTheDocument()
    expect(region('Storage').getByText('Storage used: 25% (25.00 / 100.00 GB)')).toBeInTheDocument()
    expect(region('Storage').getByRole('img', { name: /Storage used: latest \d+%/ })).toBeInTheDocument()

    // The old line would look like a live one, but the value still refreshes.
    await userEvent.click(chartsToggle())
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(region('Memory').getByText('Memory used: 38% (6.00 / 16.00 GB)')).toBeInTheDocument()
    await userEvent.click(chartsToggle())
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('still has the charts after a visit to another page, with what happened meanwhile', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
      mockResources()
      renderDashboard()
      await screen.findByText('3w 2d 5h 12m 45s')
      await pass(LIVE_CHART_REFETCH_MS + 100)

      await user.click(screen.getByRole('link', { name: 'Leave' }))
      expect(screen.getByText('Another page')).toBeInTheDocument()
      mockResources({ ...RESOURCES, uptime: { ...RESOURCES.uptime, load1: 90 } })
      await pass(SLOW_REFETCH_MS + 100)
      await waitFor(() => expect(useLiveChartsStore.getState().usage.cpu.at(-1)?.v).toBe(90))
      mockResources()
      await user.click(screen.getByRole('link', { name: 'Return' }))

      expect(region('CPU load').getByRole('img')).toHaveAccessibleName(/lowest 12%, highest 90%/)
      expect(region('Memory').getByRole('img')).toBeInTheDocument()
      expect(region('Storage').getByRole('img')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('says that the charts are off, also when the Dashboard is opened again', async () => {
    mockInterfaces('eth0')
    const { unmount } = renderDashboard()
    expect(chartsToggle()).toBeChecked()
    await userEvent.click(chartsToggle())
    unmount()

    renderDashboard()
    expect(chartsToggle()).not.toBeChecked()
    await screen.findByRole('combobox', { name: 'Throughput interface' })
    expect(screen.getAllByText('Live charts are off')).toHaveLength(4)
    expect(screen.queryByText('Collecting data…')).not.toBeInTheDocument()
    expect(region('Throughput').getByText('Upload: —')).toBeInTheDocument()
  })

  it('still refreshes the summary while the charts are off', async () => {
    useLiveChartsStore.setState({ enabled: false })
    const { queryClient } = renderDashboard()
    await screen.findByText('1.5-rolling')
    const query = queryClient.getQueryCache().find({ queryKey: ['system-resources'] })
    expect(query?.observers[0].options.refetchInterval).toBe(30_000)
  })

  it('draws the throughput recorded before, for the chosen interface', async () => {
    const samples = (rxBps: number) => [
      { t: 1000, rxBps: 1024, txBps: 1024 },
      { t: 3000, rxBps, txBps: 4096 },
    ]
    useLiveChartsStore.setState({ throughput: { eth0: samples(2048), eth1: samples(8192) } })
    mockInterfaces('eth0', 'eth1')
    renderDashboard()
    const panel = region('Throughput')

    const picker = await panel.findByRole('combobox', { name: 'Throughput interface' })
    expect(picker).toHaveValue('eth0')
    expect(panel.getByText('Download: 2.00 KB/s')).toBeInTheDocument()
    expect(panel.getByText('Upload: 4.00 KB/s')).toBeInTheDocument()

    await userEvent.selectOptions(picker, 'eth1')
    expect(panel.getByText('Download: 8.00 KB/s')).toBeInTheDocument()
    expect(panel.getByRole('img')).toHaveAccessibleName(/^eth1, last 5 minutes\./)
  })

  it('has no choice without interfaces', async () => {
    mockInterfaces()
    renderDashboard()
    expect(await region('Throughput').findByText('No interfaces found.')).toBeInTheDocument()
    expect(region('Throughput').queryByRole('combobox')).not.toBeInTheDocument()
  })
})
