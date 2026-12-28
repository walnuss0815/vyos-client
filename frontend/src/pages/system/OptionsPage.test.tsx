import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import OptionsPage from './OptionsPage'

const SYSTEM = {
  option: { 'keyboard-layout': 'de' },
  console: { device: { ttyS0: { speed: '115200' } } },
}

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const box = (name: RegExp) => screen.getByRole('checkbox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))

beforeEach(async () => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: SYSTEM })))
  renderWithProviders(<OptionsPage />)
  await screen.findByRole('form', { name: 'System options settings' })
})

it('only opens the groups that are used, and links to the update check', () => {
  expect(screen.getByRole('combobox', { name: 'Keyboard layout' })).toHaveValue('de')
  expect(field('Port')).toHaveValue('ttyS0')
  expect(screen.queryByRole('checkbox', { name: /flaws of the CPU/ })).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Images' })).toHaveAttribute('href', '/system/images')
})

it('says what the risk of an option is', async () => {
  await click('Kernel')
  await userEvent.click(box(/flaws of the CPU/))
  expect(screen.getByText(/can then read passwords and keys/)).toBeInTheDocument()
  await userEvent.click(box(/FIPS/))
  expect(screen.getByText(/incomplete/)).toBeInTheDocument()
  await userEvent.click(box(/whole disk/))
  expect(screen.getByText(/may not start any more/)).toBeInTheDocument()
  await click('After a failure')
  await userEvent.click(box(/system hangs/))
  expect(screen.getByText(/only busy restarts/)).toBeInTheDocument()
})

it('queues options of several groups together', async () => {
  await click('Connections of the router itself')
  await fill(field('Proxy'), 'http://proxy.example.com')
  expect(field('Proxy port')).toHaveAccessibleDescription('Enter the port.')
  await fill(field('Proxy port'), '3128')
  await click('Kernel parameters (sysctl)')
  await click('Add parameter')
  const entry = within(screen.getByRole('group', { name: 'parameter 1' }))
  await fill(entry.getByRole('textbox', { name: 'Name' }), 'net.ipv4.tcp_mtu_probing')
  await fill(entry.getByRole('textbox', { name: 'Value' }), '1')
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'set', path: ['system', 'proxy', 'url'], value: 'http://proxy.example.com' },
    { op: 'set', path: ['system', 'proxy', 'port'], value: '3128' },
    { op: 'set', path: ['system', 'sysctl', 'parameter', 'net.ipv4.tcp_mtu_probing', 'value'], value: '1' },
  ])
})
