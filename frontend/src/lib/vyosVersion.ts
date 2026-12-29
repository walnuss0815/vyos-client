/** Whether a version of VyOS, such as "2026.11" or "2026.12.24-0014-rolling",
 * is from this month or a later one. */
export function isSince(version: string, sinceYear: number, sinceMonth: number): boolean {
  const [, year, month] = /^(\d{4})\.(\d{1,2})\b/.exec(version) ?? []
  return Number(year) * 12 + Number(month) >= sinceYear * 12 + sinceMonth
}
