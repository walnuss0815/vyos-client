import { fieldOps, readFields, type FieldPaths } from './configOps'
import type { ConfigOp } from './vyosApi'

export interface UpdateCheckValues {
  url: string
  autoCheck: boolean
}

const PATHS: FieldPaths<UpdateCheckValues> = {
  url: ['update-check', 'url'],
  autoCheck: ['update-check', 'auto-check'],
}

export const updateCheckPath = () => ['system', 'update-check']

export function parseUpdateCheck(system: unknown): UpdateCheckValues {
  return readFields(system, { url: '', autoCheck: false }, PATHS)
}

/** VyOS rejects the node without an address. */
export function updateCheckToOps(before: UpdateCheckValues, after: UpdateCheckValues): ConfigOp[] {
  return fieldOps(['system'], before, after, PATHS, [['update-check']])
}

export function updateUrlError({ url, autoCheck }: UpdateCheckValues): string | undefined {
  const value = url.trim()
  if (!value) return autoCheck ? 'Enter an address, or switch the automatic check off.' : undefined
  if (!/^https?:\/\/[^\s']+$/.test(value)) return 'Enter an address with http:// or https://.'
}

/** Whether an address contains a user name or password. */
export function hasCredentials(url: string): boolean {
  return /^https?:\/\/[^/?#]*@/i.test(url.trim())
}

export const ROLLING_URL = 'https://raw.githubusercontent.com/vyos/vyos-nightly-build/current/version.json'
export const STREAM_URL = 'https://raw.githubusercontent.com/walnuss0815/vyos-client/main/vyos-stream/version.json'
const ROLLING_URLS =
  /^https:\/\/raw\.githubusercontent\.com\/vyos\/vyos-nightly-build\/(refs\/heads\/)?(current|rolling)\/version\.json$/

/** Which of the files that the app offers the address is, or undefined for any
 * other address. VyOS itself has several addresses for the rolling file. */
export function updateSourceOf(url: string): 'rolling' | 'stream' | undefined {
  const value = url.trim()
  if (value === STREAM_URL) return 'stream'
  if (ROLLING_URLS.test(value)) return 'rolling'
}
