import { Text } from '@mantine/core'
import { compareNames } from '../../lib/sortable'
import type { MulticastGroup } from '../../lib/vyosApi'

/** More would only be noise. */
const LIMIT = 50

interface MulticastGroupsProps {
  groups: MulticastGroup[]
  label: string
  /** What to say without any. */
  none: string
}

/** The multicast groups that devices want now, each once. */
export default function MulticastGroups({ groups, label, none }: MulticastGroupsProps) {
  const addresses = [...new Set(groups.map(({ address }) => address))].sort(compareNames)
  return (
    <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
      {addresses.length > 0 ? (
        <>
          {label}{' '}
          <Text span inherit ff="monospace">
            {addresses.slice(0, LIMIT).join(', ')}
          </Text>
          {addresses.length > LIMIT && ` and ${addresses.length - LIMIT} more`}
        </>
      ) : (
        none
      )}
    </Text>
  )
}
