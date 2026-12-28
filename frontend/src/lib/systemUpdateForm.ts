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
