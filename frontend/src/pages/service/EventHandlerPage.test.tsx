import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { enterPassword, fill, renderWithProviders } from '../../test/testUtils'
import EventHandlerPage from './EventHandlerPage'

const SERVICE = {
  'event-handler': {
    event: {
      'link-down': {
        filter: { pattern: 'link down', 'syslog-identifier': 'kernel' },
        script: { path: '/config/scripts/x.sh', environment: { API_TOKEN: { value: '••••••••' } } },
      },
      login: { filter: { pattern: 'Accepted' }, script: { path: '/config/scripts/y.sh', arguments: '-v' } },
    },
  },
}
const PATH = ['service', 'event-handler', 'event']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const row = (name: RegExp) => screen.getByRole('row', { name })
const load = (data: unknown) =>
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'service' ? data : {} }),
    ),
  )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(SERVICE)
})

describe('EventHandlerPage', () => {
  it('lists the events', async () => {
    renderWithProviders(<EventHandlerPage />)
    expect(
      await screen.findByRole('row', { name: /link-down link down kernel \/config\/scripts\/x\.sh/ }),
    ).toBeInTheDocument()
    expect(row(/login Accepted any \/config\/scripts\/y\.sh -v/)).toBeInTheDocument()
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<EventHandlerPage />)
    expect(await screen.findByText(/failed to load service configuration/i)).toBeInTheDocument()
  })

  it('adds an event with a variable in one go', async () => {
    load({})
    renderWithProviders(<EventHandlerPage />)
    await userEvent.click((await screen.findAllByRole('button', { name: 'Add event' }))[0])
    await fill(field('Name'), 'link-up')
    await click('Queue changes')
    expect(field('Pattern')).toHaveAccessibleDescription('Enter a pattern.')
    expect(field('Path')).toHaveAccessibleDescription('Enter a path.')

    await fill(field('Pattern'), 'link up')
    await fill(field('Path'), '/config/scripts/x.sh')
    await click('Add variable')
    const variable = within(screen.getByRole('group', { name: 'variable 1' }))
    await fill(variable.getByRole('textbox', { name: 'Name' }), 'message')
    expect(variable.getByRole('textbox', { name: 'Name' })).toHaveAccessibleDescription(
      'VyOS uses this name for the log message.',
    )
    await fill(variable.getByRole('textbox', { name: 'Name' }), 'LEVEL')
    await fill(variable.getByRole('textbox', { name: 'Value' }), 'info')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'link-up', 'filter', 'pattern'], value: 'link up' },
      { op: 'set', path: [...PATH, 'link-up', 'script', 'path'], value: '/config/scripts/x.sh' },
      { op: 'set', path: [...PATH, 'link-up', 'script', 'environment', 'LEVEL', 'value'], value: 'info' },
    ])
  })

  it('keeps, reveals and replaces a masked value', async () => {
    server.use(http.post('/api/config/reveal', () => HttpResponse.json({ value: 'abc123' })))
    renderWithProviders(<EventHandlerPage />)
    await screen.findByText('link-down')
    await click('Edit event link-down')
    await click('Reveal Value')
    await enterPassword()
    expect(await screen.findByText('abc123')).toBeInTheDocument()
    await fill(screen.getByLabelText(/^Value/), 'new')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'link-down', 'script', 'environment', 'API_TOKEN', 'value'], value: 'new' },
    ])
  })

  it('deletes an event, and the service with the last one', async () => {
    renderWithProviders(<EventHandlerPage />)
    await screen.findByText('link-down')
    await click('Delete event link-down')
    await click('Delete event login')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: [...PATH, 'link-down'] },
      { op: 'delete', path: ['service', 'event-handler'] },
    ])
  })
})
