import { useMemo } from 'react'
import { child } from '../lib/configTree'
import { conntrackSyncPath, parseConntrackSync } from '../lib/haConntrackSyncForm'
import { broadcastRelayPath, parseBroadcastRelayConfig } from '../lib/serviceBroadcastRelayParse'
import { consoleServerPath, parseConsoleServerConfig } from '../lib/serviceConsoleServerParse'
import {
  dhcpRelayPath,
  parseDHCPRelayConfig,
  dhcpv6RelayPath,
  parseDHCPv6RelayConfig,
} from '../lib/serviceDhcpRelayParse'
import { dhcpv6ServerPath, parseDHCPv6ServerConfig } from '../lib/serviceDhcpv6ServerParse'
import { dynamicDnsPath, parseDynamicDNSConfig } from '../lib/serviceDnsDynamicParse'
import { dnsForwardingPath, parseDNSForwardingConfig } from '../lib/serviceDnsForwardingParse'
import { eventHandlerPath, parseEventHandlerConfig } from '../lib/serviceEventHandlerParse'
import { httpsPath, parseHTTPSConfig } from '../lib/serviceHttpsParse'
import { lldpPath, parseLLDPConfig } from '../lib/serviceLldpParse'
import { mdnsRepeaterPath, parseMdnsRepeaterConfig } from '../lib/serviceMdnsParse'
import {
  networkEventPath,
  parseMonitoringConfig,
  prometheusFrrExporterPath,
  prometheusNodeExporterPath,
  zabbixAgentPath,
} from '../lib/serviceMonitoringParse'
import { ndpProxyPath, parseNDPProxyConfig } from '../lib/serviceNdpProxyParse'
import { ntpPath, parseNTPConfig } from '../lib/serviceNtpParse'
import { routerAdvertPath, parseRouterAdvertConfig } from '../lib/serviceRouterAdvertParse'
import { snmpPath, parseSNMPConfig } from '../lib/serviceSnmpParse'
import { sshPath, parseSSHConfig } from '../lib/serviceSshParse'
import { tftpServerPath, parseTFTPServerConfig } from '../lib/serviceTftpParse'
import { useQueuedConfig } from './useQueuedConfig'

/**
 * Shared data source for the Service pages: fetches `service` once and reads
 * every service from it as it will be after the commit, with what the queue
 * does to it (`queued`) and the state on the router (`committed`).
 *
 * For the rows of a list below a service, a page uses `rows` itself.
 */
export function useServiceConfig() {
  const { node, ...config } = useQueuedConfig('service')

  const services = useMemo(() => {
    /** `parse` gets the node at `path`. */
    const read = <T extends object>(path: string[], parse: (node: unknown) => T) =>
      node((service) => parse(path.slice(1).reduce(child, service)), path)
    const monitoring = <K extends keyof ReturnType<typeof parseMonitoringConfig>>(part: K, path: string[]) =>
      node((service) => parseMonitoringConfig(child(service, 'monitoring'))[part], path)

    return {
      ntp: read(ntpPath(), parseNTPConfig),
      dhcpRelay: read(dhcpRelayPath(), parseDHCPRelayConfig),
      dhcpv6Relay: read(dhcpv6RelayPath(), parseDHCPv6RelayConfig),
      ssh: read(sshPath(), parseSSHConfig),
      https: read(httpsPath(), parseHTTPSConfig),
      dnsDynamic: read(dynamicDnsPath(), parseDynamicDNSConfig),
      dnsForwarding: read(dnsForwardingPath(), parseDNSForwardingConfig),
      routerAdvert: read(routerAdvertPath(), parseRouterAdvertConfig),
      dhcpv6Server: read(dhcpv6ServerPath(), parseDHCPv6ServerConfig),
      snmp: read(snmpPath(), parseSNMPConfig),
      tftp: read(tftpServerPath(), parseTFTPServerConfig),
      broadcastRelay: read(broadcastRelayPath(), parseBroadcastRelayConfig),
      mdnsRepeater: read(mdnsRepeaterPath(), parseMdnsRepeaterConfig),
      lldp: read(lldpPath(), parseLLDPConfig),
      ndpProxy: read(ndpProxyPath(), parseNDPProxyConfig),
      eventHandler: read(eventHandlerPath(), parseEventHandlerConfig),
      conntrackSync: read(conntrackSyncPath(), parseConntrackSync),
      consoleServer: read(consoleServerPath(), parseConsoleServerConfig),
      monitoring: {
        prometheusNodeExporter: monitoring('prometheusNodeExporter', prometheusNodeExporterPath()),
        prometheusFrrExporter: monitoring('prometheusFrrExporter', prometheusFrrExporterPath()),
        zabbixAgent: monitoring('zabbixAgent', zabbixAgentPath()),
        networkEvent: monitoring('networkEvent', networkEventPath()),
      },
    }
  }, [node])

  return { ...config, ...services }
}
