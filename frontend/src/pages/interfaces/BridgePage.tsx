import { SimpleGrid, Stack } from '@mantine/core'
import CheckField from '../../components/CheckField'
import EntriesField from '../../components/EntriesField'
import SelectField from '../../components/SelectField'
import SuggestField from '../../components/SuggestField'
import TextField from '../../components/TextField'
import InterfaceCards, { type InterfaceType } from '../../components/interfaces/InterfaceCards'
import type { TypeFieldsProps } from '../../components/interfaces/InterfaceForm'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { numberError } from '../../lib/fieldChecks'
import { bridgeFormat, newBridgeMember, type BridgeMember, type BridgeValues } from '../../lib/interfaceConfigForm'

const BRIDGE: InterfaceType<BridgeValues> = {
  node: 'bridge',
  kind: 'bridge',
  prefix: 'br',
  format: bridgeFormat,
  describe: ({ members, stp, vlanAware, vlanProtocol }) => [
    members.length > 0 ? `members ${members.map(describeMember).join(', ')}` : 'no members',
    stp && 'STP',
    vlanAware && `VLAN-aware${vlanProtocol && ` (${vlanProtocol})`}`,
  ],
  Fields: BridgeFields,
  vlanProblem: ({ vlanAware }) =>
    vlanAware ? undefined : 'VyOS only accepts VLANs on this bridge if "VLAN-aware" is switched on in its settings.',
  // VyOS rejects both, 0 with a crash.
  checkVlanId: (id) => (Number(id) < 2 ? 'Enter a number from 2 to 4094. VLAN 1 is the bridge itself.' : undefined),
}

function describeMember({ name, priority, cost }: BridgeMember) {
  const options = [priority && `priority ${priority}`, cost && `cost ${cost}`].filter(Boolean).join(', ')
  return name + (options && ` (${options})`)
}

export default function BridgePage() {
  return <InterfaceCards type={BRIDGE} />
}

function BridgeFields({ name, values, update, submitted }: TypeFieldsProps<BridgeValues>) {
  const interfaces = useInterfaceNames().filter((other) => other !== name && other !== 'lo')

  function memberError(member: string) {
    if (!member) return submitted && 'Enter an interface.'
    if (member === 'lo') return "The loopback interface can't be a member."
    if (values.members.filter((other) => other.name.trim() === member).length > 1) return 'Already in the list.'
  }

  return (
    <>
      <EntriesField
        legend="Members"
        entryName="member"
        entries={values.members}
        onChange={(members) => update({ members })}
        blank={newBridgeMember}
      >
        {(member, change, isNew) => (
          <SimpleGrid cols={3} spacing="xs">
            <SuggestField
              label="Interface"
              required={isNew}
              disabled={!isNew}
              placeholder="eth1"
              suggestions={interfaces}
              value={member.name}
              onChange={(name) => change({ name })}
              error={isNew && memberError(member.name.trim())}
              hint={isNew ? "It can't have addresses or a VRF of its own." : undefined}
            />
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
          </SimpleGrid>
        )}
      </EntriesField>
      <Stack gap="xs">
        <CheckField
          label="Spanning tree (STP)"
          value={values.stp}
          onChange={(stp) => update({ stp })}
          hint="Prevents loops if there is more than one path between bridges. Of several paths, it uses the one with the lowest cost, and then the lowest priority."
        />
        <CheckField
          label="VLAN-aware"
          value={values.vlanAware}
          onChange={(vlanAware) => update({ vlanAware })}
          hint="Keeps the VLANs on the members apart. Needed for VLANs with addresses of their own on the bridge."
        />
      </Stack>
      <SelectField
        label="VLAN protocol"
        disabled={!values.vlanAware}
        options={['802.1q', '802.1ad']}
        empty="Default (802.1q)"
        value={values.vlanProtocol}
        onChange={(vlanProtocol) => update({ vlanProtocol })}
      />
    </>
  )
}
