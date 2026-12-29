import { Alert, Anchor, Badge, Button, Group, Paper, SimpleGrid, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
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
import StatusPanel from '../../components/StatusPanel'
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
        <Alert color="yellow" py="xs">
          Suricata only watches the traffic and writes what looks like an attack to a log. On VyOS, it blocks nothing.
          With all rules it needs more than 1 GB of memory, and processor time for each packet. VyOS 2025.11 does not
          have it yet.
        </Alert>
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
          <Rules running={suricata.committed.enabled} />
          {suricata.committed.enabled && <Results config={suricata.committed} />}
          <Section title="Settings">
            <SuricataForm config={suricata} />
          </Section>
        </ServiceSwitch>
      </Stack>
    </LoadState>
  )
}

/** Whether there are rules, and how the router gets new ones. */
function Rules({ running }: { running: boolean }) {
  const rules = useSuricataRules(running)
  const { rows, data: system, loaded, isError: systemFailed } = useQueuedConfig('system')
  const tasks = rows(parseTasks, ({ name }) => taskPath(name))
  const task = updateTaskOf(keptEntries(tasks))
  const newName = freeTaskName('suricata-rules', tasks)
  const hasNoNameServer = system !== undefined && child(system.data, 'name-server') === undefined

  return (
    <StatusPanel
      query={rules}
      title="Rules"
      help="They describe known attacks, and come from Emerging Threats Open, a free list on the internet. If a download fails, VyOS keeps the old rules or uses the few that are part of Suricata, without an error."
      error="Failed to check the rules."
      notRunning={!running && 'Suricata starts with the next commit.'}
    >
      {({ present, modified }) => (
        <Paper withBorder px="md" py="xs">
          <Group gap="xs" justify="space-between">
            <Group gap="xs" className="min-w-0 flex-1 basis-80" wrap="nowrap" align="flex-start">
              <Badge color={present ? 'green' : 'yellow'} className="shrink-0">
                {present ? 'Available' : 'Missing'}
              </Badge>
              <Text size="sm">
                {present ? `Last changed: ${modified}. ` : 'Without downloaded rules, Suricata finds almost nothing. '}
                {task ? (
                  <>
                    The{' '}
                    <Anchor component={Link} to="/system/more/tasks" inherit>
                      scheduled task {task.name}
                    </Anchor>{' '}
                    downloads new ones{' '}
                    {task.cron === UPDATE_CRON ? 'every night at 4:30' : `(${describeSchedule(task)})`}.
                  </>
                ) : (
                  "VyOS doesn't download any on its own. A scheduled task can do it every night at 4:30, or run update suricata on the command line of the router now."
                )}
                {hasNoNameServer && ' For that, the router needs a DNS server under System > General.'}
              </Text>
            </Group>
            {!task && (
              <Button
                variant="default"
                disabled={!loaded}
                onClick={() => queueChanges(updateTaskOps(newName), { kind: 'new', text: `scheduled task ${newName}` })}
              >
                Download every night
              </Button>
            )}
          </Group>
          {systemFailed && <LoadError>Failed to load the scheduled tasks.</LoadError>}
        </Paper>
      )}
    </StatusPanel>
  )
}

function Results({ config }: { config: SuricataValues }) {
  const path = logPath(config)
  return (
    <Section title="Results">
      <Paper withBorder px="md" py="xs">
        <Text size="sm">
          {path ? (
            <>
              Suricata writes to{' '}
              <Anchor component={Link} to={fileAddress(path)} inherit>
                {path}
              </Anchor>
              {!/^\/(config|var\/log)\//.test(path) && ", which the Files page can't open"}. To see it on the Logs page
              instead, change the log below to the system log.
            </>
          ) : (
            <>
              They are in the system log. Open the{' '}
              <Anchor component={Link} to="/logs" inherit>
                Logs page
              </Anchor>{' '}
              and search for suricata.
            </>
          )}
        </Text>
      </Paper>
    </Section>
  )
}

interface SuricataFormProps {
  config: QueuedNode<SuricataValues>
  /** The values that the form starts with, if not those of `config`. */
  suggested?: SuricataValues
  onClose?: () => void
}

function SuricataForm({ config, suggested, onClose }: SuricataFormProps) {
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
              empty={isUsual}
              folded="The usual ones, which the downloaded rules need"
            >
              <Stack gap="xs">
                <Text size="xs" c="dimmed">
                  Rules use these names, such as http-servers. If one that they need is missing, Suricata refuses all
                  downloaded rules.
                </Text>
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
                hint="VyOS keeps ten old files of about 10 MB each. Many entries push others out of the system log."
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
