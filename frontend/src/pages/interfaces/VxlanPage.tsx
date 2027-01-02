import { AreaHelp } from '../../components/AreaLayout'
import { TUNNEL_STATE_HELP, UnencryptedWarning } from '../../components/interfaces/TunnelNotes'
import VirtualInterfaces, { type VirtualInterfaceType } from '../../components/interfaces/VirtualInterfaces'
import { VxlanFields, VxlanOptions } from '../../components/interfaces/VxlanFields'
import { TUNNEL_ADDRESS_HINT } from '../../lib/interfaceConfigForm'
import { vxlanFormat, vxlanMtuError, vxlanProblems, type VxlanValues } from '../../lib/vxlanForm'

const VXLAN: VirtualInterfaceType<VxlanValues> = {
  node: 'vxlan',
  kind: 'VXLAN interface',
  prefix: 'vxlan',
  format: vxlanFormat,
  Fields: VxlanFields,
  Options: VxlanOptions,
  without: ['dhcp'],
  addressHint: `${TUNNEL_ADDRESS_HINT} None if it is in a bridge.`,
  mtuHint: () =>
    'The size of the largest packet in bytes. 1450 fits through a usual line with 1500, or 1430 over IPv6.',
  checkMtu: vxlanMtuError,
  problems: vxlanProblems,
}

export default function VxlanPage() {
  return (
    <>
      <AreaHelp text="VXLAN joins networks at several places as if they were on one switch. Add the interface to a bridge for that." />
      <UnencryptedWarning />
      <VirtualInterfaces
        type={VXLAN}
        stateHelp={TUNNEL_STATE_HELP}
        columns={[
          {
            label: 'Network',
            render: ({ vni, mappings }) => vni || mappings.map((mapping) => mapping.vni).join(', '),
            mono: true,
          },
          { label: 'To', render: ({ remotes, group }) => remotes.join(', ') || group, mono: true },
        ]}
        stateColor={(_, up) => (up ? 'gray' : 'red')}
      />
    </>
  )
}
