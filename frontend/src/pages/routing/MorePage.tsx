import MoreList, { type PageUse } from '../../components/MoreList'
import { babelPath, parseBabel, parseBabelInterfaces } from '../../lib/babelForm'
import { bfdPath, parseBfdPeers, parseBfdProfiles } from '../../lib/bfdForm'
import { child } from '../../lib/configTree'
import { countOf } from '../../lib/countOf'
import { igmpProxyPath, parseIgmpProxy } from '../../lib/igmpProxyForm'
import { isisPath, parseIsisInterfaces } from '../../lib/isisForm'
import { parseIsis } from '../../lib/isisSettingsForm'
import { openfabricPath, parseOpenfabric, parseOpenfabricDomains } from '../../lib/openfabricForm'
import { parsePim, parsePimInterfaces, pimPath, type PimVersion } from '../../lib/pimForm'
import { mplsPath, parseLdp, parseMpls } from '../../lib/mplsForm'
import { parseRip, parseRipInterfaces, ripPath, type RipVersion } from '../../lib/ripForm'
import { parseRpki, parseRpkiCaches, rpkiPath } from '../../lib/rpkiForm'
import {
  isSegmentRoutingUsed,
  parseLocators,
  parseSegmentLists,
  segmentRoutingPath,
} from '../../lib/segmentRoutingForm'
import { parseAdminGroups, parseTeInterfaces, trafficEngineeringPath } from '../../lib/trafficEngineeringForm'

const ripUse = (version: RipVersion, about: string): PageUse => ({
  about,
  paths: [ripPath(version)],
  isUsed: (protocols) => parseRip(protocols, version).enabled,
  entries: (protocols) => countOf(parseRipInterfaces(protocols, version).length, 'interface'),
})

const pimUse = (version: PimVersion, about: string): PageUse => ({
  about,
  paths: [pimPath(version)],
  isUsed: (protocols) => parsePim(protocols, version).enabled,
  entries: (protocols) => countOf(parsePimInterfaces(protocols, version).length, 'interface'),
})

const USES: Record<string, PageUse> = {
  '/protocols/more/bfd': {
    about: 'Notices within a second that a neighbor is gone, for static routes, BGP, OSPF, IS-IS and PIM',
    paths: [bfdPath()],
    isUsed: (protocols) => parseBfdPeers(protocols).length + parseBfdProfiles(protocols).length > 0,
    entries: (protocols) =>
      [countOf(parseBfdProfiles(protocols).length, 'profile'), countOf(parseBfdPeers(protocols).length, 'peer')]
        .filter(Boolean)
        .join(', '),
  },
  '/protocols/more/rip': ripUse('rip', 'IPv4 routes from old or simple routers. A home network rarely needs it'),
  '/protocols/more/ripng': ripUse('ripng', 'IPv6 routes from old or simple routers. A home network rarely needs it'),
  '/protocols/more/isis': {
    about: "Routes through the network of a provider or a large company. A home network doesn't need it",
    paths: [isisPath(['protocols'])],
    isUsed: (protocols) => parseIsis(protocols).enabled,
    entries: (protocols) => countOf(parseIsisInterfaces(child(protocols, 'isis')).length, 'interface'),
  },
  '/protocols/more/openfabric': {
    about: "Routes between the switches of a data centre (leaf and spine). A home network doesn't need it",
    paths: [openfabricPath()],
    isUsed: (protocols) => parseOpenfabric(protocols).enabled,
    entries: (protocols) => countOf(parseOpenfabricDomains(protocols).length, 'domain'),
  },
  '/protocols/more/babel': {
    about: 'Routes through a mesh of routers, also over Wi-Fi. A home network rarely needs it',
    paths: [babelPath()],
    isUsed: (protocols) => parseBabel(protocols).enabled,
    entries: (protocols) => countOf(parseBabelInterfaces(protocols).length, 'interface'),
  },
  '/protocols/more/rpki': {
    about: "Tells BGP whether a provider may announce a network. A home network doesn't need it",
    paths: [rpkiPath(['protocols'])],
    isUsed: (protocols) => parseRpki(protocols).enabled,
    entries: (protocols) => countOf(parseRpkiCaches(protocols).length, 'cache'),
  },
  '/protocols/more/mpls': {
    about: "Forwards packets by labels, in networks of providers. A home network doesn't need it",
    paths: [mplsPath()],
    isUsed: (protocols) => parseMpls(protocols).interfaces.length > 0 || parseLdp(protocols).enabled,
    entries: (protocols) =>
      [countOf(parseMpls(protocols).interfaces.length, 'interface'), parseLdp(protocols).enabled && 'LDP']
        .filter(Boolean)
        .join(', '),
  },
  '/protocols/more/segment-routing': {
    about: "The first router sets the way of a packet, for providers and data centers. A home network doesn't need it",
    paths: [segmentRoutingPath()],
    isUsed: isSegmentRoutingUsed,
    entries: (protocols) =>
      [
        countOf(parseLocators(protocols).length, 'locator'),
        countOf(parseSegmentLists(protocols).length, 'segment list'),
      ]
        .filter(Boolean)
        .join(', '),
  },
  '/protocols/more/traffic-engineering': {
    about: "Tells programs that choose paths about bandwidth and cost of the links. A home network doesn't need it",
    paths: [trafficEngineeringPath()],
    isUsed: (protocols) => parseTeInterfaces(protocols).length + parseAdminGroups(protocols).length > 0,
    entries: (protocols) =>
      [
        countOf(parseTeInterfaces(protocols).length, 'interface'),
        countOf(parseAdminGroups(protocols).length, 'admin group'),
      ]
        .filter(Boolean)
        .join(', '),
  },
  '/protocols/more/igmp-proxy': {
    about: 'TV channels of your provider (IPTV) in your networks',
    paths: [igmpProxyPath()],
    isUsed: (protocols) => parseIgmpProxy(protocols).enabled && !parseIgmpProxy(protocols).disabled,
    entries: (protocols) => countOf(parseIgmpProxy(protocols).interfaces.length, 'interface'),
  },
  '/protocols/more/pim': pimUse('pim', 'IPv4 multicast between your own networks with several routers. Not for the IPTV of a provider'),
  '/protocols/more/pim6': pimUse('pim6', 'IPv6 multicast between your own networks with several routers'),
}

/** The rare routing protocols, and which of them are used. */
export default function MorePage() {
  return <MoreList area="protocols" uses={USES} kind="Protocol" error="Failed to load the configuration of the protocols." />
}
