import { Alert, Anchor, Badge, Button, Code, Group, Paper, SimpleGrid, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import { AreaHelp } from '../../components/AreaLayout'
import BusyButton from '../../components/BusyButton'
import EntriesField from '../../components/EntriesField'
import EntryNameField from '../../components/EntryNameField'
import ListField from '../../components/ListField'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { useSuricataRules } from '../../hooks/useSuricataRules'
import { child } from '../../lib/configTree'
import { quotesError } from '../../lib/fieldChecks'
import { fileAddress } from '../../lib/filePaths'
import { fieldOf, keptEntries } from '../../lib/formFields'
import type { QueuedNode } from '../../lib/queuedRows'
import {
  blankGroup,
  groupNameError,
  groupReferenceError,
  hasUsualGroups,
  HOME_GROUP,
  logPath,
  memberNetworkError,
  memberPortError,
  missingGroups,
  SURICATA_LOG_TYPES,
  suricataPath,
  suricataToOps,
  UPDATE_CRON,
  updateTaskOf,
  updateTaskOps,
  USUAL_ADDRESS_GROUPS,
  USUAL_PORT_GROUPS,
  type SuricataGroup,
  type SuricataValues,
} from '../../lib/serviceSuricataForm'
import { describeSchedule, freeTaskName, parseTasks, taskPath } from '../../lib/systemTaskForm'
import { queueChanges } from '../../store/pendingChanges'

const NAME = 'Suricata'

export default function SuricataPage() {
  const { suricata, loaded, isError } = useServiceConfig()

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <Stack gap="md">
        <AreaHelp text="Suricata watches the traffic and logs what looks like an attack, but blocks nothing. With all rules it needs more than 1 GB of memory and processor time for each packet." />
        <ServiceSwitch
          name={NAME}
          path={suricataPath()}
          service={suricata}
          start={(onClose) => (
            <SuricataForm
              config={suricata}
              suggested={{ ...suricata, addressGroups: USUAL_ADDRESS_GROUPS, portGroups: USUAL_PORT_GROUPS }}
              onClose={onClose}
            />
          )}
        >
          {suricata.committed.enabled && (
            <Alert color="yellow" py="xs">
              Suricata only watches the traffic and logs what looks like an attack. It blocks nothing.
            </Alert>
          )}
          <Rules running={suricata.committed.enabled} />
          <Section title="Settings">
            <SuricataForm config={suricata} results={suricata.committed.enabled ? suricata.committed : undefined} />
          </Section>
        </ServiceSwitch>
      </Stack>
    </LoadState>
  )
}

/** The scheduled task that downloads the rules, if there is one. */
function useRulesTask() {
  const { rows, data: system, loaded, isError } = useQueuedConfig('system')
  const tasks = rows(parseTasks, ({ name }) => taskPath(name))
  return {
    task: updateTaskOf(keptEntries(tasks)),
    newName: freeTaskName('suricata-rules', tasks),
    hasNoNameServer: system !== undefined && child(system.data, 'name-server') === undefined,
    loaded,
    isError,
  }
}

/** The button that sets up the download of the rules, which doesn't need to know if there are any. */
function DownloadEveryNight() {
  const { task, newName, loaded, isError } = useRulesTask()
  if (task) return null
  return (
    <Stack gap="xs" align="flex-start">
      <Button
        variant="default"
        disabled={!loaded}
        onClick={() => queueChanges(updateTaskOps(newName), { kind: 'new', text: `scheduled task ${newName}` })}
      >
        Download every night
      </Button>
      {isError && <LoadError>Failed to load the scheduled tasks, so the download can't be set up.</LoadError>}
    </Stack>
  )
}

/** Where the results are, or the way to them. */
function ResultsLink({ config }: { config: SuricataValues }) {
  const path = logPath(config)
  if (path && !/^\/(config|var\/log)\//.test(path)) {
    return (
      <Text size="xs">
        The results are in <Code>{path}</Code>.
      </Text>
    )
  }
  return (
    <Text size="xs">
      <Anchor component={Link} to={path ? fileAddress(path) : '/logs'} inherit>
        Open the results
      </Anchor>
    </Text>
  )
}

/** Whether there are rules, and how the router gets new ones. The button to set up the download is here also
 * before the first commit, and doesn't need the check of the rules. */
function Rules({ running }: { running: boolean }) {
  const rules = useSuricataRules(running)
  const { task, hasNoNameServer } = useRulesTask()
  const taskSentence = (
    <>
      {task ? (
        <>
          The{' '}
          <Anchor component={Link} to="/system/tasks" inherit>
            scheduled task {task.name}
          </Anchor>{' '}
          downloads new ones {task.cron === UPDATE_CRON ? 'every night at 4:30' : `(${describeSchedule(task)})`}.
        </>
      ) : (
        'No scheduled task downloads new ones.'
      )}
      {hasNoNameServer && ' For that, the router needs a DNS server under System > General.'}
    </>
  )

  return (
    <Section
      title="Rules"
      help="They describe known attacks and come from Emerging Threats Open, a free list on the internet. VyOS doesn't download new ones on its own, and a failed download gives no error."
      action={
        running && (
          <BusyButton variant="default" loading={rules.isFetching} onClick={() => void rules.refetch()}>
            Refresh
          </BusyButton>
        )
      }
    >
      <Stack gap="xs" align="flex-start">
        {running && (
          <LoadState loaded={rules.data !== undefined} isError={rules.isError} error="Failed to check the rules.">
            {rules.data && (
              <Paper withBorder px="md" py="xs" className="self-stretch">
                <Group gap="xs" wrap="nowrap" align="flex-start">
                  <Badge color={rules.data.present ? 'green' : 'yellow'} className="shrink-0">
                    {rules.data.present ? 'Available' : 'Missing'}
                  </Badge>
                  <Text size="sm">
                    {rules.data.present
                      ? `Last changed: ${rules.data.modified}. `
                      : 'Without downloaded rules, Suricata finds almost nothing. '}
                    {taskSentence}
                  </Text>
                </Group>
              </Paper>
            )}
          </LoadState>
        )}
        {/* Before the first commit, there is no state, but the task is still to be seen. */}
        {!running && task && <Text size="sm">{taskSentence}</Text>}
        <DownloadEveryNight />
      </Stack>
    </Section>
  )
}

interface SuricataFormProps {
  config: QueuedNode<SuricataValues>
  /** The values that the form starts with, if not those of `config`. */
  suggested?: SuricataValues
  /** What is on the router, if Suricata runs: where its results are. */
  results?: SuricataValues
  onClose?: () => void
}

function SuricataForm({ config, suggested, results, onClose }: SuricataFormProps) {
  const interfaceNames = useInterfaceNames()
  return (
    <SettingsForm<SuricataValues>
      target={NAME}
      saved={suggested ?? config}
      committed={suggested ?? config.committed}
      // The suggested values are not on the router either.
      toOps={(before, after) =>
        before === suggested && after === suggested ? [] : suricataToOps(suggested ? config : before, after)
      }
      onClose={onClose}
      long
    >
      {({ values, update, submitted }) => {
        const field = fieldOf({ values, update })
        const { interfaces, addressGroups, portGroups, logTypes } = values
        const home = addressGroups.find(({ name }) => name === HOME_GROUP)
        // With other groups in it, it is easier to understand among the groups.
        const showHome = home !== undefined && home.groups.length === 0
        const otherGroups = showHome ? addressGroups.filter((group) => group !== home) : addressGroups
        const isUsual = hasUsualGroups(values)

        return (
          <Stack gap="sm">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <ListField
                label="Interfaces"
                required
                placeholder="eth0"
                suggestions={interfaceNames}
                {...field('interfaces')}
                error={submitted && interfaces.length === 0 && 'Enter at least one interface.'}
                hint="Where Suricata watches the traffic. Behind NAT, the interface to your own network shows which device it was."
              />
              {showHome && (
                <ListField
                  label="Your own networks"
                  required={!!onClose}
                  value={home.members}
                  onChange={(members) =>
                    update(
                      'addressGroups',
                      addressGroups.map((group) => (group === home ? { ...home, members } : group)),
                    )
                  }
                  check={memberNetworkError}
                  error={onClose && submitted && home.members.length === 0 && 'Enter at least one network.'}
                  hint="Rules tell attacks from outside and from inside apart with them. In the rules, this is the group home-net."
                />
              )}
            </SimpleGrid>

            <OptionalFieldset
              legend="Groups for the rules"
              help="Rules use these names, such as http-servers. If one is missing, Suricata refuses all downloaded rules."
              empty={isUsual}
              folded="The usual ones, which the downloaded rules need"
            >
              <Stack gap="xs">
                <GroupList
                  legend="Networks"
                  noun="network group"
                  memberLabel="Addresses and networks"
                  checkMember={memberNetworkError}
                  groups={otherGroups}
                  all={addressGroups}
                  usual={USUAL_ADDRESS_GROUPS}
                  onChange={(groups) => update('addressGroups', showHome ? [home, ...groups] : groups)}
                  submitted={submitted}
                />
                <GroupList
                  legend="Ports"
                  noun="port group"
                  memberLabel="Ports"
                  checkMember={memberPortError}
                  groups={portGroups}
                  all={portGroups}
                  usual={USUAL_PORT_GROUPS}
                  onChange={(groups) => update('portGroups', groups)}
                  submitted={submitted}
                />
              </Stack>
            </OptionalFieldset>

            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <SelectField
                label="Log"
                options={['regular', 'syslog']}
                labels={{ regular: 'A file of its own', syslog: 'The system log, for the Logs page' }}
                empty="Default (a file of its own)"
                {...field('logDestination')}
                hint="With the system log, the Logs page shows the results. VyOS keeps ten old files of about 10 MB each, and many entries push others out of the log."
              />
              {values.logDestination !== 'syslog' && (
                <TextField
                  label="File"
                  placeholder="eve.json"
                  {...field('logFile')}
                  error={quotesError(values.logFile)}
                  hint="In /var/log/suricata, unless it starts with /."
                />
              )}
              <ListField
                label="What to log"
                placeholder="alert"
                suggestions={SURICATA_LOG_TYPES}
                {...field('logTypes')}
                check={(type) => (SURICATA_LOG_TYPES.includes(type) ? undefined : 'Suricata has no such type.')}
                hint="alert is what the rules find. The others log all traffic of a kind, such as every DNS question, and need much space."
              />
            </SimpleGrid>
            {results && <ResultsLink config={results} />}
            {logTypes.length > 0 && !logTypes.includes('alert') && (
              <Alert color="yellow" py="xs">
                Without alert, Suricata doesn&apos;t log what the rules find.
              </Alert>
            )}
          </Stack>
        )
      }}
    </SettingsForm>
  )
}

interface GroupListProps {
  legend: string
  noun: string
  memberLabel: string
  checkMember: (value: string) => string | undefined
  groups: SuricataGroup[]
  /** Also with those that are not in the list. */
  all: SuricataGroup[]
  usual: SuricataGroup[]
  onChange: (groups: SuricataGroup[]) => void
  submitted: boolean
}

function GroupList({
  legend,
  noun,
  memberLabel,
  checkMember,
  groups,
  all,
  usual,
  onChange,
  submitted,
}: GroupListProps) {
  const missing = missingGroups(usual, all)
  const names = all.map(({ name }) => name.trim())
  return (
    <Stack gap={4}>
      <EntriesField
        legend={legend}
        entryName={noun}
        entries={groups}
        onChange={onChange}
        blank={blankGroup}
        error={all.length === 0 && 'VyOS needs at least one.'}
      >
        {({ name, members, groups: references }, change, isNew) => (
          <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
            <EntryNameField
              names={names}
              value={name}
              onChange={(name) => change({ name })}
              isNew={isNew}
              submitted={submitted}
              placeholder="ftp-servers"
              check={groupNameError}
            />
            <ListField
              label={memberLabel}
              value={members}
              onChange={(members) => change({ members })}
              check={checkMember}
              hint="With ! in front, everything but this."
            />
            <ListField
              label="Other groups"
              value={references}
              onChange={(groups) => change({ groups })}
              suggestions={names.filter((other) => other && other !== name.trim())}
              check={(other) => groupReferenceError(name, other, all)}
            />
          </SimpleGrid>
        )}
      </EntriesField>
      {missing.length > 0 && (
        <Group gap="xs">
          <Text size="xs" c="dimmed">
            Missing of the usual ones: {missing.map(({ name }) => name).join(', ')}.
          </Text>
          <Button variant="default" size="compact-xs" onClick={() => onChange([...groups, ...missing])}>
            Add the usual {noun}s
          </Button>
        </Group>
      )}
    </Stack>
  )
}
