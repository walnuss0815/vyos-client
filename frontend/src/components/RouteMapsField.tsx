import { SimpleGrid } from '@mantine/core'
import { usePolicyNames } from '../hooks/usePolicyNames'
import { missingError } from '../lib/formFields'
import type { RouteMapOfProtocol } from '../lib/vrfForm'
import EntriesField from './EntriesField'
import SelectField from './SelectField'
import SuggestField from './SuggestField'

interface RouteMapsFieldProps {
  legend?: string
  entryName: string
  /** The routing protocols that VyOS accepts. */
  options: string[]
  entries: RouteMapOfProtocol[]
  onChange: (entries: RouteMapOfProtocol[]) => void
  submitted: boolean
  /** What a route map does here. */
  hint: string
  /** For an option that the router lacks, see fieldOf. */
  hidden?: boolean
}

/** A route map for each routing protocol, which filters what the router takes
 * over from it. */
export default function RouteMapsField({
  legend = 'Route maps',
  options,
  entries,
  submitted,
  hint,
  ...props
}: RouteMapsFieldProps) {
  const routeMaps = usePolicyNames()('route-map')

  return (
    <EntriesField
      legend={legend}
      entries={entries}
      blank={() => ({ protocol: '', routeMap: '' })}
      {...props}
    >
      {(entry, change, isNew) => (
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <SelectField
            label="Routes from"
            disabled={!isNew}
            options={options}
            labels={{ any: 'all sources' }}
            empty="Choose a source"
            value={entry.protocol}
            onChange={(protocol) => change({ protocol })}
            error={
              (submitted && !entry.protocol && 'Choose a source.') ||
              (entry.protocol &&
                entries.filter(({ protocol }) => protocol === entry.protocol).length > 1 &&
                'Already in the list.')
            }
          />
          <SuggestField
            label="Route map"
            required
            suggestions={routeMaps}
            value={entry.routeMap}
            onChange={(routeMap) => change({ routeMap })}
            error={
              (submitted && !entry.routeMap.trim() && 'Choose a route map.') ||
              missingError(entry.routeMap.trim(), routeMaps, 'route map')
            }
            hint={hint}
          />
        </SimpleGrid>
      )}
    </EntriesField>
  )
}
