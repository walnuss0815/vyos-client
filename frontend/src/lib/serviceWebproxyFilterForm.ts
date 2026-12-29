import { entryOps, fieldOps, readFields, type FieldPaths } from './configOps'
import { asString, child, childEntries, isFlagPresent } from './configTree'
import { quotesError } from './fieldChecks'
import { keptEntries } from './formFields'
import type { Queued } from './queuedRows'
import { webproxyPath } from './serviceWebproxyForm'
import { blankTask, freeTaskName, taskToOps, type SystemTask } from './systemTaskForm'
import type { ConfigOp } from './vyosApi'

/** What is blocked and allowed, for everyone or in a rule. */
export interface FilterLists {
  blockedDomains: string[]
  allowedDomains: string[]
  blockedUrls: string[]
  allowedUrls: string[]
  blockedWords: string[]
  blockedCategories: string[]
  allowedCategories: string[]
  /** What happens to everything else: allow or block. */
  defaultAction: string
  allowAddresses: boolean
  safeSearch: boolean
  /** Names of categories. VyOS logs all of them, whatever they are. */
  log: string[]
  redirectUrl: string
}

export interface FilterValues extends FilterLists {
  updateHour: string
}

export interface FilterRule extends FilterLists {
  /** Its number. */
  name: string
  sourceGroup: string
  timePeriod: string
}

const LISTS_BLANK: FilterLists = {
  blockedDomains: [],
  allowedDomains: [],
  blockedUrls: [],
  allowedUrls: [],
  blockedWords: [],
  blockedCategories: [],
  allowedCategories: [],
  defaultAction: '',
  allowAddresses: false,
  safeSearch: false,
  log: [],
  redirectUrl: '',
}

const LISTS_PATHS: FieldPaths<FilterLists> = {
  blockedDomains: ['local-block'],
  allowedDomains: ['local-ok'],
  blockedUrls: ['local-block-url'],
  allowedUrls: ['local-ok-url'],
  blockedWords: ['local-block-keyword'],
  blockedCategories: ['block-category'],
  allowedCategories: ['allow-category'],
  defaultAction: ['default-action'],
  allowAddresses: ['allow-ipaddr-url'],
  safeSearch: ['enable-safe-search'],
  log: ['log'],
  redirectUrl: ['redirect-url'],
}

const FILTER_PATHS: FieldPaths<FilterValues> = { ...LISTS_PATHS, updateHour: ['auto-update', 'update-hour'] }

export const urlFilterPath = (...rest: string[]) => webproxyPath('url-filtering', ...rest)
const squidguardPath = (...rest: string[]) => urlFilterPath('squidguard', ...rest)

/** `node` is `url-filtering`. */
export function parseUrlFilter(node: unknown): FilterValues & { enabled: boolean; disabled: boolean } {
  const filter = child(node, 'squidguard')
  return {
    ...readFields(filter, { ...LISTS_BLANK, updateHour: '' }, FILTER_PATHS),
    enabled: filter !== undefined,
    disabled: isFlagPresent(node, 'disable'),
  }
}

export const urlFilterToOps = (before: FilterValues, after: FilterValues) =>
  fieldOps(squidguardPath(), before, after, FILTER_PATHS, [['auto-update']])

/** An empty filter is one, too: it blocks addresses without a name. */
export function startUrlFilterOps(before: FilterValues, after: FilterValues): ConfigOp[] {
  const ops = urlFilterToOps(before, after)
  return ops.length > 0 ? ops : [{ op: 'set', path: squidguardPath() }]
}

/** The part of the `service` tree that the lists below are in. */
const squidguard = (service: unknown) => child(child(child(service, 'webproxy'), 'url-filtering'), 'squidguard')

// --- rules ------------------------------------------------------------------------

type RuleFields = Omit<FilterRule, 'name'>
const RULE_BLANK: RuleFields = { ...LISTS_BLANK, sourceGroup: '', timePeriod: '' }
const RULE_PATHS: FieldPaths<RuleFields> = {
  ...LISTS_PATHS,
  sourceGroup: ['source-group'],
  timePeriod: ['time-period'],
}

export const filterRulePath = (number: string) => squidguardPath('rule', number)
export const blankFilterRule = (number: string): FilterRule => ({ name: number, ...RULE_BLANK })

export const parseFilterRules = (service: unknown): FilterRule[] =>
  childEntries(squidguard(service), 'rule').map(([name, node]) => ({ name, ...readFields(node, RULE_BLANK, RULE_PATHS) }))

export const filterRuleToOps = (before: FilterRule | undefined, after: FilterRule): ConfigOp[] =>
  fieldOps<RuleFields>(filterRulePath(after.name.trim()), before ?? RULE_BLANK, after, RULE_PATHS)

// --- groups of devices --------------------------------------------------------------

export interface FilterGroup {
  name: string
  description: string
  addresses: string[]
  domains: string[]
  users: string
  ldapUsers: string[]
  ldapAddresses: string[]
}

type GroupFields = Omit<FilterGroup, 'name'>
const GROUP_BLANK: GroupFields = {
  description: '',
  addresses: [],
  domains: [],
  users: '',
  ldapUsers: [],
  ldapAddresses: [],
}
const GROUP_PATHS: FieldPaths<GroupFields> = {
  description: ['description'],
  addresses: ['address'],
  domains: ['domain'],
  users: ['user'],
  ldapUsers: ['ldap-user-search'],
  ldapAddresses: ['ldap-ip-search'],
}

export const filterGroupPath = (name: string) => squidguardPath('source-group', name)
export const blankFilterGroup = (): FilterGroup => ({ name: '', ...GROUP_BLANK })

export const parseFilterGroups = (service: unknown): FilterGroup[] =>
  childEntries(squidguard(service), 'source-group').map(([name, node]) => ({
    name,
    ...readFields(node, GROUP_BLANK, GROUP_PATHS),
  }))

export function filterGroupToOps(before: FilterGroup | undefined, after: FilterGroup): ConfigOp[] {
  const path = filterGroupPath(after.name.trim())
  const ops = fieldOps<GroupFields>(path, before ?? GROUP_BLANK, after, GROUP_PATHS)
  return !before && ops.length === 0 ? [{ op: 'set', path }] : ops
}

export function filterGroupNameError(name: string): string | undefined {
  if (!/^[^0-9\s][a-zA-Z_][a-zA-Z0-9][\w\-.]*$/.test(name)) {
    return 'Use letters, digits, dots, - and _, at least three, and start with three letters.'
  }
}

/**
 * Why the filter lets everything through: squidGuard gives up on its whole
 * configuration if a rule is for a group without addresses, or for none. VyOS
 * accepts that without a warning.
 */
export function filterProblems(rules: Queued<FilterRule>[], groups: Queued<FilterGroup>[]): string[] {
  const kept = keptEntries(groups)
  return keptEntries(rules).flatMap(({ name, sourceGroup }) => {
    const group = kept.find((other) => other.name === sourceGroup)
    if (!sourceGroup) return `Rule ${name} needs a group of devices.`
    if (!group) return `The group ${sourceGroup} of rule ${name} does not exist.`
    return group.addresses.length === 0 ? `The group ${sourceGroup} of rule ${name} has no addresses.` : []
  })
}

// --- times --------------------------------------------------------------------------

export const FILTER_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'weekdays', 'weekend', 'all']

export interface FilterDay {
  day: string
  time: string
}

export interface FilterPeriod {
  name: string
  description: string
  days: FilterDay[]
}

export const filterPeriodPath = (name: string) => squidguardPath('time-period', name)
export const blankFilterPeriod = (): FilterPeriod => ({ name: '', description: '', days: [] })

export const parseFilterPeriods = (service: unknown): FilterPeriod[] =>
  childEntries(squidguard(service), 'time-period').map(([name, node]) => ({
    name,
    description: asString(child(node, 'description')) ?? '',
    days: childEntries(node, 'days').map(([day, options]) => ({ day, time: asString(child(options, 'time')) ?? '' })),
  }))

export function filterPeriodToOps(before: FilterPeriod | undefined, after: FilterPeriod): ConfigOp[] {
  const path = filterPeriodPath(after.name.trim())
  const old = before ?? blankFilterPeriod()
  const ops = [
    ...fieldOps(path, { description: old.description }, { description: after.description }, {
      description: ['description'],
    }),
    ...entryOps<FilterDay, 'day'>({
      path: [...path, 'days'],
      id: 'day',
      before: old.days,
      after: after.days,
      blank: { time: '' },
      fields: { time: ['time'] },
    }),
  ]
  return !before && ops.length === 0 ? [{ op: 'set', path }] : ops
}

export const timeRangeError = (input: string) =>
  input.trim() && !/^\d\d:\d\d-\d\d:\d\d$/.test(input.trim()) ? 'Enter times like 08:00-16:30.' : undefined

// --- checks ------------------------------------------------------------------------

/** VyOS puts http:// in front of the address, whatever it is. */
export function redirectUrlError(input: string): string | undefined {
  if (/^[a-z]+:\/\//i.test(input.trim())) return 'Leave out http://. A page with https:// is not possible.'
  return /\s/.test(input.trim()) ? "Can't contain spaces." : quotesError(input)
}

export function blockedUrlError(input: string): string | undefined {
  if (/^[a-z]+:\/\//i.test(input)) return 'Leave out http://.'
  return /\s/.test(input) ? "Can't contain spaces." : quotesError(input)
}

// --- downloaded lists -----------------------------------------------------------------

/** Loads the lists on Sunday, and has the proxy use them half an hour later. */
export const LISTS_CRON = '30 4 * * 0'
const LISTS_SCRIPT = '/usr/libexec/vyos/op_mode/webproxy_update_blacklist.sh'
const USE_CRON = '0 5 * * 0'
const USE_PROGRAM = '/usr/bin/systemctl'
const USE_ARGUMENTS = 'reload squid.service'

export const listsTaskOf = (tasks: SystemTask[]) =>
  tasks.find(({ program, arguments: args }) => `${program} ${args}`.includes('webproxy_update_blacklist'))

export const listsTaskName = (tasks: SystemTask[]) => freeTaskName('webproxy-lists', tasks)

/** `tasks` are all that there are, also those queued for deletion. */
export function listsTaskOps(tasks: Queued<SystemTask>[]): ConfigOp[] {
  const task = (name: string, cron: string, program: string, args: string) =>
    taskToOps(undefined, { ...blankTask(), name, schedule: 'cron', cron, program, arguments: args })
  const isThere = keptEntries(tasks).some(
    (other) => other.cron === USE_CRON && other.program === USE_PROGRAM && other.arguments === USE_ARGUMENTS,
  )
  return [
    ...task(listsTaskName(tasks), LISTS_CRON, LISTS_SCRIPT, '--update-blacklist'),
    // Until then, the proxy goes on with the old lists.
    ...(isThere ? [] : task(freeTaskName('webproxy-lists-use', tasks), USE_CRON, USE_PROGRAM, USE_ARGUMENTS)),
  ]
}
