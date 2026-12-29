import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { queueChanges } from '../../store/pendingChanges'
import { fill, renderWithProviders } from '../../test/testUtils'
import IpsecSettingsPage from './IpsecSettingsPage'
import { check, click, field, loadVpn, openDrawer, queuedOps, resetQueue } from './vpnTestUtils'

const path = (...rest: string[]) => ['vpn', 'ipsec', ...rest]

beforeEach(() => {
  resetQueue()
  loadVpn({ ipsec: { options: { retransmission: { attempts: '7' } }, 'disable-uniqreqids': {} } })
})

describe('IpsecSettingsPage', () => {
  it('switches IPsec on, and shows the settings before the commit', async () => {
    loadVpn({})
    renderWithProviders(<IpsecSettingsPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Switch on IPsec' }))
    expect(queuedOps()).toEqual([{ op: 'set', path: path() }])
    expect(field('Retries')).toBeInTheDocument()
  })

  // It used to say "not configured" then.
  it('counts as on when only a group is queued', async () => {
    loadVpn({})
    queueChanges([{ op: 'set', path: path('esp-group', 'ESP') }], { kind: 'new', text: 'ESP' })
    renderWithProviders(<IpsecSettingsPage />)
    const state = await screen.findByRole('group', { name: 'IPsec' })
    expect(within(state).getByText('On')).toBeInTheDocument()
    expect(within(state).getByText('New')).toBeInTheDocument()
  })

  it('changes several settings at once', async () => {
    renderWithProviders(<IpsecSettingsPage />)
    await screen.findByRole('group', { name: 'IPsec' })
    expect(field('Retries')).toHaveValue('7')
    await userEvent.clear(field('Retries'))
    await fill(field('Factor between retries'), '9')
    expect(screen.getByText('Enter a number from 1 to 5, like 1.8.')).toBeInTheDocument()
    await fill(field('Factor between retries'), '2.5')
    await check('FlexVPN')
    await check('Allow several sessions with the same ID')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: path('options', 'retransmission', 'attempts') },
      { op: 'set', path: path('options', 'retransmission', 'base'), value: '2.5' },
      { op: 'set', path: path('options', 'flexvpn') },
      { op: 'delete', path: path('disable-uniqreqids') },
    ])
  })

  it('warns only if a change cuts the tunnels', async () => {
    renderWithProviders(<IpsecSettingsPage />)
    await screen.findByRole('group', { name: 'IPsec' })
    await userEvent.clear(field('Retries'))
    await click('Log')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Level' }), '2')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await click('Protection against floods')
    await fill(field('Threads'), '3')
    expect(screen.getByText('Enter a number from 4 to 1024.')).toBeInTheDocument()
    expect(screen.getByText(/vyos restarts ipsec for the changed limits/i)).toBeInTheDocument()
    await fill(field('Threads'), '32')
    await fill(field('Block one address from'), '20')
    await userEvent.type(screen.getByRole('combobox', { name: 'Only on interfaces' }), 'eth0{Enter}')
    expect(screen.getByText(/only counts after its next start/i)).toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: path('options', 'retransmission', 'attempts') },
      { op: 'set', path: path('interface'), value: 'eth0', additive: true },
      { op: 'set', path: path('options', 'threads'), value: '32' },
      { op: 'set', path: path('options', 'dos-protection', 'block-threshold'), value: '20' },
      { op: 'set', path: path('log', 'level'), value: '2' },
    ])
  })

  it('removes IPsec only after it said what is cut', async () => {
    renderWithProviders(<IpsecSettingsPage />)
    const dialog = await openDrawer('Remove IPsec')
    expect(dialog.getByText(/all tunnels and connected clients are cut.*you lose access/i)).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
    await userEvent.click(dialog.getByRole('button', { name: 'Remove' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: path() }])
    await click('Restore IPsec')
    expect(queuedOps()).toEqual([])
  })
})
