import { SimpleGrid, Stack, Text } from '@mantine/core'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import { numberError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import {
  parseVpp,
  parseVppExporter,
  STAT_GROUPS,
  vppExporterPath,
  vppExporterToOps,
  vppPath,
  type VppExporter as Values,
} from '../../lib/vppForm'
import CheckGroupField from '../CheckGroupField'
import ServiceSwitch from '../ServiceSwitch'
import SettingsForm from '../SettingsForm'
import TextField from '../TextField'
import VrfField from '../VrfField'

const NAME = 'Prometheus VPP exporter'

const GROUP_LABELS: Record<string, string> = {
  err: 'errors',
  'buffer-pools': 'buffers',
  nodes: 'parts of VPP',
  nat44: 'NAT44',
  acl: 'ACLs',
}

/** Only shown on a router with the VPP dataplane, because VyOS doesn't accept
 * it without. */
export default function VppExporter() {
  const { node } = useQueuedConfig('service')
  const { has } = useRouterOptions()
  const vpp = useQueuedConfig('vpp').node(parseVpp, vppPath())
  const exporter = node(parseVppExporter, vppExporterPath())
  if (!has(vppExporterPath()) || (!vpp.enabled && !exporter.enabled && !exporter.queued)) return null

  return (
    <ServiceSwitch name={NAME} path={vppExporterPath()} service={exporter}>
      <SettingsForm<Values> target={NAME} saved={exporter} committed={exporter.committed} toOps={vppExporterToOps}>
        {(form) => {
          const { values } = form
          const field = fieldOf(form)
          return (
            <Stack gap="sm">
              <Text size="xs" c="dimmed">
                Answers on all addresses of the router and has no login: whoever reaches the port can read the values.
              </Text>
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <TextField
                  label="Port"
                  inputMode="numeric"
                  placeholder="9482"
                  {...field('port')}
                  error={numberError(values.port, 1, 65535)}
                />
                <VrfField {...field('vrf')} />
              </SimpleGrid>
              <CheckGroupField
                label="Values"
                options={STAT_GROUPS}
                labels={GROUP_LABELS}
                {...field('groups')}
                error={
                  values.groups.includes('nodes') &&
                  !vpp.nodeCounters &&
                  !exporter.groups.includes('nodes') &&
                  'For the parts of VPP, first switch on “Count for each part of VPP” in its settings.'
                }
                hint="Without a choice, all but parts of VPP, NAT44 and ACLs."
              />
            </Stack>
          )
        }}
      </SettingsForm>
    </ServiceSwitch>
  )
}
