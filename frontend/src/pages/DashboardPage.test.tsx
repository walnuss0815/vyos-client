import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AreaLayout from '../components/AreaLayout'
import { useLiveChartsStore } from '../store/liveCharts'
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
  server.use(http.get('/api/system/resources', () => HttpResponse.json(resources)))
const mockInterfaces = (...names: string[]) =>
  server.use(http.get('/api/interfaces', () => HttpResponse.json({ interfaces: names.map(iface) })))

const region = (name: string) => within(screen.getByRole('region', { name }))
const fact = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement

function renderDashboard(queryClient = createTestQueryClient()) {
  return renderWithProviders(
    <Routes>
      <Route element={<AreaLayout title="Dashboard" />}>
        <Route index element={<DashboardPage />} />
      </Route>
    </Routes>,
    { queryClient },
  )
}

beforeEach(() => {
  useLiveChartsStore.setState({ enabled: true, throughput: {}, baselines: {} })
  useRefreshSettingsStore.setState({ enabled: true, intervalSeconds: 30 })
})

describe('system summary', () => {
  it('shows placeholders until something is loaded', () => {
    const pending = () => new Promise<never>(() => {})
    server.use(http.get('/api/system/info', pending), http.get('/api/system/resources', pending))
    renderDashboard()
    expect(screen.getAllByText('…')).toHaveLength(6)
  })

  it('shows what the router is and how much of it is in use', async () => {
    mockInfo({})
    mockResources()
    renderDashboard()

    expect(await screen.findByText('test-router')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '2026.02-rolling' })).toHaveAttribute('href', '/system/images')
    await screen.findByText('3w 2d 5h 12m 45s')
    expect(fact('Uptime')).toHaveTextContent('Load 12% / 9% / 5%')
    expect(fact('CPU')).toHaveTextContent('8 coresAMD Ryzen 7')
    expect(fact('Memory')).toHaveTextContent('6.00 GB / 16.00 GB38% used')
    expect(fact('Storage')).toHaveTextContent('25.00 GB / 100.00 GB25% used')
  })

  it('says if VyOS does not report the CPU cores or the storage', async () => {
    mockResources({ ...RESOURCES, cpu: { cores: 0 }, storage: undefined })
    renderDashboard()
    await screen.findByText('3w 2d 5h 12m 45s')
    expect(fact('CPU')).toHaveTextContent('Unavailable')
    expect(fact('Storage')).toHaveTextContent('Unavailable')
  })

  it('shows the login banner as plain text', async () => {
    mockInfo({ loginBanner: 'Authorized access only.\n<b>All activity is logged.</b>' })
    renderDashboard()
    const banner = await screen.findByText(/Authorized access only\./)
    expect(banner.textContent).toBe('Authorized access only.\n<b>All activity is logged.</b>')
  })
})

describe('failed requests', () => {
  it('keeps the rest if the host name and version fail', async () => {
    server.use(http.get('/api/system/info', failure))
    mockResources()
    mockInterfaces('eth0')
    renderDashboard()

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load the host name and version.')
    expect(fact('Host name')).toHaveTextContent('—')
    expect(await screen.findByText('3w 2d 5h 12m 45s')).toBeInTheDocument()
    expect(await screen.findByRole('cell', { name: 'eth0' })).toBeInTheDocument()
  })

  it('keeps the rest if the resources fail', async () => {
    server.use(http.get('/api/system/resources', failure))
    mockInterfaces('eth0')
    renderDashboard()

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load uptime, CPU, memory and storage.')
    expect(region('CPU load').getByText('Unable to load')).toBeInTheDocument()
    expect(region('Memory').getByText('Unable to load')).toBeInTheDocument()
    expect(region('Storage').getByText('Unable to load')).toBeInTheDocument()
    expect(await screen.findByText('test-router')).toBeInTheDocument()
    expect(await region('Throughput').findByText('Collecting data…')).toBeInTheDocument()
  })

  it('keeps the rest if the interfaces fail', async () => {
    server.use(http.get('/api/interfaces', failure))
    mockResources()
    renderDashboard()

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load interfaces.')
    expect(region('Throughput').getByText('Unable to load')).toBeInTheDocument()
    expect(await screen.findByText('3w 2d 5h 12m 45s')).toBeInTheDocument()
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

describe('problem hints', () => {
  const mockUserWithoutPassword = () =>
    server.use(
      http.get('/api/config/tree', ({ request }) =>
        HttpResponse.json({
          data: new URL(request.url).searchParams.get('path') === 'system' ? { login: { user: { alice: {} } } } : {},
        }),
      ),
    )

  it('lists the configuration warnings', async () => {
    mockInfo({ configWarningsEnabled: true })
    mockUserWithoutPassword()
    renderDashboard()
    expect(await screen.findByRole('alert', { name: '1 configuration warning' })).toHaveTextContent(
      'User "alice" has no password',
    )
  })

  it('shows nothing, and loads no configuration, if the warnings are turned off', async () => {
    const requested = vi.fn()
    mockInfo({ configWarningsEnabled: false })
    server.use(
      http.get('/api/config/tree', () => {
        requested()
        return HttpResponse.json({ data: {} })
      }),
    )
    renderDashboard()
    await screen.findByText('test-router')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(requested).not.toHaveBeenCalled()
  })

  it('says if the check failed', async () => {
    mockInfo({ configWarningsEnabled: true })
    server.use(http.get('/api/config/tree', failure))
    renderDashboard()
    expect(await screen.findByText('Failed to check the configuration for warnings.')).toBeInTheDocument()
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
    await screen.findByText('test-router')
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
    expect(region('Memory').getByText('Memory used: 38%')).toBeInTheDocument()
    expect(region('Storage').getByRole('img', { name: /Storage used: latest \d+%/ })).toBeInTheDocument()

    // The old line would look like a live one.
    await userEvent.click(chartsToggle())
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    await userEvent.click(chartsToggle())
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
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
    await screen.findByText('test-router')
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
    expect(await region('Throughput').findByText('No interfaces')).toBeInTheDocument()
    expect(region('Throughput').queryByRole('combobox')).not.toBeInTheDocument()
  })
})
