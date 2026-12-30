import MoreList, { type PageUse } from '../../components/MoreList'
import { babelPath, parseBabel, parseBabelInterfaces } from '../../lib/babelForm'
import { bfdPath, parseBfdPeers, parseBfdProfiles } from '../../lib/bfdForm'
import { countOf } from '../../lib/countOf'
import { igmpProxyPath, parseIgmpProxy } from '../../lib/igmpProxyForm'
import { parseRip, parseRipInterfaces, ripPath, type RipVersion } from '../../lib/ripForm'
import { parseRpki, parseRpkiCaches, rpkiPath } from '../../lib/rpkiForm'

const ripUse = (version: RipVersion, about: string): PageUse => ({
  about,
  paths: [ripPath(version)],
  isUsed: (protocols) => parseRip(protocols, version).enabled,
  entries: (protocols) => countOf(parseRipInterfaces(protocols, version).length, 'interface'),
})

const USES: Record<string, PageUse> = {
  '/protocols/more/bfd': {
    about: 'Notices within a second that a neighbor is gone, for static routes, BGP and OSPF',
    paths: [bfdPath()],
    isUsed: (protocols) => parseBfdPeers(protocols).length + parseBfdProfiles(protocols).length > 0,
    entries: (protocols) =>
      [countOf(parseBfdProfiles(protocols).length, 'profile'), countOf(parseBfdPeers(protocols).length, 'peer')]
        .filter(Boolean)
        .join(', '),
  },
  '/protocols/more/rip': ripUse('rip', 'IPv4 routes from old or simple routers. A home network rarely needs it'),
  '/protocols/more/ripng': ripUse('ripng', 'IPv6 routes from old or simple routers. A home network rarely needs it'),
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
  '/protocols/more/igmp-proxy': {
    about: 'TV channels of your provider (IPTV) in your networks',
    paths: [igmpProxyPath()],
    isUsed: (protocols) => parseIgmpProxy(protocols).enabled && !parseIgmpProxy(protocols).disabled,
    entries: (protocols) => countOf(parseIgmpProxy(protocols).interfaces.length, 'interface'),
  },
}

/** The rare routing protocols, and which of them are used. */
export default function MorePage() {
  return <MoreList area="protocols" uses={USES} kind="Protocol" error="Failed to load the configuration of the protocols." />
}
