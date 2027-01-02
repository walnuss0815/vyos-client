import { SimpleGrid } from '@mantine/core'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useIsSince } from '../../hooks/useIsSince'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { numberError, prefixError } from '../../lib/fieldChecks'
import {
  blankMulticastRoute,
  blankMulticastWay,
  multicastRoutePath,
  multicastRouteToOps,
  parseMulticastRoutes,
  type MulticastRoute,
} from '../../lib/multicastRouteForm'
import { compareNames } from '../../lib/sortable'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import EntryDrawer from '../EntryDrawer'
import EntryList from '../EntryList'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

/** The static routes that only PIM uses, to find the way to a sender. */
export default function MulticastRoutes() {
  const { rows } = useQueuedConfig('protocols')
  const interfaceNames = useInterfaceNames()
  // When this changed exactly is not known.
  const isUsed = useIsSince(2026, 12)
  const routes = rows(parseMulticastRoutes, ({ name }) => multicastRoutePath(name))

  return (
    <EntryList<MulticastRoute>
      title="Static multicast routes"
      help={`The router only accepts multicast that arrives from the direction of its sender, which it looks up in the normal routes. Add a route here if multicast takes another way. Other traffic doesn't use it.${isUsed ? '' : ' This version of VyOS may ignore these routes.'}`}
      noun="multicast route"
      rows={routes}
      path={multicastRoutePath}
      columns={[
        {
          label: 'Senders',
          render: ({ name }) => name,
          compare: (a, b) => compareNames(a.name, b.name),
          mono: true,
        },
        {
          label: 'Arrives through',
          render: ({ ways }) =>
            ways
              .map(({ via, distance, disabled }) =>
                [via, distance && `distance ${distance}`, disabled && 'disabled'].filter(Boolean).join(', '),
              )
              .map((way) => (
                <span key={way} className="block">
                  {way}
                </span>
              )),
          mono: true,
        },
      ]}
      form={(route, onClose) => (
        <EntryDrawer
          noun="multicast route"
          entry={route}
          blank={blankMulticastRoute()}
          rows={routes}
          toOps={multicastRouteToOps}
          nameLabel="Address range of the senders"
          namePlaceholder="10.20.0.0/16"
          checkName={(name) => prefixError(name, false)}
          onClose={onClose}
        >
          {({ values, update, submitted }) => (
            <EntriesField
              legend="Arrives through"
              entryName="way"
              entries={values.ways}
              onChange={(ways) => update('ways', ways)}
              blank={blankMulticastWay}
              error={submitted && values.ways.length === 0 && 'Add at least one.'}
            >
              {(way, change, isNew) => {
                const via = way.via.trim()
                const isRepeated = values.ways.findIndex((other) => other.via.trim() === via) !== values.ways.indexOf(way)
                return (
                  <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                    <SuggestField
                      label="Router or interface"
                      // A new route starts with an empty way.
                      locked={!!route && !isNew}
                      placeholder="192.0.2.1 or wg0"
                      suggestions={interfaceNames}
                      value={way.via}
                      onChange={(value) => change({ via: value })}
                      error={via ? isRepeated && 'Already in the list. Enter another one.' : submitted && 'Fill this in, or remove the entry.'}
                      hint="The IPv4 address of the next router, or an interface."
                    />
                    <TextField
                      label="Distance"
                      inputMode="numeric"
                      placeholder="1"
                      value={way.distance}
                      onChange={(distance) => change({ distance })}
                      error={numberError(way.distance, 1, 255)}
                      hint="The lowest one counts, the others only if it fails."
                    />
                    <CheckField label="Disabled" value={way.disabled} onChange={(disabled) => change({ disabled })} />
                  </SimpleGrid>
                )
              }}
            </EntriesField>
          )}
        </EntryDrawer>
      )}
    />
  )
}
