import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { invalidateConfigQueries } from '../../lib/invalidateConfigQueries'
import { useRefreshSettingsStore } from '../../store/refreshSettings'
import { server } from '../../test/mocks/server'
import { renderWithProviders } from '../../test/testUtils'
import HardwarePage from './HardwarePage'

const HARDWARE = {
  systemType: 'bare metal',
  vendor: 'Example Computers',
  model: 'Mini PC',
  serial: 'MOCK-1',
  bootVia: 'installed image',
  secureBoot: 'n/a (BIOS)',
}
const SENSORS = [
  { chip: 'coretemp-isa-0000', name: 'Core 0', value: '+45.0°C', tooHot: false },
  { chip: 'nvme-pci-0100', name: 'Composite', value: '+90.0°C', tooHot: true },
]
const DISKS = [
  { name: 'nvme0n1', checkFailed: false, health: 'passed', percentageUsed: 0, temperatureCelsius: 44, powerOnHours: 9812 },
  { name: 'sda', checkFailed: false, health: 'failed' },
  { name: 'sdb', checkFailed: false, health: '' },
  { name: 'sdc', checkFailed: true, health: '' },
  { name: 'sdd', checkFailed: false, health: '', temperatureCelsius: 31 },
]

let requests: string[]

function answer(what: string, body: Parameters<typeof HttpResponse.json>[0], status = 200) {
  server.use(
    http.get(`/api/system/${what}`, () => {
      requests.push(what)
      return HttpResponse.json(body, { status })
    }),
  )
}

const region = (name: string) => within(screen.getByRole('region', { name }))
const fact = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement
const cells = (row: HTMLElement) => within(row).getAllByRole('cell').map((cell) => cell.textContent)

beforeEach(() => {
  requests = []
  useRefreshSettingsStore.setState({ enabled: true, intervalSeconds: 30 })
  answer('hardware', HARDWARE)
  answer('sensors', { sensors: SENSORS })
  answer('disks', { disks: DISKS })
})

describe('device', () => {
  it('says what the router runs on', async () => {
    renderWithProviders(<HardwarePage />)
    expect(await screen.findByText('Real hardware')).toBeInTheDocument()
    expect(fact('Model')).toHaveTextContent('Mini PCExample Computers')
    expect(fact('Serial number')).toHaveTextContent('MOCK-1')
    expect(fact('Started from')).toHaveTextContent('Installed image')
    expect(fact('Secure Boot')).toHaveTextContent('Not available (BIOS)')
  })

  it('recognises a virtual machine, also without a serial number and Secure Boot', async () => {
    answer('hardware', { ...HARDWARE, systemType: 'KVM guest', serial: '', bootVia: 'livecd', secureBoot: '' })
    renderWithProviders(<HardwarePage />)
    expect(await screen.findByText('Virtual machine (KVM)')).toBeInTheDocument()
    expect(fact('Serial number')).toHaveTextContent('Not reported')
    expect(fact('Started from')).toHaveTextContent('Live image, not installed')
    expect(screen.queryByText('Secure Boot')).not.toBeInTheDocument()
  })
})

describe('temperatures and fans', () => {
  it('marks what is too hot', async () => {
    renderWithProviders(<HardwarePage />)
    await screen.findByText('Core 0')
    // Only while VyOS refuses them.
    expect(screen.queryByLabelText(/sudo usermod/)).not.toBeInTheDocument()
    expect(region('Temperatures and fans').getAllByRole('row').slice(1).map(cells)).toEqual([
      ['Core 0', '+45.0°C', 'coretemp-isa-0000'],
      ['CompositeToo hot', '+90.0°C', 'nvme-pci-0100'],
    ])
  })

  describe('over time', () => {
    beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }))
    afterEach(() => vi.useRealTimers())
    const count = () => requests.filter((what) => what === 'sensors').length

    it('refreshes them', async () => {
      renderWithProviders(<HardwarePage />)
      await screen.findByText('Core 0')
      await act(() => vi.advanceTimersByTimeAsync(31_000))
      expect(count()).toBe(2)
    })

    it('never asks again if there are none', async () => {
      answer('sensors', { sensors: [] })
      const { queryClient, unmount } = renderWithProviders(<HardwarePage />)
      await screen.findByText('No temperatures or fans found.')
      // There is no sensor to show: no right would help.
      expect(screen.queryByLabelText(/sudo usermod/)).not.toBeInTheDocument()
      await act(() => vi.advanceTimersByTimeAsync(120_000))
      act(() => invalidateConfigQueries(queryClient))
      unmount()
      renderWithProviders(<HardwarePage />, { queryClient })
      await screen.findByText('No temperatures or fans found.')
      await screen.findByText('Real hardware')
      expect(count()).toBe(1)
    })

    it('says that VyOS refuses it, and never asks again', async () => {
      answer('sensors', { error: 'refused by vyos' }, 501)
      renderWithProviders(<HardwarePage />)
      await screen.findByText("This version of VyOS doesn't give the app these values.")
      expect(screen.getByLabelText(/sudo usermod -aG sudo root/)).toBeInTheDocument()
      expect(screen.queryByText('Failed to load the temperatures and fans.')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
      await act(() => vi.advanceTimersByTimeAsync(120_000))
      expect(count()).toBe(1)
    })
  })
})

describe('disks', () => {
  it('are only checked on request, and never called healthy without data', async () => {
    renderWithProviders(<HardwarePage />)
    await screen.findByText('Core 0')
    expect(requests).not.toContain('disks')

    await userEvent.click(screen.getByRole('button', { name: 'Check disks' }))
    await screen.findByText('nvme0n1')
    expect(region('Disks').getAllByRole('row').slice(1).map(cells)).toEqual([
      ['nvme0n1', 'Passed', '0%', '44 °C', '9,812 hours'],
      ['sda', 'Failing', '', '', ''],
      ['sdb', 'VyOS reports no health data for this disk.', '', '', ''],
      ['sdc', 'The check of this disk failed.', '', '', ''],
      ['sdd', 'Unknown', '', '31 °C', ''],
    ])
    expect(screen.getByText(/^Checked at /)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument()
  })

  it('says if there are none', async () => {
    answer('disks', { disks: [] })
    renderWithProviders(<HardwarePage />)
    await userEvent.click(screen.getByRole('button', { name: 'Check disks' }))
    expect(await screen.findByText('No disks found.')).toBeInTheDocument()
  })
})

it('shows an error for each part that fails', async () => {
  for (const what of ['hardware', 'sensors', 'disks']) answer(what, { error: 'failed' }, 502)
  renderWithProviders(<HardwarePage />)
  await userEvent.click(screen.getByRole('button', { name: 'Check disks' }))
  await waitFor(() =>
    expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual([
      'Failed to load the model and serial number.Try again',
      'Failed to load the temperatures and fans.Try again',
      'Failed to check the disks.',
    ]),
  )
})
