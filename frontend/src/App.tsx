import type { ComponentType } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import AreaLayout from './components/AreaLayout'
import Layout from './components/Layout'
import MoreLayout from './components/MoreLayout'
import ProtectedRoute from './components/ProtectedRoute'
import { useApplyTheme } from './hooks/useApplyTheme'
import { lazyPage } from './lib/lazyPage'
import ConfigTreeLayout from './pages/configtree/ConfigTreeLayout'
import { MORE_PAGES } from './pages/areaTabs'
import ContainerLayout from './pages/container/ContainerLayout'
// Not a lazyPage: after signing in, it would appear 0.3 seconds later,
// because React shows a "Loading…" for at least that long.
import DashboardPage from './pages/DashboardPage'
import DiagnosticsLayout from './pages/diagnostics/DiagnosticsLayout'
import FilesLayout from './pages/FilesLayout'
import FirewallLayout from './pages/firewall/FirewallLayout'
import InterfacesLayout from './pages/interfaces/InterfacesLayout'
import LoginPage from './pages/LoginPage'
import NATLayout from './pages/nat/NATLayout'
import NotFoundPage from './pages/NotFoundPage'
import LoadBalancingLayout from './pages/loadbalancing/LoadBalancingLayout'
import HighAvailabilityLayout from './pages/highavailability/HighAvailabilityLayout'
import QosLayout from './pages/qos/QosLayout'
import PolicyLayout from './pages/policy/PolicyLayout'
import PKILayout from './pages/pki/PKILayout'
import BgpLayout, { BgpPages } from './pages/routing/BgpLayout'
import RoutingLayout from './pages/routing/RoutingLayout'
import ServiceLayout from './pages/service/ServiceLayout'
import SystemLayout from './pages/system/SystemLayout'
import VpnLayout from './pages/vpn/VpnLayout'
import VppLayout, { VppPages } from './pages/vpp/VppLayout'

const ConfigImportPage = lazyPage(() => import('./pages/configtree/ImportPage'))
const ConfigTreePage = lazyPage(() => import('./pages/configtree/TreePage'))
const SetCommandsPage = lazyPage(() => import('./pages/configtree/SetCommandsPage'))
const ContainersPage = lazyPage(() => import('./pages/container/ContainersPage'))
const ContainerPage = lazyPage(() => import('./pages/container/ContainerPage'))
const ContainerNetworksPage = lazyPage(() => import('./pages/container/NetworksPage'))
const RegistriesPage = lazyPage(() => import('./pages/container/RegistriesPage'))
const ImagesPage = lazyPage(() => import('./pages/container/ImagesPage'))
const ConnectionsPage = lazyPage(() => import('./pages/diagnostics/ConnectionsPage'))
const PingPage = lazyPage(() => import('./pages/diagnostics/PingPage'))
const ProcessesPage = lazyPage(() => import('./pages/diagnostics/ProcessesPage'))
const TraceroutePage = lazyPage(() => import('./pages/diagnostics/TraceroutePage'))
const FlowtablesPage = lazyPage(() => import('./pages/firewall/FlowtablesPage'))
const GlobalOptionsPage = lazyPage(() => import('./pages/firewall/GlobalOptionsPage'))
const GroupsPage = lazyPage(() => import('./pages/firewall/GroupsPage'))
const RulesetDetailPage = lazyPage(() => import('./pages/firewall/RulesetDetailPage'))
const RulesetsPage = lazyPage(() => import('./pages/firewall/RulesetsPage'))
const ZonesPage = lazyPage(() => import('./pages/firewall/ZonesPage'))
const BondingPage = lazyPage(() => import('./pages/interfaces/BondingPage'))
const BridgePage = lazyPage(() => import('./pages/interfaces/BridgePage'))
const DummyPage = lazyPage(() => import('./pages/interfaces/DummyPage'))
const GenevePage = lazyPage(() => import('./pages/interfaces/GenevePage'))
const InputPage = lazyPage(() => import('./pages/interfaces/InputPage'))
const L2tpv3Page = lazyPage(() => import('./pages/interfaces/L2tpv3Page'))
const MacsecPage = lazyPage(() => import('./pages/interfaces/MacsecPage'))
const PseudoEthernetPage = lazyPage(() => import('./pages/interfaces/PseudoEthernetPage'))
const VirtualEthernetPage = lazyPage(() => import('./pages/interfaces/VirtualEthernetPage'))
const VxlanPage = lazyPage(() => import('./pages/interfaces/VxlanPage'))
const EthernetPage = lazyPage(() => import('./pages/interfaces/EthernetPage'))
const SstpcPage = lazyPage(() => import('./pages/interfaces/SstpcPage'))
const WirelessPage = lazyPage(() => import('./pages/interfaces/WirelessPage'))
const WwanPage = lazyPage(() => import('./pages/interfaces/WwanPage'))
const LiveStatePage = lazyPage(() => import('./pages/interfaces/LiveStatePage'))
const LoopbackPage = lazyPage(() => import('./pages/interfaces/LoopbackPage'))
const InterfacesMorePage = lazyPage(() => import('./pages/interfaces/MorePage'))
const NeighborsPage = lazyPage(() => import('./pages/interfaces/NeighborsPage'))
const PppoePage = lazyPage(() => import('./pages/interfaces/PppoePage'))
const TunnelsPage = lazyPage(() => import('./pages/interfaces/TunnelsPage'))
const VrfPage = lazyPage(() => import('./pages/interfaces/VrfPage'))
const VtiPage = lazyPage(() => import('./pages/interfaces/VtiPage'))
const OpenvpnPage = lazyPage(() => import('./pages/interfaces/OpenvpnPage'))
const WireguardPage = lazyPage(() => import('./pages/interfaces/WireguardPage'))
const LogsPage = lazyPage(() => import('./pages/LogsPage'))
const FilesPage = lazyPage(() => import('./pages/FilesPage'))
const DestinationRulesPage = lazyPage(() => import('./pages/nat/DestinationRulesPage'))
const SourceRulesPage = lazyPage(() => import('./pages/nat/SourceRulesPage'))
const StaticRulesPage = lazyPage(() => import('./pages/nat/StaticRulesPage'))
const Nat66Page = lazyPage(() => import('./pages/nat/Nat66Page'))
const Nat64Page = lazyPage(() => import('./pages/nat/Nat64Page'))
const CgnatPage = lazyPage(() => import('./pages/nat/CgnatPage'))
const TranslationsPage = lazyPage(() => import('./pages/nat/TranslationsPage'))
const WanPage = lazyPage(() => import('./pages/loadbalancing/WanPage'))
const HaproxyPage = lazyPage(() => import('./pages/loadbalancing/HaproxyPage'))
const HaproxyBackendPage = lazyPage(() => import('./pages/loadbalancing/HaproxyBackendPage'))
const HaproxyServicePage = lazyPage(() => import('./pages/loadbalancing/HaproxyServicePage'))
const VrrpPage = lazyPage(() => import('./pages/highavailability/VrrpPage'))
const VirtualServersPage = lazyPage(() => import('./pages/highavailability/VirtualServersPage'))
const ConntrackSyncPage = lazyPage(() => import('./pages/highavailability/ConntrackSyncPage'))
const PoliciesPage = lazyPage(() => import('./pages/qos/PoliciesPage'))
const PolicyPage = lazyPage(() => import('./pages/qos/PolicyPage'))
const InterfacesPage = lazyPage(() => import('./pages/qos/InterfacesPage'))
const MatchGroupsPage = lazyPage(() => import('./pages/qos/MatchGroupsPage'))
const ListsPage = lazyPage(() => import('./pages/policy/ListsPage'))
const LocalRoutePage = lazyPage(() => import('./pages/policy/LocalRoutePage'))
const PrefixListsPage = lazyPage(() => import('./pages/policy/PrefixListsPage'))
const PolicyRoutePage = lazyPage(() => import('./pages/policy/PolicyRoutePage'))
const PolicyRoutesPage = lazyPage(() => import('./pages/policy/PolicyRoutesPage'))
const RouteMapsPage = lazyPage(() => import('./pages/policy/RouteMapsPage'))
const CAsPage = lazyPage(() => import('./pages/pki/CAsPage'))
const CertificatesPage = lazyPage(() => import('./pages/pki/CertificatesPage'))
const DefaultsPage = lazyPage(() => import('./pages/pki/DefaultsPage'))
const KeyMaterialPage = lazyPage(() => import('./pages/pki/KeyMaterialPage'))
const BgpNeighborsPage = lazyPage(() => import('./pages/routing/BgpNeighborsPage'))
const BgpNetworksPage = lazyPage(() => import('./pages/routing/BgpNetworksPage'))
const BgpPeerGroupsPage = lazyPage(() => import('./pages/routing/BgpPeerGroupsPage'))
const BgpSettingsPage = lazyPage(() => import('./pages/routing/BgpSettingsPage'))
const FailoverPage = lazyPage(() => import('./pages/routing/FailoverPage'))
const LiveRoutesPage = lazyPage(() => import('./pages/routing/LiveRoutesPage'))
const OSPFPage = lazyPage(() => import('./pages/routing/OSPFPage'))
const OSPFv3Page = lazyPage(() => import('./pages/routing/OSPFv3Page'))
const StaticRoutesPage = lazyPage(() => import('./pages/routing/StaticRoutesPage'))
const BroadcastRelayPage = lazyPage(() => import('./pages/service/BroadcastRelayPage'))
const ConfigSyncPage = lazyPage(() => import('./pages/service/ConfigSyncPage'))
const PppoeServerPage = lazyPage(() => import('./pages/service/PppoeServerPage'))
const IpoeServerPage = lazyPage(() => import('./pages/service/IpoeServerPage'))
const ConsoleServerPage = lazyPage(() => import('./pages/service/ConsoleServerPage'))
const DhcpServerPages = lazyPage(() => import('./pages/service/DhcpServerPages'))
const DhcpClassesPage = lazyPage(() => import('./pages/service/DhcpClassesPage'))
const DhcpDnsUpdatesPage = lazyPage(() => import('./pages/service/DhcpDnsUpdatesPage'))
const DhcpLeasesPage = lazyPage(() => import('./pages/service/DhcpLeasesPage'))
const DhcpNetworkPage = lazyPage(() => import('./pages/service/DhcpNetworkPage'))
const DhcpNetworksPage = lazyPage(() => import('./pages/service/DhcpNetworksPage'))
const DhcpRelayPage = lazyPage(() => import('./pages/service/DhcpRelayPage'))
const Dhcpv6LeasesPage = lazyPage(() => import('./pages/service/Dhcpv6LeasesPage'))
const Dhcpv6NetworkPage = lazyPage(() => import('./pages/service/Dhcpv6NetworkPage'))
const Dhcpv6ServerPage = lazyPage(() => import('./pages/service/Dhcpv6ServerPage'))
const DnsDomainPage = lazyPage(() => import('./pages/service/DnsDomainPage'))
const DnsDomainsPage = lazyPage(() => import('./pages/service/DnsDomainsPage'))
const DnsDynamicPage = lazyPage(() => import('./pages/service/DnsDynamicPage'))
const DnsForwardingPage = lazyPage(() => import('./pages/service/DnsForwardingPage'))
const EventHandlerPage = lazyPage(() => import('./pages/service/EventHandlerPage'))
const HttpsPage = lazyPage(() => import('./pages/service/HttpsPage'))
const LldpPage = lazyPage(() => import('./pages/service/LldpPage'))
const MdnsPage = lazyPage(() => import('./pages/service/MdnsPage'))
const MonitoringPage = lazyPage(() => import('./pages/service/MonitoringPage'))
const NdpProxyPage = lazyPage(() => import('./pages/service/NdpProxyPage'))
const NtpPage = lazyPage(() => import('./pages/service/NtpPage'))
const RouterAdvertInterfacePage = lazyPage(() => import('./pages/service/RouterAdvertInterfacePage'))
const RouterAdvertPage = lazyPage(() => import('./pages/service/RouterAdvertPage'))
const ServicesPage = lazyPage(() => import('./pages/service/ServicesPage'))
const SnmpPage = lazyPage(() => import('./pages/service/SnmpPage'))
const SshPage = lazyPage(() => import('./pages/service/SshPage'))
const StunnelPage = lazyPage(() => import('./pages/service/StunnelPage'))
const SuricataPage = lazyPage(() => import('./pages/service/SuricataPage'))
const TftpPage = lazyPage(() => import('./pages/service/TftpPage'))
const UrlFilterPage = lazyPage(() => import('./pages/service/UrlFilterPage'))
const WebproxyPage = lazyPage(() => import('./pages/service/WebproxyPage'))
const BackupPage = lazyPage(() => import('./pages/system/BackupPage'))
const CommitArchivePage = lazyPage(() => import('./pages/system/CommitArchivePage'))
const ConntrackPage = lazyPage(() => import('./pages/system/ConntrackPage'))
const GeneralPage = lazyPage(() => import('./pages/system/GeneralPage'))
const HardwarePage = lazyPage(() => import('./pages/system/HardwarePage'))
const HistoryPage = lazyPage(() => import('./pages/system/HistoryPage'))
const SystemImagesPage = lazyPage(() => import('./pages/system/ImagesPage'))
const SystemIpOptionsPage = lazyPage(() => import('./pages/system/IpOptionsPage'))
const LoginOptionsPage = lazyPage(() => import('./pages/system/LoginOptionsPage'))
const ProtocolsMorePage = lazyPage(() => import('./pages/routing/MorePage'))
const BfdPage = lazyPage(() => import('./pages/routing/BfdPage'))
const RipPage = lazyPage(() => import('./pages/routing/RipPage'))
const RipngPage = lazyPage(() => import('./pages/routing/RipngPage'))
const IsisPage = lazyPage(() => import('./pages/routing/IsisPage'))
const OpenfabricPage = lazyPage(() => import('./pages/routing/OpenfabricPage'))
const BabelPage = lazyPage(() => import('./pages/routing/BabelPage'))
const PimPage = lazyPage(() => import('./pages/routing/PimPage'))
const Pim6Page = lazyPage(() => import('./pages/routing/Pim6Page'))
const MplsPage = lazyPage(() => import('./pages/routing/MplsPage'))
const SegmentRoutingPage = lazyPage(() => import('./pages/routing/SegmentRoutingPage'))
const TrafficEngineeringPage = lazyPage(() => import('./pages/routing/TrafficEngineeringPage'))
const RpkiPage = lazyPage(() => import('./pages/routing/RpkiPage'))
const IgmpProxyPage = lazyPage(() => import('./pages/routing/IgmpProxyPage'))
const SystemMorePage = lazyPage(() => import('./pages/system/MorePage'))
const SystemOptionsPage = lazyPage(() => import('./pages/system/OptionsPage'))
const PowerPage = lazyPage(() => import('./pages/system/PowerPage'))
const RemoteLoginPage = lazyPage(() => import('./pages/system/RemoteLoginPage'))
const SyslogPage = lazyPage(() => import('./pages/system/SyslogPage'))
const TasksPage = lazyPage(() => import('./pages/system/TasksPage'))
const TrafficExportPage = lazyPage(() => import('./pages/system/TrafficExportPage'))
const UpgradesPage = lazyPage(() => import('./pages/system/UpgradesPage'))
const UsersPage = lazyPage(() => import('./pages/system/UsersPage'))
const VppAclsPage = lazyPage(() => import('./pages/vpp/VppAclsPage'))
const VppCgnatPage = lazyPage(() => import('./pages/vpp/VppCgnatPage'))
const VppInterfacePage = lazyPage(() => import('./pages/vpp/VppInterfacePage'))
const VppInterfacesPage = lazyPage(() => import('./pages/vpp/VppInterfacesPage'))
const VppNat44Page = lazyPage(() => import('./pages/vpp/VppNat44Page'))
const VppOverviewPage = lazyPage(() => import('./pages/vpp/VppOverviewPage'))
const VppTrafficExportPage = lazyPage(() => import('./pages/vpp/VppTrafficExportPage'))
const IpsecCryptoPage = lazyPage(() => import('./pages/vpn/IpsecCryptoPage'))
const DmvpnPage = lazyPage(() => import('./pages/vpn/DmvpnPage'))
const IpsecPeerPage = lazyPage(() => import('./pages/vpn/IpsecPeerPage'))
const IpsecRemoteAccessPage = lazyPage(() => import('./pages/vpn/IpsecRemoteAccessPage'))
const IpsecSettingsPage = lazyPage(() => import('./pages/vpn/IpsecSettingsPage'))
const IpsecSiteToSitePage = lazyPage(() => import('./pages/vpn/IpsecSiteToSitePage'))
const L2tpPage = lazyPage(() => import('./pages/vpn/L2tpPage'))
const OpenconnectPage = lazyPage(() => import('./pages/vpn/OpenconnectPage'))
const PptpPage = lazyPage(() => import('./pages/vpn/PptpPage'))
const SstpPage = lazyPage(() => import('./pages/vpn/SstpPage'))
const OpenvpnStatusPage = lazyPage(() => import('./pages/vpn/OpenvpnStatusPage'))
const WireguardStatusPage = lazyPage(() => import('./pages/vpn/WireguardStatusPage'))

/** An area's bare URL. Rendering the page next to the redirect holds the
 * redirect back until that page is loaded - on its own it would replace
 * the previous page with an empty area in the meantime. */
function AreaIndex({ to, page: Page }: { to: string; page: ComponentType }) {
  const { search } = useLocation()
  return (
    <>
      <Navigate to={to + search} replace />
      <Page />
    </>
  )
}

/** For an area that used to be at `from`, such as Protocols at /routes. */
function OldAreaRedirect({ from, to }: { from: string; to: string }) {
  const { pathname, search, hash } = useLocation()
  return <Navigate to={to + pathname.slice(from.length) + search + hash} replace />
}

export default function App() {
  // Applies to every route, including the unauthenticated login page -
  // see the hook's doc comment for why this lives here rather than in
  // Layout (which only wraps authenticated routes).
  useApplyTheme()

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route path="/" element={<AreaLayout title="Dashboard" />}>
            <Route index element={<DashboardPage />} />
          </Route>

          <Route path="/firewall" element={<FirewallLayout />}>
            <Route index element={<AreaIndex to="zones" page={ZonesPage} />} />
            <Route path="zones" element={<ZonesPage />} />
            <Route path="rulesets" element={<RulesetsPage />} />
            <Route path="rulesets/:family/:kind/:id" element={<RulesetDetailPage />} />
            <Route path="groups" element={<GroupsPage />} />
            <Route path="global-options" element={<GlobalOptionsPage />} />
            <Route path="flowtables" element={<FlowtablesPage />} />
          </Route>

          <Route path="/interfaces" element={<InterfacesLayout />}>
            <Route index element={<AreaIndex to="live" page={LiveStatePage} />} />
            <Route path="live" element={<LiveStatePage />} />
            <Route path="neighbors" element={<NeighborsPage />} />
            <Route path="ethernet" element={<EthernetPage />} />
            <Route path="bonding" element={<BondingPage />} />
            <Route path="bridge" element={<BridgePage />} />
            <Route path="wireguard" element={<WireguardPage />} />
            <Route path="openvpn" element={<OpenvpnPage />} />
            <Route path="pppoe" element={<PppoePage />} />
            <Route path="vrfs" element={<VrfPage />} />
            <Route path="more" element={<MoreLayout to="/interfaces/more" pages={MORE_PAGES.interfaces} />}>
              <Route index element={<InterfacesMorePage />} />
              <Route path="tunnels" element={<TunnelsPage />} />
              <Route path="vti" element={<VtiPage />} />
              <Route path="dummy" element={<DummyPage />} />
              <Route path="loopback" element={<LoopbackPage />} />
              <Route path="vxlan" element={<VxlanPage />} />
              <Route path="geneve" element={<GenevePage />} />
              <Route path="l2tpv3" element={<L2tpv3Page />} />
              <Route path="macsec" element={<MacsecPage />} />
              <Route path="pseudo-ethernet" element={<PseudoEthernetPage />} />
              <Route path="virtual-ethernet" element={<VirtualEthernetPage />} />
              <Route path="input" element={<InputPage />} />
              <Route path="wireless" element={<WirelessPage />} />
              <Route path="wwan" element={<WwanPage />} />
              <Route path="sstpc" element={<SstpcPage />} />
            </Route>
          </Route>

          <Route path="/routes/*" element={<OldAreaRedirect from="/routes" to="/protocols" />} />
          <Route path="/protocols" element={<RoutingLayout />}>
            <Route index element={<AreaIndex to="live" page={LiveRoutesPage} />} />
            <Route path="live" element={<LiveRoutesPage />} />
            <Route path="static" element={<StaticRoutesPage />} />
            <Route path="static/:table" element={<StaticRoutesPage />} />
            <Route path="failover" element={<FailoverPage />} />
            <Route path="ospf" element={<OSPFPage />} />
            <Route path="ospfv3" element={<OSPFv3Page />} />
            <Route path="more" element={<MoreLayout to="/protocols/more" pages={MORE_PAGES.protocols} />}>
              <Route index element={<ProtocolsMorePage />} />
              <Route path="bfd" element={<BfdPage />} />
              <Route path="rip" element={<RipPage />} />
              <Route path="ripng" element={<RipngPage />} />
              <Route path="isis" element={<IsisPage />} />
              <Route path="openfabric" element={<OpenfabricPage />} />
              <Route path="babel" element={<BabelPage />} />
              <Route path="igmp-proxy" element={<IgmpProxyPage />} />
              <Route path="pim" element={<PimPage />} />
              <Route path="pim6" element={<Pim6Page />} />
              <Route path="rpki" element={<RpkiPage />} />
              <Route path="mpls" element={<MplsPage />} />
              <Route path="segment-routing" element={<SegmentRoutingPage />} />
              <Route path="traffic-engineering" element={<TrafficEngineeringPage />} />
            </Route>
          </Route>
          <Route path="/protocols/bgp" element={<BgpLayout />}>
            <Route index element={<AreaIndex to="neighbors" page={BgpPages} />} />
            <Route element={<BgpPages />}>
              <Route path="neighbors" element={<BgpNeighborsPage />} />
              <Route path="peer-groups" element={<BgpPeerGroupsPage />} />
              <Route path="networks" element={<BgpNetworksPage />} />
              <Route path="settings" element={<BgpSettingsPage />} />
            </Route>
          </Route>

          <Route path="/nat" element={<NATLayout />}>
            <Route index element={<AreaIndex to="source" page={SourceRulesPage} />} />
            <Route path="source" element={<SourceRulesPage />} />
            <Route path="destination" element={<DestinationRulesPage />} />
            <Route path="static" element={<StaticRulesPage />} />
            <Route path="nat66" element={<Nat66Page />} />
            <Route path="nat64" element={<Nat64Page />} />
            <Route path="cgnat" element={<CgnatPage />} />
            <Route path="translations" element={<TranslationsPage />} />
          </Route>

          <Route path="/load-balancing" element={<LoadBalancingLayout />}>
            <Route index element={<AreaIndex to="wan" page={WanPage} />} />
            <Route path="wan" element={<WanPage />} />
            <Route path="haproxy" element={<HaproxyPage />} />
            <Route path="haproxy/services/:name" element={<HaproxyServicePage />} />
            <Route path="haproxy/backends/:name" element={<HaproxyBackendPage />} />
          </Route>

          <Route path="/high-availability" element={<HighAvailabilityLayout />}>
            <Route index element={<AreaIndex to="vrrp" page={VrrpPage} />} />
            <Route path="vrrp" element={<VrrpPage />} />
            <Route path="virtual-servers" element={<VirtualServersPage />} />
            <Route path="conntrack-sync" element={<ConntrackSyncPage />} />
          </Route>

          <Route path="/qos" element={<QosLayout />}>
            <Route index element={<AreaIndex to="policies" page={PoliciesPage} />} />
            <Route path="policies" element={<PoliciesPage />} />
            <Route path="policies/:type/:name" element={<PolicyPage />} />
            <Route path="interfaces" element={<InterfacesPage />} />
            <Route path="match-groups" element={<MatchGroupsPage />} />
          </Route>

          <Route path="/policy" element={<PolicyLayout />}>
            <Route index element={<AreaIndex to="prefix-lists" page={PrefixListsPage} />} />
            <Route path="prefix-lists" element={<PrefixListsPage />} />
            <Route path="lists" element={<ListsPage />} />
            <Route path="route-maps" element={<RouteMapsPage />} />
            <Route path="local-route" element={<LocalRoutePage />} />
            <Route path="routes" element={<PolicyRoutesPage />} />
            <Route path="routes/:family/:name" element={<PolicyRoutePage />} />
          </Route>

          <Route path="/pki" element={<PKILayout />}>
            <Route index element={<AreaIndex to="cas" page={CAsPage} />} />
            <Route path="cas" element={<CAsPage />} />
            <Route path="certificates" element={<CertificatesPage />} />
            <Route path="key-material" element={<KeyMaterialPage />} />
            <Route path="defaults" element={<DefaultsPage />} />
          </Route>

          <Route path="/dhcp/*" element={<OldAreaRedirect from="/dhcp" to="/service/dhcp-server" />} />
          <Route path="/service" element={<ServiceLayout />}>
            <Route index element={<ServicesPage />} />
            <Route path="ntp" element={<NtpPage />} />
            <Route path="dhcp-server" element={<DhcpServerPages />}>
              <Route index element={<AreaIndex to="networks" page={DhcpNetworksPage} />} />
              <Route path="networks" element={<DhcpNetworksPage />} />
              <Route path="networks/:name" element={<DhcpNetworkPage />} />
              <Route path="classes" element={<DhcpClassesPage />} />
              <Route path="dns-updates" element={<DhcpDnsUpdatesPage />} />
              <Route path="leases" element={<DhcpLeasesPage />} />
            </Route>
            <Route path="dhcp-relay" element={<DhcpRelayPage />} />
            <Route path="ssh" element={<SshPage />} />
            <Route path="https" element={<HttpsPage />} />
            <Route path="dns-dynamic" element={<DnsDynamicPage />} />
            <Route path="dns-forwarding">
              <Route index element={<AreaIndex to="settings" page={DnsForwardingPage} />} />
              <Route path="settings" element={<DnsForwardingPage />} />
              <Route path="records" element={<DnsDomainsPage />} />
              <Route path="records/:name" element={<DnsDomainPage />} />
            </Route>
            <Route path="router-advert" element={<RouterAdvertPage />} />
            <Route path="router-advert/:name" element={<RouterAdvertInterfacePage />} />
            <Route path="dhcpv6-server" element={<DhcpServerPages />}>
              <Route index element={<AreaIndex to="networks" page={Dhcpv6ServerPage} />} />
              <Route path="networks" element={<Dhcpv6ServerPage />} />
              <Route path="networks/:name" element={<Dhcpv6NetworkPage />} />
              <Route path="leases" element={<Dhcpv6LeasesPage />} />
              <Route
                path=":name"
                element={<OldAreaRedirect from="/service/dhcpv6-server" to="/service/dhcpv6-server/networks" />}
              />
            </Route>
            <Route path="snmp" element={<SnmpPage />} />
            <Route path="tftp" element={<TftpPage />} />
            <Route path="broadcast-relay" element={<BroadcastRelayPage />} />
            <Route path="mdns" element={<MdnsPage />} />
            <Route path="lldp" element={<LldpPage />} />
            <Route path="ndp-proxy" element={<NdpProxyPage />} />
            <Route path="event-handler" element={<EventHandlerPage />} />
            <Route path="console-server" element={<ConsoleServerPage />} />
            <Route path="monitoring" element={<MonitoringPage />} />
            <Route path="suricata" element={<SuricataPage />} />
            <Route path="config-sync" element={<ConfigSyncPage />} />
            <Route path="webproxy">
              <Route index element={<AreaIndex to="settings" page={WebproxyPage} />} />
              <Route path="settings" element={<WebproxyPage />} />
              <Route path="url-filter" element={<UrlFilterPage />} />
            </Route>
            <Route path="stunnel" element={<StunnelPage />} />
            <Route path="pppoe-server" element={<PppoeServerPage />} />
            <Route path="ipoe-server" element={<IpoeServerPage />} />
          </Route>
          <Route path="/system" element={<SystemLayout />}>
            <Route index element={<AreaIndex to="general" page={GeneralPage} />} />
            <Route path="general" element={<GeneralPage />} />
            <Route path="hardware" element={<HardwarePage />} />
            <Route path="users" element={<UsersPage />} />
            <Route path="syslog" element={<SyslogPage />} />
            <Route path="history" element={<HistoryPage />} />
            <Route path="backup" element={<BackupPage />} />
            <Route path="power" element={<PowerPage />} />
            <Route path="images" element={<SystemImagesPage />} />
            <Route path="upgrades" element={<UpgradesPage />} />
            <Route path="more" element={<MoreLayout to="/system/more" pages={MORE_PAGES.system} />}>
              <Route index element={<SystemMorePage />} />
              <Route path="tasks" element={<TasksPage />} />
              <Route path="commit-archive" element={<CommitArchivePage />} />
              <Route path="login" element={<LoginOptionsPage />} />
              <Route path="remote-login" element={<RemoteLoginPage />} />
              <Route path="options" element={<SystemOptionsPage />} />
              <Route path="conntrack" element={<ConntrackPage />} />
              <Route path="traffic-export" element={<TrafficExportPage />} />
              <Route path="ip" element={<SystemIpOptionsPage />} />
            </Route>
          </Route>
          <Route path="/system/vpp" element={<VppLayout />}>
            <Route index element={<AreaIndex to="overview" page={VppOverviewPage} />} />
            <Route element={<VppPages />}>
              <Route path="overview" element={<VppOverviewPage />} />
              <Route path="interfaces" element={<VppInterfacesPage />} />
              <Route path="interfaces/:type" element={<VppInterfacePage />} />
              <Route path="nat44" element={<VppNat44Page />} />
              <Route path="cgnat" element={<VppCgnatPage />} />
              <Route path="acls" element={<VppAclsPage />} />
              <Route path="traffic-export" element={<VppTrafficExportPage />} />
            </Route>
          </Route>
          <Route path="/container" element={<ContainerLayout />}>
            <Route index element={<AreaIndex to="containers" page={ContainersPage} />} />
            <Route path="containers" element={<ContainersPage />} />
            <Route path="containers/:name" element={<ContainerPage />} />
            <Route path="networks" element={<ContainerNetworksPage />} />
            <Route path="registries" element={<RegistriesPage />} />
            <Route path="images" element={<ImagesPage />} />
          </Route>
          <Route path="/vpn" element={<VpnLayout />}>
            <Route index element={<AreaIndex to="ipsec-crypto" page={IpsecCryptoPage} />} />
            <Route path="ipsec-crypto" element={<IpsecCryptoPage />} />
            <Route path="ipsec-site-to-site" element={<IpsecSiteToSitePage />} />
            <Route path="ipsec-site-to-site/:name" element={<IpsecPeerPage />} />
            <Route path="ipsec-remote-access" element={<IpsecRemoteAccessPage />} />
            <Route path="ipsec-settings" element={<IpsecSettingsPage />} />
            <Route path="dmvpn" element={<DmvpnPage />} />
            <Route path="l2tp" element={<L2tpPage />} />
            <Route path="pptp" element={<PptpPage />} />
            <Route path="sstp" element={<SstpPage />} />
            <Route path="openconnect" element={<OpenconnectPage />} />
            <Route path="wireguard" element={<WireguardStatusPage />} />
            <Route path="openvpn" element={<OpenvpnStatusPage />} />
          </Route>
          <Route path="/config-tree" element={<ConfigTreeLayout />}>
            <Route index element={<AreaIndex to="tree" page={ConfigTreePage} />} />
            <Route path="tree" element={<ConfigTreePage />} />
            <Route path="set-commands" element={<SetCommandsPage />} />
            <Route path="import" element={<ConfigImportPage />} />
          </Route>
          <Route path="/diagnostics" element={<DiagnosticsLayout />}>
            <Route index element={<AreaIndex to="ping" page={PingPage} />} />
            <Route path="ping" element={<PingPage />} />
            <Route path="traceroute" element={<TraceroutePage />} />
            <Route path="connections" element={<ConnectionsPage />} />
            <Route path="processes" element={<ProcessesPage />} />
          </Route>
          <Route path="/logs" element={<AreaLayout title="Logs" />}>
            <Route index element={<LogsPage />} />
          </Route>
          <Route path="/files" element={<FilesLayout />}>
            <Route index element={<FilesPage />} />
            <Route path=":top/*" element={<FilesPage />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  )
}
