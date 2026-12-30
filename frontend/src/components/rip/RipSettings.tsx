import { Alert, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { ipAddressError, numberError, prefixError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import type { QueuedNode } from '../../lib/queuedRows'
import {
  blankNetworkDistance,
  RIP_NAMES,
  ripSettingsToOps,
  type Rip,
  type RipSettings as Settings,
  type RipVersion,
} from '../../lib/ripForm'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import PolicyNameField from '../PolicyNameField'
import RouteFilterFields from '../routing/RouteFilterFields'
import SelectField from '../SelectField'
import SettingsForm from '../SettingsForm'
import TextField from '../TextField'

const EXAMPLES = {
  rip: { network: '192.0.2.0/24', route: '198.51.100.0/24' },
  ripng: { network: '2001:db8:1::/64', route: '2001:db8:2::/48' },
}

const TIMERS = [
  { key: 'updateTimer', label: 'Announce every (seconds)', placeholder: '30', hint: undefined },
  {
    key: 'timeoutTimer',
    label: 'Route lost after (seconds)',
    placeholder: '180',
    hint: 'How long a route is used after it was announced last. Has to be several times longer than the time between announcements of the neighbors.',
  },
  {
    key: 'garbageTimer',
    label: 'Route forgotten after (seconds)',
    placeholder: '120',
    hint: 'How long a lost route is still announced as unreachable.',
  },
] as const

interface RipSettingsProps {
  version: RipVersion
  rip: QueuedNode<Rip>
}

export default function RipSettings({ version, rip }: RipSettingsProps) {
  const name = RIP_NAMES[version]
  const isRip = version === 'rip'
  const example = EXAMPLES[version]
  const interfaceNames = useInterfaceNames()
  const checkPrefix = (prefix: string) => prefixError(prefix, !isRip)

  return (
    <SettingsForm<Settings>
      target={name}
      long
      saved={rip}
      committed={rip.committed}
      toOps={(before, after) => ripSettingsToOps(version, before, after)}
    >
      {({ values, update, submitted, hasField }) => {
        const field = fieldOf({ values, update, hasField })
        return (
          <Stack gap="sm">
            <CheckField
              label="Announce a default route"
              {...field('defaultRoute')}
              hint="Tells the other routers to send all traffic without a better route here, even if this router has no default route itself."
            />
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Default metric"
                inputMode="numeric"
                placeholder="1"
                {...field('defaultMetric')}
                error={numberError(values.defaultMetric, 1, 16)}
                hint="For redistributed routes without a metric of their own. Each router on the way adds 1, and 16 means unreachable."
              />
              {isRip && (
                <SelectField
                  label="Version"
                  options={['1', '2']}
                  empty="Send 2, receive both"
                  {...field('ripVersion')}
                  hint="Version 1 is for very old devices. It knows neither passwords nor networks of other sizes than /8, /16 and /24."
                />
              )}
              <PolicyNameField
                label="Route map"
                node="route-map"
                {...field('routeMap')}
                hint={`Decides which of the routes from ${name} this router uses itself, and can change them. System › More › IP options has the same setting: use only one of them.`}
              />
            </SimpleGrid>

            <Fieldset legend="Passive interfaces">
              <Stack gap="xs">
                {isRip && (
                  <CheckField
                    label="All interfaces are passive"
                    value={values.passiveAll}
                    onChange={(passiveAll) => {
                      update('passiveAll', passiveAll)
                      if (passiveAll) update('passive', [])
                    }}
                    hint="Then only the neighbors below get announcements."
                  />
                )}
                {(!values.passiveAll || values.passive.length > 0) && (
                  <ListField
                    label="Interfaces"
                    placeholder="none"
                    suggestions={interfaceNames}
                    {...field('passive')}
                    hint="The router still accepts routes there, but announces none. For networks without other routers."
                  />
                )}
                {values.passiveAll && values.passive.length > 0 && (
                  <Alert color="yellow" py="xs">
                    All interfaces are passive already. Remove the single ones: newer versions of VyOS reject both together.
                  </Alert>
                )}
              </Stack>
            </Fieldset>

            <RouteFilterFields
              legend="Filters"
              ipv6={!isRip}
              {...field('filters')}
              submitted={submitted}
              unchecked={{ interfaces: true, prefixIn: isRip }}
              onlyInterfaces
            />

            <OptionalFieldset
              legend={isRip ? 'Networks and neighbors' : 'Networks'}
              empty={[values.networks, values.neighbors, values.routes, values.aggregates].every((list) => list.length === 0)}
            >
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <ListField
                  label="Networks"
                  placeholder={example.network}
                  {...field('networks')}
                  check={checkPrefix}
                  hint={`${name} also runs on all interfaces with an address in one of them.`}
                />
                {isRip && (
                  <ListField
                    label="Neighbors"
                    placeholder="192.0.2.2"
                    {...field('neighbors')}
                    check={(address) => ipAddressError(address, 'IPv4')}
                    hint="Routers that get the announcements directly, for networks without multicast, and also on passive interfaces."
                  />
                )}
                <ListField
                  label="Announce always"
                  placeholder={example.route}
                  {...field('routes')}
                  check={checkPrefix}
                  hint="Networks that this router announces even if it has no route to them."
                />
                {!isRip && (
                  <ListField
                    label="Summaries"
                    placeholder={example.route}
                    {...field('aggregates')}
                    check={checkPrefix}
                    hint="Announces such a network instead of the smaller ones in it, as long as there is one of those."
                  />
                )}
              </SimpleGrid>
            </OptionalFieldset>

            {isRip && (
              <OptionalFieldset legend="Distance" empty={!values.defaultDistance && values.distances.length === 0}>
                <Stack gap="xs">
                  <TextField
                    label="All routes"
                    inputMode="numeric"
                    placeholder="120"
                    {...field('defaultDistance')}
                    error={numberError(values.defaultDistance, 1, 255)}
                    hint="If several protocols know the same destination, the router uses the route with the lowest distance."
                  />
                  <EntriesField
                    legend="By neighbor"
                    entryName="network"
                    entries={values.distances}
                    onChange={(distances) => update('distances', distances)}
                    blank={blankNetworkDistance}
                  >
                    {(entry, change, isNew) => (
                      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                        <TextField
                          label="Neighbors in"
                          required={isNew}
                          disabled={!isNew}
                          placeholder="192.0.2.0/24"
                          value={entry.network}
                          onChange={(network) => change({ network })}
                          error={
                            entry.network.trim()
                              ? (prefixError(entry.network, false) ??
                                (values.distances.filter(({ network }) => network.trim() === entry.network.trim()).length > 1 &&
                                  'Already in the list.'))
                              : submitted && 'Enter a network.'
                          }
                          hint="The address of the neighbor that announces a route counts, not its destination."
                        />
                        <TextField
                          label="Distance"
                          inputMode="numeric"
                          placeholder="not set"
                          value={entry.distance}
                          onChange={(distance) => change({ distance })}
                          error={numberError(entry.distance, 1, 255)}
                          hint="Without it, the entry does nothing."
                        />
                        <PolicyNameField
                          label="Access list"
                          node="access-list"
                          ifMissing="VyOS doesn't check that."
                          value={entry.accessList}
                          onChange={(accessList) => change({ accessList })}
                          hint="VyOS saves it, but doesn't pass it on to its routing service. The distance applies to all routes of these neighbors."
                        />
                      </SimpleGrid>
                    )}
                  </EntriesField>
                </Stack>
              </OptionalFieldset>
            )}

            <OptionalFieldset legend="Timers" empty={TIMERS.every(({ key }) => !values[key])} folded="Default">
              <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
                {TIMERS.map(({ key, label, placeholder, hint }) => (
                  <TextField
                    key={key}
                    label={label}
                    inputMode="numeric"
                    placeholder={placeholder}
                    {...field(key)}
                    error={numberError(values[key], 5, 2147483647)}
                    hint={hint}
                  />
                ))}
              </SimpleGrid>
            </OptionalFieldset>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}
