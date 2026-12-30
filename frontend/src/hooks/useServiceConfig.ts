import { useMemo } from 'react'
import { child } from '../lib/configTree'
import { conntrackSyncPath, parseConntrackSync } from '../lib/haConntrackSyncForm'
import { broadcastRelayServicePath, parseBroadcastRelayService } from '../lib/serviceBroadcastRelayForm'
import { blackboxPath, parseBlackbox } from '../lib/serviceBlackboxForm'
import { configSyncPath, parseConfigSync } from '../lib/serviceConfigSyncForm'
import { consoleServerPath, parseConsoleServerConfig } from '../lib/serviceConsoleServerParse'
import { dhcpRelayPath, dhcpv6RelayPath, parseDhcpRelay, parseDhcpv6Relay } from '../lib/serviceDhcpRelayForm'
import { dhcpServerPath, parseDhcpServer } from '../lib/serviceDhcpServerForm'
import { dhcpv6ServerPath, parseDhcpv6Server } from '../lib/serviceDhcpv6ServerForm'
import { dynamicDnsPath, parseDynamicDns } from '../lib/serviceDnsDynamicForm'
import { dnsForwardingPath, parseDnsForwarding } from '../lib/serviceDnsForwardingForm'
import { eventHandlerPath, parseEvents } from '../lib/serviceEventHandlerForm'
import { httpsPath, parseHttps } from '../lib/serviceHttpsForm'
import { lldpPath, parseLldp } from '../lib/serviceLldpForm'
import { mdnsRepeaterPath, parseMdnsRepeaterConfig } from '../lib/serviceMdnsParse'
import {
  frrExporterPath,
  networkEventPath,
  nodeExporterPath,
  parseFrrExporter,
  parseNetworkEvent,
  parseNodeExporter,
  parseZabbixAgent,
  zabbixAgentPath,
} from '../lib/serviceMonitoringForm'
import { ndpProxyPath, parseNdpProxy } from '../lib/serviceNdpProxyForm'
import { ntpPath, parseNtp } from '../lib/serviceNtpForm'
import { parseRouterAdverts, routerAdvertPath } from '../lib/serviceRouterAdvertForm'
import { parseSlaServer, slaServerPath } from '../lib/serviceSlaForm'
import { parseSnmp, parseSnmpEngineId, snmpEngineIdPath, snmpPath } from '../lib/serviceSnmpForm'
import { sshPath, parseSsh } from '../lib/serviceSshForm'
import { parseSuricata, suricataPath } from '../lib/serviceSuricataForm'
import { parseTelegraf, telegrafPath } from '../lib/serviceTelegrafForm'
import { parseStunnelEntries, parseStunnelSettings, stunnelPath } from '../lib/serviceStunnelForm'
import { accelPppPath } from '../lib/vpnAccelPppForm'
import { tftpServerPath, parseTFTPServerConfig } from '../lib/serviceTftpParse'
import { parseUrlFilter, urlFilterPath } from '../lib/serviceWebproxyFilterForm'
import { parseWebproxy, webproxyPath } from '../lib/serviceWebproxyForm'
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

    /** For services that only do something with at least one entry. */
    const readList = (path: string[], parse: (node: unknown) => unknown[]) =>
      read(path, (node) => ({ enabled: parse(node).length > 0 }))

    return {
      ntp: read(ntpPath(), parseNtp),
      dhcpRelay: read(dhcpRelayPath(), parseDhcpRelay),
      dhcpv6Relay: read(dhcpv6RelayPath(), parseDhcpv6Relay),
      ssh: read(sshPath(), parseSsh),
      https: read(httpsPath(), parseHttps),
      dnsDynamic: read(dynamicDnsPath(), parseDynamicDns),
      dnsForwarding: read(dnsForwardingPath(), parseDnsForwarding),
      routerAdvert: readList(routerAdvertPath(), parseRouterAdverts),
      dhcpServer: read(dhcpServerPath(['service']), parseDhcpServer),
      dhcpv6Server: read(dhcpv6ServerPath(['service']), parseDhcpv6Server),
      snmp: read(snmpPath(), parseSnmp),
      snmpEngineId: node((service) => parseSnmpEngineId(child(service, 'snmp')), snmpEngineIdPath()),
      tftp: read(tftpServerPath(), parseTFTPServerConfig),
      broadcastRelay: read(broadcastRelayServicePath(), parseBroadcastRelayService),
      mdnsRepeater: read(mdnsRepeaterPath(), parseMdnsRepeaterConfig),
      lldp: read(lldpPath(), parseLldp),
      ndpProxy: read(ndpProxyPath(), parseNdpProxy),
      eventHandler: readList(eventHandlerPath(), parseEvents),
      conntrackSync: read(conntrackSyncPath(), parseConntrackSync),
      consoleServer: readList(consoleServerPath(), (node) => parseConsoleServerConfig(node).devices),
      suricata: read(suricataPath(), parseSuricata),
      configSync: read(configSyncPath(), parseConfigSync),
      webproxy: read(webproxyPath(), parseWebproxy),
      urlFilter: read(urlFilterPath(), parseUrlFilter),
      // Its log level alone starts nothing.
      stunnel: read(stunnelPath(), (node) => ({
        ...parseStunnelSettings(node),
        enabled: [...parseStunnelEntries(node, 'server'), ...parseStunnelEntries(node, 'client')].length > 0,
      })),
      pppoeServer: read(accelPppPath('pppoe'), (node) => ({ enabled: node !== undefined })),
      ipoeServer: read(accelPppPath('ipoe'), (node) => ({ enabled: node !== undefined })),
      monitoring: {
        nodeExporter: read(nodeExporterPath(), parseNodeExporter),
        frrExporter: read(frrExporterPath(), parseFrrExporter),
        blackbox: read(blackboxPath(), parseBlackbox),
        telegraf: read(telegrafPath(), parseTelegraf),
        owampServer: read(slaServerPath('owamp-server'), parseSlaServer),
        twampServer: read(slaServerPath('twamp-server'), parseSlaServer),
        zabbixAgent: read(zabbixAgentPath(), parseZabbixAgent),
        networkEvent: read(networkEventPath(), parseNetworkEvent),
      },
    }
  }, [node])

  return { ...config, ...services }
}
