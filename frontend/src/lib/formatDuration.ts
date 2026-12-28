const UNITS: [string, number][] = [
  ['d', 86400],
  ['h', 3600],
  ['m', 60],
  ['s', 1],
]

/** The two largest units, such as "2h 5m" or "59m 12s". */
export function formatDuration(seconds: number): string {
  const first = UNITS.findIndex(([, size]) => seconds >= size)
  if (first === -1) return '0s'
  let rest = seconds
  return UNITS.slice(first, first + 2)
    .map(([unit, size]) => {
      const count = Math.floor(rest / size)
      rest %= size
      return count > 0 && `${count}${unit}`
    })
    .filter(Boolean)
    .join(' ')
}
