import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { ComponentType } from 'react'
import { describe, expect, it } from 'vitest'
import { server } from '../test/mocks/server'
import { createTestQueryClient, renderWithProviders } from '../test/testUtils'
import GroupsPage from './firewall/GroupsPage'
import RulesetsPage from './firewall/RulesetsPage'
import ZonesPage from './firewall/ZonesPage'
import BondingPage from './interfaces/BondingPage'
import BridgePage from './interfaces/BridgePage'
import EthernetPage from './interfaces/EthernetPage'
import TunnelsPage from './interfaces/TunnelsPage'
import VrfPage from './interfaces/VrfPage'
import HaproxyPage from './loadbalancing/HaproxyPage'
import WanPage from './loadbalancing/WanPage'
import QosInterfacesPage from './qos/InterfacesPage'
import QosMatchGroupsPage from './qos/MatchGroupsPage'
import QosPoliciesPage from './qos/PoliciesPage'
import { BgpPages } from './routing/BgpLayout'
import FailoverPage from './routing/FailoverPage'
import OSPFPage from './routing/OSPFPage'
import OSPFv3Page from './routing/OSPFv3Page'
import StaticRoutesPage from './routing/StaticRoutesPage'
import DhcpLeasesPage from './service/DhcpLeasesPage'
import DhcpNetworksPage from './service/DhcpNetworksPage'
import Dhcpv6LeasesPage from './service/Dhcpv6LeasesPage'
import ServicesPage from './service/ServicesPage'
import DmvpnPage from './vpn/DmvpnPage'
import IpsecCryptoPage from './vpn/IpsecCryptoPage'
import IpsecRemoteAccessPage from './vpn/IpsecRemoteAccessPage'
import IpsecSettingsPage from './vpn/IpsecSettingsPage'
import IpsecSiteToSitePage from './vpn/IpsecSiteToSitePage'
import L2tpPage from './vpn/L2tpPage'
import OpenconnectPage from './vpn/OpenconnectPage'

const ETH0 = { name: 'eth0', mac: '', mtu: 1500, operState: 'up', adminState: 'up', addresses: [] }

// `empty` matches what each page shows for an empty configuration.
const PAGES: { name: string; Page: ComponentType; empty: RegExp }[] = [
  { name: 'Zones', Page: ZonesPage, empty: /no zones yet/i },
  { name: 'Groups', Page: GroupsPage, empty: /no groups yet/i },
  { name: 'Rulesets', Page: RulesetsPage, empty: /no custom rulesets yet/i },
  { name: 'Static Routes', Page: StaticRoutesPage, empty: /no ipv[46] static routes yet/i },
  { name: 'Failover', Page: FailoverPage, empty: /no failover routes yet/i },
  { name: 'BGP', Page: BgpPages, empty: /^switch on$/i },
  { name: 'OSPF', Page: OSPFPage, empty: /^switch on$/i },
  { name: 'OSPFv3', Page: OSPFv3Page, empty: /^switch on$/i },
  { name: 'Ethernet', Page: EthernetPage, empty: /no ethernet ports found/i },
  { name: 'Bonding', Page: BondingPage, empty: /no bonds yet/i },
  { name: 'Bridge', Page: BridgePage, empty: /no bridges yet/i },
  { name: 'Tunnels', Page: TunnelsPage, empty: /no tunnels yet/i },
  { name: 'VRFs', Page: VrfPage, empty: /no vrfs configured yet|^routing table$/i },
  { name: 'DHCP Networks', Page: DhcpNetworksPage, empty: /^switch on$/i },
  { name: 'DHCP Leases', Page: DhcpLeasesPage, empty: /the dhcp server is not running/i },
  { name: 'DHCPv6 Leases', Page: Dhcpv6LeasesPage, empty: /the dhcpv6 server is not running/i },
  { name: 'Services', Page: ServicesPage, empty: /^dhcp server$/i },
  { name: 'WAN load balancing', Page: WanPage, empty: /no wan rules yet/i },
  { name: 'HAProxy', Page: HaproxyPage, empty: /no services yet/i },
  { name: 'QoS policies', Page: QosPoliciesPage, empty: /no qos policies yet/i },
  { name: 'QoS interfaces', Page: QosInterfacesPage, empty: /no interface has a qos policy yet/i },
  { name: 'QoS match groups', Page: QosMatchGroupsPage, empty: /no match groups yet/i },
  { name: 'IPsec Crypto Groups', Page: IpsecCryptoPage, empty: /no ike groups yet/i },
  { name: 'IPsec Site-to-Site', Page: IpsecSiteToSitePage, empty: /no site-to-site peers yet/i },
  { name: 'IPsec Remote Access', Page: IpsecRemoteAccessPage, empty: /no connections yet/i },
  { name: 'IPsec Settings', Page: IpsecSettingsPage, empty: /^switch on$/i },
  { name: 'DMVPN', Page: DmvpnPage, empty: /no tunnels yet/i },
  { name: 'L2TP', Page: L2tpPage, empty: /^switch on$/i },
  { name: 'OpenConnect', Page: OpenconnectPage, empty: /^switch on$/i },
]

const ENDPOINTS = ['/api/config/tree', '/api/interfaces', '/api/dhcp/leases', '/api/dhcpv6/leases']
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
})
