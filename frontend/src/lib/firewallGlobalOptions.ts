import { child } from './configTree'
import { fieldOps, readFields, type FieldPaths } from './configOps'

/** The state '' of each option means that it is not set. */
export const blankGlobalOptions = {
  allPing: '',
  broadcastPing: '',
  synCookies: '',
  logMartians: '',
  ipSrcRoute: '',
  establishedAction: '',
  relatedAction: '',
  invalidAction: '',
}

export type FirewallGlobalOptions = typeof blankGlobalOptions

const PATHS: FieldPaths<FirewallGlobalOptions> = {
  allPing: ['all-ping'],
  broadcastPing: ['broadcast-ping'],
  synCookies: ['syn-cookies'],
  logMartians: ['log-martians'],
  ipSrcRoute: ['ip-src-route'],
  establishedAction: ['state-policy', 'established', 'action'],
  relatedAction: ['state-policy', 'related', 'action'],
  invalidAction: ['state-policy', 'invalid', 'action'],
}

export const GLOBAL_OPTIONS_PATH = ['firewall', 'global-options']

export const parseGlobalOptions = (firewall: unknown) =>
  readFields(child(firewall, 'global-options'), blankGlobalOptions, PATHS)

export const globalOptionsToOps = (before: FirewallGlobalOptions, after: FirewallGlobalOptions) =>
  fieldOps(GLOBAL_OPTIONS_PATH, before, after, PATHS)
