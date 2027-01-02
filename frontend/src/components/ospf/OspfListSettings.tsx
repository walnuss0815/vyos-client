import { Alert, SimpleGrid, Stack, Text } from '@mantine/core'
import { ipAddressError, numberError, prefixError } from '../../lib/fieldChecks'
import { fieldOf, type FormState } from '../../lib/formFields'
import type { OspfSettings } from '../../lib/ospfSettingsForm'
import OptionGroup from '../bgp/OptionGroup'
import CheckField from '../CheckField'
import CheckGroupField from '../CheckGroupField'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import PolicyNameField from '../PolicyNameField'
import TextField from '../TextField'

type Form = FormState<OspfSettings>

const COLUMNS = { base: 1, xs: 2 }

/** One route instead of many redistributed ones. */
export function Summaries(form: Form) {
  const { values, update, submitted } = form
  return (
    <OptionGroup legend="Summaries of redistributed routes" values={values} keys={['summaries', 'summaryDelay']}>
      <EntriesField
        legend="Summaries"
        entryName="summary"
        entries={values.summaries}
        onChange={(summaries) => update('summaries', summaries)}
        blank={() => ({ prefix: '', tag: '', hidden: false })}
      >
        {(summary, change, isNew) => (
          <Stack gap="xs">
            <SimpleGrid cols={COLUMNS} spacing="xs">
              <EntryNameField
                label="Prefix"
                names={values.summaries.map(({ prefix }) => prefix)}
                value={summary.prefix}
                onChange={(prefix) => change({ prefix })}
                isNew={isNew}
                submitted={submitted}
                placeholder="10.0.0.0/8"
                check={(prefix) =>
                  prefix === '0.0.0.0/0'
                    ? 'VyOS ignores the default route here. Use “Announce a default route” instead.'
                    : prefixError(prefix, false)
                }
                hint="Announced once instead of all redistributed routes in it, while there is at least one."
              />
              <TextField
                label="Tag"
                inputMode="numeric"
                placeholder="none"
                value={summary.tag}
                onChange={(tag) => change({ tag })}
                error={
                  summary.hidden && summary.tag.trim()
                    ? 'Leave this empty for routes that are not announced.'
                    : numberError(summary.tag, 1, 4294967295)
                }
                hint="A number that route maps of other routers can match."
              />
            </SimpleGrid>
            <CheckField
              label="Don't announce"
              value={summary.hidden}
              onChange={(hidden) => change({ hidden })}
              hint="Hides the routes in it. If you delete such an entry, the router announces the summary until the next commit that changes its routing."
            />
          </Stack>
        )}
      </EntriesField>
      <TextField
        label="Wait for more routes (seconds)"
        inputMode="numeric"
        placeholder="5"
        {...fieldOf(form)('summaryDelay')}
        error={numberError(values.summaryDelay, 5, 1800)}
        hint="Before a summary is announced or changed."
      />
    </OptionGroup>
  )
}

const FILTER_SOURCES = ['bgp', 'connected', 'isis', 'kernel', 'rip', 'static']

/** Access lists for redistributed routes. */
export function RouteFilters({ values, update, submitted }: Form) {
  const { filters } = values
  const twice = FILTER_SOURCES.filter((source) => filters.filter(({ sources }) => sources.includes(source)).length > 1)

  function listError(list: string) {
    if (!list.trim()) return submitted && 'Enter the number of an access list.'
    if (filters.filter((other) => other.list.trim() === list.trim()).length > 1) return 'Already in the list. Enter another one.'
    return numberError(list, 0, 4294967295)
  }

  return (
    <OptionGroup legend="Filters for redistributed routes" values={values} keys={['filters']}>
      <Text size="xs" c="dimmed">
        A route map under Redistribution can do the same and more.
      </Text>
      <EntriesField
        legend="Filters"
        entryName="filter"
        entries={filters}
        onChange={(changed) => update('filters', changed)}
        blank={() => ({ list: '', sources: [] })}
      >
        {(filter, change, isNew) => (
          <Stack gap="xs">
            <PolicyNameField
              label="Access list"
              node="access-list"
              required={isNew}
              locked={!isNew}
              placeholder="10"
              ifMissing="Until there is one, nothing is filtered."
              value={filter.list}
              onChange={(list) => change({ list })}
              error={listError(filter.list)}
            />
            <CheckGroupField
              label="Routes from"
              options={FILTER_SOURCES}
              value={filter.sources}
              onChange={(sources) => change({ sources })}
            />
          </Stack>
        )}
      </EntriesField>
      {twice.length > 0 && (
        <Alert color="yellow" py="xs">
          Only one filter works for each source: {twice.join(', ')} {twice.length === 1 ? 'is' : 'are'} in several.
        </Alert>
      )}
    </OptionGroup>
  )
}

/** Neighbors that OSPF can't find on its own. */
export function FixedNeighbors({ values, update, submitted }: Form) {
  return (
    <OptionGroup legend="Neighbors with a fixed address" values={values} keys={['neighbors']}>
      <Text size="xs" c="dimmed">
        For interfaces with the network type non-broadcast, on which routers can&apos;t find each other.
      </Text>
      <EntriesField
        legend="Neighbors"
        entryName="neighbor"
        entries={values.neighbors}
        onChange={(neighbors) => update('neighbors', neighbors)}
        blank={() => ({ address: '', priority: '', pollInterval: '' })}
      >
        {(neighbor, change, isNew) => (
          <SimpleGrid cols={COLUMNS} spacing="xs">
            <EntryNameField
              label="Address"
              names={values.neighbors.map(({ address }) => address)}
              value={neighbor.address}
              onChange={(address) => change({ address })}
              isNew={isNew}
              submitted={submitted}
              placeholder="192.0.2.2"
              check={(address) => ipAddressError(address, 'IPv4')}
            />
            <TextField
              label="Priority"
              inputMode="numeric"
              placeholder="0"
              value={neighbor.priority}
              onChange={(priority) => change({ priority })}
              error={numberError(neighbor.priority, 0, 255)}
              hint="Has to be above 0 if the neighbor can become the designated router."
            />
            <TextField
              label="Ask again every (seconds)"
              inputMode="numeric"
              placeholder="60"
              value={neighbor.pollInterval}
              onChange={(pollInterval) => change({ pollInterval })}
              error={numberError(neighbor.pollInterval, 1, 65535)}
              hint="While it doesn't answer."
            />
          </SimpleGrid>
        )}
      </EntriesField>
    </OptionGroup>
  )
}
