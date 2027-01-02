import { AreaHelp } from '../../components/AreaLayout'
import NATRuleList from '../../components/nat/NATRuleList'

export default function Nat66Page() {
  return (
    <>
      <AreaHelp text="NAT for IPv6, which normally needs none." />
      <NATRuleList kind="source66" />
      <NATRuleList kind="destination66" />
    </>
  )
}
