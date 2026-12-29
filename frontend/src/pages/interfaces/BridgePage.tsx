import { BridgeFields, BridgeOptions, BridgePorts } from '../../components/interfaces/BridgeFields'
import InterfaceCards, { type InterfaceType } from '../../components/interfaces/InterfaceCards'
import {
  bridgeFormat,
  bridgeVlanProblem,
  memberOptions,
  type BridgeMember,
  type BridgeValues,
} from '../../lib/interfaceConfigForm'

const BRIDGE: InterfaceType<BridgeValues> = {
  node: 'bridge',
  kind: 'bridge',
  prefix: 'br',
  format: bridgeFormat,
  describe: ({ members, stp, vlanAware, vlanProtocol }) => [
    members.length === 0 && 'no members',
    // The table has them otherwise.
    members.length > 0 && !vlanAware && `members ${members.map(describeMember).join(', ')}`,
    stp && 'STP',
    vlanAware && `VLAN-aware${vlanProtocol && ` (${vlanProtocol})`}`,
  ],
  Fields: BridgeFields,
  Options: BridgeOptions,
  table: ({ members, vlanAware }) => vlanAware && members.length > 0 && <BridgePorts members={members} />,
  problem: bridgeVlanProblem,
  vlanProblem: ({ vlanAware }) =>
    vlanAware ? undefined : 'VyOS only accepts VLANs on this bridge if "VLAN-aware" is switched on in its settings.',
  // VyOS rejects both, 0 with a crash.
  checkVlanId: (id) => (Number(id) < 2 ? 'Enter a number from 2 to 4094. VLAN 1 is the bridge itself.' : undefined),
}

function describeMember(member: BridgeMember) {
  const options = memberOptions(member)
  return member.name + (options && ` (${options})`)
}

export default function BridgePage() {
  return <InterfaceCards type={BRIDGE} />
}
