import { Alert } from '@mantine/core'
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

/** What a change does to those who are connected. VyOS can change SSTP without a
 * restart. */
const RESTARTS: Partial<Record<AccelPppKind, string>> = {
  l2tp: vpnRestart('L2TP'),
  pptp: vpnRestart('PPTP'),
  pppoe:
    'VyOS restarts the PPPoE server if you change interfaces, pools or how clients sign in. Everyone is cut off then and has to connect again. Other changes are for new connections, but IPv6 and scripts only start to work with a restart: also change a pool, or run restart pppoe-server on the router.',
  ipoe: 'VyOS restarts the IPoE server for every change on this page. All devices are cut off until they ask for an address again, which can take minutes.',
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
          {RESTARTS[kind] && server.committed.enabled && (
            <Alert color="yellow" py="xs" mb="md">
              {RESTARTS[kind]}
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
          <ConnectedUsers server={kind} enabled={server.committed.enabled} />
          {isService && <AccelInterfaceList kind={kind} name={name} interfaces={interfaces} />}
          {kind === 'ipoe' ? (
            <IpoeDeviceList
              name={name}
              devices={devices}
              interfaces={keptEntries(interfaces).map((entry) => entry.name)}
              isUsed={['', 'local'].includes(server.authMode)}
            />
          ) : (
            <VpnUserList area={name} path={usersPath} users={users} options="ppp" needsPassword />
          )}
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
            />
          </Section>
        </div>
      </ServiceSwitch>
    </LoadState>
  )
}
