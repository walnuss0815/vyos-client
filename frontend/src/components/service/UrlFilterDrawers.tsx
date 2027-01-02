import { Alert, SimpleGrid, Stack, Text } from '@mantine/core'
import { descriptionError, ipv4Error, quotesError } from '../../lib/fieldChecks'
import { fieldOf, keptEntries, missingError } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import { nextRuleNumber, ruleNumberError } from '../../lib/ruleNumbers'
import {
  blankFilterGroup,
  blankFilterPeriod,
  blankFilterRule,
  FILTER_DAYS,
  filterGroupNameError,
  filterGroupToOps,
  filterPeriodToOps,
  filterRuleToOps,
  redirectUrlError,
  timeRangeError,
  type FilterGroup,
  type FilterPeriod,
  type FilterRule,
} from '../../lib/serviceWebproxyFilterForm'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import EntryDrawer from '../EntryDrawer'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import TextField from '../TextField'
import UrlFilterFields from './UrlFilterFields'

const AREA = 'URL filter'
const UNUSED = 'VyOS stores these options, but the filter does not use them.'

const numbers = (rules: Queued<FilterRule>[]) => rules.map((rule) => ({ ...rule, number: rule.name }))
const namesOf = (entries: Queued<{ name: string }>[]) => keptEntries(entries).map(({ name }) => name)

interface RuleDrawerProps {
  rule?: FilterRule
  rules: Queued<FilterRule>[]
  groups: Queued<FilterGroup>[]
  periods: Queued<FilterPeriod>[]
  onClose: () => void
}

export function FilterRuleDrawer({ rule, rules, groups, periods, onClose }: RuleDrawerProps) {
  const groupNames = namesOf(groups)
  return (
    <EntryDrawer<FilterRule>
      noun="rule"
      area={AREA}
      entry={rule}
      blank={blankFilterRule(nextRuleNumber(numbers(rules)))}
      rows={rules}
      toOps={filterRuleToOps}
      nameLabel="Number"
      checkName={(number) => ruleNumberError(number, numbers(rules), 1024)}
      onClose={onClose}
    >
      {({ values, update, submitted }) => {
        const field = fieldOf({ values, update })
        const { sourceGroup, timePeriod, redirectUrl, log, safeSearch, allowAddresses } = values
        const other = keptEntries(rules).find(
          ({ name, sourceGroup: group }) => group && group === sourceGroup && name !== values.name.trim(),
        )
        return (
          <>
            <SelectField
              label="Group of devices"
              required
              options={groupNames}
              empty={groupNames.length > 0 ? 'Choose a group' : 'Add a group first'}
              {...field('sourceGroup')}
              error={
                missingError(sourceGroup, groupNames, 'group') ??
                (submitted && !sourceGroup && 'Choose a group.')
              }
            />
            <Text size="xs" c="dimmed">
              Only this rule counts for the group. What is blocked for all others is not blocked here, and websites without
              a name, such as http://192.0.2.1, are allowed.
            </Text>
            {other && (
              <Alert color="yellow" py="xs">
                Rule {other.name} is for this group too. Only the first of them counts.
              </Alert>
            )}
            <UrlFilterFields values={values} update={update} />
            <OptionalFieldset
              legend="Options without effect"
              empty={!timePeriod && !redirectUrl && log.length === 0 && !safeSearch && !allowAddresses}
            >
              <Stack gap="xs">
                <Text size="xs" c="dimmed">
                  {UNUSED} The rule always applies, and blocked websites lead to the page of the filter.
                </Text>
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <SelectField label="Time" options={namesOf(periods)} empty="Always" {...field('timePeriod')} />
                  <TextField
                    label="Page for blocked websites"
                    placeholder="that of the filter"
                    {...field('redirectUrl')}
                    error={redirectUrlError(redirectUrl)}
                  />
                </SimpleGrid>
                <CheckField label="Log what is blocked" value={log.length > 0} onChange={(on) => update('log', on ? ['all'] : [])} />
                <CheckField label="Safe search" {...field('safeSearch')} />
                <CheckField label="Allow websites without a name" {...field('allowAddresses')} />
              </Stack>
            </OptionalFieldset>
          </>
        )
      }}
    </EntryDrawer>
  )
}

interface GroupDrawerProps {
  group?: FilterGroup
  groups: Queued<FilterGroup>[]
  onClose: () => void
}

export function FilterGroupDrawer({ group, groups, onClose }: GroupDrawerProps) {
  return (
    <EntryDrawer<FilterGroup>
      noun="group"
      area={AREA}
      entry={group}
      blank={blankFilterGroup()}
      rows={groups}
      toOps={filterGroupToOps}
      namePlaceholder="kids"
      checkName={filterGroupNameError}
      onClose={onClose}
    >
      {({ values, update, submitted }) => {
        const field = fieldOf({ values, update })
        const { description, addresses, domains, users, ldapUsers, ldapAddresses } = values
        return (
          <>
            <TextField
              label="Description"
              data-autofocus={group ? true : undefined}
              {...field('description')}
              error={descriptionError(description)}
            />
            <ListField
              label="Addresses"
              required
              placeholder="192.168.1.0/24"
              {...field('addresses')}
              check={(address) => ipv4Error(address, { range: true })}
              error={submitted && addresses.length === 0 && 'Enter at least one address.'}
              hint="IPv4 addresses, networks or ranges like 192.168.1.20-192.168.1.29. Give the devices fixed addresses with reservations of the DHCP server."
            />
            <OptionalFieldset
              legend="Options without effect"
              empty={!users && [domains, ldapUsers, ldapAddresses].every((list) => list.length === 0)}
            >
              <Stack gap="xs">
                <Text size="xs" c="dimmed">
                  {UNUSED} Only addresses count.
                </Text>
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <TextField label="User names" {...field('users')} error={quotesError(users)} />
                  <ListField label="Domains of the devices" {...field('domains')} check={quotesError} />
                  <ListField label="LDAP search for users" commas {...field('ldapUsers')} check={quotesError} />
                  <ListField label="LDAP search for addresses" commas {...field('ldapAddresses')} check={quotesError} />
                </SimpleGrid>
              </Stack>
            </OptionalFieldset>
          </>
        )
      }}
    </EntryDrawer>
  )
}

interface PeriodDrawerProps {
  period?: FilterPeriod
  periods: Queued<FilterPeriod>[]
  onClose: () => void
}

export function FilterPeriodDrawer({ period, periods, onClose }: PeriodDrawerProps) {
  return (
    <EntryDrawer<FilterPeriod>
      noun="time"
      area={AREA}
      entry={period}
      blank={blankFilterPeriod()}
      rows={periods}
      toOps={filterPeriodToOps}
      namePlaceholder="school"
      onClose={onClose}
    >
      {({ values, update, submitted }) => {
        const { description, days } = values
        return (
          <>
            <TextField
              label="Description"
              data-autofocus={period ? true : undefined}
              value={description}
              onChange={(value) => update('description', value)}
              error={descriptionError(description)}
            />
            <EntriesField
              legend="Days"
              entryName="day"
              entries={days}
              onChange={(value) => update('days', value)}
              blank={() => ({ day: '', time: '' })}
            >
              {({ day, time }, change, isNew) => (
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <SelectField
                    label="Day"
                    required={isNew}
                    locked={!isNew}
                    options={FILTER_DAYS}
                    empty="Choose a day"
                    value={day}
                    onChange={(day) => change({ day })}
                    error={
                      day
                        ? days.filter((other) => other.day === day).length > 1 && 'Already in the list. Enter another one.'
                        : submitted && 'Choose a day.'
                    }
                  />
                  <TextField
                    label="From and to"
                    placeholder="all day"
                    value={time}
                    onChange={(time) => change({ time })}
                    error={timeRangeError(time)}
                    hint="Such as 08:00-16:30."
                  />
                </SimpleGrid>
              )}
            </EntriesField>
          </>
        )
      }}
    </EntryDrawer>
  )
}
