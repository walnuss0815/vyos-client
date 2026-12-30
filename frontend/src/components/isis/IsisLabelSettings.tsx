import { Alert, Group, SimpleGrid, Stack } from '@mantine/core'
import { useInterfaceNamesIn } from '../../hooks/useInterfaceNamesIn'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { child, childEntries } from '../../lib/configTree'
import { ipAddressError, numberError, prefixError } from '../../lib/fieldChecks'
import { fieldOf, type FormState } from '../../lib/formFields'
import { ISIS_LEVEL_NAMES, ISIS_LEVELS } from '../../lib/isisForm'
import {
  blankIsisSegment,
  PRIORITIES,
  segmentValueError,
  tiebreakerErrors,
  type IsisSettings,
} from '../../lib/isisSettingsForm'
import OptionGroup from '../bgp/OptionGroup'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import FlagSelectField from '../FlagSelectField'
import OptionalFieldset from '../OptionalFieldset'
import { LabelBlockFields } from '../ospf/OspfLabelSettings'
import PolicyNameField from '../PolicyNameField'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

const COLUMNS = { base: 1, xs: 2 }

type Form = FormState<IsisSettings>

export function Labels({ committed, ...form }: Form & { committed: IsisSettings }) {
  const { values, update, submitted } = form
  const field = fieldOf(form)
  return (
    <OptionGroup
      legend="Segment routing (MPLS)"
      values={values}
      keys={['labelDepth', 'globalLow', 'globalHigh', 'localLow', 'localHigh', 'segments']}
    >
      <LabelBlockFields {...form} committed={committed} />
      <TextField
        label="Labels in a packet, at most"
        inputMode="numeric"
        placeholder="not announced"
        {...field('labelDepth')}
        error={numberError(values.labelDepth, 1, 16)}
        hint="How many this router can handle. MPLS also has to be on for the interfaces."
      />
      <EntriesField
        legend="Prefixes"
        entryName="prefix"
        entries={values.segments}
        onChange={(segments) => update('segments', segments)}
        blank={blankIsisSegment}
      >
        {(segment, change, isNew) => (
          <Stack gap="xs">
            <EntryNameField
              label="Prefix"
              names={values.segments.map(({ prefix }) => prefix)}
              value={segment.prefix}
              onChange={(prefix) => change({ prefix })}
              isNew={isNew}
              submitted={submitted}
              placeholder="10.255.0.1/32"
              check={(prefix) => prefixError(prefix, prefix.includes(':'))}
              hint="Usually the address of the loopback interface."
            />
            <SimpleGrid cols={COLUMNS} spacing="xs">
              <SelectField
                label="Label"
                options={['absolute']}
                labels={{ absolute: 'The number itself' }}
                empty="First label for all routers plus the number"
                value={segment.kind === 'absolute' ? 'absolute' : ''}
                onChange={(kind) => change({ kind: kind === 'absolute' ? 'absolute' : 'index' })}
              />
              <TextField
                label="Number"
                required
                inputMode="numeric"
                placeholder={segment.kind === 'index' ? '1' : '16001'}
                value={segment.value}
                onChange={(value) => change({ value })}
                error={
                  segmentValueError(segment, values) ??
                  (!segment.value.trim() && (submitted || segment.explicitNull || segment.keepLabel) && 'Enter a number.')
                }
                hint="Each prefix in the network needs another one."
              />
            </SimpleGrid>
            <FlagSelectField
              label="Label on the last hop"
              choices={{ 'Explicit null': ['explicitNull'], 'Stays on the packet': ['keepLabel'] }}
              values={{ explicitNull: segment.explicitNull, keepLabel: segment.keepLabel }}
              onChange={change}
              empty="Default (already removed)"
            />
          </Stack>
        )}
      </EntriesField>
    </OptionGroup>
  )
}

const SRV6_FIELDS = [
  { key: 'maxSegmentsLeft', label: 'Segments left, at most', placeholder: '3' },
  { key: 'maxEndPop', label: 'Segments when it removes them, at most', placeholder: '3' },
  { key: 'maxEncaps', label: 'Segments that it adds, at most', placeholder: '2' },
  { key: 'maxEndD', label: 'Segments when it unpacks, at most', placeholder: '5' },
] as const

export function Srv6({ vrf, ...form }: Form & { vrf: string }) {
  const { values } = form
  const field = fieldOf(form)
  const { names } = useInterfaceNamesIn(vrf)
  const { locators } = useQueuedConfig('protocols').node(
    (protocols) => ({
      locators: childEntries(child(child(protocols, 'segment-routing'), 'srv6'), 'locator').map(([name]) => name),
    }),
    ['protocols', 'segment-routing'],
  )
  return (
    <OptionGroup
      legend="Segment routing (IPv6)"
      values={values}
      keys={['srv6Interface', 'srv6Locator', ...SRV6_FIELDS.map(({ key }) => key)]}
    >
      <SimpleGrid cols={COLUMNS} spacing="xs">
        <SuggestField
          label="Locator"
          placeholder="none"
          suggestions={locators}
          {...field('srv6Locator')}
          hint="The IPv6 prefix that this router makes its segments from (SRv6). It is set up under protocols segment-routing."
        />
        <SuggestField
          label="Interface for the segments"
          placeholder="none"
          suggestions={names}
          {...field('srv6Interface')}
          hint="Newer versions of VyOS reject a locator without it. A dummy interface is usual."
        />
        {SRV6_FIELDS.map(({ key, label, placeholder }) => (
          <TextField
            key={key}
            label={label}
            inputMode="numeric"
            placeholder={placeholder}
            {...field(key)}
            error={numberError(values[key], 0, 255)}
          />
        ))}
      </SimpleGrid>
    </OptionGroup>
  )
}

export function TrafficEngineering({ vrf, ...form }: Form & { vrf: string }) {
  const { values } = form
  const field = fieldOf(form)
  const isOn = values.trafficEngineering || !!values.trafficEngineeringAddress.trim() || values.trafficEngineeringExport
  return (
    <OptionGroup
      legend="Traffic engineering and LDP (MPLS)"
      values={values}
      keys={['trafficEngineering', 'trafficEngineeringAddress', 'trafficEngineeringExport', 'linkState', 'ldpSync']}
    >
      <CheckField
        label="Announce data for traffic engineering"
        {...field('trafficEngineering')}
        hint="Such as the bandwidth of the links, for programs that choose paths. After you switch it off, it ends with the next commit that changes a routing protocol."
      />
      <TextField
        label="Address of this router for it"
        placeholder="none"
        {...field('trafficEngineeringAddress')}
        error={ipAddressError(values.trafficEngineeringAddress, 'IPv4')}
        hint="One that is always reachable, such as that of a loopback or dummy interface."
      />
      <CheckField
        label="Collect the data of all routers"
        {...field('trafficEngineeringExport')}
        hint="For the traffic engineering of this router itself."
      />
      <CheckField
        label="Pass the link states on"
        {...field('linkState')}
        error={values.linkState && isOn ? "Can't be used together with traffic engineering." : undefined}
        hint="To the BGP of this router, for a controller that wants to know the whole network."
      />
      {vrf ? (
        values.ldpSync && (
          <>
            <CheckField label="Avoid links until LDP is ready" {...field('ldpSync')} />
            <Alert color="yellow" py="xs">
              LDP only works outside of VRFs. The routing service refuses this option here, and then ignores all other
              changes to IS-IS too. Switch it off.
            </Alert>
          </>
        )
      ) : (
        <>
          <CheckField
            label="Avoid links until LDP is ready"
            {...field('ldpSync')}
            hint="Otherwise packets with labels can get lost for a moment. Only for point-to-point interfaces."
          />
          {values.ldpSync && (
            <TextField
              label="At most (seconds)"
              inputMode="numeric"
              placeholder="no limit"
              {...field('ldpSyncHolddown')}
              error={numberError(values.ldpSyncHolddown, 0, 10000)}
            />
          )}
        </>
      )}
    </OptionGroup>
  )
}

const RULES = {
  downstream: 'Over a router that is closer to the destination',
  'lowest-backup-metric': 'With the lowest metric',
  'node-protecting': 'That avoids the whole neighbor',
}

/** What the backup routes of all interfaces have in common. */
export function BackupRouteSettings({ values, update, submitted }: Form) {
  const { priorityLimit, tiebreakers } = values
  const isEmpty =
    !values.noLoadSharing && !priorityLimit['level-1'] && !priorityLimit['level-2'] && !values.remoteList && tiebreakers.length === 0
  return (
    <OptionalFieldset legend="Backup routes" empty={isEmpty}>
      <Stack gap="xs">
        <SelectField
          label="Use only one of several backup routes"
          options={['both', 'level-1', 'level-2']}
          labels={{ both: ISIS_LEVEL_NAMES['level-1-2'], ...ISIS_LEVEL_NAMES, 'level-1 level-2': 'Set for each level' }}
          empty="No, share the traffic"
          value={values.noLoadSharing}
          onChange={(levels) => update('noLoadSharing', levels)}
          hint="Backup routes are switched on for each interface."
          description={values.noLoadSharing === 'level-1 level-2' && 'This only works for level 1. Choose levels 1 and 2 instead.'}
          inputWrapperOrder={['label', 'input', 'description', 'error']}
        />
        <SimpleGrid cols={COLUMNS} spacing="xs">
          {ISIS_LEVELS.map((level) => (
            <SelectField
              key={level}
              label={`Only for prefixes, ${ISIS_LEVEL_NAMES[level].toLowerCase()}`}
              options={PRIORITIES}
              labels={{ critical: 'Critical', high: 'Critical and high', medium: 'All but low' }}
              empty="All"
              value={priorityLimit[level]}
              onChange={(limit) => update('priorityLimit', { ...priorityLimit, [level]: limit })}
              hint="By how important they are. The addresses of the routers themselves have the priority medium, all others low."
            />
          ))}
        </SimpleGrid>
        <EntriesField
          legend="Which backup route is the best"
          entryName="rule"
          entries={tiebreakers}
          onChange={(rules) => update('tiebreakers', rules)}
          blank={() => ({ type: '', index: nextIndex(tiebreakers), level1: true, level2: true })}
        >
          {(rule, change, isNew) => {
            const errors = tiebreakerErrors(rule, tiebreakers)
            return (
              <Stack gap="xs">
                <SimpleGrid cols={COLUMNS} spacing="xs">
                  <TextField
                    label="Order"
                    required={isNew}
                    inputMode="numeric"
                    disabled={!isNew}
                    value={rule.index}
                    onChange={(index) => change({ index })}
                    error={errors.index ?? (submitted && !rule.index.trim() && 'Enter a number.')}
                    hint="Lower numbers come first."
                  />
                  <SelectField
                    label="Prefer the way"
                    options={Object.keys(RULES)}
                    labels={RULES}
                    empty="Choose one"
                    disabled={!isNew}
                    value={rule.type}
                    onChange={(type) => change({ type })}
                    error={errors.type ?? (submitted && !rule.type && 'Choose one.')}
                  />
                </SimpleGrid>
                <Group gap="md">
                  <CheckField
                    label={ISIS_LEVEL_NAMES['level-1']}
                    value={rule.level1}
                    onChange={(level1) => change({ level1 })}
                    error={isNew && submitted && !rule.level1 && !rule.level2 ? 'Choose at least one.' : undefined}
                  />
                  <CheckField label={ISIS_LEVEL_NAMES['level-2']} value={rule.level2} onChange={(level2) => change({ level2 })} />
                </Group>
              </Stack>
            )
          }}
        </EntriesField>
        <SimpleGrid cols={COLUMNS} spacing="xs">
          <PolicyNameField
            label="Far routers for tunnels"
            node="prefix-list"
            placeholder="all"
            ifMissing="VyOS doesn't check that."
            value={values.remoteList}
            onChange={(list) => update('remoteList', list)}
            hint="Only routers whose ID is in this prefix list can be the end of a tunnel (remote LFA)."
          />
          {values.remoteList.trim() && (
            <SelectField
              label="The list is for"
              options={['level-1', 'level-2']}
              labels={{ ...ISIS_LEVEL_NAMES, 'level-1 level-2': ISIS_LEVEL_NAMES['level-1-2'] }}
              empty={ISIS_LEVEL_NAMES['level-1-2']}
              value={values.remoteLevel}
              onChange={(level) => update('remoteLevel', level)}
            />
          )}
        </SimpleGrid>
      </Stack>
    </OptionalFieldset>
  )
}

function nextIndex(rules: { index: string }[]): string {
  let index = 10
  while (rules.some((rule) => Number(rule.index) === index)) index += 10
  return String(index)
}
