import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import GeneralPage from './GeneralPage'

const SYSTEM = {
  'host-name': 'router1',
  'domain-name': 'example.com',
  'time-zone': 'UTC',
  'name-server': ['192.0.2.53'],
  'domain-search': ['example.com'],
  'config-management': { 'commit-revisions': '50' },
  'static-host-mapping': { 'host-name': { fileserver: { inet: ['10.0.0.5'], alias: ['files'] } } },
}
const mapping = (name: string, leaf: string) => ['system', 'static-host-mapping', 'host-name', name, leaf]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const settings = () => within(screen.getByRole('form', { name: 'General settings' }))
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const isSystem = new URL(request.url).searchParams.get('path') === 'system'
      return HttpResponse.json({ data: isSystem ? SYSTEM : {} })
    }),
  )
})

async function open() {
  renderWithProviders(<GeneralPage />)
  await screen.findByText('fileserver')
}

describe('GeneralPage', () => {
  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<GeneralPage />)
    expect(await screen.findByText(/failed to load system configuration/i)).toBeInTheDocument()
  })

  it('shows and changes the settings, all with one button', async () => {
    await open()
    const form = settings()
    expect(form.getByRole('textbox', { name: 'Domain name' })).toHaveValue('example.com')
    expect(form.getByRole('combobox', { name: 'Time zone' })).toHaveValue('UTC')
    expect(form.getByRole('button', { name: 'Remove 192.0.2.53' })).toBeInTheDocument()

    await fill(form.getByRole('textbox', { name: 'Host name' }), 'router2')
    await fill(form.getByRole('combobox', { name: 'Name servers' }), 'eth0')
    await userEvent.selectOptions(form.getByRole('combobox', { name: 'If a change is not confirmed' }), 'reload')
    expect(queuedOps()).toEqual([])
    await userEvent.click(form.getByRole('button', { name: 'Queue changes' }))

    expect(queuedOps()).toEqual([
      { op: 'set', path: ['system', 'host-name'], value: 'router2' },
      { op: 'set', path: ['system', 'name-server'], value: 'eth0', additive: true },
      { op: 'set', path: ['system', 'config-management', 'commit-confirm', 'action'], value: 'reload' },
    ])
    expect(form.getByText('Changes queued')).toBeInTheDocument()
    expect(form.getByRole('textbox', { name: 'Host name' })).toHaveValue('router2')
  })

  it.each([
    ['textbox', 'Host name', 'a_b', /letters or digits/],
    ['textbox', 'Domain name', 'a b', /domain like/],
  ])('checks the %s %s', async (role, name, value, error) => {
    await open()
    const field = settings().getByRole(role, { name })
    await fill(field, value)
    expect(field).toHaveAccessibleDescription(error)
  })

  it('adds a host name with several addresses and aliases', async () => {
    await open()
    await click('Add host name')
    const drawer = within(await screen.findByRole('dialog'))
    await waitFor(() => expect(drawer.getByRole('textbox', { name: 'Host name' })).toHaveFocus())
    await fill(drawer.getByRole('textbox', { name: 'Host name' }), 'printer')
    await userEvent.click(drawer.getByRole('button', { name: 'Queue changes' }))
    expect(drawer.getByRole('combobox', { name: 'Addresses' })).toHaveAccessibleDescription('Enter an address.')

    await fill(drawer.getByRole('combobox', { name: 'Addresses' }), '10.0.0.9,2001:db8::9')
    await fill(drawer.getByRole('combobox', { name: 'Aliases' }), 'laser')
    await userEvent.click(drawer.getByRole('button', { name: 'Queue changes' }))
    expect(queuedOps()).toEqual([
      { op: 'set', path: mapping('printer', 'inet'), value: '10.0.0.9', additive: true },
      { op: 'set', path: mapping('printer', 'inet'), value: '2001:db8::9', additive: true },
      { op: 'set', path: mapping('printer', 'alias'), value: 'laser', additive: true },
    ])
    expect(screen.getByRole('row', { name: /^printer\s*New/ })).toBeInTheDocument()
  })

  it('changes and deletes a host name', async () => {
    await open()
    await click('Edit host name fileserver')
    const drawer = within(await screen.findByRole('dialog'))
    expect(drawer.getByRole('textbox', { name: 'Host name' })).toHaveAttribute('readonly')
    await userEvent.click(drawer.getByRole('button', { name: 'Remove files' }))
    await userEvent.click(drawer.getByRole('button', { name: 'Queue changes' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: mapping('fileserver', 'alias'), value: 'files' }])

    await click('Delete host name fileserver')
    expect(queuedOps().at(-1)).toEqual({ op: 'delete', path: mapping('fileserver', '').slice(0, -1) })
  })
})
