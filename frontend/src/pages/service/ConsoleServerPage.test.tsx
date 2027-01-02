import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { describeEntry } from '../../lib/describeChanges'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import ConsoleServerPage from './ConsoleServerPage'

const SERVICE = {
  'console-server': {
    device: {
      ttyS1: { description: 'Core switch', alias: 'core', speed: '9600', ssh: { port: '2201' } },
      usb0b1p1: { speed: '115200', 'data-bits': '7', parity: 'even', 'stop-bits': '2' },
    },
  },
}
const devicePath = (name: string, ...rest: string[]) => ['service', 'console-server', 'device', name, ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const load = (data: unknown) => server.use(http.get('/api/config/tree', () => HttpResponse.json({ data })))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(SERVICE)
})
const cells = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .slice(0, -1)
        .map((cell) => cell.textContent),
    )

async function openForm(button: string, focus: string) {
  renderWithProviders(<ConsoleServerPage />)
  await userEvent.click(await screen.findByRole('button', { name: button }))
  await waitFor(() => expect(field(focus)).toHaveFocus())
}

describe('ConsoleServerPage', () => {
  it('lists the devices', async () => {
    renderWithProviders(<ConsoleServerPage />)
    await screen.findByText('ttyS1')
    expect(cells()).toEqual([
      ['ttyS1', 'Core switch', 'core', '9600 8N1', '2201'],
      ['usb0b1p1', '', '', '115200 7E2', ''],
    ])
  })

  it('offers to add a device when there are none', async () => {
    load({})
    renderWithProviders(<ConsoleServerPage />)
    const cell = await screen.findByRole('cell', { name: /no console devices yet/i })
    expect(within(cell).getByRole('button', { name: 'Add console device' })).toBeInTheDocument()
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<ConsoleServerPage />)
    expect(await screen.findByText(/failed to load service configuration/i)).toBeInTheDocument()
  })

  it('adds a device, which needs a speed', async () => {
    await openForm('Add console device', 'Device')
    await fill(field('Device'), 'ttyS2')
    await click('Queue changes')
    expect(choice('Speed')).toHaveAccessibleDescription('Choose a speed.')
    expect(queuedOps()).toEqual([])

    await userEvent.selectOptions(choice('Speed'), '19200')
    await fill(field('Description'), 'Firewall')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: devicePath('ttyS2', 'description'), value: 'Firewall' },
      { op: 'set', path: devicePath('ttyS2', 'speed'), value: '19200' },
    ])
    expect(describeEntry(usePendingChangesStore.getState().changes)).toEqual({
      kind: 'new',
      text: 'console device ttyS2: Firewall',
    })
    expect(cells()[1]).toEqual(['ttyS2New', 'Firewall', '', '19200 8N1', ''])
  })

  it.each([
    ['ttyUSB0', 'Enter a name like ttyS0 or usb0b1.2p1.0.'],
    ['ttyS1', 'ttyS1 already exists. Enter another one.'],
  ])('rejects the device %s', async (name, error) => {
    await openForm('Add console device', 'Device')
    await fill(field('Device'), name)
    expect(field('Device')).toHaveAccessibleDescription(error)
  })

  it('checks that aliases are unique', async () => {
    await openForm('Edit console device usb0b1p1', 'Description')
    await fill(field('Alias'), 'core')
    expect(field('Alias')).toHaveAccessibleDescription('Already used by ttyS1.')
  })

  it('changes a device', async () => {
    await openForm('Edit console device ttyS1', 'Description')
    expect(field('Device')).toHaveAttribute('readonly')
    await userEvent.clear(field('SSH port'))
    await userEvent.selectOptions(choice('Parity'), 'odd')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: devicePath('ttyS1', 'parity'), value: 'odd' },
      { op: 'delete', path: devicePath('ttyS1', 'ssh') },
    ])
    expect(cells()[0]).toEqual(['ttyS1Changed', 'Core switch', 'core', '9600 8O1', ''])
  })

  it('deletes a device, and the service with the last one', async () => {
    renderWithProviders(<ConsoleServerPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete console device ttyS1' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: devicePath('ttyS1') }])
    expect(screen.queryByRole('button', { name: 'Edit console device ttyS1' })).not.toBeInTheDocument()

    await click('Delete console device usb0b1p1')
    expect(queuedOps()[1]).toEqual({ op: 'delete', path: ['service', 'console-server'] })
    await click('Restore console device usb0b1p1')
    expect(queuedOps()).toEqual([{ op: 'delete', path: devicePath('ttyS1') }])
  })
})
