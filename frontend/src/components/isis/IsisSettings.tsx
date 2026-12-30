import { Alert, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { numberError } from '../../lib/fieldChecks'
import { fieldOf, type FormState } from '../../lib/formFields'
import { ISIS_LEVEL_NAMES, ISIS_TIMERS, isisPath } from '../../lib/isisForm'
import {
  DEFAULT_ROUTE_PLACES,
  isisSettingsToOps,
  isSpfDelayIncomplete,
  SPF_DELAYS,
  type IsisSettings as Settings,
} from '../../lib/isisSettingsForm'
import type { QueuedNode } from '../../lib/queuedRows'
import OptionGroup from '../bgp/OptionGroup'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import OptionalFieldset from '../OptionalFieldset'
import PolicyNameField from '../PolicyNameField'
import SelectField from '../SelectField'
import SettingsForm from '../SettingsForm'
import TextField from '../TextField'
import { LogChangesField, LspTimerFields, OverloadField, PurgeOriginatorField } from './IsisCommonFields'
import { BackupRouteSettings, Labels, Srv6, TrafficEngineering } from './IsisLabelSettings'
import IsisPasswordFields from './IsisPasswordFields'
import NetField from './NetField'

const COLUMNS = { base: 1, xs: 2 }
const PLACE_NAMES: Record<string, string> = {
  'ipv4 level-1': 'IPv4, level 1',
  'ipv4 level-2': 'IPv4, level 2',
  'ipv6 level-1': 'IPv6, level 1',
  'ipv6 level-2': 'IPv6, level 2',
}
const DELAY_FIELDS: Record<(typeof SPF_DELAYS)[number], { label: string; hint?: string }> = {
  initDelay: { label: 'After the first change (ms)', hint: 'While the network was quiet before.' },
  shortDelay: { label: 'After further changes (ms)' },
  longDelay: { label: 'If changes go on (ms)' },
  holddown: { label: 'Quiet again after (ms)', hint: 'Without any change for this long, it starts from the beginning.' },
  timeToLearn: { label: 'Further changes for (ms)', hint: 'After this time, the changes count as going on.' },
}

type Form = FormState<Settings>

interface IsisSettingsProps {
  base: string[]
  vrf: string
  /** Such as "IS-IS in VRF red". */
  name: string
  settings: QueuedNode<Settings>
}

export default function IsisSettings({ base, vrf, name, settings }: IsisSettingsProps) {
  const { committed } = settings
  return (
    <SettingsForm<Settings>
      long
      target={name}
      saved={settings}
      committed={committed}
      toOps={(before, after) => isisSettingsToOps(base, before, after)}
    >
      {(form) => (
        <Stack gap="sm">
          <General {...form} base={base} vrf={vrf} committed={committed} />
          <DefaultRoutes {...form} />
          <Passwords {...form} base={base} saved={settings} />
          <OptionGroup legend="Keep traffic away from this router" values={form.values} keys={['overload', 'highMetrics']}>
            <OverloadField {...form} />
            <CheckField
              label="Use this router only if there is no other way"
              {...fieldOf(form)('highMetrics')}
              hint="Announces the highest metric on all interfaces."
            />
          </OptionGroup>
          <Timers {...form} />
          <BackupRouteSettings {...form} />
          <Labels {...form} committed={committed} />
          <Srv6 {...form} vrf={vrf} />
          <TrafficEngineering {...form} vrf={vrf} />
          <MoreOptions {...form} />
          <OptionGroup legend="Logging" values={form.values} keys={['logChanges']}>
            <LogChangesField {...form} />
          </OptionGroup>
        </Stack>
      )}
    </SettingsForm>
  )
}

function General({ base, vrf, committed, ...form }: Form & { base: string[]; vrf: string; committed: Settings }) {
  const { values, submitted } = form
  const field = fieldOf(form)
  const isOtherRouter = committed.net && values.net.trim() && values.net.trim() !== committed.net
  const losesLevel = committed.net && values.level !== committed.level && ['level-1', 'level-2'].includes(values.level)
  return (
    <>
      <NetField {...field('net')} submitted={submitted} base={base} vrf={vrf} />
      {isOtherRouter && (
        <Alert color="yellow" py="xs">
          With another NET, this is a new router for the others: its routes are gone for a moment. Neighbors in level 1
          are lost if the area is no longer the same.
        </Alert>
      )}
      <SelectField
        label="Level"
        options={['level-1', 'level-1-2', 'level-2']}
        labels={ISIS_LEVEL_NAMES}
        empty="Default (levels 1 and 2)"
        {...field('level')}
        hint="Routers in level 1 know their own area, and those in level 2 connect the areas. In a network with one area, use level 2 everywhere. Neighbors need a level in common, and for level 1 the same area."
      />
      {losesLevel && (
        <Alert color="yellow" py="xs">
          The neighbors in the other level are lost, and with them their routes. If you reach this app through them, you
          lose access.
        </Alert>
      )}
    </>
  )
}

function DefaultRoutes({ values, update, submitted }: Form) {
  return (
    <OptionalFieldset legend="Default route" empty={values.defaultRoutes.length === 0} folded="Not announced">
      <EntriesField
        legend="Announce a default route"
        entryName="default route"
        entries={values.defaultRoutes}
        onChange={(routes) => update('defaultRoutes', routes)}
        blank={() => ({
          place: DEFAULT_ROUTE_PLACES.find((place) => !values.defaultRoutes.some((route) => route.place === place)) ?? '',
          always: false,
          metric: '',
          routeMap: '',
        })}
      >
        {(route, change, isNew) => {
          const isTwice = values.defaultRoutes.filter(({ place }) => place === route.place).length > 1
          return (
            <Stack gap="xs">
              <SimpleGrid cols={COLUMNS} spacing="xs">
                <SelectField
                  label="For"
                  options={DEFAULT_ROUTE_PLACES}
                  labels={PLACE_NAMES}
                  empty="Choose one"
                  disabled={!isNew}
                  value={route.place}
                  onChange={(place) => change({ place })}
                  error={route.place ? isTwice && 'Already in the list.' : submitted && 'Choose one.'}
                />
                <TextField
                  label="Metric"
                  inputMode="numeric"
                  placeholder="0"
                  value={route.metric}
                  onChange={(metric) => change({ metric })}
                  error={numberError(route.metric, 0, 16777215)}
                />
              </SimpleGrid>
              <CheckField
                label="Even without one of its own"
                value={route.always}
                onChange={(always) => change({ always })}
                hint="Otherwise this router only announces it while it has a default route itself."
              />
              <PolicyNameField
                label="Route map"
                node="route-map"
                ifMissing="VyOS doesn't check that."
                value={route.routeMap}
                onChange={(routeMap) => change({ routeMap })}
                hint="Can change the default route before it is announced, or hold it back."
              />
            </Stack>
          )
        }}
      </EntriesField>
    </OptionalFieldset>
  )
}

function Passwords({ base, saved, ...form }: Form & { base: string[]; saved: Settings }) {
  const { values, update, submitted } = form
  return (
    <Fieldset legend="Passwords">
      <Stack gap="xs">
        <IsisPasswordFields
          suffix=" of level 1"
          value={values.areaPassword}
          onChange={(changed) => update('areaPassword', { ...values.areaPassword, ...changed })}
          submitted={submitted}
          saved={saved.areaPassword}
          path={isisPath(base, 'area-password')}
          hint="Protects what the routers of the area announce. Has to be the same on all of them, or their routes are missing."
        />
        <IsisPasswordFields
          suffix=" of level 2"
          value={values.domainPassword}
          onChange={(changed) => update('domainPassword', { ...values.domainPassword, ...changed })}
          submitted={submitted}
          saved={saved.domainPassword}
          path={isisPath(base, 'domain-password')}
          hint="Protects what the routers between the areas announce. Has to be the same on all of them, or their routes are missing."
          md5Hint={DOMAIN_MD5_HINT}
        />
      </Stack>
    </Fieldset>
  )
}

export const DOMAIN_MD5_HINT = 'Older versions of VyOS reject the commit with MD5 here.'

function Timers(form: Form) {
  const { values, submitted } = form
  const field = fieldOf(form)
  const isIncomplete = isSpfDelayIncomplete(values)
  return (
    <OptionGroup legend="Timers" values={values} keys={[...ISIS_TIMERS, ...SPF_DELAYS]}>
      <LspTimerFields {...form} shortest={{ lspLifetime: 350, lspRefresh: 2 }} />
      <OptionGroup legend="Wait before a calculation" values={values} keys={[...SPF_DELAYS]}>
        <SimpleGrid cols={COLUMNS} spacing="xs">
          {SPF_DELAYS.map((key) => (
            <TextField
              key={key}
              label={DELAY_FIELDS[key].label}
              inputMode="numeric"
              {...field(key)}
              error={
                numberError(values[key], 0, 60000) ??
                (isIncomplete && submitted && !values[key].trim() && 'Fill in all five, or none.')
              }
              hint={DELAY_FIELDS[key].hint}
            />
          ))}
        </SimpleGrid>
      </OptionGroup>
    </OptionGroup>
  )
}

function MoreOptions(form: Form) {
  const { values } = form
  const field = fieldOf(form)
  return (
    <OptionGroup
      legend="More options"
      values={values}
      keys={['metricStyle', 'topology', 'lspMtu', 'passiveOnly', 'purgeOriginator', 'dynamicHostname']}
    >
      <SimpleGrid cols={COLUMNS} spacing="xs">
        <SelectField
          label="Metric style"
          options={['narrow', 'transition', 'wide']}
          labels={{ narrow: 'Narrow, up to 63', transition: 'Both, to change over', wide: 'Wide' }}
          empty="Default (wide)"
          {...field('metricStyle')}
          hint="Narrow is only for very old routers. All routers need the same, or one with both."
        />
        <SelectField
          label="Topology"
          options={['ipv4-multicast', 'ipv4-mgmt', 'ipv6-unicast', 'ipv6-multicast', 'ipv6-mgmt', 'ipv6-dstsrc']}
          labels={{
            'ipv4-multicast': 'IPv4 multicast',
            'ipv4-mgmt': 'IPv4 management',
            'ipv6-unicast': 'IPv6',
            'ipv6-multicast': 'IPv6 multicast',
            'ipv6-mgmt': 'IPv6 management',
            'ipv6-dstsrc': 'IPv6 by destination and source',
          }}
          empty="One for all"
          {...field('topology')}
          error={
            values.topology && ['narrow', 'transition'].includes(values.metricStyle)
              ? 'Only possible with the metric style wide.'
              : undefined
          }
          hint="Calculates the ways for this traffic on their own, for example if not all links carry IPv6. Has to be the same on all routers."
        />
        <TextField
          label="Largest announcement (bytes)"
          inputMode="numeric"
          placeholder="1497"
          {...field('lspMtu')}
          error={numberError(values.lspMtu, 128, 4352)}
          hint="Has to fit through each link: at most the MTU of the smallest interface minus 3."
        />
      </SimpleGrid>
      <CheckField
        label="Announce only the networks of passive interfaces"
        {...field('passiveOnly')}
        hint="Leaves out the networks between the routers, so that the tables stay small."
      />
      <PurgeOriginatorField {...form} />
      <CheckField
        label="Announce the host name"
        {...field('dynamicHostname')}
        hint="Then lists of neighbors show names. The routing service already does so, so this changes nothing."
      />
    </OptionGroup>
  )
}
