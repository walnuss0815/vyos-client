import { AreaHelp } from '../../components/AreaLayout'
import { TunnelFields, TunnelOptions } from '../../components/interfaces/TunnelFields'
import { TUNNEL_STATE_HELP, UnencryptedWarning } from '../../components/interfaces/TunnelNotes'
import VirtualInterfaces, { type VirtualInterfaceType } from '../../components/interfaces/VirtualInterfaces'
import { TUNNEL_ADDRESS_HINT } from '../../lib/interfaceConfigForm'
import { largestMtu, tunnelFormat, type TunnelValues } from '../../lib/tunnelForm'

const TUNNEL: VirtualInterfaceType<TunnelValues> = {
  node: 'tunnel',
  kind: 'tunnel',
  prefix: 'tun',
  format: tunnelFormat,
  Fields: TunnelFields,
  Options: TunnelOptions,
  without: ['dhcp', 'mac'],
  addressHint: TUNNEL_ADDRESS_HINT,
  defaultMtu: '1476',
  mtuHint(values) {
    const largest = largestMtu(values)
    return `The size of the largest packet in bytes.${
      largest ? ` Up to ${largest} fits through a usual line with 1500, and 8 less with PPPoE.` : ''
    } If websites don't load through the tunnel, also set the MSS below.`
  },
}

export default function TunnelsPage() {
  return (
    <>
      <AreaHelp text={TUNNEL_STATE_HELP} />
      <UnencryptedWarning />
      <VirtualInterfaces
        type={TUNNEL}
        columns={[
          { label: 'Kind', render: ({ kind }) => kind.toUpperCase() },
          {
            label: 'From and to',
            render: ({ source, sourceInterface, remote }) => `${source || sourceInterface} → ${remote || 'any'}`,
            mono: true,
          },
        ]}
        stateColor={(_, up) => (up ? 'gray' : 'red')}
      />
    </>
  )
}
