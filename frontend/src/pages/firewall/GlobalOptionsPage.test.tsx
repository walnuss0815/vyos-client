import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import GlobalOptionsPage from './GlobalOptionsPage'

const FIREWALL = {
  'global-options': { 'all-ping': 'enable', 'state-policy': { established: { action: 'accept' } } },
}
const path = (...rest: string[]) => ['firewall', 'global-options', ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const choice = (name: string) => screen.getByRole('combobox', { name })
const queue = () => userEvent.click(screen.getByRole('button', { name: 'Queue changes' }))

beforeEach(async () => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: FIREWALL })))
  renderWithProviders(<GlobalOptionsPage />)
  await screen.findByRole('combobox', { name: 'Answer pings' })
})

describe('GlobalOptionsPage', () => {
  it('shows what is set and what is not', () => {
    expect(choice('Answer pings')).toHaveValue('enable')
    expect(choice('Established connections')).toHaveValue('accept')
    expect(choice('TCP SYN cookies')).toHaveValue('')
    expect(choice('TCP SYN cookies')).toHaveDisplayValue('Not set (enable)')
  })

  it('sets and unsets options in one go', async () => {
    await userEvent.selectOptions(choice('Answer pings'), '')
    await userEvent.selectOptions(choice('TCP SYN cookies'), 'disable')
    await userEvent.selectOptions(choice('Invalid packets'), 'drop')
    expect(queuedOps()).toEqual([])
    await queue()
    expect(queuedOps()).toEqual([
      { op: 'delete', path: path('all-ping') },
      { op: 'set', path: path('syn-cookies'), value: 'disable' },
      { op: 'set', path: path('state-policy', 'invalid', 'action'), value: 'drop' },
    ])
    expect(choice('Answer pings')).toHaveValue('')
  })

  it('has the rare options in closed groups', async () => {
    const open = (name: string) => userEvent.click(screen.getByRole('button', { name }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Log invalid packets' }))
    await userEvent.selectOptions(choice('Log level for invalid packets'), 'info')
    await open('Redirects and source validation')
    await userEvent.selectOptions(choice('Send redirects'), 'disable')
    expect(screen.queryByText(/several uplinks/)).not.toBeInTheDocument()
    await userEvent.selectOptions(choice('IPv4 source validation'), 'strict')
    expect(screen.getByText(/several uplinks, you can lose access/)).toBeInTheDocument()
    await open('Timeouts of idle connections (seconds)')
    const timeout = screen.getByRole('textbox', { name: 'TCP, open' })
    await fill(timeout, '0')
    expect(timeout).toHaveAccessibleDescription(/^Enter a number from 1/)
    await fill(timeout, '7200')
    await open('Bridges and flowtables')
    await userEvent.click(screen.getByRole('checkbox', { name: 'arp' }))
    await queue()
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('state-policy', 'invalid', 'log') },
      { op: 'set', path: path('state-policy', 'invalid', 'log-level'), value: 'info' },
      { op: 'set', path: path('source-validation'), value: 'strict' },
      { op: 'set', path: path('send-redirects'), value: 'disable' },
      { op: 'set', path: path('timeout', 'tcp', 'established'), value: '7200' },
      { op: 'set', path: path('apply-to-bridged-traffic', 'accept-invalid', 'ethernet-type'), value: 'arp', additive: true },
    ])
  })

  it('says where the country database is from and what else it can use', async () => {
    const database = screen.getByRole('region', { name: 'Country database' })
    // The state comes before the settings.
    expect(database.compareDocumentPosition(screen.getByRole('form'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(await within(database).findByText(/Last changed: Dec 24 00:15\..*No DNS server is set/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Domain names and remote groups' }))
    await fill(screen.getByRole('textbox', { name: 'Look up every (seconds)' }), '60')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Keep the last addresses if a lookup fails' }))
    await userEvent.click(screen.getByRole('button', { name: 'Source of the country database (GeoIP)' }))
    await userEvent.selectOptions(choice('Provider'), 'maxmind')
    await queue()
    expect(screen.getByRole('textbox', { name: 'MaxMind account ID' })).toHaveAccessibleDescription(/^Enter the ID/)
    expect(screen.getByLabelText(/MaxMind license key/)).toHaveAccessibleDescription('Enter a license key.')
    await fill(screen.getByRole('textbox', { name: 'MaxMind account ID' }), '123')
    await fill(screen.getByLabelText(/MaxMind license key/), 'abc')
    await queue()
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('resolver-interval'), value: '60' },
      { op: 'set', path: path('resolver-cache') },
      { op: 'set', path: path('geoip', 'provider'), value: 'maxmind' },
      { op: 'set', path: path('geoip', 'maxmind-account-id'), value: '123' },
      { op: 'set', path: path('geoip', 'maxmind-license-key'), value: 'abc' },
    ])
    // The key is set now, but not in the form.
    expect(screen.getByLabelText(/MaxMind license key/)).toHaveValue('')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Use the free database (GeoLite)' }))
    await queue()
    expect(queuedOps().at(-1)).toEqual({ op: 'set', path: path('geoip', 'maxmind-lite') })
  })

  it('warns before replies are blocked', async () => {
    expect(screen.queryByText(/lose access/)).not.toBeInTheDocument()
    await userEvent.selectOptions(choice('Established connections'), 'drop')
    expect(screen.getByText(/lose access/)).toBeInTheDocument()
  })
})

describe('on a router without some options', () => {
  const OPTIONS = ['all-ping', 'resolver-interval', 'apply-to-bridged-traffic ipv4']
  const open = async (...others: string[]) => {
    cleanup()
    routerHas([...OPTIONS, ...others].map((option) => `firewall global-options ${option}`))
    renderWithProviders(<GlobalOptionsPage />)
    await screen.findByRole('combobox', { name: 'Answer pings' })
  }

  it('leaves out their fields, and groups without any', async () => {
    await open()
    expect(screen.queryByText('Source of the country database (GeoIP)')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Bridges' }))
    expect(screen.getByLabelText('Apply IPv4 rules to bridged traffic')).toBeInTheDocument()
    expect(screen.queryByLabelText('Offload established connections to flowtable')).not.toBeInTheDocument()
  })

  it('can have only some options for the country database', async () => {
    await open('geoip provider')
    await userEvent.click(screen.getByRole('button', { name: 'Source of the country database (GeoIP)' }))
    expect(choice('Provider')).toBeInTheDocument()
    expect(screen.queryByLabelText('Download from address')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Download through VRF')).not.toBeInTheDocument()
  })
})
