import { Alert, Badge, Group, SimpleGrid, Stack, Text } from '@mantine/core'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { numberError } from '../../lib/fieldChecks'
import {
  bridgeVlanProblem,
  forwardingDelayError,
  memberOptions,
  newBridgeMember,
  portType,
  taggedVlanError,
  vlanFormat,
  withVlanAware,
  type BridgeMember,
  type BridgeValues,
} from '../../lib/interfaceConfigForm'
import { parseVlans, vlanPath } from '../../lib/interfaceParse'
import { compareNames } from '../../lib/sortable'
import CheckField from '../CheckField'
import DataTable, { type Column } from '../DataTable'
import EntriesField from '../EntriesField'
import FlagSelectField from '../FlagSelectField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import CommonOptions from './CommonOptions'
import type { TypeFieldsProps } from './InterfaceForm'

const NO_VLANS = 'No VLANs'

const portColumns: Column<BridgeMember>[] = [
  { label: 'Port', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
  { label: 'Type', render: (member) => portType(member) ?? <Badge component="span" color="yellow">{NO_VLANS}</Badge> },
  { label: 'Untagged VLAN', render: ({ untagged }) => untagged, mono: true },
  {
    label: 'Tagged VLANs',
    render: ({ untagged, tagged }) => tagged.filter((vlan) => vlan !== untagged).join(', '),
    mono: true,
  },
  { label: 'Options', render: memberOptions },
]

/** Which VLANs the ports of a VLAN-aware bridge carry, as a switch shows it. */
export function BridgePorts({ members }: { members: BridgeMember[] }) {
  return (
    <DataTable embedded rows={members} rowKey={({ name }) => name} columns={portColumns} empty="No members yet." />
  )
}

export function BridgeFields({ name, values, update, submitted, hasField }: TypeFieldsProps<BridgeValues>) {
  const interfaces = useInterfaceNames().filter((other) => other !== name && other !== 'lo')
  const vlans = useQueuedConfig('interfaces')
    .rows(
      (tree) => parseVlans(tree, 'bridge', vlanFormat.parse),
      (vlan) => vlanPath('bridge', vlan),
    )
    .filter(({ parent, queued }) => parent === name && queued !== 'deleted')
    .map(({ id }) => id)
  const { stp, vlanAware } = values
  const problem = bridgeVlanProblem(values, vlans)

  function memberError(member: string) {
    if (!member) return submitted && 'Enter an interface.'
    if (member === 'lo') return "The loopback interface can't be a member."
    if (values.members.filter((other) => other.name.trim() === member).length > 1) return 'Already in the list. Enter another one.'
  }

  return (
    <>
      <Stack gap="xs">
        <CheckField
          label="VLAN-aware"
          value={vlanAware}
          onChange={(on) => update(withVlanAware(values, on))}
          error={
            !vlanAware && vlans.length > 0
              ? `Delete the VLANs of the bridge first: ${new Intl.ListFormat('en').format(vlans)}.`
              : undefined
          }
          hint="Works like a managed switch: each member only carries its own VLANs, and the bridge can have VLANs with addresses of their own. The addresses of the bridge itself are in VLAN 1."
        />
        <CheckField
          label="Spanning tree (STP)"
          value={stp}
          onChange={(on) => update({ stp: on })}
          hint="Prevents loops if there is more than one path between bridges. Of several paths, it uses the one with the lowest cost, and then the lowest priority."
        />
      </Stack>
      {vlanAware && (
        <Text size="xs" c="dimmed">
          Tagged packets carry the number of their VLAN, as between switches. Untagged ones don't, as from most devices.
        </Text>
      )}
      <EntriesField
        legend="Members"
        entryName="member"
        entries={values.members}
        onChange={(members) => update({ members })}
        blank={() => newBridgeMember(vlanAware)}
      >
        {(member, change, isNew) => {
          const type = portType(member)
          const hasStp = stp || !!(member.priority || member.cost || member.bpduGuard || member.rootGuard)
          return (
            <Stack gap="xs">
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <SuggestField
                  label="Interface"
                  required={isNew}
                  locked={!isNew}
                  placeholder="eth1"
                  suggestions={interfaces}
                  value={member.name}
                  onChange={(value) => change({ name: value })}
                  error={isNew && memberError(member.name.trim())}
                  hint={isNew ? "It can't have addresses or a VRF of its own, nor VLANs if the bridge is VLAN-aware." : undefined}
                />
                {vlanAware && (
                  <TextField
                    label="Untagged VLAN"
                    inputMode="numeric"
                    placeholder="none"
                    value={member.untagged}
                    onChange={(untagged) => change({ untagged })}
                    error={numberError(member.untagged, 1, 4094)}
                    hint="The VLAN of devices that know nothing about VLANs, such as computers and printers (native VLAN)."
                  />
                )}
              </SimpleGrid>
              {vlanAware && (
                <>
                  <ListField
                    label="Tagged VLANs"
                    placeholder="10, 20-29"
                    value={member.tagged}
                    onChange={(tagged) => change({ tagged })}
                    check={taggedVlanError}
                    hint="Numbers and ranges, for a switch or an access point behind this port. The other side needs the same VLANs."
                  />
                  <Text size="xs" c={type ? 'dimmed' : 'yellow'}>
                    {type === 'Trunk' && 'Trunk: several VLANs, for a switch or an access point.'}
                    {type === 'Access port' && 'Access port: a single VLAN, for devices.'}
                    {!type && `${NO_VLANS}: this port carries nothing.`}
                  </Text>
                </>
              )}
              {hasStp && (
                <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
                  <TextField
                    label="STP priority"
                    inputMode="numeric"
                    placeholder="32"
                    value={member.priority}
                    onChange={(priority) => change({ priority })}
                    error={numberError(member.priority, 1, 63)}
                  />
                  <TextField
                    label="STP cost"
                    inputMode="numeric"
                    placeholder="100"
                    value={member.cost}
                    onChange={(cost) => change({ cost })}
                    error={numberError(member.cost, 1, 65535)}
                  />
                  <FlagSelectField
                    label="STP guard"
                    choices={{ BPDU: ['bpduGuard'], Root: ['rootGuard'] }}
                    values={member}
                    onChange={change}
                    empty="None"
                    hint="BPDU switches the port off if another switch is plugged in. Root ignores a switch behind the port that wants to become the root bridge."
                  />
                </SimpleGrid>
              )}
              <Group gap="md">
                <CheckField
                  label="Isolated"
                  value={member.isolated}
                  onChange={(isolated) => change({ isolated })}
                  hint="Isolated members can't reach each other, only the router and members that aren't isolated. For example for guests."
                />
                <CheckField
                  label="Don't learn addresses"
                  value={member.noLearning}
                  onChange={(noLearning) => change({ noLearning })}
                  hidden={!hasField(member, 'noLearning')}
                  hint="Then packets for the devices behind this port go to all ports. Rarely useful."
                />
              </Group>
            </Stack>
          )
        }}
      </EntriesField>
      {problem && (
        <Alert color="yellow" py="xs">
          {problem}
        </Alert>
      )}
    </>
  )
}

/** The rare options of a bridge, and those of any interface. */
export function BridgeOptions(props: TypeFieldsProps<BridgeValues>) {
  const { values, update } = props
  const { priority, helloTime, forwardingDelay, maxAge } = values
  const isStpEmpty = !priority && !helloTime && !forwardingDelay && !maxAge

  return (
    <>
      <CommonOptions {...props} />
      {(values.stp || !isStpEmpty) && (
        <OptionalFieldset legend="Spanning tree options" empty={isStpEmpty}>
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Priority of the bridge"
              inputMode="numeric"
              placeholder="32768"
              value={priority}
              onChange={(value) => update({ priority: value })}
              error={numberError(priority, 0, 65535)}
              hint="The bridge with the lowest number becomes the root. Usually a multiple of 4096."
            />
            <TextField
              label="Hello interval (seconds)"
              inputMode="numeric"
              placeholder="2"
              value={helloTime}
              onChange={(value) => update({ helloTime: value })}
              error={numberError(helloTime, 1, 10)}
              hint="How often the root bridge says that it is there. The times of the root count for all bridges."
            />
            <TextField
              label="Forwarding delay (seconds)"
              inputMode="numeric"
              placeholder="14"
              value={forwardingDelay}
              onChange={(value) => update({ forwardingDelay: value })}
              error={forwardingDelayError(values)}
              hint="A new port waits twice as long before it forwards."
            />
            <TextField
              label="Maximum age (seconds)"
              inputMode="numeric"
              placeholder="20"
              value={maxAge}
              onChange={(value) => update({ maxAge: value })}
              // VyOS allows less, but its kernel doesn't.
              error={numberError(maxAge, 6, 40)}
              hint="Looks for a new path if the root bridge is silent for as long."
            />
          </SimpleGrid>
        </OptionalFieldset>
      )}
      <OptionalFieldset legend="Multicast (IGMP and MLD)" empty={!values.snooping && !values.querier}>
        <Stack gap="xs">
          <CheckField
            label="Only to members that asked for it (snooping)"
            value={values.snooping}
            onChange={(snooping) => update({ snooping })}
            hint="Otherwise multicast, such as IPTV, goes to all members. Needs a querier in the network."
          />
          <CheckField
            label="Ask who wants it (querier)"
            value={values.querier}
            onChange={(querier) => update({ querier })}
            hint="Together with snooping, if no other router or switch in the network asks."
          />
        </Stack>
      </OptionalFieldset>
      <OptionalFieldset legend="Other bridge options" empty={!values.aging && !values.vlanProtocol}>
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Forget devices after (seconds)"
            inputMode="numeric"
            placeholder="300"
            value={values.aging}
            onChange={(aging) => update({ aging })}
            error={values.aging.trim() === '0' ? undefined : agingError(values.aging)}
            hint="How long the bridge remembers behind which member a silent device is. With 0, all packets go to all members."
          />
          {(values.vlanAware || values.vlanProtocol) && (
            <SelectField
              label="VLAN protocol"
              options={['802.1q', '802.1ad']}
              empty="Default (802.1q)"
              value={values.vlanProtocol}
              onChange={(vlanProtocol) => update({ vlanProtocol })}
              hint="802.1ad is for the outer tags of a provider network."
            />
          )}
        </SimpleGrid>
      </OptionalFieldset>
    </>
  )
}

const agingError = (aging: string) => numberError(aging, 10, 1000000) && 'Enter 0, or a number from 10 to 1000000.'
