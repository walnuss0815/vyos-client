import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { renderWithProviders } from '../../test/testUtils'
import SuricataPage from './SuricataPage'

const PATH = ['service', 'suricata']
const SURICATA = {
  interface: 'eth1',
  'address-group': { 'home-net': { address: '10.0.0.0/8' } },
  'port-group': { 'http-ports': { port: '80' } },
}

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))

function load(suricata: unknown, system: unknown = {}) {
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      return HttpResponse.json({ data: path === 'service' ? { suricata } : path === 'system' ? system : {} })
    }),
  )
}

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
})

async function open() {
  renderWithProviders(<SuricataPage />)
  await screen.findByRole('group', { name: 'Suricata' })
}

describe('SuricataPage', () => {
  it('starts with the groups that the rules need', async () => {
    load(undefined)
    await open()
    expect(screen.getByLabelText(/but blocks nothing/)).toBeInTheDocument()
    await click('Switch on Suricata')
    expect(screen.queryByText('Changes queued')).not.toBeInTheDocument()
    await click('Queue changes')
    expect(choice('Interfaces')).toHaveAccessibleDescription('Enter at least one interface.')
    await userEvent.type(choice('Interfaces'), 'eth1,')
    await click('Remove 172.16.0.0/12')
    await click('Queue changes')
    expect(queuedOps()).toHaveLength(1 + 2 + 6 + 7)
    // The rules have nothing to show before the next commit, but the task for them can be queued.
    const rules = within(screen.getByRole('region', { name: 'Rules' }))
    expect(rules.getByRole('button', { name: 'Download every night' })).toBeInTheDocument()
    expect(rules.queryByText('Available')).not.toBeInTheDocument()
    expect(rules.queryByText('Missing')).not.toBeInTheDocument()
    expect(screen.queryByText(/It blocks nothing/)).not.toBeInTheDocument()
    // With the task queued, the section says so instead of staying empty.
    await userEvent.click(rules.getByRole('button', { name: 'Download every night' }))
    expect(rules.getByRole('link', { name: 'scheduled task suricata-rules' })).toBeInTheDocument()
    expect(rules.getByText(/downloads new ones every night at 4:30/)).toBeInTheDocument()
    expect(rules.queryByRole('button', { name: 'Download every night' })).not.toBeInTheDocument()
    expect(queuedOps()).toEqual(
      expect.arrayContaining([
        { op: 'set', path: [...PATH, 'interface'], value: 'eth1', additive: true },
        { op: 'set', path: [...PATH, 'address-group', 'home-net', 'address'], value: '10.0.0.0/8', additive: true },
        { op: 'set', path: [...PATH, 'address-group', 'external-net', 'group'], value: '!home-net', additive: true },
        { op: 'set', path: [...PATH, 'port-group', 'vxlan-ports', 'port'], value: '4789', additive: true },
      ]),
    )
  })

  it('adds missing groups, and changes the log', async () => {
    load(SURICATA)
    await open()
    expect(screen.getByText(/Missing of the usual ones: external-net/)).toBeInTheDocument()
    await click('Add the usual port groups')
    await userEvent.selectOptions(choice('Log'), 'syslog')
    await userEvent.type(choice('What to log'), 'dns,')
    expect(screen.getByText(/Without alert/)).toBeInTheDocument()
    await click('Queue changes')
    const ops = queuedOps()
    expect(ops).toHaveLength(2 + 6)
    expect(ops[0]).toEqual({ op: 'set', path: [...PATH, 'log', 'eve', 'type'], value: 'dns', additive: true })
    expect(ops[1]).toEqual({ op: 'set', path: [...PATH, 'log', 'eve', 'filetype'], value: 'syslog' })
  })

  it('queues a scheduled task for the rules only with a click', async () => {
    server.use(http.get('/api/service/suricata/rules', () => HttpResponse.json({ present: false })))
    load(SURICATA)
    await open()
    expect(await screen.findByText(/Without downloaded rules/)).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
    await click('Download every night')
    expect(queuedOps().map(({ path }) => path.slice(0, 4))).toEqual(
      Array(2).fill(['system', 'task-scheduler', 'task', 'suricata-rules']),
    )
    expect(screen.queryByRole('button', { name: 'Download every night' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'scheduled task suricata-rules' })).toHaveAttribute(
      'href',
      '/system/tasks',
    )
  })

  it('leaves tasks of the user with the same name alone, also queued ones', async () => {
    server.use(http.get('/api/service/suricata/rules', () => HttpResponse.json({ present: false })))
    const task = ['system', 'task-scheduler', 'task']
    load(SURICATA, {
      'task-scheduler': { task: { 'suricata-rules': { interval: '1h', executable: { path: '/bin/a', arguments: '-x' } } } },
    })
    usePendingChangesStore
      .getState()
      .add({ op: { op: 'set', path: [...task, 'suricata-rules-2', 'interval'], value: '2h' }, label: '' })
    await open()
    await userEvent.click(await screen.findByRole('button', { name: 'Download every night' }))
    expect(
      queuedOps()
        .slice(1)
        .map(({ path }) => path.slice(0, 4)),
    ).toEqual(Array(2).fill([...task, 'suricata-rules-3']))
    expect(screen.getByRole('link', { name: 'scheduled task suricata-rules-3' })).toBeInTheDocument()
  })

  it('says where the results are', async () => {
    load(SURICATA)
    await open()
    expect(await screen.findByRole('link', { name: 'Open the results' })).toHaveAttribute(
      'href',
      '/files/var/log/suricata/eve.json',
    )
  })

  it("keeps the link to the results and the download usable if the rules can't be checked", async () => {
    server.use(http.get('/api/service/suricata/rules', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    load(SURICATA)
    await open()
    expect(await screen.findByText('Failed to check the rules.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open the results' })).toBeInTheDocument()
    await click('Download every night')
    expect(queuedOps()).toHaveLength(2)
  })

  it("says why the download can't be set up if the scheduled tasks don't load", async () => {
    server.use(
      http.get('/api/config/tree', ({ request }) => {
        const path = new URL(request.url).searchParams.get('path')
        return path === 'system'
          ? HttpResponse.json({ error: 'unreachable' }, { status: 502 })
          : HttpResponse.json({ data: path === 'service' ? { suricata: SURICATA } : {} })
      }),
    )
    await open()
    expect(await screen.findByText(/Failed to load the scheduled tasks/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download every night' })).toBeDisabled()
  })

  it('says in the page that Suricata blocks nothing, while it runs', async () => {
    load(SURICATA)
    await open()
    expect(await screen.findByText(/It blocks nothing/)).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Rules' })).getByRole('button', { name: 'Download every night' })).toBeInTheDocument()
  })

  it('links to the system log', async () => {
    load({ ...SURICATA, log: { eve: { filetype: 'syslog' } } })
    await open()
    expect(await screen.findByRole('link', { name: 'Open the results' })).toHaveAttribute('href', '/logs')
  })
})
