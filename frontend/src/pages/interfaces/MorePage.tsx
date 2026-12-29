import MoreList, { type PageUse } from '../../components/MoreList'
import { child, childEntries } from '../../lib/configTree'
import { countOf } from '../../lib/countOf'

/** The page of a type of interfaces, by its node in the configuration. */
const typeOf = (node: string, about: string, noun = 'interface'): PageUse => ({
  about,
  paths: [['interfaces', node]],
  isUsed: (interfaces) => childEntries(interfaces, node).length > 0,
  entries: (interfaces) => countOf(childEntries(interfaces, node).length, noun),
})

const USES: Record<string, PageUse> = {
  '/interfaces/more/tunnels': typeOf('tunnel', 'GRE, IPIP, SIT and others: connect two networks, or bring IPv6 over IPv4', 'tunnel'),
  '/interfaces/more/vti': typeOf('vti', 'Gives an IPsec tunnel an interface, so that routes decide what goes through it'),
  '/interfaces/more/dummy': typeOf('dummy', 'An address of the router that works whichever connection fails'),
  '/interfaces/more/loopback': {
    about: 'The router talks to itself through it',
    paths: [['interfaces', 'loopback']],
    // Every router has it, and usually an empty node for it.
    isUsed: (interfaces) => childEntries(child(interfaces, 'loopback'), 'lo').length > 0,
  },
  '/interfaces/more/vxlan': typeOf('vxlan', 'Joins networks between sites or hypervisors, as if on one switch'),
  '/interfaces/more/geneve': typeOf('geneve', 'Like VXLAN, for hypervisors and clouds that ask for it'),
  '/interfaces/more/l2tpv3': typeOf('l2tpv3', 'Connects two networks as if with a long cable'),
  '/interfaces/more/macsec': typeOf('macsec', 'Encrypts one cable or LAN'),
  '/interfaces/more/pseudo-ethernet': typeOf('pseudo-ethernet', 'A second MAC address on a network card, also called MACVLAN'),
  '/interfaces/more/virtual-ethernet': typeOf('virtual-ethernet', 'A cable between two VRFs or network namespaces'),
  '/interfaces/more/input': typeOf('input', 'Lets QoS shape incoming traffic, also called IFB'),
  '/interfaces/more/wireless': typeOf('wireless', 'An access point for your devices, or the router as a client of another Wi-Fi', 'network'),
  '/interfaces/more/wwan': typeOf('wwan', 'Internet over a mobile modem in the router', 'connection'),
  '/interfaces/more/sstpc': typeOf('sstpc', 'Connects this router to an SSTP server, such as one of Windows', 'connection'),
}

/** The rare types of interfaces, and which of them are used. */
export default function MorePage() {
  return <MoreList area="interfaces" uses={USES} kind="Type" error="Failed to load interface configuration." />
}
