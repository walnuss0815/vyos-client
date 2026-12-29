import MoreList, { type PageUse } from '../../components/MoreList'
import { bfdPath, parseBfdPeers, parseBfdProfiles } from '../../lib/bfdForm'
import { countOf } from '../../lib/countOf'
import { igmpProxyPath, parseIgmpProxy } from '../../lib/igmpProxyForm'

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
