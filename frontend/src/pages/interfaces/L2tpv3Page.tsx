import { SimpleGrid, Text } from '@mantine/core'
import type { TypeFieldsProps } from '../../components/interfaces/InterfaceForm'
import InterfaceOptionFields from '../../components/interfaces/InterfaceOptionFields'
import { AreaHelp } from '../../components/AreaLayout'
import { TunnelStateNote, UnencryptedWarning } from '../../components/interfaces/TunnelNotes'
import { typeFields } from '../../components/interfaces/typeFields'
import VirtualInterfaces, { type VirtualInterfaceType } from '../../components/interfaces/VirtualInterfaces'
import SelectField from '../../components/SelectField'
import SuggestField from '../../components/SuggestField'
import TextField from '../../components/TextField'
import { useIsSince } from '../../hooks/useIsSince'
import { useOtherInterfaces } from '../../hooks/useOtherInterfaces'
import { useOwnAddresses } from '../../hooks/useOwnAddresses'
import { TUNNEL_ADDRESS_HINT } from '../../lib/interfaceConfigForm'
import { l2tpv3Errors, l2tpv3Format, l2tpv3Missing, usesUdp, type L2tpv3Values } from '../../lib/l2tpv3Form'

type Props = TypeFieldsProps<L2tpv3Values>

const L2TPV3: VirtualInterfaceType<L2tpv3Values> = {
  node: 'l2tpv3',
  kind: 'L2TPv3 interface',
  prefix: 'l2tpeth',
  format: l2tpv3Format,
  Fields: L2tpv3Fields,
  Options: ({ name, values, update, hasField }) => (
    <InterfaceOptionFields name={name} values={values} update={update} hasField={hasField} without={['noLinkDetect']} />
  ),
  without: ['dhcp', 'mac'],
  addressHint: `${TUNNEL_ADDRESS_HINT} None if it is in a bridge.`,
  defaultMtu: '1488',
  mtuHint: () => 'The size of the largest packet in bytes. Up to 1450 fits through a usual line with 1500, and 8 less with PPPoE.',
}

export default function L2tpv3Page() {
  return (
    <>
      <AreaHelp text="L2TPv3 connects two networks as if with a long cable, also to routers of other vendors. Add the interface to a bridge for that." />
      <UnencryptedWarning />
      <VirtualInterfaces
        type={L2TPV3}
        columns={[
          { label: 'From and to', render: ({ source, remote }) => `${source} → ${remote}`, mono: true },
          {
            label: 'Tunnel / session',
            render: ({ tunnelId, sessionId }) => `${tunnelId} / ${sessionId}`,
            mono: true,
          },
        ]}
        stateColor={(_, up) => (up ? 'gray' : 'red')}
      />
      <TunnelStateNote />
    </>
  )
}

function L2tpv3Fields(props: Props) {
  const { name, values } = props
  const { others } = useOtherInterfaces('l2tpv3', l2tpv3Format, name)
  const field = typeFields(props, l2tpv3Errors(values, others), l2tpv3Missing(values))
  const addresses = useOwnAddresses()
  const cantShareTunnel = !useIsSince(2026, 12)

  return (
    <>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SuggestField
          label="Local address"
          required
          placeholder="192.0.2.1"
          suggestions={addresses}
          {...field('source')}
          hint="An address that this router has already, and not in a VRF."
        />
        <TextField
          label="Remote address"
          required
          placeholder="198.51.100.1"
          {...field('remote')}
          hint="Where this router reaches the other side."
        />
        <TextField
          label="Own tunnel ID"
          required
          inputMode="numeric"
          placeholder="1"
          {...field('tunnelId')}
          hint={`Any number.${
            cantShareTunnel ? ' Use another one for each interface: deleting one of several with the same number stops the others.' : ''
          }`}
        />
        <TextField
          label="Tunnel ID of the other side"
          required
          inputMode="numeric"
          placeholder="2"
          {...field('peerTunnelId')}
        />
        <TextField label="Own session ID" required inputMode="numeric" placeholder="10" {...field('sessionId')} />
        <TextField
          label="Session ID of the other side"
          required
          inputMode="numeric"
          placeholder="20"
          {...field('peerSessionId')}
        />
      </SimpleGrid>
      <Text size="xs" c="dimmed">
        The other side needs the same numbers and ports the other way round: what is “own” here belongs to “the other side”
        there.
      </Text>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SelectField
          label="Packets on the way"
          options={['udp', 'ip']}
          labels={{ udp: 'UDP', ip: 'IP, without ports' }}
          empty="Default (UDP)"
          {...field('encapsulation')}
          hint="The same on both sides. UDP also works through NAT. The firewall has to let the port in, or protocol 115 for IP."
        />
        <span />
        {(usesUdp(values) || values.sourcePort) && (
          <TextField
            label="Own UDP port"
            inputMode="numeric"
            placeholder="5000"
            {...field('sourcePort')}
            hint="Each tunnel from the same local address needs one of its own."
          />
        )}
        {(usesUdp(values) || values.destinationPort) && (
          <TextField
            label="UDP port of the other side"
            inputMode="numeric"
            placeholder="5000"
            {...field('destinationPort')}
          />
        )}
      </SimpleGrid>
    </>
  )
}
