import { parseDhcpClasses } from './dhcpClassForm'
import { parseDnsKeys, parseDnsZones } from './dhcpDnsUpdateForm'
import { child } from './configTree'
import { parseDhcpNetworks, parseDhcpServer } from './serviceDhcpServerForm'

/** Why VyOS would reject the DHCP server in the configuration of all services,
 * if that is about more than one entry. */
export function dhcpServerProblems(service: unknown): string[] {
  const server = child(service, 'dhcp-server')
  const { enabled, disabled } = parseDhcpServer(server)
  if (!enabled || disabled) return []

  const networks = parseDhcpNetworks(server)
  const classes = parseDhcpClasses(service)
  const keys = parseDnsKeys(service).map(({ name }) => name)
  const problems: string[] = []

  if (networks.length > 0 && networks.every((network) => network.disabled)) {
    problems.push('All DHCP networks are disabled. Enable one of them, or pause the server instead.')
  }
  if (classes.length > 0 && classes.every((dhcpClass) => dhcpClass.disabled)) {
    problems.push('All client classes are disabled. Enable one of them, or delete them.')
  }
  const isMissing = (name: string) => name !== '' && !classes.some((dhcpClass) => dhcpClass.name === name)
  for (const subnet of networks.flatMap((network) => network.subnets)) {
    if (isMissing(subnet.clientClass)) {
      problems.push(`Subnet ${subnet.name} is for the client class ${subnet.clientClass}, which doesn't exist.`)
    }
    for (const range of subnet.ranges.filter(({ clientClass }) => isMissing(clientClass))) {
      problems.push(
        `Range ${range.name} of subnet ${subnet.name} is for the client class ${range.clientClass}, which doesn't exist.`,
      )
    }
  }
  for (const zone of [...parseDnsZones(service, 'forward-domain'), ...parseDnsZones(service, 'reverse-domain')]) {
    if (zone.keyName && !keys.includes(zone.keyName)) {
      problems.push(`The DNS zone ${zone.name} uses the key ${zone.keyName}, which doesn't exist.`)
    }
  }
  return problems
}
