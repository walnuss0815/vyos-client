import { Alert, Anchor, Badge, Button, Fieldset, Group, SimpleGrid, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import CheckField from '../../components/CheckField'
import type { Column } from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import EntryList from '../../components/EntryList'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import Section from '../../components/Section'
import ServiceSwitch from '../../components/ServiceSwitch'
import { FilterGroupDrawer, FilterPeriodDrawer, FilterRuleDrawer } from '../../components/service/UrlFilterDrawers'
import UrlFilterFields from '../../components/service/UrlFilterFields'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { useWebproxyLists } from '../../hooks/useWebproxyLists'
import { child } from '../../lib/configTree'
import { countOf } from '../../lib/countOf'
import { numberError } from '../../lib/fieldChecks'
import { fileAddress } from '../../lib/filePaths'
import { fieldOf, keptEntries } from '../../lib/formFields'
import type { QueuedNode } from '../../lib/queuedRows'
import {
  filterGroupPath,
  filterPeriodPath,
  filterProblems,
  filterRulePath,
  LISTS_CRON,
  listsTaskName,
  listsTaskOf,
  listsTaskOps,
  parseFilterGroups,
  parseFilterPeriods,
  parseFilterRules,
  redirectUrlError,
  startUrlFilterOps,
  urlFilterPath,
  urlFilterToOps,
  type FilterGroup,
  type FilterPeriod,
  type FilterRule,
  type FilterValues,
} from '../../lib/serviceWebproxyFilterForm'
import { compareStrings } from '../../lib/sortable'
import { describeSchedule, parseTasks, taskPath } from '../../lib/systemTaskForm'
import { queueChanges } from '../../store/pendingChanges'

const NAME = 'URL filter'
const BLOCK_LOG = '/var/log/squid/blacklist.log'

const listsOf = ({ blockedDomains, blockedUrls, blockedWords, blockedCategories }: FilterRule) =>
  [
    countOf(blockedDomains.length, 'domain'),
    countOf(blockedUrls.length, 'page'),
    countOf(blockedWords.length, 'word'),
    ...blockedCategories,
  ]
    .filter(Boolean)
    .join(', ')

const ruleColumns: Column<FilterRule>[] = [
  { label: 'Rule', render: (rule) => rule.name, compare: (a, b) => Number(a.name) - Number(b.name), mono: true },
  { label: 'Group', render: (rule) => rule.sourceGroup || 'none', mono: true },
  { label: 'Blocks', render: listsOf },
  { label: 'Everything else', render: (rule) => (rule.defaultAction === 'block' ? 'blocked' : 'allowed') },
]

const groupColumns: Column<FilterGroup>[] = [
  { label: 'Name', render: (group) => group.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  { label: 'Addresses', render: (group) => group.addresses.join(', ') || 'none', mono: true },
  { label: 'Description', render: (group) => group.description },
]

const periodColumns: Column<FilterPeriod>[] = [
  { label: 'Name', render: (period) => period.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  { label: 'Days', render: (period) => period.days.map(({ day, time }) => `${day} ${time}`.trim()).join(', '), mono: true },
  { label: 'Description', render: (period) => period.description },
]

export default function UrlFilterPage() {
  const { webproxy, urlFilter, rows, loaded, isError } = useServiceConfig()
  const rules = rows(parseFilterRules, ({ name }) => filterRulePath(name))
  const groups = rows(parseFilterGroups, ({ name }) => filterGroupPath(name))
  const periods = rows(parseFilterPeriods, ({ name }) => filterPeriodPath(name))
  const problems = urlFilter.disabled ? [] : filterProblems(rules, groups)

  function groupWarning({ name }: FilterGroup) {
    const users = keptEntries(rules).filter(({ sourceGroup }) => sourceGroup === name)
    if (users.length === 0) return
    return `Still used by rule ${users.map((rule) => rule.name).join(', ')}. Without the group, the whole filter stops working and lets everything through.`
  }

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <Text size="sm" mb="md">
        Blocks websites for devices that use the proxy. Someone who opens a blocked website gets to a page of your choice
        only if the website is unencrypted. For all others, the browser just shows that it can&apos;t connect.
      </Text>
      {!webproxy.enabled ? (
        <EmptyState>
          The web proxy is off.{' '}
          <Anchor component={Link} to="/service/webproxy/settings" inherit>
            Switch it on
          </Anchor>{' '}
          first.
        </EmptyState>
      ) : (
        <ServiceSwitch
          name={NAME}
          path={urlFilterPath()}
          service={urlFilter}
          start={(onClose) => <FilterForm config={urlFilter} onClose={onClose} />}
        >
          {problems.length > 0 && (
            <Alert color="red" py="xs" title="The filter lets everything through">
              {problems.map((problem) => (
                <div key={problem}>{problem}</div>
              ))}
              VyOS accepts this without an error, but then nothing is blocked anymore, for anyone.
            </Alert>
          )}
          <Section title="For all devices without a rule">
            <FilterForm config={urlFilter} />
          </Section>
          <EntryList
            title="Groups of devices"
            help="For rules that only apply to some devices, such as those of children."
            noun="group"
            area={NAME}
            rows={groups}
            path={filterGroupPath}
            columns={groupColumns}
            warning={groupWarning}
            form={(group, onClose) => <FilterGroupDrawer group={group} groups={groups} onClose={onClose} />}
          />
          <EntryList
            title="Rules for groups"
            help="A device in a group is only filtered by the rule of its group, not by the lists above."
            noun="rule"
            area={NAME}
            rows={rules}
            path={filterRulePath}
            columns={ruleColumns}
            form={(rule, onClose) => (
              <FilterRuleDrawer rule={rule} rules={rules} groups={groups} periods={periods} onClose={onClose} />
            )}
          />
          <Alert color="yellow" py="xs">
            VyOS stores the times below, but the filter doesn&apos;t use them: a rule always applies, whatever its time
            says.
          </Alert>
          <EntryList
            title="Times"
            noun="time"
            area={NAME}
            rows={periods}
            path={filterPeriodPath}
            columns={periodColumns}
            form={(period, onClose) => <FilterPeriodDrawer period={period} periods={periods} onClose={onClose} />}
          />
        </ServiceSwitch>
      )}
    </LoadState>
  )
}

function FilterForm({ config, onClose }: { config: QueuedNode<FilterValues>; onClose?: () => void }) {
  return (
    <SettingsForm<FilterValues>
      target={NAME}
      saved={config}
      committed={config.committed}
      toOps={onClose ? startUrlFilterOps : urlFilterToOps}
      onClose={onClose}
      long
    >
      {({ values, update }) => {
        const field = fieldOf({ values, update })
        const { log, redirectUrl, updateHour } = values
        return (
          <Stack gap="sm">
            <UrlFilterFields values={values} update={update} lists={<DownloadedLists />} />
            <Fieldset legend="Options">
              <Stack gap="xs">
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <TextField
                    label="Page for blocked websites"
                    placeholder="block.vyos.net"
                    {...field('redirectUrl')}
                    error={redirectUrlError(redirectUrl)}
                    hint="Without http://. The default page no longer exists. The page must not be blocked itself: its name has to be an allowed domain if everything else is blocked."
                  />
                </SimpleGrid>
                <CheckField
                  label="Allow websites without a name"
                  {...field('allowAddresses')}
                  hint="Such as http://192.0.2.1. Otherwise they are blocked, even if the address is an allowed domain."
                />
                <CheckField
                  label="Log what is blocked"
                  value={log.length > 0}
                  onChange={(on) => update('log', on ? ['all'] : [])}
                  hint={`In ${BLOCK_LOG}. VyOS always logs all categories, also if only some are configured.`}
                />
                <CheckField
                  label="Safe search"
                  {...field('safeSearch')}
                  hint="Only changes unencrypted searches. All big search engines are encrypted today, so it does nothing there."
                />
                {log.length > 0 && !onClose && (
                  <Text size="xs">
                    <Anchor component={Link} to={fileAddress(BLOCK_LOG)} inherit>
                      Open the log of blocked websites
                    </Anchor>
                  </Text>
                )}
              </Stack>
            </Fieldset>
            <OptionalFieldset legend="Options without effect" empty={!updateHour}>
              <TextField
                label="Hour of the download"
                inputMode="numeric"
                placeholder="0"
                {...field('updateHour')}
                error={numberError(updateHour, 0, 23)}
                hint="VyOS stores this, but never downloads the categories on its own. Use the scheduled task above."
              />
            </OptionalFieldset>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}

/** Whether the categories are there, and how the router gets new ones. */
function DownloadedLists() {
  const { data: lists, isError } = useWebproxyLists()
  const { rows, data: system, loaded, isError: systemFailed } = useQueuedConfig('system')
  const tasks = rows(parseTasks, ({ name }) => taskPath(name))
  const task = listsTaskOf(keptEntries(tasks))
  const hasNoNameServer = system !== undefined && child(system.data, 'name-server') === undefined

  if (isError) return <LoadError>Failed to look for the downloaded lists.</LoadError>
  if (!lists) return null
  if (systemFailed) return <LoadError>Failed to load the scheduled tasks.</LoadError>
  const present = lists.categories.length > 0
  return (
    <Group gap="xs" justify="space-between">
      <Group gap="xs" className="min-w-0 flex-1 basis-80" wrap="nowrap" align="flex-start">
        <Badge color={present ? 'green' : 'gray'} className="shrink-0">
          {present ? 'Available' : 'Not downloaded'}
        </Badge>
        <Text size="xs">
          {present ? `${lists.categories.length} categories from ${lists.modified}. ` : ''}
          The lists come from the{' '}
          <Anchor href="https://dsi.ut-capitole.fr/blacklists/" target="_blank" rel="noreferrer" inherit>
            university of Toulouse
          </Anchor>
          , over an unencrypted connection, and need about 1 GB of disk space.{' '}
          {task ? (
            <>
              The{' '}
              <Anchor component={Link} to="/system/tasks" inherit>
                scheduled task {task.name}
              </Anchor>{' '}
              downloads new ones {task.cron === LISTS_CRON ? 'every Sunday at 4:30' : `(${describeSchedule(task)})`}.
            </>
          ) : (
            "VyOS doesn't download them on its own. Scheduled tasks can do it every Sunday at 4:30, or run update webproxy blacklists on the command line of the router now."
          )}
          {hasNoNameServer && ' For that, the router needs a DNS server under System > General.'}
        </Text>
      </Group>
      {!task && (
        <Button
          variant="default"
          disabled={!loaded}
          onClick={() =>
            queueChanges(listsTaskOps(tasks), { kind: 'new', text: `scheduled task ${listsTaskName(tasks)}` })
          }
        >
          Download every week
        </Button>
      )}
    </Group>
  )
}
