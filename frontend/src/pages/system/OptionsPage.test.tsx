import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import OptionsPage from './OptionsPage'

const SYSTEM = {
  option: { 'keyboard-layout': 'de' },
  console: { device: { ttyS0: { speed: '115200' } } },
}

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const box = (name: RegExp) => screen.getByRole('checkbox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: SYSTEM })))
})

async function open() {
  renderWithProviders(<OptionsPage />)
  await screen.findByRole('form', { name: 'System options settings' })
}

it('only opens the groups that are used', async () => {
  await open()
  expect(screen.getByRole('combobox', { name: 'Keyboard layout' })).toHaveValue('de')
  expect(field('Port')).toHaveValue('ttyS0')
  expect(screen.queryByRole('checkbox', { name: /flaws of the CPU/ })).not.toBeInTheDocument()
})

it('says what the risk of an option is', async () => {
  await open()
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

it('says that a group only works after a restart once one of its values changed', async () => {
  await open()
  await click('Kernel')
  const kernel = /^Only works after a restart, except the WireGuard messages/
  expect(screen.queryByText(kernel)).not.toBeInTheDocument()
  await userEvent.click(box(/Fewer messages/))
  expect(screen.getByText(kernel)).toBeInTheDocument()
  await userEvent.click(box(/Fewer messages/))
  expect(screen.queryByText(kernel)).not.toBeInTheDocument()

  await click('Reserved CPUs and memory')
  expect(screen.queryByText(/^Only works after a restart\. Save/)).not.toBeInTheDocument()
  await userEvent.click(box(/Don't move memory between CPUs/))
  expect(screen.getByText(/^Only works after a restart\. Save/)).toBeInTheDocument()
})

it('queues options of several groups together', async () => {
  await open()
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

it('has only the options that the router has, with those of a serial console', async () => {
  routerHas(['option reboot-on-panic', 'option kernel disable-mce', 'console device * speed'].map((option) => `system ${option}`))
  await open()
  expect(screen.getByRole('combobox', { name: 'Speed (baud)' })).toBeInTheDocument()
  expect(screen.queryByRole('checkbox', { name: 'Show the messages of the kernel' })).not.toBeInTheDocument()
  await click('After a failure')
  expect(box(/after a kernel panic/)).toBeInTheDocument()
  expect(screen.queryByRole('checkbox', { name: /watchdog|kdump/ })).not.toBeInTheDocument()
  await click('Kernel')
  expect(box(/errors of the hardware/)).toBeInTheDocument()
  expect(screen.queryByRole('checkbox', { name: /FIPS/ })).not.toBeInTheDocument()
  expect(screen.queryByText('Performance')).not.toBeInTheDocument()
})

it('keeps the hidden login of the proxy when something else changes', async () => {
  const proxy = { url: 'http://••••••••@proxy.example.com', port: '3128' }
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { proxy } })))
  await open()
  expect(field('Proxy')).toHaveValue(proxy.url)
  await fill(field('Proxy port'), '8080')
  await click('Queue changes')
  expect(queuedOps()).toEqual([{ op: 'set', path: ['system', 'proxy', 'port'], value: '8080' }])

  await fill(field('Proxy'), 'http://••••••••@other.example.com')
  await click('Queue changes')
  expect(field('Proxy')).toHaveAccessibleDescription(/^Enter an address in lower case/)
  expect(queuedOps()).toHaveLength(1)
})
