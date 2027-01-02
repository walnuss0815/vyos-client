import { AreaHelp } from '../../components/AreaLayout'
import { TunnelStateNote, UnencryptedWarning } from '../../components/interfaces/TunnelNotes'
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
    'The size of the largest packet in bytes. On the way, each is 50 bytes larger, or 70 over IPv6. So 1450 fits through a usual line with 1500, and 1500 needs a line with 1550.',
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
      <TunnelStateNote />
    </>
  )
}
