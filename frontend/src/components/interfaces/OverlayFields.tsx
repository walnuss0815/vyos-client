import { SimpleGrid } from '@mantine/core'
import type { InterfaceOptions } from '../../lib/interfaceOptions'
import type { OverlayFields } from '../../lib/overlayForm'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import TextField from '../TextField'
import type { typeFields } from './typeFields'

interface OuterPacketFieldsProps<V extends InterfaceOptions & OverlayFields> {
  values: V
  field: ReturnType<typeof typeFields<V>>
  defaultPort: string
  ttlHint: string
}

const DONT_FRAGMENT = {
  unset: 'Yes, routers on the way can split them',
  set: 'No',
  inherit: 'As the packet inside says',
}

/** The options of the packets that carry a VXLAN or GENEVE network. */
export default function OuterPacketFields<V extends InterfaceOptions & OverlayFields>({
  values,
  field,
  defaultPort,
  ttlHint,
}: OuterPacketFieldsProps<V>) {
  const { port, ttl, tos, dontFragment, flowLabel } = values
  return (
    <OptionalFieldset legend="Packets on the way" empty={![port, ttl, tos, dontFragment, flowLabel].some(Boolean)}>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="UDP port"
          inputMode="numeric"
          placeholder={defaultPort}
          {...field('port')}
          hint="The same on both sides."
        />
        <TextField label="Time to live (TTL)" inputMode="numeric" placeholder="automatic" {...field('ttl')} hint={ttlHint} />
        <TextField
          label="Type of service"
          inputMode="numeric"
          placeholder="that of the packet inside"
          {...field('tos')}
          hint="For priorities on the way. VyOS reads the digits as a hexadecimal number: 20 means 0x20."
        />
        <SelectField
          label="Split large packets"
          options={Object.keys(DONT_FRAGMENT)}
          labels={DONT_FRAGMENT}
          empty="Default (yes)"
          {...field('dontFragment')}
          hint="The DF mark of the packets. Without splitting, packets that are too large get lost."
        />
        <TextField
          label="Flow label"
          placeholder="0x0"
          {...field('flowLabel')}
          hint="Only for IPv6. Routers can use it to keep packets on the same way."
        />
      </SimpleGrid>
    </OptionalFieldset>
  )
}
