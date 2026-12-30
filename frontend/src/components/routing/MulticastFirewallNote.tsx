import { Alert, Anchor } from '@mantine/core'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

interface MulticastFirewallNoteProps {
  ipv6: boolean
  /** What the router itself has to receive, such as "the protocol igmp". */
  protocols: string
  /** Between which networks the rules are needed with zones. */
  children: ReactNode
}

/** Which rules a firewall needs that blocks by default. */
export default function MulticastFirewallNote({ ipv6, protocols, children }: MulticastFirewallNoteProps) {
  const ruleset = (chain: string) => (
    <Anchor component={Link} to={`/firewall/rulesets/${ipv6 ? 'ipv6' : 'ipv4'}/base/${chain}`} inherit>
      {chain}
    </Anchor>
  )
  return (
    <Alert color="blue" py="xs" mb="md">
      If your firewall blocks by default, add rules that accept: {protocols} in {ruleset('input')}, and UDP to{' '}
      {ipv6 ? 'ff00::/8' : '224.0.0.0/4'} in {ruleset('forward')}. With zones, add them to the rulesets {children}.
    </Alert>
  )
}
