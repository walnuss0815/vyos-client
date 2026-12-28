import { fieldOps, readFields, type FieldPaths } from './configOps'
import { asStringArray, child, childEntries } from './configTree'
import type { ConfigOp } from './vyosApi'

export const loginPath = (...rest: string[]) => ['system', 'login', ...rest]

export interface LoginOptions {
  timeout: string
  maxSessions: string
  beforeLogin: string
  afterLogin: string
}

const PATHS: FieldPaths<LoginOptions> = {
  timeout: ['timeout'],
  maxSessions: ['max-login-session'],
  beforeLogin: ['banner', 'pre-login'],
  afterLogin: ['banner', 'post-login'],
}

/** VyOS stores a banner in one line, with \n for a new one. */
const fromBanner = (text: string) => text.replaceAll('\\n', '\n').replaceAll('\\t', '\t')
const toBanner = (text: string) => text.trimEnd().replaceAll(/\r?\n/g, '\\n').replaceAll('\t', '\\t')

const withBanners = (options: LoginOptions, convert: (text: string) => string): LoginOptions => ({
  ...options,
  beforeLogin: convert(options.beforeLogin),
  afterLogin: convert(options.afterLogin),
})

export function parseLoginOptions(system: unknown): LoginOptions {
  const blank = { timeout: '', maxSessions: '', beforeLogin: '', afterLogin: '' }
  return withBanners(readFields(child(system, 'login'), blank, PATHS), fromBanner)
}

export const loginOptionsToOps = (before: LoginOptions, after: LoginOptions): ConfigOp[] =>
  fieldOps(loginPath(), withBanners(before, toBanner), withBanners(after, toBanner), PATHS)

// --- operator groups ----------------------------------------------------------

export interface OperatorGroup {
  name: string
  commands: string[]
}

export const operatorGroupPath = (name: string) => loginPath('operator-group', name)

export function parseOperatorGroups(system: unknown): OperatorGroup[] {
  return childEntries(child(system, 'login'), 'operator-group').map(([name, node]) => ({
    name,
    commands: asStringArray(child(child(node, 'command-policy'), 'allow')),
  }))
}

export const operatorGroupToOps = (before: OperatorGroup | undefined, after: OperatorGroup): ConfigOp[] =>
  fieldOps<Pick<OperatorGroup, 'commands'>>(
    operatorGroupPath(after.name.trim()),
    before ?? { commands: [] },
    after,
    { commands: ['command-policy', 'allow'] },
  )

/** VyOS rejects users whose group doesn't exist. */
export function missingOperatorGroups(
  users: { username: string; operatorGroups: string[] }[],
  groups: string[],
): string[] {
  return users.flatMap(({ username, operatorGroups }) =>
    operatorGroups
      .filter((group) => !groups.includes(group))
      .map((group) => `User ${username} belongs to the operator group ${group}, which doesn't exist.`),
  )
}
