import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { ComponentType } from 'react'
import { describe, expect, it } from 'vitest'
import { server } from '../test/mocks/server'
import { createTestQueryClient, renderWithProviders } from '../test/testUtils'
import DhcpNetworksPage from './dhcp/NetworksPage'
import GroupsPage from './firewall/GroupsPage'
import RulesetsPage from './firewall/RulesetsPage'
import ZonesPage from './firewall/ZonesPage'
import BondingPage from './interfaces/BondingPage'
import BridgePage from './interfaces/BridgePage'
import EthernetPage from './interfaces/EthernetPage'
import VrfPage from './interfaces/VrfPage'
import BGPPage from './routing/BGPPage'
import OSPFPage from './routing/OSPFPage'
import StaticRoutesPage from './routing/StaticRoutesPage'

const ETH0 = { name: 'eth0', mac: '', mtu: 1500, operState: 'up', adminState: 'up', addresses: [] }

// `empty` matches what each page shows for an empty configuration.
const PAGES: { name: string; Page: ComponentType; empty: RegExp }[] = [
  { name: 'Zones', Page: ZonesPage, empty: /no zones configured yet/i },
  { name: 'Groups', Page: GroupsPage, empty: /no address groups configured yet/i },
  { name: 'Rulesets', Page: RulesetsPage, empty: /no rulesets found|default action/i },
  { name: 'Static Routes', Page: StaticRoutesPage, empty: /no ipv[46] static routes|IPv[46] \(0\)/i },
  { name: 'BGP', Page: BGPPage, empty: /no neighbors configured yet|^redistribution$/i },
  { name: 'OSPF', Page: OSPFPage, empty: /no areas configured yet|^redistribution$/i },
  { name: 'Ethernet', Page: EthernetPage, empty: /no ethernet interfaces detected/i },
  { name: 'Bonding', Page: BondingPage, empty: /no bonds configured yet/i },
  { name: 'Bridge', Page: BridgePage, empty: /no bridges configured yet/i },
  { name: 'VRFs', Page: VrfPage, empty: /no vrfs configured yet|^routing table$/i },
  { name: 'DHCP Networks', Page: DhcpNetworksPage, empty: /no shared networks configured yet/i },
]

const ENDPOINTS = ['/api/config/tree', '/api/interfaces', '/api/dhcp/leases']
const failure = () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })

function failAll() {
  server.use(...ENDPOINTS.map((url) => http.get(url, failure)))
}

function loadEmptyConfig() {
  server.resetHandlers()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: {} })))
}

describe.each(PAGES)('$name page load errors', ({ Page, empty }) => {
  it('shows only the error after a failed first load, and recovers', async () => {
    const user = userEvent.setup()
    failAll()
    renderWithProviders(<Page />)

    expect(await screen.findByRole('alert')).toHaveTextContent(/failed to load/i)
    expect(screen.queryByText(empty)).not.toBeInTheDocument()

    loadEmptyConfig()
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect((await screen.findAllByText(empty)).length).toBeGreaterThan(0)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('keeps showing loaded data when a refresh fails', async () => {
    const queryClient = createTestQueryClient()
    loadEmptyConfig()
    renderWithProviders(<Page />, { queryClient })
    await screen.findAllByText(empty)
    await waitFor(() => expect(queryClient.isFetching()).toBe(0))

    failAll()
    await act(() => queryClient.refetchQueries())

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getAllByText(empty).length).toBeGreaterThan(0)
  })
})

describe('partly failed loads', () => {
  it('shows no zone matrix after a failed load', async () => {
    const user = userEvent.setup()
    failAll()
    renderWithProviders(<ZonesPage />)
    await screen.findByRole('alert')

    await user.click(screen.getByRole('button', { name: 'Matrix' }))
    expect(screen.queryByText(/no zones configured yet/i)).not.toBeInTheDocument()
  })

  it('shows no blank Ethernet cards when only the configuration failed', async () => {
    const queryClient = createTestQueryClient()
    server.use(
      http.get('/api/config/tree', failure),
      http.get('/api/interfaces', () => HttpResponse.json({ interfaces: [ETH0] })),
    )
    renderWithProviders(<EthernetPage />, { queryClient })

    await screen.findByRole('alert')
    await waitFor(() => expect(queryClient.isFetching()).toBe(0))
    expect(screen.queryByText('eth0')).not.toBeInTheDocument()
  })

  it('shows the OSPF version that loaded when only the other one failed', async () => {
    const user = userEvent.setup()
    server.use(
      http.get('/api/config/tree', ({ request }) =>
        new URL(request.url).searchParams.get('path') === 'protocols,ospfv3'
          ? failure()
          : HttpResponse.json({ data: {} }),
      ),
    )
    renderWithProviders(<OSPFPage />)
    await screen.findByRole('alert')
    expect(screen.getByText(/no areas configured yet/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /ospfv3/i }))
    expect(screen.queryByText(/no areas configured yet/i)).not.toBeInTheDocument()
  })
})
