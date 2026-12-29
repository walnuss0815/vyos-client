import { SimpleGrid } from '@mantine/core'
import { qosMapError, type VlanValues } from '../../lib/interfaceConfigForm'
import OptionalFieldset from '../OptionalFieldset'
import TextField from '../TextField'
import CommonOptions from './CommonOptions'
import type { TypeFieldsProps } from './InterfaceForm'

/** The less common fields of a VLAN. */
export default function VlanOptions(props: TypeFieldsProps<VlanValues>) {
  const { values, update } = props
  return (
    <>
      <CommonOptions {...props} />
      <OptionalFieldset legend="VLAN priorities (QoS)" empty={!values.ingressQos && !values.egressQos}>
        <SimpleGrid cols={2} spacing="xs">
          <TextField
            label="Incoming"
            placeholder="0:1 1:6"
            value={values.ingressQos}
            onChange={(ingressQos) => update({ ingressQos })}
            error={qosMapError(values.ingressQos)}
            hint="Pairs of the priority in the VLAN tag and the one that the router uses for the packet, both from 0 to 7. A change interrupts the VLAN for a moment."
          />
          <TextField
            label="Outgoing"
            placeholder="0:1 1:6"
            value={values.egressQos}
            onChange={(egressQos) => update({ egressQos })}
            error={qosMapError(values.egressQos)}
            hint="Pairs of the priority that the router uses and the one it writes into the VLAN tag, for switches that go by it."
          />
        </SimpleGrid>
      </OptionalFieldset>
    </>
  )
}
