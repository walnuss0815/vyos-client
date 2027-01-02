import { Fieldset, NativeSelect, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useOps } from '../../hooks/useOps'
import { descriptionError, newNameError } from '../../lib/fieldChecks'
import { keptEntries } from '../../lib/formFields'
import {
  blankGroupValues,
  canInclude,
  groupNameError,
  groupToOps,
  includeError,
  intervalError,
  memberError,
  urlError,
  type GroupValues,
} from '../../lib/firewallGroupForm'
import {
  GROUP_TYPE_LABELS,
  GROUP_TYPES,
  groupTypeTitle,
  isDynamicType,
  type FirewallGroup,
  type GroupType,
} from '../../lib/firewallTypes'
import type { Queued } from '../../lib/queuedRows'
import { queueChanges } from '../../store/pendingChanges'
import FormDrawer from '../FormDrawer'
import ListField from '../ListField'
import TextField from '../TextField'

const MEMBER_PLACEHOLDER: Partial<Record<GroupType, string>> = {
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
  const [values, setValues] = useState<GroupValues>(group ?? blankGroupValues())
  const interfaceNames = useInterfaceNames()

  const name = nameInput.trim()
  const target = `${GROUP_TYPE_LABELS[type]} ${name}`
  const { ops, hasField } = useOps(
    () => groupToOps(type, name, group, values),
    (clean) => setValues((v) => clean(v, group)),
  )
  const sameType = groups.filter((other) => other.type === type)
  const existing = keptEntries(sameType)
  const { description, members, includes, url, interval } = values
  const update = (changes: Partial<GroupValues>) => setValues((v) => ({ ...v, ...changes }))
  const isRemote = type === 'remote-group'
  const isDynamic = isDynamicType(type)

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
            {group ? (
              <TextField label="Type" value={groupTypeTitle(type)} onChange={() => {}} locked />
            ) : (
              <NativeSelect
                label="Type"
                data-autofocus
                value={type}
                onChange={(e) => setType(e.target.value as GroupType)}
                data={GROUP_TYPES.map((value) => ({ value, label: groupTypeTitle(value) }))}
              />
            )}
            <TextField
              label="Name"
              required={!group}
              locked={!!group}
              placeholder="SERVERS"
              value={nameInput}
              onChange={setNameInput}
              error={!group && (submitted || name) && (newNameError(name, sameType) ?? groupNameError(type, name))}
            />
            <TextField
              label="Description"
              data-autofocus={group ? true : undefined}
              value={description}
              onChange={(value) => update({ description: value })}
              error={descriptionError(description)}
            />
            {isRemote && (
              <>
                <TextField
                  label="Address of the list"
                  required
                  placeholder="https://example.com/list.txt"
                  value={url}
                  onChange={(value) => update({ url: value })}
                  error={(url !== group?.url && urlError(url)) || (submitted && !url.trim() && 'Enter an address.')}
                  hint="A text file with one address, range or network per line. If it needs a login: https://user:password@example.com/list.txt. The login is hidden afterwards, a key in the rest of the address is not."
                />
                <TextField
                  label="Load every"
                  placeholder="Default (as in Global Options, 5m)"
                  value={interval}
                  onChange={(value) => update({ interval: value })}
                  hidden={!hasField(values, 'interval')}
                  error={intervalError(interval)}
                  hint="Like 30m, 4h or 1d. Many lists ask you to load them only once an hour or less."
                />
              </>
            )}
            {isDynamic && (
              <Text size="xs" c="dimmed">
                It starts empty. In a firewall rule, choose this group under "Remember addresses in a dynamic group" to
                add addresses to it, and under Source or Destination to match them.
              </Text>
            )}
            {!isRemote && !isDynamic && (
              <ListField
                label="Members"
                required={!group && !canInclude(type)}
                placeholder={MEMBER_PLACEHOLDER[type]}
                suggestions={type === 'interface-group' ? interfaceNames : undefined}
                value={members}
                onChange={(value) => update({ members: value })}
                check={(member) => memberError(type, member)}
                error={
                  submitted && !group && members.length + includes.length === 0 && 'Enter at least one member.'
                }
              />
            )}
            {canInclude(type) && (existing.some((other) => other.name !== name) || includes.length > 0) && (
              <ListField
                label="Members of other groups"
                placeholder="none"
                suggestions={existing.map((other) => other.name).filter((other) => !includeError(name, other, existing))}
                value={includes}
                onChange={(value) => update({ includes: value })}
                check={(other) => includeError(name, other, existing)}
                hint="Everything in these groups counts as a member too, also what is added to them later."
              />
            )}
          </Stack>
        </Fieldset>
      )}
    </FormDrawer>
  )
}
