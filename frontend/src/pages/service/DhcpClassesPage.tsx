import { Badge, SimpleGrid, Stack, Text } from '@mantine/core'
import CheckField from '../../components/CheckField'
import EntryDrawer from '../../components/EntryDrawer'
import EntryList from '../../components/EntryList'
import Fieldset from '../../components/Fieldset'
import LoadState from '../../components/LoadState'
import DhcpOptionFields from '../../components/service/DhcpOptionFields'
import DhcpServerNeeded from '../../components/service/DhcpServerNeeded'
import TextField from '../../components/TextField'
import { useDhcpServer } from '../../hooks/useDhcpServer'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import { child } from '../../lib/configTree'
import {
  BLANK_DHCP_CLASS,
  classExactError,
  classPartError,
  describeDhcpClass,
  dhcpClassPath,
  dhcpClassToOps,
  parseDhcpClasses,
  type DhcpClass,
} from '../../lib/dhcpClassForm'
import { dhcpNameError } from '../../lib/fieldChecks'
import { fieldOf, updateAll, type FormState } from '../../lib/formFields'
import { dhcpServerPath, parseDhcpNetworks } from '../../lib/serviceDhcpServerForm'
import { compareNames } from '../../lib/sortable'

const NOUN = 'client class'

/** The subnets and ranges that are only for a class. */
function usesOf(service: unknown, name: string): string[] {
  return parseDhcpNetworks(child(service, 'dhcp-server'))
    .flatMap((network) => network.subnets)
    .flatMap((subnet) => [
      ...(subnet.clientClass === name ? [`subnet ${subnet.name}`] : []),
      ...subnet.ranges
        .filter(({ clientClass }) => clientClass === name)
        .map((range) => `range ${range.name} of ${subnet.name}`),
    ])
}

export default function DhcpClassesPage() {
  const { base, area, rows, node, loaded, isError } = useDhcpServer()
  const classes = rows(parseDhcpClasses, ({ name }) => dhcpClassPath(base, name))
  const { has } = useRouterOptions()
  const hasOptions = has([...dhcpClassPath(base, 'any'), 'option'])
  const { service } = node((service) => ({ service }), dhcpServerPath(base))

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <DhcpServerNeeded>
        <EntryList
          title="Client classes"
          help={
            hasOptions
              ? 'A class is for devices that say the same about themselves, such as all UEFI computers. They get settings of their own, or a range of addresses that is only for them.'
              : 'A class is for devices that are connected to the same place, such as a relay or a port of a switch. They can get a subnet or a range of addresses that is only for them.'
          }
          noun={NOUN}
          area={area}
          rows={classes}
          path={(name) => dhcpClassPath(base, name)}
          columns={[
            { label: 'Name', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
            { label: 'Devices', render: (row) => describeDhcpClass(row).join(' and ') },
            ...(hasOptions ? [{ label: 'Boot file', render: ({ bootFile }: DhcpClass) => bootFile, mono: true }] : []),
            { label: 'Only for them', render: ({ name }) => usesOf(service, name).join(', ') },
          ]}
          badges={({ disabled }) => disabled && <Badge color="gray">Disabled</Badge>}
          form={(entry, onClose) => (
            <EntryDrawer
              noun={NOUN}
              area={area}
              entry={entry}
              blank={BLANK_DHCP_CLASS}
              rows={classes}
              toOps={(before, after) => dhcpClassToOps(base, before, after)}
              namePlaceholder="UEFI"
              checkName={dhcpNameError}
              onClose={onClose}
            >
              {(form) => <ClassFields {...form} />}
            </EntryDrawer>
          )}
        />
      </DhcpServerNeeded>
    </LoadState>
  )
}

function ClassFields(form: FormState<DhcpClass>) {
  const { values, update, submitted, hasField } = form
  const field = fieldOf(form)
  const isMissing = submitted && !values.disabled && describeDhcpClass(values).length === 0
  const missing = isMissing && 'Enter what the devices have in common.'
  const hasVendor = hasField(values, 'vendorPart')
  const both = (one: string, other: string) => one.trim() !== '' && other.trim() !== '' && 'Enter only one of the two.'

  return (
    <>
      <Fieldset legend="Which devices">
        <Stack gap="xs">
          <Text size="xs" c="dimmed">
            A device has to match everything that you enter.
            {hasVendor &&
              ' For example, computers that start from the network have a vendor class with PXEClient:Arch:00000 for BIOS, or PXEClient:Arch:00007 for UEFI.'}
          </Text>
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Vendor class contains"
              placeholder="PXEClient:Arch:00007"
              {...field('vendorPart')}
              error={classPartError(values.vendorPart) ?? missing}
              hint="What a device says about its maker or type. Upper and lower case are the same."
            />
            <TextField
              label="Vendor class is exactly"
              {...field('vendorExact')}
              error={classExactError(values.vendorExact) ?? both(values.vendorPart, values.vendorExact)}
              hint="Text, or bytes like 0x1a2b."
            />
            <TextField
              label="Host name contains"
              {...field('hostNamePart')}
              error={classPartError(values.hostNamePart)}
              hint="The name that the device sends. Upper and lower case are the same."
            />
            <TextField
              label="Host name is exactly"
              {...field('hostNameExact')}
              error={classExactError(values.hostNameExact) ?? both(values.hostNamePart, values.hostNameExact)}
              hint="Text, or bytes like 0x1a2b."
            />
            <TextField
              label="Circuit ID of the relay"
              {...field('circuitId')}
              error={classExactError(values.circuitId) ?? (!hasVendor && missing)}
              hint="Where the device is connected, such as a port or VLAN. DHCP relays and some switches add it (option 82). Text, or bytes like 0x1a2b."
            />
            <TextField
              label="Remote ID of the relay"
              {...field('remoteId')}
              error={classExactError(values.remoteId)}
              hint="Which relay or switch the device is connected to, also from option 82."
            />
          </SimpleGrid>
        </Stack>
      </Fieldset>
      <DhcpOptionFields
        of="class"
        values={values}
        onChange={updateAll<DhcpClass>(update)}
        submitted={submitted}
        hasField={hasField}
      />
      <CheckField
        label="Disable this class"
        {...field('disabled')}
        hint="Its devices are then treated like all others. A range or subnet that is only for this class gives no addresses."
      />
    </>
  )
}
