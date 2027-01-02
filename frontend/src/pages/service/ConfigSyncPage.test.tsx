import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { VRRP_PAIR_SECTIONS } from '../../lib/serviceConfigSyncForm'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import ConfigSyncPage from './ConfigSyncPage'

const PATH = ['service', 'config-sync']
const SYNC = {
  mode: 'load',
  secondary: { address: '192.0.2.2', key: '••••••••' },
  section: { firewall: {}, interfaces: { ethernet: {} } },
}

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const check = (name: string) => userEvent.click(screen.getByRole('checkbox', { name }))

async function open(sync: unknown) {
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { 'config-sync': sync } })))
  renderWithProviders(<ConfigSyncPage />)
  await screen.findByRole('group', { name: 'Config sync' })
}

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
})

describe('ConfigSyncPage', () => {
  it('needs a router, its key, a mode and something to copy', async () => {
    await open(undefined)
    await click('Switch on Config sync')
    await click('Queue changes')
    expect(screen.getByRole('textbox', { name: 'Address' })).toHaveAccessibleDescription('Enter an address.')
    expect(screen.getByText('Choose one.')).toBeInTheDocument()
    expect(screen.getByText('Choose at least one part.')).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
    expect(screen.getByLabelText(/use groups, or the shared address/)).toBeInTheDocument()
    expect(screen.getByLabelText(/copies all chosen parts/)).toBeInTheDocument()
    expect(screen.getByLabelText(/reports an error after 55 seconds, although VyOS applies the commit anyway/)).toBeInTheDocument()

    await fill(screen.getByRole('textbox', { name: 'Address' }), '192.0.2.2')
    await fill(screen.getByLabelText(/^API key/), 'hunter2')
    await userEvent.click(screen.getByRole('radio', { name: /\(load\)/ }))
    await click('Choose for a VRRP pair')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'mode'], value: 'load' },
      { op: 'set', path: [...PATH, 'secondary', 'address'], value: '192.0.2.2' },
      { op: 'set', path: [...PATH, 'secondary', 'key'], value: 'hunter2' },
      ...VRRP_PAIR_SECTIONS.map((section) => ({ op: 'set', path: [...PATH, 'section', ...section.split(' ')] })),
    ])
  })

  it('warns about interfaces, and removes the area with its last part', async () => {
    await open(SYNC)
    expect(screen.getByText(/the second router gets the same addresses/)).toBeInTheDocument()
    await check('ethernet')
    expect(screen.queryByText(/the second router gets the same addresses/)).not.toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'delete', path: [...PATH, 'section', 'interfaces'] }])
  })

  it('shows an area that is copied as a whole', async () => {
    await open({ ...SYNC, section: { interfaces: {} } })
    expect(screen.getByRole('checkbox', { name: 'interfaces' })).toBeChecked()
    expect(screen.getByText(/the second router gets the same addresses/)).toBeInTheDocument()
    await check('interfaces')
    await check('nat')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'section', 'nat'] },
      { op: 'delete', path: [...PATH, 'section', 'interfaces'] },
    ])
  })
})
