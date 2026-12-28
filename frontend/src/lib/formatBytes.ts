const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const

/**
 * Formats a plain byte count as a human-readable string (1024-based,
 * matching VyOS's own convention - see backend `parseHumanBytes`'s
 * doc comment) for the Dashboard's memory/storage cards. Whole bytes
 * are shown with no decimal places; anything scaled up to KB or
 * larger gets 2.
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'

  let value = bytes
  let unitIndex = 0
  while (value >= 1024 && unitIndex < UNITS.length - 1) {
    value /= 1024
    unitIndex++
  }
  return `${value.toFixed(unitIndex === 0 ? 0 : 2)} ${UNITS[unitIndex]}`
}

/** Such as "1,204 (70.55 KB)". A line can only break before the bracket. */
export function formatHits({ packets, bytes }: { packets: number; bytes: number }): string {
  return `${packets.toLocaleString('en')} (${formatBytes(bytes).replace(' ', '\u00a0')})`
}

/** Such as "2.60 / 7.64 GB". The unit is only there twice if it differs. */
export function formatUsage(used: number, total: number): string {
  const [amount, unit] = formatBytes(used).split(' ')
  const formattedTotal = formatBytes(total)
  return `${formattedTotal.endsWith(` ${unit}`) ? amount : `${amount} ${unit}`} / ${formattedTotal}`
}

/** A bytes/sec rate in the same convention as formatBytes, so 1500 ->
 * "1.46 KB/s" - shared by the Dashboard chart and the interfaces table. */
export function formatThroughput(bytesPerSecond: number): string {
  return `${formatBytes(bytesPerSecond)}/s`
}

/** Link speed as network gear reports it: 1000 -> "1 Gbit/s". */
export function formatLinkSpeed(mbps: number): string {
  return mbps < 1000 ? `${mbps} Mbit/s` : `${mbps / 1000} Gbit/s`
}
