import { useFirewallGroupNames } from '../hooks/useFirewallGroupNames'
import type { GroupType } from '../lib/firewallTypes'
import SuggestField, { type SuggestFieldProps } from './SuggestField'

const TYPES: Record<GroupType, { label: string; members: string }> = {
  'address-group': { label: 'Address group', members: 'single hosts or ranges' },
  'ipv6-address-group': { label: 'Address group', members: 'single IPv6 hosts or ranges' },
  'network-group': { label: 'Network group', members: 'subnets' },
  'ipv6-network-group': { label: 'Network group', members: 'IPv6 subnets' },
  'port-group': { label: 'Port group', members: 'ports' },
  'interface-group': { label: 'Interface group', members: 'interfaces' },
  'mac-group': { label: 'MAC group', members: 'MAC addresses' },
  'domain-group': { label: 'Domain group', members: 'domain names' },
  'remote-group': { label: 'Remote group', members: 'addresses from a web server' },
  'dynamic-address-group': { label: 'Dynamic group', members: 'addresses that rules add' },
  'dynamic-ipv6-address-group': { label: 'Dynamic group', members: 'IPv6 addresses that rules add' },
}

interface FirewallGroupFieldProps extends Omit<SuggestFieldProps, 'suggestions' | 'type'> {
  type: GroupType
}

/** A field for a firewall group of one type. Loads the suggestions when it
 * is shown. */
export default function FirewallGroupField({ type, ...props }: FirewallGroupFieldProps) {
  const { label, members } = TYPES[type]
  return (
    <SuggestField
      label={label}
      placeholder="none"
      hint={`A named list of ${members} from Firewall > Groups.`}
      suggestions={useFirewallGroupNames(type)}
      {...props}
    />
  )
}
