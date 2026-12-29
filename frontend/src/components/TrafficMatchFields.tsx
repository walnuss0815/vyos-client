import { SimpleGrid } from '@mantine/core'
import { ipv4Error, portListError } from '../lib/fieldChecks'
import { isIpv6Match } from '../lib/firewallGroupForm'
import type { FirewallFamily } from '../lib/firewallTypes'
import FirewallGroupField from './FirewallGroupField'
import OptionalFieldset from './OptionalFieldset'
import TextField from './TextField'

interface TrafficMatch {
  address: string
  port: string
  // Not all rules can match groups.
  addressGroup?: string
  networkGroup?: string
  domainGroup?: string
  portGroup?: string
}

interface TrafficMatchFieldsProps<V> {
  legend: string
  family?: FirewallFamily
  values: V
  onChange: (values: V) => void
  /** Whether VyOS accepts a port together with a group of ports. */
  portAndGroup?: boolean
}

/** The source or destination of rules outside of the firewall, which match
 * only addresses, ports and groups of them. */
export default function TrafficMatchFields<V extends TrafficMatch>({
  legend,
  family = 'ipv4',
  values,
  onChange,
  portAndGroup,
}: TrafficMatchFieldsProps<V>) {
  const { address, port, addressGroup = '', networkGroup = '', domainGroup = '', portGroup = '' } = values
  const hasGroups = values.addressGroup !== undefined
  const isIpv6 = family === 'ipv6'
  const change = (key: keyof TrafficMatch) => (value: string) => onChange({ ...values, [key]: value })
  const others = [address, addressGroup, networkGroup, domainGroup].filter(Boolean)
  const groupError = (group: string) =>
    group && others.length > 1 && "Can't be combined with an address or another group of addresses."

  function addressError() {
    const value = address.trim()
    if (!isIpv6) return ipv4Error(value, { range: true, negate: true })
    if (value && !isIpv6Match(value.replace(/^!/, ''), true)) return 'Enter an address, a range or a prefix like 2001:db8::/32.'
  }

  return (
    <OptionalFieldset
      legend={legend}
      empty={[address, port, addressGroup, networkGroup, domainGroup, portGroup].every((value) => value === '')}
    >
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="Address"
          placeholder="any"
          value={address}
          onChange={change('address')}
          error={addressError()}
          hint={`An address, a range like ${isIpv6 ? '2001:db8::1-2001:db8::9' : '192.0.2.1-192.0.2.9'} or a prefix like ${isIpv6 ? '2001:db8::/32' : '192.0.2.0/24'}. With ! in front, everything but that.`}
        />
        <TextField
          label="Port"
          placeholder="any"
          value={port}
          onChange={change('port')}
          error={portListError(port)}
          hint="For example 443, http or 80,8000-8010. With ! in front, everything but those."
        />
        {hasGroups && (
          <>
            <FirewallGroupField
              type={isIpv6 ? 'ipv6-address-group' : 'address-group'}
              value={addressGroup}
              onChange={change('addressGroup')}
              error={groupError(addressGroup)}
            />
            <FirewallGroupField
              type={isIpv6 ? 'ipv6-network-group' : 'network-group'}
              value={networkGroup}
              onChange={change('networkGroup')}
              error={groupError(networkGroup)}
            />
            <FirewallGroupField
              type="domain-group"
              value={domainGroup}
              onChange={change('domainGroup')}
              error={groupError(domainGroup)}
            />
            <FirewallGroupField
              type="port-group"
              value={portGroup}
              onChange={change('portGroup')}
              error={!portAndGroup && portGroup && port && "Can't be combined with a port."}
            />
          </>
        )}
      </SimpleGrid>
    </OptionalFieldset>
  )
}
