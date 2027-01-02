import { Alert, SimpleGrid, Stack } from '@mantine/core'
import {
  blankInterfaceFilter,
  isFiltered,
  type InterfaceFilter,
  type RouteFilter,
  type RouteFilters,
} from '../../lib/routeFilterForm'
import EntriesField from '../EntriesField'
import InterfaceField from '../InterfaceField'
import OptionalFieldset from '../OptionalFieldset'
import PolicyNameField from '../PolicyNameField'

interface RouteFilterFieldsProps {
  /** Such as "Filters for IPv4". */
  legend: string
  ipv6: boolean
  value: RouteFilters
  onChange: (value: RouteFilters) => void
  submitted: boolean
  /** Where VyOS accepts a list that doesn't exist: for single interfaces, and
   * as the prefix list for what comes in on all of them. */
  unchecked?: { interfaces?: boolean; prefixIn?: boolean }
  /** Whether FRR ignores the lists for all interfaces, as it does for RIP. */
  onlyInterfaces?: boolean
}

const NOT_FILTERED = 'Until there is one, it filters nothing.'

/** The lists that decide which routes a routing protocol accepts and
 * announces. */
export default function RouteFilterFields({
  legend,
  ipv6,
  value,
  onChange,
  submitted,
  unchecked = {},
  onlyInterfaces = false,
}: RouteFilterFieldsProps) {
  const update = (changed: Partial<RouteFilters>) => onChange({ ...value, ...changed })

  const listFields = (
    filter: RouteFilter,
    change: (changed: Partial<RouteFilter>) => void,
    isUnchecked: (key: keyof RouteFilter) => boolean | undefined,
  ) => {
    const list = (key: keyof RouteFilter, label: string, isPrefixList: boolean) => (
      <PolicyNameField
        label={label}
        node={`${isPrefixList ? 'prefix-list' : 'access-list'}${ipv6 ? '6' : ''}`}
        ifMissing={isUnchecked(key) ? NOT_FILTERED : undefined}
        value={filter[key]}
        onChange={(name) => change({ [key]: name })}
      />
    )
    return (
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        {list('prefixIn', 'Prefix list, accepted routes', true)}
        {list('prefixOut', 'Prefix list, announced routes', true)}
        {list('accessIn', 'Access list, accepted routes', false)}
        {list('accessOut', 'Access list, announced routes', false)}
      </SimpleGrid>
    )
  }

  function interfaceError({ interface: name }: InterfaceFilter) {
    if (!name.trim()) return submitted && 'Enter an interface.'
    return (
      value.interfaces.filter((other) => other.interface.trim() === name.trim()).length > 1 && 'Already in the list. Enter another one.'
    )
  }

  const forAll = listFields(value, update, (key) => key === 'prefixIn' && unchecked.prefixIn)
  const { interfaces: _, ...listsForAll } = value

  return (
    <OptionalFieldset legend={legend} empty={!isFiltered(value)} folded="All routes are accepted and announced">
      <Stack gap="xs">
        {!onlyInterfaces && forAll}
        <EntriesField
          legend={onlyInterfaces ? 'For each interface' : 'Only for single interfaces'}
          entryName="interface"
          entries={value.interfaces}
          onChange={(interfaces) => update({ interfaces })}
          blank={blankInterfaceFilter}
        >
          {(entry, change, isNew) => (
            <Stack gap="xs">
              <InterfaceField
                label="Interface"
                required={isNew}
                locked={!isNew}
                placeholder="eth1"
                value={entry.interface}
                onChange={(name) => change({ interface: name })}
                error={interfaceError(entry)}
                hint={onlyInterfaces ? undefined : 'A route has to pass these lists and those for all interfaces.'}
              />
              {listFields(entry, change, () => unchecked.interfaces)}
            </Stack>
          )}
        </EntriesField>
        {onlyInterfaces && (
          <OptionalFieldset legend="For all interfaces" empty={!Object.values(listsForAll).some(Boolean)}>
            <Stack gap="xs">
              <Alert color="yellow" py="xs">
                These lists filter nothing: VyOS saves them, but its routing service lets all routes pass. Set the lists
                for each interface instead.
              </Alert>
              {forAll}
            </Stack>
          </OptionalFieldset>
        )}
      </Stack>
    </OptionalFieldset>
  )
}
