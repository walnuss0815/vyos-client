import { AreaHelp } from '../../components/AreaLayout'
import NATRuleList from '../../components/nat/NATRuleList'

export default function SourceRulesPage() {
  return (
    <>
      <AreaHelp text="Changes the sender of outgoing traffic, for IPv4." />
      <NATRuleList kind="source" />
    </>
  )
}
