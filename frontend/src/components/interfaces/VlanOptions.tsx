import { SimpleGrid, Stack } from '@mantine/core'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { keptEntries } from '../../lib/formFields'
import { outerVlanError, qosMapError, type VlanValues } from '../../lib/interfaceConfigForm'
import { parseInterfaceNames, type VlanType } from '../../lib/interfaceParse'
import { isBridgeInterface } from '../../lib/interfaceType'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import CommonOptions from './CommonOptions'
import type { TypeFieldsProps } from './InterfaceForm'

/** The less common fields of a VLAN. */
export default function VlanOptions(props: TypeFieldsProps<VlanValues>) {
  const { name, isNew, values, update } = props
  const { type, ingressQos, egressQos } = values
  return (
    <>
      <CommonOptions {...props} />
      {type === 'vif' && (
        <OptionalFieldset legend="VLAN priorities (QoS)" empty={!ingressQos && !egressQos}>
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Incoming"
              placeholder="0:1 1:6"
              value={ingressQos}
              onChange={(ingressQos) => update({ ingressQos })}
              error={qosMapError(ingressQos)}
              hint="Pairs of the priority in the VLAN tag and the one that the router uses for the packet, both from 0 to 7. A change interrupts the VLAN for a moment."
            />
            <TextField
              label="Outgoing"
              placeholder="0:1 1:6"
              value={egressQos}
              onChange={(egressQos) => update({ egressQos })}
              error={qosMapError(egressQos)}
              hint="Pairs of the priority that the router uses and the one it writes into the VLAN tag, for switches that go by it."
            />
          </SimpleGrid>
        </OptionalFieldset>
      )}
      {/* Bridges have none, and the type of an existing VLAN can't change. */}
      {(isNew ? !isBridgeInterface(name.split('.')[0]) : type === 'vif-s') && <QinqFields {...props} />}
    </>
  )
}

const TYPES: VlanType[] = ['vif-s', 'vif-c']

function QinqFields({ name, isNew, values, update, submitted }: TypeFieldsProps<VlanValues>) {
  const { rows } = useQueuedConfig('interfaces')
  const [parent] = name.split('.')
  const { type, outer, protocol } = values

  const vlans = keptEntries(rows(parseInterfaceNames, ({ path }) => path)).filter(({ name }) => name.startsWith(`${parent}.`))
  const numbersOf = (type: VlanType) => vlans.filter(({ path }) => path.at(-2) === type).map(({ path }) => path.at(-1)!)

  return (
    <OptionalFieldset legend="VLAN in a VLAN (QinQ)" empty={type === 'vif'}>
      <Stack gap="xs">
        {isNew && (
          <SelectField
            label="Kind"
            options={TYPES}
            labels={{ 'vif-s': 'Outer VLAN, for others inside it', 'vif-c': 'Inner VLAN' }}
            empty="Normal VLAN"
            value={type === 'vif' ? '' : type}
            onChange={(type) => update({ type: (type || 'vif') as VlanType })}
            hint="Packets then have two VLAN numbers. Some providers and networks of data centers use this. Your switch doesn't have to know the inner one."
          />
        )}
        {type === 'vif-c' && (
          <SuggestField
            label="Outer VLAN"
            required
            placeholder="100"
            suggestions={numbersOf('vif-s')}
            value={outer}
            onChange={(outer) => update({ outer })}
            error={(submitted || outer) && outerVlanError(outer, numbersOf('vif'))}
            hint="Its number. If there is none yet, it is added too."
          />
        )}
        {type === 'vif-s' && (
          <SelectField
            label="Tag of the outer VLAN"
            options={['802.1ad', '802.1q']}
            empty="Default (802.1ad)"
            value={protocol}
            onChange={(protocol) => update({ protocol })}
            hint="Has to be the same on the other side. 802.1ad is the standard, some devices only know 802.1q for both VLANs."
          />
        )}
      </Stack>
    </OptionalFieldset>
  )
}
