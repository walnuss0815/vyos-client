import type { DynamicDnsEntry } from './serviceDnsDynamicForm'
import type { DynamicDnsResult } from './vyosApi'

export interface DynamicDnsState {
  label: string
  color: string
  details?: string
}

export interface DynamicDnsStatus {
  /** Empty if VyOS doesn't say which one it is. */
  hostName: string
  states: { family: 'IPv4' | 'IPv6'; state: DynamicDnsState }[]
  addresses: string[]
  lastUpdate: string
}

/** The words of ddclient, which VyOS uses. */
const FAILURES: Partial<Record<string, string>> = {
  badauth: 'login rejected',
  nohost: 'host name unknown to the provider',
  notfqdn: 'host name incomplete',
  '!yours': 'host name belongs to another account',
  abuse: 'blocked by the provider',
  dnserr: 'error at the provider',
  '911': 'error at the provider',
  failed: '',
}

function describeState(status: string): DynamicDnsState {
  if (status === 'good' || status === 'nochg') return { label: 'Updated', color: 'green' }
  if (status === 'noconnect') return { label: 'No connection', color: 'yellow', details: 'to the provider' }
  const failure = FAILURES[status]
  if (failure !== undefined) return { label: 'Failed', color: 'red', details: failure }
  return { label: 'Unknown', color: 'gray', details: status }
}

/** What the results mean for the entries on the router. */
export function describeDynamicDns(entries: DynamicDnsEntry[], results: DynamicDnsResult[]): DynamicDnsStatus[] {
  const names = [...new Set(entries.flatMap((entry) => entry.hostNames))]
  // VyOS also keeps the results of deleted entries.
  const current = results.filter(({ hostname }) => !hostname || names.includes(hostname))

  return current.map((result) => {
    // Some versions leave the name out. A single one is clear anyway.
    const hostName = result.hostname || (names.length === 1 && results.length === 1 ? names[0] : '')
    const related = hostName ? entries.filter((entry) => entry.hostNames.includes(hostName)) : entries

    // VyOS also has a state for an IP version that isn't used: "noconnect".
    const isUsed = (version: 'ipv4' | 'ipv6', status: string) => {
      const uses = (entry: DynamicDnsEntry) => [version, 'both'].includes(entry.ipVersion || 'ipv4')
      if (hostName ? related.some(uses) : related.every(uses)) return true
      return status !== '' && status !== 'noconnect'
    }
    const states: DynamicDnsStatus['states'] = []
    if (isUsed('ipv4', result.ipv4Status)) states.push({ family: 'IPv4', state: describeState(result.ipv4Status) })
    if (isUsed('ipv6', result.ipv6Status)) states.push({ family: 'IPv6', state: describeState(result.ipv6Status) })

    return {
      hostName,
      states,
      addresses: [result.ipv4, result.ipv6].filter(Boolean),
      // The start of 1970, which is still 1969 west of Greenwich.
      lastUpdate: /^(1970-01-01|1969-12-31)/.test(result.lastUpdate) ? 'never' : result.lastUpdate,
    }
  })
}
