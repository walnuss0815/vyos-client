import type { FirewallRuleset } from './firewallTypes'
import type { HttpsConfig } from './serviceHttpsForm'
import type { SnmpConfig } from './serviceSnmpForm'
import type { SshConfig } from './serviceSshForm'
import type { SystemUser } from './systemTypes'

export interface ConfigWarning {
  id: string
  message: string
  /** The page where this can be changed. */
  to: string
}

export interface ConfigWarningInputs {
  rulesets: FirewallRuleset[]
  ssh: SshConfig
  https: HttpsConfig
  snmp: SnmpConfig
  users: SystemUser[]
}

const DEFAULT_COMMUNITIES = ['public', 'private']

/**
 * What can be insecure in the configuration, for ConfigWarningsBanner.
 *
 * Not here, because VyOS has neither: a login of root over SSH, and telnet. Weak
 * passwords can't be found, because the app never gets to see them.
 */
export function evaluateConfigWarnings({ rulesets, ssh, https, snmp, users }: ConfigWarningInputs): ConfigWarning[] {
  return [
    // Without a default action, VyOS accepts too. For what the router itself
    // sends, and for bridges, that is normal.
    ...rulesets
      .filter(
        ({ kind, family, id, defaultAction = 'accept' }) =>
          kind === 'base' && family !== 'bridge' && ['input', 'forward'].includes(id) && defaultAction === 'accept',
      )
      .map(({ family, id }) => ({
        id: `firewall-default-accept-${family}-${id}`,
        message: `Firewall ${family} ${id} chain's default action is "accept" - traffic not matched by any rule is allowed through.`,
        to: `/firewall/rulesets/${family}/base/${id}`,
      })),
    ...(ssh.enabled && !ssh.disablePasswordAuthentication
      ? [
          {
            id: 'ssh-password-auth',
            message:
              'SSH password authentication is enabled - consider key-only login (service ssh disable-password-authentication).',
            to: '/service/ssh',
          },
        ]
      : []),
    ...(https.enabled && https.allowClientAddresses.length === 0
      ? [
          {
            id: 'https-api-no-restriction',
            message: 'The HTTPS API has no client address restriction configured (service https allow-client address).',
            to: '/service/https',
          },
        ]
      : []),
    ...snmp.communities
      .filter(({ name }) => DEFAULT_COMMUNITIES.includes(name.toLowerCase()))
      .map(({ name }) => ({
        id: `snmp-weak-community-${name}`,
        message: `SNMP community "${name}" is a well-known default string.`,
        to: '/service/snmp',
      })),
    ...users
      .filter(({ disabled, hasPassword, publicKeys }) => !disabled && !hasPassword && !publicKeys.some(({ hasKey }) => hasKey))
      .map(({ username }) => ({
        id: `user-no-auth-${username}`,
        message: `User "${username}" has no password and no SSH key configured.`,
        to: '/system/users',
      })),
  ]
}
