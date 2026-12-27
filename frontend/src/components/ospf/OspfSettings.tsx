import { Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import {
  blankOspfDefaultRoute,
  ospfSettingsToOps,
  type Ospf,
  type OspfDefaultRoute,
  type OspfSettings as Settings,
  type OspfVersion,
} from '../../lib/ospfForm'
import type { QueuedNode } from '../../lib/queuedRows'
import CheckField from '../CheckField'
import { METRIC_TYPE_HINT } from '../routing/RedistributionSection'
import SelectField from '../SelectField'
import SettingsForm from '../SettingsForm'
import TextField from '../TextField'

const MAX_METRIC = 16777214

const DISTANCES = [
  { key: 'distance', label: 'All routes' },
  { key: 'distanceIntraArea', label: 'Within an area' },
  { key: 'distanceInterArea', label: 'Between areas' },
  { key: 'distanceExternal', label: 'External' },
] as const

interface OspfSettingsProps {
  version: OspfVersion
  name: string
  ospf: QueuedNode<Ospf>
}

export default function OspfSettings({ version, name, ospf }: OspfSettingsProps) {
  return (
    <SettingsForm<Settings>
      target={name}
      saved={ospf}
      committed={ospf.committed}
      toOps={(before, after) => ospfSettingsToOps(version, before, after)}
    >
      {({ values, update }) => {
        const field = <K extends keyof Settings>(key: K) => ({
          value: values[key],
          onChange: (value: Settings[K]) => update(key, value),
        })
        const { defaultRoute } = values
        const defaultRouteField = <K extends keyof OspfDefaultRoute>(key: K) => ({
          value: defaultRoute[key],
          onChange: (value: OspfDefaultRoute[K]) => update('defaultRoute', { ...defaultRoute, [key]: value }),
        })
        return (
          <Stack gap="sm">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Router ID"
                placeholder="automatic"
                {...field('routerId')}
                error={ipAddressError(values.routerId, 'IPv4')}
                hint="Identifies this router, so it has to be unique in the network. It looks like an IPv4 address, but doesn't have to be one of the router."
              />
              <TextField
                label="Reference bandwidth (Mbit/s)"
                inputMode="numeric"
                placeholder="100"
                {...field('referenceBandwidth')}
                error={numberError(values.referenceBandwidth, 1, 4294967)}
                hint="Links of this speed and faster ones cost 1, slower ones more. Use the same value on all routers."
              />
              {version === 'ospf' && (
                <TextField
                  label="Default metric"
                  inputMode="numeric"
                  placeholder="automatic"
                  {...field('defaultMetric')}
                  error={numberError(values.defaultMetric, 0, MAX_METRIC)}
                  hint="For redistributed routes without a metric of their own."
                />
              )}
            </SimpleGrid>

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
                      {...defaultRouteField('always')}
                      hint="Otherwise this router only announces it while it has a default route itself."
                    />
                    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                      <TextField
                        label="Metric"
                        inputMode="numeric"
                        placeholder="automatic"
                        {...defaultRouteField('metric')}
                        error={numberError(defaultRoute.metric, 0, MAX_METRIC)}
                      />
                      <SelectField
                        label="Metric type"
                        options={['1', '2']}
                        empty="Default (2)"
                        {...defaultRouteField('metricType')}
                        hint={METRIC_TYPE_HINT}
                      />
                    </SimpleGrid>
                  </>
                )}
              </Stack>
            </Fieldset>

            <Fieldset legend="Distance">
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                {DISTANCES.map(({ key, label }) => (
                  <TextField
                    key={key}
                    label={label}
                    inputMode="numeric"
                    placeholder={key === 'distance' ? '110' : 'as for all routes'}
                    {...field(key)}
                    error={numberError(values[key], 1, 255)}
                    hint={
                      key === 'distance'
                        ? 'If several protocols know the same destination, the router uses the route with the lowest distance.'
                        : undefined
                    }
                  />
                ))}
              </SimpleGrid>
            </Fieldset>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}
