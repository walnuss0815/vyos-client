import { Text } from '@mantine/core'
import VirtualInterfaces, { type VirtualInterfaceType } from '../../components/interfaces/VirtualInterfaces'
import LoadError from '../../components/LoadError'
import { OpenvpnFields, OpenvpnOptions } from '../../components/openvpn/OpenvpnFields'
import ServerClients from '../../components/openvpn/ServerClients'
import { useConnectionWarnings } from '../../hooks/useConnectionWarnings'
import { useOpenvpnStates } from '../../hooks/useOpenvpnStates'
import { keptEntries } from '../../lib/formFields'
import { parseInterfaces } from '../../lib/interfaceParse'
import {
  acceptsRoutes,
  listensOn,
  OPENVPN_MODES,
  openvpnClientPath,
  openvpnFormat,
  openvpnPath,
  parseOpenvpnClients,
  type OpenvpnValues,
} from '../../lib/openvpnForm'
import { openvpnState } from '../../lib/openvpnState'

const OPENVPN: VirtualInterfaceType<OpenvpnValues> = {
  node: 'openvpn',
  kind: 'OpenVPN interface',
  prefix: 'vtun',
  format: openvpnFormat,
  Fields: OpenvpnFields,
  Options: OpenvpnOptions,
  isDialUp: true,
  addressesOf: ({ localAddresses }) => localAddresses,
  defaultRoute: (values) => (acceptsRoutes(values) ? values.remoteHosts.join(' ') : undefined),
}

export default function OpenvpnPage() {
  const states = useOpenvpnStates()
  const { rows, data } = states.config
  const warnings = useConnectionWarnings(data?.data)

  const interfaces = keptEntries(
    rows(
      (tree) => parseInterfaces(tree, 'openvpn', openvpnFormat.parse),
      ({ name }) => openvpnPath(name),
    ),
  )
  const clients = rows(parseOpenvpnClients, ({ server, name }) => openvpnClientPath(server, name))
  const onRouter = parseOpenvpnClients(data?.data)
  const warning = (server: string) =>
    warnings.connection(server)
      ? `You are connected to this app through ${server}. If this client is your own device, you can lose access. Use Safe apply for such a change.`
      : undefined

  return (
    <>
      <VirtualInterfaces
        type={OPENVPN}
        stateHelp="A client notices a lost server only after the keepalive time, by default 10 minutes, and says “Connected” until then. For a site-to-site tunnel, ping the other side."
        columns={[
          {
            label: 'Mode',
            help: 'Below it what it connects: the networks and port of a server, or the servers of a client.',
            render: (iface) => (
              <>
                {OPENVPN_MODES[iface.mode]?.label ?? iface.mode}
                <Text span inherit c="dimmed" ff="monospace" fz="xs" className="block">
                  {describe(iface)}
                </Text>
              </>
            ),
          },
        ]}
        describeState={openvpnState}
      />

      <div className="mt-6">
        {states.query.isError && <LoadError>Failed to load the connected clients.</LoadError>}
        {interfaces
          .filter(({ mode }) => mode === 'server')
          .map((iface) => (
            <ServerClients
              key={iface.name}
              iface={iface}
              clients={clients.filter(({ server }) => server === iface.name)}
              connections={states.connectionsOf(iface.name)}
              warning={warning(iface.name)}
              unknown={warnings.unknown(iface.name)}
              unknownNote={warnings.unknownNote(iface.name)}
              loading={warnings.loading}
              committed={onRouter.filter(({ server }) => server === iface.name)}
            />
          ))}
      </div>
    </>
  )
}

function describe(iface: OpenvpnValues) {
  const listens = listensOn(iface)
  const hosts = iface.remoteHosts.join(', ')
  if (iface.mode === 'server') return `${iface.subnets.join(', ')} on ${listens}`
  return hosts ? `to ${hosts}` : `on ${listens}`
}
