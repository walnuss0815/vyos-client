import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { archivePath } from '../../lib/systemArchiveForm'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import CommitArchivePage from './CommitArchivePage'

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
// An empty list has its add button twice.
const click = (name: string) => userEvent.click(screen.getAllByRole('button', { name })[0])
const choose = (name: string, value: string) => userEvent.selectOptions(screen.getByRole('combobox', { name }), value)

function use(version: string, location?: unknown, more = {}) {
  server.use(
    http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r1', version })),
    http.get('/api/config/tree', () =>
      HttpResponse.json({
        data: { 'config-management': { 'commit-revisions': '100', 'commit-archive': { location }, ...more } },
      }),
    ),
  )
}

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
})

async function open() {
  renderWithProviders(<CommitArchivePage />)
  await screen.findByRole('region', { name: 'Destinations' })
}

describe('with named destinations', () => {
  const NAS = { scp: { server: '192.0.2.1', path: '/a', authentication: { username: 'bob', password: '••••••••' } } }

  it('adds one, and warns if it is not encrypted', async () => {
    use('2026.12.24-0014-rolling')
    await open()
    await click('Add destination')
    const drawer = within(screen.getByRole('dialog'))
    await userEvent.click(drawer.getByRole('button', { name: 'Queue changes' }))
    expect(screen.getByRole('combobox', { name: 'Protocol' })).toHaveAccessibleDescription('Choose a protocol.')
    await fill(field('Name'), 'nas')
    await choose('Protocol', 'ftp')
    expect(screen.getByText(/configuration unencrypted/)).toBeInTheDocument()
    await choose('Protocol', 'sftp')
    expect(screen.queryByText(/configuration unencrypted/)).not.toBeInTheDocument()
    await fill(field('Server'), 'nas.example.com')
    await fill(screen.getByLabelText('Password'), 'secret')
    expect(field('User name')).toHaveAccessibleDescription('Needed together with a password.')
    await fill(field('User name'), 'bob')
    await userEvent.click(drawer.getByRole('button', { name: 'Queue changes' }))
    expect(queuedOps()).toEqual([
      { op: 'set', path: archivePath('location', 'nas', 'sftp', 'server'), value: 'nas.example.com' },
      { op: 'set', path: archivePath('location', 'nas', 'sftp', 'authentication', 'username'), value: 'bob' },
      { op: 'set', path: archivePath('location', 'nas', 'sftp', 'authentication', 'password'), value: 'secret' },
    ])
    expect(sessionStorage.getItem('vyos-client-pending-changes')).not.toContain('secret')
  })

  it('keeps the password only for the same protocol', async () => {
    use('2026.12.24-0014-rolling', { nas: NAS })
    await open()
    expect(screen.getByRole('row', { name: /^nas scp:\/\/192\.0\.2\.1\/a bob/ })).toBeInTheDocument()
    await click('Edit destination nas')
    expect(screen.getByLabelText('Password')).toHaveAttribute('placeholder', 'Set, leave blank to keep')
    await choose('Protocol', 'sftp')
    expect(screen.getByLabelText('Password')).toHaveAttribute('placeholder', 'none')
    await choose('Protocol', 'scp')
    expect(screen.getByLabelText('Password')).toHaveAttribute('placeholder', 'Set, leave blank to keep')
  })
})

describe('with addresses, on older versions', () => {
  const form = () => within(screen.getByRole('form', { name: 'Destinations settings' }))

  it('adds an address and removes another without its password', async () => {
    use('2025.11', ['scp://••••••••@192.0.2.1/a', 'tftp://192.0.2.2'])
    await open()
    expect(screen.getAllByRole('textbox', { name: 'Address' }).map((input) => (input as HTMLInputElement).value)).toEqual([
      'scp://••••••••@192.0.2.1/a',
      'tftp://192.0.2.2',
    ])
    await userEvent.click(form().getByRole('button', { name: 'Remove destination 1' }))
    await userEvent.click(form().getByRole('button', { name: 'Add destination' }))
    expect(screen.queryByRole('option', { name: 'ftps' })).not.toBeInTheDocument()
    await choose('Protocol', 'scp')
    await fill(field('Server'), '192.0.2.3')
    await fill(field('User name'), 'bob')
    await fill(screen.getByLabelText('Password'), 'p@ss')
    await userEvent.click(form().getByRole('button', { name: 'Queue changes' }))
    expect(queuedOps()).toEqual([
      { op: 'delete', path: archivePath('location'), value: 'scp://••••••••@192.0.2.1/a' },
      { op: 'set', path: archivePath('location'), value: 'scp://bob:p%40ss@192.0.2.3', additive: true },
    ])

    // What is only queued is removed with its real address.
    expect(screen.getAllByRole('textbox', { name: 'Address' })[1]).toHaveValue('scp://••••••••@192.0.2.3')
    await userEvent.click(form().getByRole('button', { name: 'Remove destination 2' }))
    await userEvent.click(form().getByRole('button', { name: 'Queue changes' }))
    expect(queuedOps().at(-1)).toEqual({ op: 'delete', path: archivePath('location'), value: 'scp://bob:p%40ss@192.0.2.3' })
    expect(screen.getAllByRole('textbox', { name: 'Address' })).toHaveLength(1)
  })
})

describe('versions on the router', () => {
  it('warns when there will be less', async () => {
    use('2026.11')
    await open()
    await fill(field('Versions kept on the router'), '20')
    expect(screen.getByText(/can't be restored any more/)).toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: ['system', 'config-management', 'commit-revisions'], value: '20' },
    ])
  })

  it('are needed to undo a commit without a restart', async () => {
    use('2026.11', undefined, { 'commit-confirm': { action: 'reload' } })
    await open()
    await userEvent.clear(field('Versions kept on the router'))
    expect(field('Versions kept on the router')).toHaveAccessibleDescription(/System > General/)
    await click('Queue changes')
    expect(queuedOps()).toEqual([])
  })
})

describe('the kind of destinations', () => {
  const archive = 'system config-management commit-archive'

  it('is a list of names if the router has options below them, whatever its version', async () => {
    use('2026.03')
    routerHas([`${archive} location * sftp server`, `${archive} location * tftp server`, `${archive} vrf`])
    await open()
    expect(screen.getByRole('combobox', { name: 'VRF' })).toBeInTheDocument()
    await click('Add destination')
    expect(field('Name')).toBeInTheDocument()
    expect(field('Server')).toBeInTheDocument()
    await choose('Protocol', 'sftp')
    expect(field('Server')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Port' })).not.toBeInTheDocument()
  })

  it('is an address if the router has none', async () => {
    use('2026.11')
    routerHas([`${archive} location`, `${archive} source-address`])
    await open()
    expect(field('Source address')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'VRF' })).not.toBeInTheDocument()
    await click('Add destination')
    expect(screen.queryByRole('textbox', { name: 'Name' })).not.toBeInTheDocument()
    expect(field('Server')).toBeInTheDocument()
  })
})
