import { Alert, SimpleGrid, Stack, Text } from '@mantine/core'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf, type FormState } from '../../lib/formFields'
import {
  blankOspfDefaultRoute,
  ospfSettingsToOps,
  type OspfDefaultRoute,
  type OspfSettings as Settings,
} from '../../lib/ospfSettingsForm'
import type { QueuedNode } from '../../lib/queuedRows'
import OptionGroup from '../bgp/OptionGroup'
import CheckField from '../CheckField'
import Fieldset from '../Fieldset'
import ListField from '../ListField'
import PolicyNameField from '../PolicyNameField'
import { METRIC_TYPE_HINT } from '../routing/RedistributionSection'
import SelectField from '../SelectField'
import SettingsForm from '../SettingsForm'
import TextField from '../TextField'
import { Labels } from './OspfLabelSettings'
import { FixedNeighbors, RouteFilters, Summaries } from './OspfListSettings'
import type { OspfScope } from './OspfProcess'

const MAX_METRIC = 16777214
const COLUMNS = { base: 1, xs: 2 }

const DISTANCES = [
  { key: 'distance', label: 'All routes' },
  { key: 'distanceIntraArea', label: 'Within an area' },
  { key: 'distanceInterArea', label: 'Between areas' },
  { key: 'distanceExternal', label: 'External' },
] as const

type Form = FormState<Settings>

interface OspfSettingsProps extends OspfScope {
  settings: QueuedNode<Settings>
  /** See parseOspfSettings. */
  hasCompatible: boolean
}

export default function OspfSettings({
  base,
  vrf,
  version,
  name,
  place,
  settings,
  hasCompatible,
}: OspfSettingsProps) {
  const isIpv4 = version === 'ospf'

  return (
    <SettingsForm<Settings>
      long
      target={name + place}
      saved={settings}
      committed={settings.committed}
      toOps={(before, after) => ospfSettingsToOps(base, version, before, after, hasCompatible)}
    >
      {(form) => (
        <Stack gap="sm">
          <General {...form} isIpv4={isIpv4} wasPassive={settings.committed.passive === 'default'} />
          <DefaultRoute {...form} />
          {isIpv4 && (
            <>
              <Summaries {...form} />
              <RouteFilters {...form} />
            </>
          )}
          <OptionGroup legend="Distance" values={form.values} keys={DISTANCES.map(({ key }) => key)}>
            <SimpleGrid cols={COLUMNS} spacing="xs">
              {DISTANCES.map(({ key, label }) => (
                <TextField
                  key={key}
                  label={label}
                  inputMode="numeric"
                  placeholder={key === 'distance' ? '110' : 'as for all routes'}
                  {...fieldOf(form)(key)}
                  error={numberError(form.values[key], 1, 255)}
                  hint={
                    key === 'distance'
                      ? 'If several protocols know the same destination, the router uses the route with the lowest distance.'
                      : undefined
                  }
                />
              ))}
            </SimpleGrid>
          </OptionGroup>
          <GracefulRestart {...form} />
          {isIpv4 && (
            <>
              <Avoid {...form} />
              <Timers {...form} />
              <FixedNeighbors {...form} />
              {!vrf && <Labels {...form} committed={settings.committed} />}
              <Compatibility {...form} vrf={vrf} saved={settings} />
            </>
          )}
          <Logging {...form} />
        </Stack>
      )}
    </SettingsForm>
  )
}

function General({ isIpv4, wasPassive, ...form }: Form & { isIpv4: boolean; wasPassive: boolean }) {
  const { values, update } = form
  const field = fieldOf(form)
  return (
    <>
      <SimpleGrid cols={COLUMNS} spacing="xs">
        <TextField
          label="Router ID"
          placeholder="automatic"
          {...field('routerId')}
          error={ipAddressError(values.routerId, 'IPv4')}
          hint="Identifies this router, so it has to be unique in the network. It looks like an IPv4 address, but doesn't have to be one of the router. While there are neighbors, a new one only applies after the router has restarted."
        />
        <TextField
          label="Reference bandwidth (Mbit/s)"
          inputMode="numeric"
          placeholder="100"
          {...field('referenceBandwidth')}
          error={numberError(values.referenceBandwidth, 1, 4294967)}
          hint="Links of this speed and faster ones cost 1, slower ones more. Use the same value on all routers."
        />
        {isIpv4 && (
          <>
            <TextField
              label="Default metric"
              inputMode="numeric"
              placeholder="automatic"
              {...field('defaultMetric')}
              error={numberError(values.defaultMetric, 0, MAX_METRIC)}
              hint="For redistributed routes without a metric of their own."
            />
            <TextField
              label="Paths at the same time"
              inputMode="numeric"
              placeholder="as many as possible"
              {...field('maximumPaths')}
              error={numberError(values.maximumPaths, 1, 64)}
              hint="Shares the traffic between ways with the same cost. With 1, only one of them is used."
            />
          </>
        )}
      </SimpleGrid>
      {isIpv4 && (
        <CheckField
          label="Passive on all interfaces"
          value={values.passive === 'default'}
          onChange={(passive) => update('passive', passive ? 'default' : '')}
          hint="Then only interfaces with “Never passive” have neighbors. Safer if many interfaces belong to OSPF."
        />
      )}
      {values.passive === 'default' && !wasPassive && (
        <Alert color="yellow" py="xs">
          The router loses its OSPF neighbors on all interfaces without “Never passive”, and with them the routes to the
          networks behind them. If you reach this app through one of these networks, you lose access.
        </Alert>
      )}
    </>
  )
}

function DefaultRoute({ values, update, hasField }: Form) {
  const { defaultRoute } = values
  const field = fieldOf<OspfDefaultRoute>({
    values: defaultRoute,
    update: (key, value) => update('defaultRoute', { ...defaultRoute, [key]: value }),
    hasField,
  })
  return (
    <Fieldset legend="Default route">
      <Stack gap="xs">
        <CheckField
          label="Announce a default route"
          value={defaultRoute.active}
          onChange={(active) => update('defaultRoute', { ...blankOspfDefaultRoute(), active })}
          hint="Tells the other routers to send all traffic without a better route here."
        />
        {defaultRoute.active && (
          <>
            <CheckField
              label="Even without one of its own"
              {...field('always')}
              hint="Otherwise this router only announces it while it has a default route itself."
            />
            <SimpleGrid cols={COLUMNS} spacing="xs">
              <TextField
                label="Metric"
                inputMode="numeric"
                placeholder="automatic"
                {...field('metric')}
                error={numberError(defaultRoute.metric, 0, MAX_METRIC)}
              />
              <SelectField
                label="Metric type"
                options={['1', '2']}
                empty="Default (2)"
                {...field('metricType')}
                hint={METRIC_TYPE_HINT}
              />
              <PolicyNameField
                label="Route map"
                node="route-map"
                {...field('routeMap')}
                hint="Can change the default route before it is announced, or hold it back."
              />
            </SimpleGrid>
          </>
        )}
      </Stack>
    </Fieldset>
  )
}

function GracefulRestart(form: Form) {
  const { values } = form
  const field = fieldOf(form)
  return (
    <OptionGroup legend="Graceful restart" values={values} keys={['gracefulRestart']}>
      <CheckField
        label="Keep the routes during a restart of OSPF"
        {...field('gracefulRestart')}
        hint="Neighbors that help keep sending traffic here while only the routing service restarts."
      />
      {values.gracefulRestart && (
        <>
          <SimpleGrid cols={COLUMNS} spacing="xs">
            <TextField
              label="At most (seconds)"
              inputMode="numeric"
              placeholder="120"
              {...field('gracePeriod')}
              error={numberError(values.gracePeriod, 5, 1800)}
            />
          </SimpleGrid>
          <CheckField
            label="Help neighbors that restart"
            {...field('helper')}
            hint="Keeps their routes in the meantime."
          />
          {values.helper && (
            <ListField
              label="Only these neighbors"
              placeholder="all"
              {...field('helperRouters')}
              check={(id) => ipAddressError(id, 'IPv4')}
              hint="Their router IDs."
            />
          )}
          {/* VyOS also accepts these without the help. */}
          {(values.helper ||
            values.helperPlannedOnly ||
            values.helperIgnoresChanges ||
            values.helperMaxPeriod !== '') && (
            <>
              <SimpleGrid cols={COLUMNS} spacing="xs">
                <TextField
                  label="Help at most (seconds)"
                  inputMode="numeric"
                  placeholder="1800"
                  {...field('helperMaxPeriod')}
                  error={numberError(values.helperMaxPeriod, 10, 1800)}
                />
              </SimpleGrid>
              <CheckField
                label="Only for planned restarts"
                {...field('helperPlannedOnly')}
                hint="Not after a crash."
              />
              <CheckField
                label="Also while the network changes"
                {...field('helperIgnoresChanges')}
                hint="Otherwise the help ends with the first change, because the kept routes could be wrong."
              />
            </>
          )}
        </>
      )}
    </OptionGroup>
  )
}

function Avoid(form: Form) {
  const { values } = form
  const field = fieldOf(form)
  return (
    <OptionGroup
      legend="Keep traffic away from this router"
      values={values}
      keys={['avoid', 'avoidAfterStart', 'avoidBeforeStop']}
    >
      <Text size="xs" c="dimmed">
        Other routers then only send traffic through this one if there is no other way. Its own networks stay reachable.
      </Text>
      <CheckField label="Always" {...field('avoid')} hint="For maintenance, or for a router that is only a reserve." />
      <SimpleGrid cols={COLUMNS} spacing="xs">
        <TextField
          label="After a start (seconds)"
          inputMode="numeric"
          placeholder="no"
          {...field('avoidAfterStart')}
          error={numberError(values.avoidAfterStart, 5, 86400)}
          hint="Gives the router time to learn all routes first."
        />
        <TextField
          label="Before a stop (seconds)"
          inputMode="numeric"
          placeholder="no"
          {...field('avoidBeforeStop')}
          error={numberError(values.avoidBeforeStop, 5, 100)}
          hint="Gives the others time to change to another way."
        />
      </SimpleGrid>
    </OptionGroup>
  )
}

function Timers(form: Form) {
  const { values } = form
  const field = fieldOf(form)
  return (
    <OptionGroup
      legend="Timers"
      values={values}
      keys={['spfDelay', 'spfHoldtime', 'spfMaxHoldtime', 'refreshInterval']}
    >
      <SimpleGrid cols={COLUMNS} spacing="xs">
        <TextField
          label="Calculate after a change (ms)"
          inputMode="numeric"
          placeholder="200"
          {...field('spfDelay')}
          error={numberError(values.spfDelay, 0, 600000)}
          hint="Waits this long for more changes before it calculates the routes."
        />
        <TextField
          label="Between calculations (ms)"
          inputMode="numeric"
          placeholder="1000"
          {...field('spfHoldtime')}
          error={numberError(values.spfHoldtime, 0, 600000)}
          hint="Grows with each further change, up to the longest pause."
        />
        <TextField
          label="Longest pause between them (ms)"
          inputMode="numeric"
          placeholder="10000"
          {...field('spfMaxHoldtime')}
          error={numberError(values.spfMaxHoldtime, 0, 600000)}
        />
        <TextField
          label="Check for renewal every (seconds)"
          inputMode="numeric"
          placeholder="10"
          {...field('refreshInterval')}
          error={numberError(values.refreshInterval, 10, 1800)}
          hint="Routers announce everything again after half an hour. This is how often this one looks what is due."
        />
      </SimpleGrid>
    </OptionGroup>
  )
}

const isOpaque = ({ opaque, opaqueLsa }: Settings) => opaque || opaqueLsa

function Compatibility({ vrf, saved, ...form }: Form & { vrf: string; saved: QueuedNode<Settings> }) {
  const { values, update } = form
  const field = fieldOf(form)
  return (
    <OptionGroup legend="Compatibility" values={values} keys={['abrType', 'rfc1583', 'rfc7474', 'opaque', 'opaqueLsa']}>
      <SelectField
        label="Type for border routers"
        options={['ibm', 'shortcut', 'standard']}
        labels={{ ibm: 'IBM', cisco: 'Cisco', shortcut: 'Shortcut', standard: 'Standard' }}
        empty="Default (Cisco)"
        {...field('abrType')}
        hint="For a router in several areas. Cisco and IBM only announce other areas while there is a link to area 0. Standard always does."
      />
      <CheckField
        label="Choose external routes like old routers (RFC 1583)"
        {...field('rfc1583')}
        hint="Has to be the same on all routers, or packets can go in circles."
      />
      <CheckField
        label="Strict sequence numbers with MD5 keys (RFC 7474)"
        {...field('rfc7474')}
        hint="Protects better against repeated packets, but some other routers don't become neighbors then."
      />
      {!vrf && (
        <CheckField
          label="Opaque LSAs"
          {...field('opaque')}
          value={isOpaque(values)}
          onChange={(isOn) => {
            // On again: under the name that it had.
            update('opaque', isOn && (saved.opaque || !saved.opaqueLsa))
            update('opaqueLsa', isOn && saved.opaqueLsa)
          }}
          hint="Carry extra information of other programs and routers through the network."
        />
      )}
      {!vrf && isOpaque(values) !== isOpaque(saved.committed) && (
        <Alert color="yellow" py="xs">
          Changing the opaque LSAs restarts all OSPF neighbors. Their routes are gone for a moment.
        </Alert>
      )}
    </OptionGroup>
  )
}

function Logging(form: Form) {
  const { values } = form
  const field = fieldOf(form)
  return (
    <OptionGroup legend="Logging" values={values} keys={['logChanges']}>
      <CheckField label="Log when neighbors come and go" {...field('logChanges')} />
      {values.logChanges && (
        <CheckField label="All steps in between too" {...field('logDetails')} />
      )}
    </OptionGroup>
  )
}
