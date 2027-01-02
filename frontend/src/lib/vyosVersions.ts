function kindOf(version: string): 'rolling' | 'Stream' | undefined {
  if (version.endsWith('-rolling')) return 'rolling'
  if (/^(\d{4}\.\d{2}|1\.5-stream-.+)$/.test(version)) return 'Stream'
}

/** What to know before a router with one version starts the other. Names of
 * other forms say nothing. */
export function versionWarning(running: string, next: string): string | undefined {
  const kind = kindOf(running)
  const nextKind = kindOf(next)
  if (!kind || !nextKind) return
  if (kind !== nextKind) {
    return `This changes from ${kind} to ${nextKind}. VyOS only converts a configuration forwards: if ${next} is the older one of both, it can't load settings that it doesn't know.`
  }
  // Each part has a fixed length, and the old names of Stream start with 1.
  if (next < running) {
    return `${next} is older than ${running}. VyOS only converts a configuration forwards, so the older version can't load settings that it doesn't know.`
  }
}

/** Whether it is sure that the next version is the newer one. */
export function isNewer(running: string, next: string): boolean {
  const kind = kindOf(running)
  return kind !== undefined && kind === kindOf(next) && next > running
}

const SECONDS: Record<string, number> = { w: 604_800, d: 86_400, h: 3600, m: 60, s: 1 }

/** Reads what VyOS writes, such as "3w 2d 5h 12m 45s". */
export function uptimeSeconds(text: string): number | undefined {
  const parts = [...text.matchAll(/(\d+)([wdhms])\b/g)]
  return parts.length > 0 ? parts.reduce((sum, [, count, unit]) => sum + Number(count) * SECONDS[unit], 0) : undefined
}
