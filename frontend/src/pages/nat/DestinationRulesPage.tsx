import { AreaHelp } from '../../components/AreaLayout'
import NATRuleList from '../../components/nat/NATRuleList'

export default function DestinationRulesPage() {
  return (
    <>
      <AreaHelp text="Forwards incoming traffic to an internal address, for IPv4." />
      <NATRuleList kind="destination" />
    </>
  )
}
