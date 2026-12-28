import { useMemo } from 'react'
import { child } from '../lib/configTree'
import { dnsRecordPath, ownDomainPath, parseDnsRecords, parseOwnDomains, type DnsRecord } from '../lib/dnsRecordForm'
import { parseDnsDomains } from '../lib/serviceDnsForwardingForm'
import { useServiceConfig } from './useServiceConfig'

const forwarding = (service: unknown) => child(child(service, 'dns'), 'forwarding')

/** The own domains of DNS forwarding and all their records, with what is
 * queued. */
export function useDnsRecords() {
  const { dnsForwarding, rows, loaded, isError } = useServiceConfig()
  // There can be hundreds of records.
  const lists = useMemo(
    () => ({
      domains: rows(
        (service) => parseOwnDomains(forwarding(service)),
        (domain) => ownDomainPath(domain.name),
      ),
      records: rows<DnsRecord>((service) => parseDnsRecords(forwarding(service)), dnsRecordPath),
      /** The names of the domains that other servers answer. */
      forwarded: rows(
        (service) => parseDnsDomains(forwarding(service)),
        (domain) => ['service', 'dns', 'forwarding', 'domain', domain.name],
      )
        .filter((domain) => domain.queued !== 'deleted')
        .map((domain) => domain.name),
    }),
    [rows],
  )
  return { dnsForwarding, ...lists, loaded, isError }
}
