import { SimpleGrid } from '@mantine/core'
import CheckField from '../../components/CheckField'
import type { TypeFieldsProps } from '../../components/interfaces/InterfaceForm'
import InterfaceOptionFields from '../../components/interfaces/InterfaceOptionFields'
import OuterPacketFields from '../../components/interfaces/OverlayFields'
import { AreaHelp } from '../../components/AreaLayout'
import { TunnelStateNote, UnencryptedWarning } from '../../components/interfaces/TunnelNotes'
import { typeFields } from '../../components/interfaces/typeFields'
import VirtualInterfaces, { type VirtualInterfaceType } from '../../components/interfaces/VirtualInterfaces'
import TextField from '../../components/TextField'
import { useOtherInterfaces } from '../../hooks/useOtherInterfaces'
import { geneveErrors, geneveFormat, geneveMissing, type GeneveValues } from '../../lib/geneveForm'
import { TUNNEL_ADDRESS_HINT } from '../../lib/interfaceConfigForm'
import { overlayMtuError } from '../../lib/overlayForm'

type Props = TypeFieldsProps<GeneveValues>

const GENEVE: VirtualInterfaceType<GeneveValues> = {
  node: 'geneve',
  kind: 'GENEVE interface',
  prefix: 'gnv',
  format: geneveFormat,
  Fields: GeneveFields,
  Options: GeneveOptions,
  without: ['dhcp'],
  addressHint: `${TUNNEL_ADDRESS_HINT} None if it is in a bridge.`,
  mtuHint: () =>
    'The size of the largest packet in bytes. On the way, each is 50 bytes larger, or 70 over IPv6. So 1450 fits through a usual line with 1500.',
  checkMtu: ({ mtu }) => overlayMtuError(mtu),
}

export default function GenevePage() {
  return (
    <>
      <AreaHelp text="GENEVE joins networks like VXLAN. Use it if the other side, such as a hypervisor or a cloud, asks for it." />
      <UnencryptedWarning />
      <VirtualInterfaces
        type={GENEVE}
        columns={[
          { label: 'Network', render: ({ vni }) => vni, mono: true },
          { label: 'To', render: ({ remote }) => remote, mono: true },
        ]}
        stateColor={(_, up) => (up ? 'gray' : 'red')}
      />
      <TunnelStateNote />
    </>
  )
}

function useGeneveFields(props: Props) {
  const { others } = useOtherInterfaces('geneve', geneveFormat, props.name)
  return typeFields(props, geneveErrors(props.values, others), geneveMissing(props.values))
}

function GeneveFields(props: Props) {
  const field = useGeneveFields(props)
  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
      <TextField
        label="Network number (VNI)"
        required
        inputMode="numeric"
        placeholder="100"
        {...field('vni')}
        hint="The same on both sides. Tells several networks between the same two apart."
      />
      <TextField
        label="Remote address"
        required
        placeholder="198.51.100.1"
        {...field('remote')}
        hint="Where this router reaches the other side. The firewall has to let UDP port 6081 in from there."
      />
    </SimpleGrid>
  )
}

function GeneveOptions(props: Props) {
  const { name, values, update, hasField } = props
  const field = useGeneveFields(props)
  return (
    <>
      <CheckField
        label="Only carry IP packets"
        {...field('onlyIp')}
        hint="Leaves out the Ethernet part, for devices that expect it like this. The interface then can't be in a bridge. Both sides need the same."
      />
      <OuterPacketFields
        values={values}
        field={field}
        defaultPort="6081"
        ttlHint="How many routers the packets can pass. Without a number, Linux chooses."
      />
      <InterfaceOptionFields name={name} values={values} update={update} hasField={hasField} without={['noLinkDetect']} />
    </>
  )
}
