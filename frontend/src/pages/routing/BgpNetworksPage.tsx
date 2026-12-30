import BgpAggregatesSection from '../../components/bgp/BgpAggregatesSection'
import BgpEvpnForm from '../../components/bgp/BgpEvpnForm'
import BgpLeakingForm from '../../components/bgp/BgpLeakingForm'
import BgpNetworksSection from '../../components/bgp/BgpNetworksSection'
import RedistributionSection from '../../components/routing/RedistributionSection'
import Section from '../../components/Section'
import { useBgp, useBgpRoot } from '../../hooks/useBgp'
import { bgpEvpnPath, parseBgpEvpn } from '../../lib/bgpEvpnForm'
import { BGP_FAMILIES, bgpPath, inVrf } from '../../lib/bgpForm'
import {
  BGP_REDISTRIBUTE_SOURCES,
  bgpAggregatePath,
  bgpNetworkPath,
  bgpRedistributePath,
  parseBgpAggregates,
  parseBgpLeakings,
  parseBgpNetworks,
} from '../../lib/bgpNetworkForm'

export default function BgpNetworksPage() {
  const root = useBgpRoot()
  const { rows, node } = useBgp(root)

  return (
    <>
      <BgpNetworksSection
        root={root}
        networks={rows(parseBgpNetworks, (network) => bgpNetworkPath(root, network))}
      />
      {BGP_FAMILIES.map((family) => (
        <RedistributionSection
          key={family.key}
          title={`Redistribution, ${family.label}`}
          protocol={`BGP${inVrf(root)} ${family.label}`}
          root={root}
          path={bgpRedistributePath(root, family)}
          rows={rows}
          sources={BGP_REDISTRIBUTE_SOURCES[family.key]}
          sourceHints={{ static: 'Also the default route, unless a route map leaves it out.' }}
          maxMetric={4294967295}
          routeMaps
          tables="Older versions of VyOS can't do this."
        />
      ))}
      <BgpAggregatesSection
        root={root}
        aggregates={rows(parseBgpAggregates, (aggregate) => bgpAggregatePath(root, aggregate))}
      />
      <Section
        title="Other VRFs and VPNs"
        help="Only needed if VRFs exchange routes, or if this router is part of a VPN of a provider."
      >
        <BgpLeakingForm root={root} leakings={node(parseBgpLeakings, bgpPath(root))} />
      </Section>
      <Section
        title="EVPN"
        help="Connects networks in several places as if they were on one switch, over VXLAN. For data centres. It also needs neighbors with EVPN routes."
      >
        <BgpEvpnForm root={root} evpn={node(parseBgpEvpn, bgpEvpnPath(root))} />
      </Section>
    </>
  )
}
