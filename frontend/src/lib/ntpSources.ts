import { ipv6ToInt } from './ipv6'
import type { NtpSource } from './vyosApi'

/**
 * Finds the sources of the configured `servers`. VyOS often shows another
 * name than the configured one, and cuts long ones, so only a match that can't
 * mean anything else counts. All other sources are in `others`.
 */
export function matchNtpSources(servers: string[], sources: NtpSource[]) {
  const matches = sources.map((source) => servers.filter((server) => isSame(server, source)))
  const byServer = new Map<string, NtpSource>()
  const others: NtpSource[] = []
  sources.forEach((source, i) => {
    const [server, ...more] = matches[i]
    const isClear = server !== undefined && more.length === 0
    if (isClear && matches.filter((servers) => servers.includes(server)).length === 1) byServer.set(server, source)
    else others.push(source)
  })
  return { byServer, others }
}

function isSame(server: string, { name, truncated }: NtpSource): boolean {
  const [configured, shown] = [server.toLowerCase(), name.toLowerCase()]
  if (truncated) return configured.startsWith(shown)
  return configured === shown || (ipv6ToInt(server) !== undefined && ipv6ToInt(server) === ipv6ToInt(name))
}
