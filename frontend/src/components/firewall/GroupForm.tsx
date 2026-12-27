import { Fieldset, NativeSelect, Stack } from '@mantine/core'
import { useState } from 'react'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { descriptionError, newNameError } from '../../lib/fieldChecks'
import { groupNameError, groupToOps, memberError } from '../../lib/firewallGroupForm'
import { GROUP_TYPE_LABELS, GROUP_TYPES, groupTypeTitle, type FirewallGroup, type GroupType } from '../../lib/firewallTypes'
import type { Queued } from '../../lib/queuedRows'
import { queueChanges } from '../../store/pendingChanges'
import FormDrawer from '../FormDrawer'
import ListField from '../ListField'
import TextField from '../TextField'

const MEMBER_PLACEHOLDER: Record<GroupType, string> = {
  'address-group': '10.0.0.1, 10.0.0.1-10.0.0.8',
  'ipv6-address-group': '2001:db8::1, 2001:db8::1-2001:db8::8',
  'network-group': '192.168.1.0/24',
  'ipv6-network-group': '2001:db8::/32',
  'port-group': 'http, 443, 5000-5010',
  'interface-group': 'eth1, eth2',
  'mac-group': '00:11:22:33:44:55',
  'domain-group': 'example.com',
}

interface GroupFormProps {
  /** undefined = creating a new group. */
  group?: FirewallGroup
  groups: Queued<FirewallGroup>[]
  onClose: () => void
}

/** The drawer to add or edit a firewall group. */
export default function GroupForm({ group, groups, onClose }: GroupFormProps) {
  const [type, setType] = useState<GroupType>(group?.type ?? 'address-group')
  const [nameInput, setNameInput] = useState(group?.name ?? '')
  const [description, setDescription] = useState(group?.description ?? '')
  const [members, setMembers] = useState(group?.members ?? [])
  const interfaceNames = useInterfaceNames()

  const name = nameInput.trim()
  const target = `${GROUP_TYPE_LABELS[type]} ${name}`
  const ops = groupToOps(type, name, group, { description, members })
  const sameType = groups.filter((other) => other.type === type)

  return (
    <FormDrawer
      title={group ? `Edit ${target}` : 'Add group'}
      dirty={ops.length > 0 || (!group && name !== '')}
      onSubmit={() => queueChanges(ops, { kind: group ? 'changed' : 'new', text: target })}
      onClose={onClose}
    >
      {(submitted) => (
        <Fieldset legend="General">
          <Stack gap="xs">
            <NativeSelect
              label="Type"
              disabled={!!group}
              data-autofocus={group ? undefined : true}
              value={type}
              onChange={(e) => setType(e.target.value as GroupType)}
              data={GROUP_TYPES.map((value) => ({ value, label: groupTypeTitle(value) }))}
            />
            <TextField
              label="Name"
              required={!group}
              disabled={!!group}
              placeholder="SERVERS"
              value={nameInput}
              onChange={setNameInput}
              error={!group && (submitted || name) && (newNameError(name, sameType) ?? groupNameError(type, name))}
            />
            <TextField
              label="Description"
              data-autofocus={group ? true : undefined}
              value={description}
              onChange={setDescription}
              error={descriptionError(description)}
            />
            <ListField
              label="Members"
              required={!group}
              placeholder={MEMBER_PLACEHOLDER[type]}
              suggestions={type === 'interface-group' ? interfaceNames : undefined}
              value={members}
              onChange={setMembers}
              check={(member) => memberError(type, member)}
              error={submitted && !group && members.length === 0 && 'Enter at least one member.'}
            />
          </Stack>
        </Fieldset>
      )}
    </FormDrawer>
  )
}
