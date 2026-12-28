import { Text } from '@mantine/core'
import { useOnRequest } from '../../hooks/useOnRequest'
import { formatDuration } from '../../lib/formatDuration'
import { compareNames, compareNumbers, compareStrings } from '../../lib/sortable'
import { getDynamicGroupMembers, type DynamicGroupMember } from '../../lib/vyosApi'
import type { Column } from '../DataTable'
import FilteredTable from '../FilteredTable'
import LoadButton from '../LoadButton'
import Section from '../Section'

const columns: Column<DynamicGroupMember>[] = [
  { label: 'Address', render: ({ address }) => address, compare: (a, b) => compareNames(a.address, b.address), mono: true },
  { label: 'Group', render: ({ group }) => group, compare: (a, b) => compareStrings(a.group, b.group), mono: true },
  {
    label: 'Removed in',
    render: ({ expiresSeconds }) => (expiresSeconds === undefined ? 'stays' : formatDuration(expiresSeconds)),
    compare: (a, b) => compareNumbers(a.expiresSeconds ?? Infinity, b.expiresSeconds ?? Infinity) || 0,
  },
]

/** Who is in the dynamic groups with these `names` now. */
export default function DynamicGroups({ names }: { names: string[] }) {
  const members = useOnRequest(['dynamic-group-members'], getDynamicGroupMembers)

  return (
    <Section
      title="Dynamic groups"
      help="You can change these groups in the Config Tree."
      action={<LoadButton query={members} label="Show members" error="Failed to load the members." />}
    >
      <Text size="sm" c="dimmed" mb="xs">
        Firewall rules add addresses to: {names.join(', ')}
      </Text>
      {members.data && (
        <FilteredTable
          rows={members.data.members}
          rowKey={({ group, address }) => `${group} ${address}`}
          columns={columns}
          filterBy={({ group, address }) => [group, address]}
          filterPlaceholder="Part of an address or a group"
          empty="No addresses in these groups now."
        />
      )}
    </Section>
  )
}
