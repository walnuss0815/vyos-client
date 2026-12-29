import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it } from 'vitest'
import MoreLayout from '../../components/MoreLayout'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { renderWithProviders } from '../../test/testUtils'
import { MORE_PAGES } from '../areaTabs'
import MorePage from './MorePage'

const SYSTEM = {
  'task-scheduler': { task: { a: {}, b: {} } },
  // VyOS keeps this node, and has this group from the start.
  'config-management': { 'commit-revisions': '100', 'commit-archive': {} },
  // Empty nodes that VyOS keeps.
  conntrack: { ignore: { ipv4: {} } },
  ip: { arp: {} },
  sflow: { interface: 'eth0', server: { '192.0.2.10': {} } },
  login: { 'operator-group': { default: { 'command-policy': { allow: '*' } } }, tacacs: { server: { '192.0.2.8': {} } } },
}

const row = (name: string) => screen.getByRole('link', { name }).closest('tr')!

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: SYSTEM })))
})

it('shows which pages are used', async () => {
  renderWithProviders(<MorePage />)
  await screen.findByRole('link', { name: 'Scheduled tasks' })
  expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(
    expect.arrayContaining(MORE_PAGES.system.map(({ to }) => to)),
  )
  expect(row('Scheduled tasks')).toHaveTextContent(/In use.*2 tasks/)
  expect(row('Commit archive')).toHaveTextContent('Not used')
  expect(row('Login options')).toHaveTextContent('Not used')
  expect(row('RADIUS and TACACS+')).toHaveTextContent('In use')
  expect(row('System options')).toHaveTextContent('Not used')
  expect(row('Connection tracking')).toHaveTextContent('Not used')
  expect(row('Traffic export (NetFlow and sFlow)')).toHaveTextContent(/In use.*sFlow/)
  expect(row('IP options')).toHaveTextContent('Not used')
})

it('marks what is queued', async () => {
  queueChanges([{ op: 'set', path: ['system', 'login', 'timeout'], value: '60' }], { kind: 'changed', text: 'x' })
  renderWithProviders(<MorePage />)
  await screen.findByRole('link', { name: 'Login options' })
  expect(row('Login options')).toHaveTextContent(/Changed.*In use/)
  expect(row('RADIUS and TACACS+')).not.toHaveTextContent('Changed')
})

it('gives each page a title and the way back', () => {
  renderWithProviders(
    <Routes>
      <Route path="/system/more" element={<MoreLayout to="/system/more" pages={MORE_PAGES.system} />}>
        <Route path="tasks" element={<p>content</p>} />
      </Route>
    </Routes>,
    { route: '/system/more/tasks' },
  )
  expect(screen.getByRole('heading', { name: 'Scheduled tasks' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'More' })).toHaveAttribute('href', '/system/more')
  expect(screen.getByText('content')).toBeInTheDocument()
})
