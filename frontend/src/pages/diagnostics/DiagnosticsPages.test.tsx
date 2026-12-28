import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Link, Route, Routes } from 'react-router-dom'
import { expect, it } from 'vitest'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import ConnectionsPage from './ConnectionsPage'
import PingPage from './PingPage'
import ProcessesPage from './ProcessesPage'
import TraceroutePage from './TraceroutePage'

const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const field = (name: string) => screen.getByRole('textbox', { name })
const rows = () =>
  within(screen.getByRole('table'))
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))

/** Answers a tool, and collects what it was asked. */
function answer(tool: string, result: object, status = 200) {
  const requests: unknown[] = []
  server.use(
    http.post(`/api/diagnostics/${tool}`, async ({ request }) => {
      expect(new URL(request.url).search).toBe('')
      requests.push(await request.json())
      return HttpResponse.json(result, { status })
    }),
  )
  return requests
}

it('pings only on request, and shows the text', async () => {
  const requests = answer('ping', { available: true, output: '3 packets transmitted, 0 received\n' })
  renderWithProviders(<PingPage />)
  await click('Ping')
  expect(field('Target')).toHaveAccessibleDescription('Enter an address or a name.')
  await fill(field('Target'), '-c 5')
  expect(field('Target')).toBeInvalid()
  await fill(field('Target'), ' 192.0.2.1 ')
  await fill(field('Packets'), '11')
  await click('Ping')
  expect(field('Packets')).toHaveAccessibleDescription('Enter a number from 1 to 10.')
  expect(requests).toEqual([])

  await fill(field('Packets'), '3')
  await click('Ping')
  expect(await screen.findByRole('region', { name: 'Result' })).toHaveTextContent('3 packets transmitted, 0 received')
  expect(requests).toEqual([{ target: '192.0.2.1', count: 3 }])
})

it('says why ping is unavailable', async () => {
  answer('ping', { available: false, output: '' })
  renderWithProviders(<PingPage />)
  await fill(field('Target'), 'example.com')
  await click('Ping')
  expect(await screen.findByRole('alert')).toHaveTextContent(/no ping in its API\. Versions from 2026\.11 on have it/)
  expect(screen.queryByRole('button', { name: 'Ping' })).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Traceroute' })).toHaveAttribute('href', '/diagnostics/traceroute')
})

it('blocks the button while it runs, also after leaving the page', async () => {
  let finish = () => {}
  const finished = new Promise<void>((resolve) => (finish = resolve))
  server.use(
    http.post('/api/diagnostics/traceroute', async () => {
      await finished
      return HttpResponse.json({ hops: [] })
    }),
  )
  renderWithProviders(
    <>
      <Link to="/">Traceroute</Link>
      <Link to="/other">Other</Link>
      <Routes>
        <Route path="/" element={<TraceroutePage />} />
        <Route path="/other" element="Other page" />
      </Routes>
    </>,
  )
  await fill(field('Target'), 'example.com')
  await click('Trace route')
  expect(await screen.findByText(/^Tracing the route to example\.com\./)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Trace route' })).toBeDisabled()

  await userEvent.click(screen.getByRole('link', { name: 'Other' }))
  expect(screen.getByText('Other page')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('link', { name: 'Traceroute' }))
  expect(field('Target')).toHaveValue('example.com')
  expect(screen.getByRole('button', { name: 'Trace route' })).toBeDisabled()

  finish()
  expect(await screen.findByText(/^Nothing answered/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Trace route' })).toBeEnabled()
  expect(screen.queryByText(/^Tracing the route/)).not.toBeInTheDocument()
})

it('shows the hops of a traceroute, without a time for silent ones', async () => {
  answer('traceroute', {
    hops: [
      { number: 1, host: '192.0.2.1', milliseconds: 1.234 },
      { number: 2, host: '' },
    ],
  })
  renderWithProviders(<TraceroutePage />)
  await fill(field('Target'), '2001:db8::1')
  await click('Trace route')
  expect(await screen.findByText(/^The target didn't answer\./)).toBeInTheDocument()
  expect(rows()).toEqual([
    ['1', '192.0.2.1', '1.2 ms'],
    ['2', 'No answer', ''],
  ])
})

it('shows errors, and forgets them with the next try', async () => {
  answer('traceroute', { error: "The router can't find this name." }, 422)
  renderWithProviders(<TraceroutePage />)
  await fill(field('Target'), 'nas.invalid')
  await click('Trace route')
  expect(await screen.findByRole('alert')).toHaveTextContent("The router can't find this name.")
  answer('traceroute', { hops: [] })
  await click('Trace route')
  expect(await screen.findByText(/^Nothing answered/)).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('shows the connections of an address, and how many there are', async () => {
  const connection = { protocol: 'tcp', state: 'ESTABLISHED', source: '192.0.2.50:41000', destination: '198.51.100.7:443' }
  const requests = answer('connections', {
    tracked: 1200,
    total: 201,
    connections: [
      { ...connection, translatedSource: '203.0.113.9:41000' },
      { ...connection, protocol: 'udp', state: '' },
    ],
  })
  renderWithProviders(<ConnectionsPage />)
  await fill(field('Address'), 'example.com')
  await click('Show connections')
  expect(field('Address')).toBeInvalid()
  expect(requests).toEqual([])

  await fill(field('Address'), '192.0.2.50')
  await click('Show connections')
  expect(await screen.findByText(/^192\.0\.2\.50: 201 of 1,200 IPv4 connections.*, only 2 of them are shown$/)).toBeInTheDocument()
  expect(rows()).toEqual([
    ['192.0.2.50:41000', '198.51.100.7:443', '203.0.113.9:41000', '', 'tcp', 'ESTABLISHED'],
    ['192.0.2.50:41000', '198.51.100.7:443', '', '', 'udp', ''],
  ])
  expect(requests).toEqual([{ address: '192.0.2.50' }])
})

it('tells apart whether VyOS tracks no connections or none of the address', async () => {
  answer('connections', { tracked: 0, total: 0, connections: [] })
  renderWithProviders(<ConnectionsPage />)
  await fill(field('Address'), '2001:db8::1')
  await click('Show connections')
  expect(await screen.findByText(/^VyOS tracks no IPv6 connections at the moment\./)).toBeInTheDocument()

  answer('connections', { tracked: 5, total: 0, connections: [] })
  await click('Show connections')
  expect(await screen.findByText('No connections with this address.')).toBeInTheDocument()
  expect(screen.queryByText(/^VyOS tracks no/)).not.toBeInTheDocument()
})

it('shows the processes only on request', async () => {
  let requests = 0
  server.use(
    http.get('/api/diagnostics/processes', () => {
      requests++
      return HttpResponse.json({
        processes: [{ id: 363, name: 'vyos-ht+', user: 'root', memoryBytes: 187252 * 1024, memoryPercent: 4.7 }],
      })
    }),
  )
  renderWithProviders(<ProcessesPage />)
  expect(requests).toBe(0)
  await click('Show processes')
  expect(await screen.findByText('vyos-ht+')).toBeInTheDocument()
  expect(rows()).toEqual([['vyos-ht+', '182.86 MB', '4.7%', 'root', '363']])
  expect(requests).toBe(1)
})

it('sorts the connections, with addresses by their numbers', async () => {
  const connection = { protocol: 'tcp', state: '', destination: '198.51.100.7:443' }
  answer('connections', {
    tracked: 3,
    total: 3,
    connections: [
      { ...connection, source: '192.0.2.10:80' },
      { ...connection, source: '192.0.2.9:80', protocol: 'udp' },
      { ...connection, source: '192.0.2.100:80' },
    ],
  })
  renderWithProviders(<ConnectionsPage />)
  await fill(field('Address'), '198.51.100.7')
  await click('Show connections')
  await screen.findByRole('table')
  const sources = () => rows().map(([source]) => source)
  expect(sources()).toEqual(['192.0.2.9:80', '192.0.2.10:80', '192.0.2.100:80'])
  await userEvent.click(screen.getByRole('button', { name: /^Protocol/ }))
  expect(sources()).toEqual(['192.0.2.10:80', '192.0.2.100:80', '192.0.2.9:80'])
})

it('sorts the processes, at first by the most memory', async () => {
  const process = (id: number, name: string, memoryBytes: number) => ({ id, name, user: 'root', memoryBytes, memoryPercent: memoryBytes / 100 })
  server.use(
    http.get('/api/diagnostics/processes', () =>
      HttpResponse.json({ processes: [process(9, 'b', 300), process(100, 'a', 200), process(20, 'c', 100)] }),
    ),
  )
  renderWithProviders(<ProcessesPage />)
  await click('Show processes')
  await screen.findByRole('table')
  const names = () => rows().map(([name]) => name)
  expect(names()).toEqual(['b', 'a', 'c'])
  expect(screen.getByRole('columnheader', { name: /Memory/ })).toHaveAttribute('aria-sort', 'descending')
  await userEvent.click(screen.getByRole('button', { name: /^Process ID/ }))
  expect(names()).toEqual(['b', 'c', 'a'])
  await userEvent.click(screen.getByRole('button', { name: /^Share/ }))
  expect(names()).toEqual(['c', 'a', 'b'])
})
