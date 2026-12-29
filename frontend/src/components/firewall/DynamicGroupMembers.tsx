import { formatDuration } from '../../lib/formatDuration'
import { compareNames, compareNumbers, compareStrings } from '../../lib/sortable'
import type { DynamicGroupMember } from '../../lib/vyosApi'
import type { Column } from '../DataTable'
import FilteredTable from '../FilteredTable'

const columns: Column<DynamicGroupMember>[] = [
  { label: 'Address', render: ({ address }) => address, compare: (a, b) => compareNames(a.address, b.address), mono: true },
  { label: 'Group', render: ({ group }) => group, compare: (a, b) => compareStrings(a.group, b.group), mono: true },
  {
    label: 'Removed in',
    render: ({ expiresSeconds }) => (expiresSeconds === undefined ? 'stays' : formatDuration(expiresSeconds)),
    compare: (a, b) => compareNumbers(a.expiresSeconds ?? Infinity, b.expiresSeconds ?? Infinity) || 0,
  },
]

/** Who is in the dynamic groups now. */
export default function DynamicGroupMembers({ members }: { members: DynamicGroupMember[] }) {
  return (
    <div className="mt-2">
      <FilteredTable
        rows={members}
        rowKey={({ group, address }) => `${group} ${address}`}
        columns={columns}
        filterBy={({ group, address }) => [group, address]}
        filterPlaceholder="Part of an address or a group"
        empty="No addresses in these groups now."
      />
    </div>
  )
}
