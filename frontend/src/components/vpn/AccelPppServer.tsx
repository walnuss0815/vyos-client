import { Alert } from '@mantine/core'
import { useIsSince } from '../../hooks/useIsSince'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import {
  accelInterfacePath,
  ipoeDevicePath,
  parseAccelInterfaces,
  parseIpoeDevices,
} from '../../lib/accelInterfaceForm'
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
import LoadState from '../LoadState'
import Section from '../Section'
import ServiceSwitch from '../ServiceSwitch'
import AccelInterfaceList from './AccelInterfaceList'
import AccelPppPools from './AccelPppPools'
import AccelPppSettingsForm from './AccelPppSettingsForm'
import AccelPppStartForm from './AccelPppStartForm'
import ConnectedUsers from './ConnectedUsers'
import IpoeDeviceList from './IpoeDeviceList'
import RadiusServerList from './RadiusServerList'
import CommitProblems from '../CommitProblems'
import VpnUserList from './VpnUserList'

const NAMES: Record<AccelPppKind, string> = {
  l2tp: 'L2TP',
  pptp: 'PPTP',
  sstp: 'SSTP',
  pppoe: 'PPPoE server',
  ipoe: 'IPoE server',
}

function vpnRestart(name: string) {
  return `VyOS restarts ${name} for every change on this page, also for a new user. Whoever is connected is cut off and has to connect again. If you reach this app through this VPN, use Safe apply.`
}

/** What a change does to those who are connected. VyOS changes SSTP without a
 * restart, and PPPoE only restarts for some changes: for RADIUS servers since 2026.11. */
function restartText(kind: AccelPppKind, restartsForRadius: boolean): string | undefined {
  if (kind === 'l2tp') return vpnRestart('L2TP')
  if (kind === 'pptp') return vpnRestart('PPTP')
  if (kind === 'ipoe') {
    return 'Every change on this page restarts the IPoE server. All devices are cut off until they ask for an address again, which can take minutes.'
  }
  if (kind === 'pppoe') {
    return restartsForRadius
      ? 'A change of interfaces, pools or RADIUS restarts the PPPoE server and cuts everyone off. Users can change without it. If you reach this app through it, use Safe apply.'
      : 'A change of interfaces, pools or the CoA address of RADIUS restarts the PPPoE server and cuts everyone off. Users and RADIUS servers can change without it. If you reach this app through it, use Safe apply.'
  }
}

/** The page of an L2TP, PPTP, SSTP, PPPoE or IPoE server. */
export default function AccelPppServer({ kind }: { kind: AccelPppKind }) {
  const area = accelPppPath(kind)[0]
  const { rows, node, loaded, isError } = useQueuedConfig(area)
  const name = NAMES[kind]
  const isService = kind === 'pppoe' || kind === 'ipoe'
  const usersPath = accelPppPath(kind, 'authentication', ...USERS_NODE)
  const radiusPath = accelPppPath(kind, 'authentication', 'radius', 'server')
  const authentication = (tree: unknown) => child(accelPppNode(tree, kind), 'authentication')

  const server = node((tree) => parseAccelPpp(tree, kind), accelPppPath(kind))
  const restartsForRadius = useIsSince(2026, 11)
  const text = server.committed.enabled ? restartText(kind, restartsForRadius) : undefined
  /** What is asked before a change of each list that restarts the server, if it does. PPPoE doesn't restart for users. */
  const restart = {
    users: kind === 'pppoe' ? undefined : text,
    radius: kind === 'pppoe' && !restartsForRadius ? undefined : text,
    others: text,
  }
  const users = rows(
    (tree) => parseVpnUsers(authentication(tree)),
    (user) => [...usersPath, user.name],
  )
  const radiusServers = rows(
    (tree) => parseRadiusServers(child(authentication(tree), 'radius')),
    (radius) => [...radiusPath, radius.name],
  )
  const pools = rows(
    (tree) => parseClientPools(tree, kind),
    (pool) => clientPoolPath(kind, pool.name),
  )
  const ipv6Pools = rows(
    (tree) => parseIpv6ClientPools(tree, kind),
    (pool) => ipv6ClientPoolPath(kind, pool.name),
  )
  const interfaces = isService
    ? rows(
        (tree) => parseAccelInterfaces(tree, kind),
        (entry) => accelInterfacePath(kind, entry.name),
      )
    : []
  // Linux tells only the server that started last about packets of missing VLANs.
  const { missesVlans } = node((tree) => {
    const servers = (['pppoe', 'ipoe'] as const).map((other) => parseAccelInterfaces(tree, other))
    const areBothOn = servers.every((listens) => listens.length > 0)
    return { missesVlans: isService && areBothOn && servers.flat().some(({ createsVlans }) => createsVlans) }
  }, [area])
  const devices =
    kind === 'ipoe' ? rows(parseIpoeDevices, (device) => ipoeDevicePath(device.interfaceName, device.mac)) : []
  const problems = accelPppProblems({
    settings: server,
    users: keptEntries(users),
    radiusServers: keptEntries(radiusServers),
    pools: keptEntries(pools),
    ipv6Pools: keptEntries(ipv6Pools),
    interfaces: isService ? keptEntries(interfaces) : undefined,
    devices: kind === 'ipoe' ? keptEntries(devices) : undefined,
  })

  return (
    <LoadState loaded={loaded} isError={isError} error={`Failed to load ${isService ? 'service' : 'VPN'} configuration.`}>
      <ServiceSwitch
        name={name}
        path={accelPppPath(kind)}
        service={server}
        start={(onClose) => (
          <AccelPppStartForm kind={kind} name={name} onClose={onClose} />
        )}
        warning={
          isService
            ? 'All clients are disconnected and can\'t connect again. If you reach this app through this server, you lose access.'
            : `All ${name} users are disconnected and can't connect again. If you reach this app through this VPN, you lose access.`
        }
      >
        <div>
          <CommitProblems problems={problems} />
          <ConnectedUsers server={kind} enabled={server.committed.enabled} />
          {text && (
            <Alert color="yellow" py="xs" mb="md">
              {text}
            </Alert>
          )}
          {server.committed.anyLogin && !server.anyLogin && (
            <Alert color="red" py="xs" mb="md">
              VyOS still accepts every password after this commit, until the server restarts. Also change a pool or an
              interface in the same commit, or run restart pppoe-server on the router.
            </Alert>
          )}
          {missesVlans && (
            <Alert color="yellow" py="xs" mb="md">
              With a PPPoE server and an IPoE server, VyOS only creates missing VLAN interfaces for the one that started
              last. Add the VLANs of the other one under Interfaces.
            </Alert>
          )}
          {isService && <AccelInterfaceList kind={kind} name={name} interfaces={interfaces} restartWarning={restart.others} />}
          {kind === 'ipoe' ? (
            <IpoeDeviceList
              name={name}
              devices={devices}
              interfaces={keptEntries(interfaces).map((entry) => entry.name)}
              isUsed={['', 'local'].includes(server.authMode)}
              restartWarning={restart.others}
            />
          ) : (
            <VpnUserList
              area={name}
              path={usersPath}
              users={users}
              options="ppp"
              needsPassword
              restartWarning={restart.users}
            />
          )}
          <AccelPppPools
            kind={kind}
            name={name}
            pools={pools}
            ipv6Pools={ipv6Pools}
            settings={server}
            restartWarning={restart.others}
          />
          <RadiusServerList
            area={name}
            path={radiusPath}
            servers={radiusServers}
            help="Only used if the authentication method in the settings is radius."
            canSkipAccounting
            isPpp
            restartWarning={restart.radius}
          />
          <Section title="Settings">
            <AccelPppSettingsForm
              kind={kind}
              name={name}
              server={server}
              pools={keptEntries(pools).map((pool) => pool.name)}
              ipv6Pools={keptEntries(ipv6Pools).map((pool) => pool.name)}
            />
          </Section>
        </div>
      </ServiceSwitch>
    </LoadState>
  )
}
