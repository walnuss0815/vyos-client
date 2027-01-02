import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import UrlFilterPage from './UrlFilterPage'

const PATH = ['service', 'webproxy', 'url-filtering', 'squidguard']
const LISTEN = { 'listen-address': { '192.168.1.1': { 'disable-transparent': {} } } }
const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))

async function open(webproxy: unknown, system: unknown = {}) {
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'service' ? { webproxy } : system }),
    ),
  )
  renderWithProviders(<UrlFilterPage />)
  await (webproxy ? screen.findByRole('group', { name: 'URL filter' }) : screen.findByText(/The web proxy is off/))
}

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
})

describe('UrlFilterPage', () => {
  it('needs the web proxy', async () => {
    await open(undefined)
    expect(await screen.findByRole('link', { name: 'Switch it on' })).toHaveAttribute('href', '/service/webproxy/settings')
    expect(screen.queryByRole('button', { name: 'Switch on URL filter' })).not.toBeInTheDocument()
  })

  it('starts with own lists, and names categories that are not on the router', async () => {
    await open(LISTEN)
    await click('Switch on URL filter')
    await userEvent.type(screen.getByRole('combobox', { name: 'Blocked domains' }), 'bad.example,')
    await userEvent.type(screen.getByRole('combobox', { name: 'Blocked categories' }), 'malware,games,')
    expect(await screen.findByText(/Not on the router: games/)).toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'local-block'], value: 'bad.example', additive: true },
      { op: 'set', path: [...PATH, 'block-category'], value: 'malware', additive: true },
      { op: 'set', path: [...PATH, 'block-category'], value: 'games', additive: true },
    ])
  })

  it('queues the tasks for the download only with a click', async () => {
    server.use(http.get('/api/service/webproxy/lists', () => HttpResponse.json({ categories: [] })))
    await open({ ...LISTEN, 'url-filtering': { squidguard: {} } })
    expect(await screen.findByText('Not downloaded')).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
    await click('Download every week')
    expect(queuedOps()).toHaveLength(6)
    expect(await screen.findByRole('link', { name: 'scheduled task webproxy-lists' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Download every week' })).not.toBeInTheDocument()
  })

  it('leaves tasks of the user with the same names alone', async () => {
    server.use(http.get('/api/service/webproxy/lists', () => HttpResponse.json({ categories: [] })))
    const task = { interval: '1h', executable: { path: '/bin/a', arguments: '-x' } }
    await open(
      { ...LISTEN, 'url-filtering': { squidguard: {} } },
      { 'task-scheduler': { task: { 'webproxy-lists': task, 'webproxy-lists-use': task } } },
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Download every week' }))
    expect(new Set(queuedOps().map(({ path }) => path[3]))).toEqual(new Set(['webproxy-lists-2', 'webproxy-lists-use-2']))
    expect(await screen.findByRole('link', { name: 'scheduled task webproxy-lists-2' })).toBeInTheDocument()
  })

  it('warns when a rule switches the whole filter off', async () => {
    await open({
      ...LISTEN,
      'url-filtering': {
        squidguard: { rule: { '10': { 'source-group': 'kids' } }, 'source-group': { kids: { address: '192.168.1.9' } } },
      },
    })
    expect(screen.queryByText('The filter lets everything through')).not.toBeInTheDocument()
    await click('Delete URL filter group kids')
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByText(/Still used by rule 10/)).toBeInTheDocument()
    await userEvent.click(dialog.getByRole('button', { name: /Delete/ }))
    expect(screen.getByText('The filter lets everything through')).toBeInTheDocument()
    expect(screen.getByText('The group kids of rule 10 does not exist.')).toBeInTheDocument()
  })

  it('adds a group and a rule for it', async () => {
    await open({ ...LISTEN, 'url-filtering': { squidguard: {} } })
    await userEvent.click(screen.getAllByRole('button', { name: 'Add group' })[0])
    let drawer = within(screen.getByRole('dialog'))
    await fill(drawer.getByRole('textbox', { name: 'Name' }), 'kids')
    await userEvent.type(drawer.getByRole('combobox', { name: 'Addresses' }), '192.168.1.20-192.168.1.29,')
    await userEvent.click(drawer.getByRole('button', { name: 'Queue changes' }))
    await userEvent.click(screen.getAllByRole('button', { name: 'Add rule' })[0])
    drawer = within(screen.getByRole('dialog'))
    await userEvent.click(drawer.getByRole('button', { name: 'Queue changes' }))
    expect(drawer.getByRole('combobox', { name: 'Group of devices' })).toHaveAccessibleDescription('Choose a group.')
    await userEvent.selectOptions(drawer.getByRole('combobox', { name: 'Group of devices' }), 'kids')
    await userEvent.type(drawer.getByRole('combobox', { name: 'Blocked domains' }), 'games.example,')
    await userEvent.click(drawer.getByRole('button', { name: 'Queue changes' }))
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'source-group', 'kids', 'address'], value: '192.168.1.20-192.168.1.29', additive: true },
      { op: 'set', path: [...PATH, 'rule', '10', 'local-block'], value: 'games.example', additive: true },
      { op: 'set', path: [...PATH, 'rule', '10', 'source-group'], value: 'kids' },
    ])
  })
})
