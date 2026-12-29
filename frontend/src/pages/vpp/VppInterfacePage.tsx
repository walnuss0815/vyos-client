import { Text, Title } from '@mantine/core'
import type { ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import BackLink from '../../components/BackLink'
import type { Column } from '../../components/DataTable'
import VirtualInterfaces from '../../components/interfaces/VirtualInterfaces'
import {
  VppBondFields,
  VppBridgeFields,
  VppCrossConnectFields,
  VppGreFields,
  VppTunnelFields,
  VppVlans,
  VppVxlanFields,
} from '../../components/vpp/VppInterfaceFields'
import { TUNNEL_ADDRESS_HINT } from '../../lib/interfaceConfigForm'
import {
  GRE_KINDS,
  vppBondFormat,
  vppBridgeFormat,
  vppCrossConnectFormat,
  vppGreFormat,
  vppIpipFormat,
  vppLoopbackFormat,
  vppVxlanFormat,
  type VppTunnel,
  type VppVlan,
} from '../../lib/vppInterfaceForm'
import { VPP_INTERFACE_PAGES } from '../areaTabs'
import NotFoundPage from '../NotFoundPage'

const tunnelColumn: Column<VppTunnel> = {
  label: 'From and to',
  render: ({ source, remote }) => `${source} → ${remote}`,
  mono: true,
}

const vlanColumn: Column<{ vlans: VppVlan[] }> = {
  label: 'VLANs',
  render: ({ vlans }) =>
    vlans.map(({ id, addresses }) => (
      <span key={id} className="block">
        {[id, ...addresses].join(' ')}
      </span>
    )),
  mono: true,
}

const ADDRESS_HINT = 'Addresses with a prefix length.'
const LINK_MTU = () => 'The size of the largest packet in bytes.'
const TUNNEL_MTU = () => 'The size of the largest packet in bytes. The one of the card has to be larger, by the header of the tunnel.'

/** The options that no interface of VPP has. */
const NEVER = ['dhcp', 'vrf'] as const
/** For types that only connect others. */
const NO_INTERFACE = [...NEVER, 'addresses', 'mtu', 'mac'] as const

const PAGES: Record<string, { intro: string; list: ReactNode }> = {
  bonding: {
    intro: 'Several cards of VPP as one link, for more speed or in case one fails.',
    list: (
      <VirtualInterfaces
        type={{
          node: 'vpp bonding',
          kind: 'bond',
          prefix: 'vppbond',
          format: vppBondFormat,
          Fields: VppBondFields,
          Options: VppVlans,
          without: [...NEVER],
          addressHint: ADDRESS_HINT,
          mtuHint: LINK_MTU,
          noTraffic: true,
        }}
        columns={[
          { label: 'Members', render: ({ members }) => members.join(', '), mono: true },
          { label: 'Mode', render: ({ mode }) => mode || '802.3ad' },
          vlanColumn,
        ]}
      />
    ),
  },
  bridge: {
    intro:
      'Connects cards, bonds and tunnels of VPP like a switch. For an address of the router in it, add a loopback interface of VPP as a member.',
    list: (
      <VirtualInterfaces
        type={{
          node: 'vpp bridge',
          kind: 'bridge',
          // VyOS keeps vppbr0 for itself.
          prefix: 'vppbr',
          firstNumber: 1,
          format: vppBridgeFormat,
          Fields: VppBridgeFields,
          without: [...NO_INTERFACE, 'disabled'],
          noTraffic: true,
        }}
        columns={[
          {
            label: 'Members',
            render: ({ members }) => members.map(({ name, bvi }) => (bvi ? `${name} (router)` : name)).join(', '),
            mono: true,
          },
        ]}
      />
    ),
  },
  gre: {
    intro: 'A tunnel to another router, for IP packets or whole Ethernet networks. Nothing in it is encrypted.',
    list: (
      <VirtualInterfaces
        type={{
          node: 'vpp gre',
          kind: 'GRE tunnel',
          prefix: 'vppgre',
          format: vppGreFormat,
          Fields: VppGreFields,
          without: [...NEVER, 'mac'],
          addressHint: TUNNEL_ADDRESS_HINT,
          mtuHint: TUNNEL_MTU,
          defaultMtu: '1476',
          noTraffic: true,
        }}
        columns={[
          { label: 'Carries', render: ({ kind }) => GRE_KINDS[(kind || 'l3') as keyof typeof GRE_KINDS] ?? kind },
          tunnelColumn,
        ]}
        stateColor={(_, up) => (up ? 'gray' : 'red')}
      />
    ),
  },
  ipip: {
    intro: 'The simplest tunnel to another router, for IP packets. Nothing in it is encrypted.',
    list: (
      <VirtualInterfaces
        type={{
          node: 'vpp ipip',
          kind: 'IPIP tunnel',
          prefix: 'vppipip',
          format: vppIpipFormat,
          Fields: VppTunnelFields,
          without: [...NEVER, 'mac'],
          addressHint: TUNNEL_ADDRESS_HINT,
          mtuHint: TUNNEL_MTU,
          defaultMtu: '1476',
          noTraffic: true,
        }}
        columns={[tunnelColumn]}
        stateColor={(_, up) => (up ? 'gray' : 'red')}
      />
    ),
  },
  vxlan: {
    intro:
      'Carries an Ethernet network over IP to another router, usually as a member of a bridge of VPP. Nothing in it is encrypted.',
    list: (
      <VirtualInterfaces
        type={{
          node: 'vpp vxlan',
          kind: 'VXLAN interface',
          prefix: 'vppvxlan',
          format: vppVxlanFormat,
          Fields: VppVxlanFields,
          without: [...NEVER, 'mac'],
          addressHint: ADDRESS_HINT,
          mtuHint: TUNNEL_MTU,
          defaultMtu: '1450',
          noTraffic: true,
        }}
        columns={[{ label: 'VNI', render: ({ vni }) => vni, mono: true }, tunnelColumn]}
        stateColor={(_, up) => (up ? 'gray' : 'red')}
      />
    ),
  },
  loopback: {
    intro:
      'An interface without a card that is always up. Mostly used for the address of the router in a bridge of VPP.',
    list: (
      <VirtualInterfaces
        type={{
          node: 'vpp loopback',
          kind: 'loopback interface',
          prefix: 'vpplo',
          format: vppLoopbackFormat,
          Options: VppVlans,
          without: [...NEVER],
          addressHint: ADDRESS_HINT,
          mtuHint: LINK_MTU,
          defaultMtu: '9000',
          noTraffic: true,
        }}
        columns={[vlanColumn]}
      />
    ),
  },
  xconnect: {
    intro: 'Connects two interfaces of VPP directly, faster than a bridge. The router itself is not part of it.',
    list: (
      <VirtualInterfaces
        type={{
          node: 'vpp xconnect',
          kind: 'cross-connect',
          prefix: 'vppxcon',
          format: vppCrossConnectFormat,
          Fields: VppCrossConnectFields,
          without: [...NO_INTERFACE],
          noTraffic: true,
        }}
        columns={[{ label: 'Connects', render: ({ members }) => members.join(' ↔ '), mono: true }]}
      />
    ),
  },
}

/** One type of interfaces inside VPP. */
export default function VppInterfacePage() {
  const { type = '' } = useParams()
  const page = Object.hasOwn(PAGES, type) ? PAGES[type] : undefined
  if (!page) return <NotFoundPage />

  return (
    <>
      <BackLink to="/system/vpp/interfaces" label="Interfaces of VPP" />
      <Title order={2} size="h4" mt={4} mb="xs">
        {VPP_INTERFACE_PAGES.find(({ to }) => to.endsWith(`/${type}`))?.title}
      </Title>
      <Text size="sm" mb="md">
        {page.intro}
      </Text>
      {/* Keyed, so that an open form doesn't stay when the type changes. */}
      <div key={type}>{page.list}</div>
    </>
  )
}
