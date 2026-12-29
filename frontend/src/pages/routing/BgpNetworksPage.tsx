import BgpAggregatesSection from '../../components/bgp/BgpAggregatesSection'
import BgpLeakingForm from '../../components/bgp/BgpLeakingForm'
import BgpNetworksSection from '../../components/bgp/BgpNetworksSection'
import RedistributionSection from '../../components/routing/RedistributionSection'
import Section from '../../components/Section'
import { useBgp, useBgpRoot } from '../../hooks/useBgp'
import { BGP_FAMILIES, bgpPath } from '../../lib/bgpForm'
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
        networks={rows(parseBgpNetworks, (network) => bgpNetworkPath(root, network.prefix))}
      />
      {BGP_FAMILIES.map((family) => (
        <RedistributionSection
          key={family.key}
          title={`Redistribution, ${family.label}`}
          protocol={`BGP ${family.label}`}
          root={root}
          path={bgpRedistributePath(root, family)}
          rows={rows}
          sources={BGP_REDISTRIBUTE_SOURCES[family.key]}
          sourceHints={{ static: 'Also the default route, unless a route map leaves it out.' }}
          maxMetric={4294967295}
          routeMaps
          tables={`VyOS ${family.isIpv6 ? '2026.11 and older' : '2025.11'} can't do this yet.`}
        />
      ))}
      <BgpAggregatesSection
        root={root}
        aggregates={rows(parseBgpAggregates, (aggregate) => bgpAggregatePath(root, aggregate.prefix))}
      />
      <Section
        title="Other VRFs and VPNs"
        help="Only needed if VRFs exchange routes, or if this router is part of a VPN of a provider."
      >
        <BgpLeakingForm root={root} leakings={node(parseBgpLeakings, bgpPath(root))} />
      </Section>
    </>
  )
}
