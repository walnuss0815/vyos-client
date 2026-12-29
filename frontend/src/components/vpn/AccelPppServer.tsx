import { Alert } from '@mantine/core'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { child } from '../../lib/configTree'
import {
  accelPppNode,
  accelPppPath,
  accelPppProblems,
  clientPoolPath,
  ipv6ClientPoolPath,
  parseAccelPpp,
  parseClientPools,
  parseIpv6ClientPools,
  type AccelPppKind,
} from '../../lib/vpnAccelPppForm'
import { parseRadiusServers, parseVpnUsers, USERS_NODE } from '../../lib/vpnAuthForm'
import { keptEntries } from '../../lib/formFields'
import { cryptoGroupPath, parseEspGroups, parseIkeGroups } from '../../lib/vpnCryptoForm'
import { ipsecPath, parseIpsec } from '../../lib/vpnIpsecForm'
import LoadState from '../LoadState'
import Section from '../Section'
import ServiceSwitch from '../ServiceSwitch'
import AccelPppPools from './AccelPppPools'
import AccelPppSettingsForm from './AccelPppSettingsForm'
import AccelPppStartForm from './AccelPppStartForm'
import ConnectedUsers from './ConnectedUsers'
import RadiusServerList from './RadiusServerList'
import CommitProblems from '../CommitProblems'
import VpnUserList from './VpnUserList'

const NAMES: Record<AccelPppKind, string> = { l2tp: 'L2TP', pptp: 'PPTP', sstp: 'SSTP' }

/** The page of an L2TP, PPTP or SSTP server. */
export default function AccelPppServer({ kind }: { kind: AccelPppKind }) {
  const { rows, node, loaded, isError } = useQueuedConfig('vpn')
  const name = NAMES[kind]
  const usersPath = accelPppPath(kind, 'authentication', ...USERS_NODE)
  const radiusPath = accelPppPath(kind, 'authentication', 'radius', 'server')
  const authentication = (vpn: unknown) => child(accelPppNode(vpn, kind), 'authentication')

  const server = node((vpn) => parseAccelPpp(vpn, kind), accelPppPath(kind))
  const ipsecIsOn = node(parseIpsec, ipsecPath()).enabled
  const users = rows(
    (vpn) => parseVpnUsers(authentication(vpn)),
    (user) => [...usersPath, user.name],
  )
  const radiusServers = rows(
    (vpn) => parseRadiusServers(child(authentication(vpn), 'radius')),
    (radius) => [...radiusPath, radius.name],
  )
  const pools = rows(
    (vpn) => parseClientPools(vpn, kind),
    (pool) => clientPoolPath(kind, pool.name),
  )
  const ipv6Pools = rows(
    (vpn) => parseIpv6ClientPools(vpn, kind),
    (pool) => ipv6ClientPoolPath(kind, pool.name),
  )
  const groups = {
    ikeGroups: keptEntries(rows(parseIkeGroups, (group) => cryptoGroupPath('ike-group', group.name))),
    espGroups: keptEntries(rows(parseEspGroups, (group) => cryptoGroupPath('esp-group', group.name))),
  }
  const problems = accelPppProblems({
    settings: server,
    users: keptEntries(users),
    radiusServers: keptEntries(radiusServers),
    pools: keptEntries(pools),
    ipv6Pools: keptEntries(ipv6Pools),
  })

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load VPN configuration.">
      <ServiceSwitch
        name={name}
        path={accelPppPath(kind)}
        service={server}
        start={(onClose) => (
          <AccelPppStartForm kind={kind} name={name} ipsecIsOn={ipsecIsOn} {...groups} onClose={onClose} />
        )}
        warning={`All ${name} users are disconnected and can't connect again. If you reach this app through this VPN, you lose access.`}
      >
        <div>
          <CommitProblems problems={problems} />
          {/* VyOS can change SSTP without a restart. */}
          {kind !== 'sstp' && server.committed.enabled && (
            <Alert color="yellow" py="xs" mb="md">
              VyOS restarts {name} for every change on this page, also for a new user. Whoever is connected is cut off
              and has to connect again. If you reach this app through this VPN, use Safe apply.
            </Alert>
          )}
          <ConnectedUsers server={kind} enabled={server.committed.enabled} />
          <VpnUserList area={name} path={usersPath} users={users} options="ppp" needsPassword />
          <AccelPppPools kind={kind} name={name} pools={pools} ipv6Pools={ipv6Pools} settings={server} />
          <RadiusServerList
            area={name}
            path={radiusPath}
            servers={radiusServers}
            help="Only used if the authentication method in the settings is radius."
            canSkipAccounting
            isPpp
          />
          <Section title="Settings">
            <AccelPppSettingsForm
              kind={kind}
              name={name}
              server={server}
              pools={keptEntries(pools).map((pool) => pool.name)}
              ipv6Pools={keptEntries(ipv6Pools).map((pool) => pool.name)}
              ipsecIsOn={ipsecIsOn}
              {...groups}
            />
          </Section>
        </div>
      </ServiceSwitch>
    </LoadState>
  )
}
