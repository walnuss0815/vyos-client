import { SimpleGrid, Stack, Text } from '@mantine/core'
import { useIsSince } from '../../hooks/useIsSince'
import { useOtherInterfaces } from '../../hooks/useOtherInterfaces'
import { useOwnAddresses } from '../../hooks/useOwnAddresses'
import { ipAddressError } from '../../lib/fieldChecks'
import { mappingErrors, vxlanErrors, vxlanFormat, vxlanMissing, type VxlanValues } from '../../lib/vxlanForm'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import InterfaceField from '../InterfaceField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import type { TypeFieldsProps } from './InterfaceForm'
import InterfaceOptionFields from './InterfaceOptionFields'
import OuterPacketFields from './OverlayFields'
import { typeFields } from './typeFields'

type Props = TypeFieldsProps<VxlanValues>

function useVxlanFields(props: Props) {
  const { others } = useOtherInterfaces('vxlan', vxlanFormat, props.name)
  return typeFields(props, vxlanErrors(props.values, others), vxlanMissing(props.values))
}

/** The number of a VXLAN and its two sides. */
export function VxlanFields(props: Props) {
  const { values } = props
  const field = useVxlanFields(props)
  const addresses = useOwnAddresses()

  return (
    <>
      <TextField
        label="Network number (VNI)"
        required={!values.external}
        inputMode="numeric"
        placeholder="100"
        {...field('vni')}
        hint="The same on all sides. Tells several networks between the same routers apart."
      />
      <ListField
        label="Remote addresses"
        placeholder="198.51.100.1"
        {...field('remotes')}
        check={(address) => ipAddressError(address)}
        hint="Where this router reaches the other sides. With several, it sends broadcasts and what it doesn't know yet to all of them. The firewall has to let UDP port 4789 in from them."
      />
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SuggestField
          label="Local address"
          placeholder="automatic"
          suggestions={addresses}
          {...field('source')}
          hint="The address of this router that the others send to."
        />
        <InterfaceField
          label="Only through interface"
          placeholder="any"
          {...field('sourceInterface')}
          hint="The packets of the tunnel only use this interface. Its MTU then limits the one below."
        />
      </SimpleGrid>
    </>
  )
}

export function VxlanOptions(props: Props) {
  const { name, values, update, submitted, hasField } = props
  const field = useVxlanFields(props)
  const defaultTtl = !useIsSince(2026, 11) ? 16 : 64
  const { mappings, external, vniFilter, noLearning, neighborSuppress, gbp, gpe } = values

  return (
    <>
      <OptionalFieldset legend="Find the other sides with multicast" empty={!values.group}>
        <TextField
          label="Multicast group"
          placeholder="239.0.0.1"
          {...field('group')}
          hint="Instead of remote addresses. All sides use the same group, and the network between them has to support multicast."
        />
      </OptionalFieldset>
      <OptionalFieldset
        legend="VLANs and EVPN"
        empty={mappings.length === 0 && !external && !vniFilter && !noLearning && !neighborSuppress}
      >
        <Stack gap="xs">
          <Text size="xs" c="dimmed">
            For a VXLAN interface in a VLAN-aware bridge, and for the routing protocol BGP with EVPN.
          </Text>
          <CheckField
            label="The routing protocol chooses the network"
            {...field('external')}
            hint="Carries several networks at once, so it has no number of its own (external). Each VLAN below gets one."
          />
          <CheckField
            label="Only accept known networks"
            {...field('vniFilter')}
            hint="Drops packets of networks that aren't in the list below (VNI filter). VyOS needs it if there are several VXLAN interfaces."
          />
          <CheckField
            label="Don't learn addresses"
            {...field('noLearning')}
            hint="EVPN already tells the router which device is where."
          />
          <CheckField
            label="Answer ARP for the other side"
            {...field('neighborSuppress')}
            hint="With EVPN, the router knows the answers. It saves broadcasts through the tunnel."
          />
          <EntriesField
            legend="VLANs"
            entryName="VLAN"
            entries={mappings}
            onChange={(mappings) => update({ mappings })}
            blank={() => ({ vlan: '', vni: '', description: '' })}
          >
            {(mapping, change, isNew) => {
              const errors = mappingErrors(mappings, mappings.indexOf(mapping))
              return (
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <TextField
                    label="VLAN"
                    required={isNew}
                    locked={!isNew}
                    placeholder="10"
                    value={mapping.vlan}
                    onChange={(vlan) => change({ vlan })}
                    error={errors.vlan ?? (submitted && !mapping.vlan.trim() && 'Enter a VLAN.')}
                    hint="A number, or a range like 10-20."
                  />
                  <TextField
                    label="Network number (VNI)"
                    required
                    placeholder="10010"
                    value={mapping.vni}
                    onChange={(vni) => change({ vni })}
                    error={errors.vni ?? (submitted && !mapping.vni.trim() && 'Enter a number.')}
                    hint="For a range of VLANs, a range of the same size."
                  />
                  <TextField
                    label="Description"
                    value={mapping.description}
                    onChange={(description) => change({ description })}
                  />
                </SimpleGrid>
              )
            }}
          </EntriesField>
        </Stack>
      </OptionalFieldset>
      <OuterPacketFields
        values={values}
        field={field}
        defaultPort="4789"
        ttlHint={`How many routers the packets can pass. The default is ${defaultTtl}. 0 lets Linux choose.`}
      />
      <OptionalFieldset legend="Extensions" empty={!gbp && !gpe}>
        <Stack gap="xs">
          <CheckField
            label="Send the packet mark along (GBP)"
            {...field('gbp')}
            hint="The firewall of the other side can then use the mark that this one has set. Both sides need it."
          />
          <CheckField
            label="Also carry packets without Ethernet (GPE)"
            {...field('gpe')}
            hint="The Generic Protocol Extension. Both sides need it."
          />
        </Stack>
      </OptionalFieldset>
      <InterfaceOptionFields name={name} values={values} update={update} hasField={hasField} without={['noLinkDetect']} />
    </>
  )
}
