import LoadState from '../../components/LoadState'
import Section from '../../components/Section'
import ServiceSwitch from '../../components/ServiceSwitch'
import ConnectedUsers from '../../components/vpn/ConnectedUsers'
import OpenconnectSettingsForm from '../../components/vpn/OpenconnectSettingsForm'
import OpenconnectStartForm from '../../components/vpn/OpenconnectStartForm'
import RadiusServerList from '../../components/vpn/RadiusServerList'
import CommitProblems from '../../components/CommitProblems'
import VpnUserList from '../../components/vpn/VpnUserList'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { child } from '../../lib/configTree'
import { parseRadiusServers, parseVpnUsers, USERS_NODE } from '../../lib/vpnAuthForm'
import { keptEntries } from '../../lib/formFields'
import { openconnectPath, openconnectProblems, parseOpenconnect } from '../../lib/vpnOpenconnectForm'

const NAME = 'OpenConnect'

export default function OpenconnectPage() {
  const { rows, node, loaded, isError } = useQueuedConfig('vpn')
  const usersPath = openconnectPath('authentication', ...USERS_NODE)

  const server = node(parseOpenconnect, openconnectPath())
  const users = rows(
    (vpn) => parseVpnUsers(child(child(vpn, 'openconnect'), 'authentication')),
    ({ name }) => [...usersPath, name],
  )
  const servers = (parent: 'authentication' | 'accounting') =>
    rows(
      (vpn) => parseRadiusServers(child(child(child(vpn, 'openconnect'), parent), 'radius')),
      ({ name }) => openconnectPath(parent, 'radius', 'server', name),
    )
  const radiusServers = servers('authentication')
  const accountingServers = servers('accounting')

  const problems = openconnectProblems({
    settings: server,
    users: keptEntries(users),
    radiusServers: keptEntries(radiusServers),
    accountingServers: keptEntries(accountingServers),
  })

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load VPN configuration.">
      <ServiceSwitch
        name={NAME}
        path={openconnectPath()}
        service={server}
        start={(onClose) => <OpenconnectStartForm onClose={onClose} />}
        warning={`All ${NAME} users are disconnected and can't connect again. If you reach this app through this VPN, you lose access.`}
      >
        <div>
          <CommitProblems problems={problems} />
          <ConnectedUsers server="openconnect" enabled={server.committed.enabled} />
          <VpnUserList
            area={NAME}
            path={usersPath}
            users={users}
            options="otp"
            needsPassword={server.localMode.includes('password')}
            needsOtp={server.localMode.includes('otp')}
          />
          <RadiusServerList
            area={NAME}
            path={openconnectPath('authentication', 'radius', 'server')}
            servers={radiusServers}
            help="Only used if clients sign in with radius."
          />
          <RadiusServerList
            area={NAME}
            path={openconnectPath('accounting', 'radius', 'server')}
            servers={accountingServers}
            title="Accounting servers"
            noun="accounting server"
            help="RADIUS servers that get a report of each session."
            accounting
          />
          <Section title="Settings">
            <OpenconnectSettingsForm server={server} />
          </Section>
        </div>
      </ServiceSwitch>
    </LoadState>
  )
}
