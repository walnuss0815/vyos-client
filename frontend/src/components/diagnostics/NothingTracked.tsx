import { Text } from '@mantine/core'

/** Why there are no connections at all. */
export default function NothingTracked({ family }: { family: 'IPv4' | 'IPv6' }) {
  return (
    <Text size="sm">
      VyOS tracks no {family} connections at the moment. It only does so if something needs it, such as NAT or a
      firewall rule that looks at the state of connections.
    </Text>
  )
}
