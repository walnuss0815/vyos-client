import NATRuleList from '../../components/nat/NATRuleList'

export default function Nat66Page() {
  return (
    <>
      <NATRuleList kind="source66" />
      <NATRuleList kind="destination66" />
    </>
  )
}
