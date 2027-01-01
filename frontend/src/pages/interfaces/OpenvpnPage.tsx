import { Anchor, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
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
  const ports = [...new Set(interfaces.flatMap((iface) => (!iface.disabled && listensOn(iface)) || []))]
  const warning = (server: string) =>
    warnings.connection(server) &&
    `You are connected to this app through ${server}. If this client is your own device, you can lose access. Use Safe apply for such a change.`

  return (
    <>
      <VirtualInterfaces
        type={OPENVPN}
        columns={[
          { label: 'Mode', render: ({ mode }) => OPENVPN_MODES[mode]?.label ?? mode },
          { label: 'Connects', render: describe, mono: true },
        ]}
        describeState={openvpnState}
      />
      {ports.length > 0 && (
        <Text size="xs" c="dimmed" mt="xs">
          Others can only connect if the{' '}
          <Anchor component={Link} to="/firewall/rulesets" inherit>
            firewall
          </Anchor>{' '}
          lets {new Intl.ListFormat('en').format(ports)} in.
        </Text>
      )}
      {interfaces.some(({ mode }) => mode === 'client') && (
        <Text size="xs" c="dimmed" mt="xs">
          A client only notices that its server is gone after the keepalive time, by default 10 minutes. Until then, it
          still says “Connected”.
        </Text>
      )}
      {interfaces.some(({ mode }) => mode === 'site-to-site') && (
        <Text size="xs" c="dimmed" mt="xs">
          VyOS doesn't know whether a site-to-site tunnel is connected:{' '}
          <Anchor component={Link} to="/diagnostics/ping" inherit>
            ping
          </Anchor>{' '}
          the address of the other side in the tunnel.
        </Text>
      )}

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
