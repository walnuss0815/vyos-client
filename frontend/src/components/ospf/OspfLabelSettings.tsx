import { Anchor, SimpleGrid, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import { ipAddressError, numberError, prefixError } from '../../lib/fieldChecks'
import { fieldOf, type FormState, type PartialForm } from '../../lib/formFields'
import {
  areLabelsStuck,
  DEFAULT_LABELS,
  labelBlockErrors,
  segmentIndexError,
  stuckSegments,
  type OspfSegment,
  type LabelBlocks,
  type OspfSettings,
} from '../../lib/ospfSettingsForm'
import OptionGroup from '../bgp/OptionGroup'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import FlagSelectField from '../FlagSelectField'
import TextField from '../TextField'

const COLUMNS = { base: 1, xs: 2 }
const BLOCKS = [
  { title: 'for all routers', low: 'globalLow', high: 'globalHigh' },
  { title: 'only for this router', low: 'localLow', high: 'localHigh' },
] as const

const STUCK = `VyOS can't remove the labels for all routers in one step. Set them to ${DEFAULT_LABELS.globalLow} and ${DEFAULT_LABELS.globalHigh} and commit, then try again.`

type Form = FormState<OspfSettings>

interface LabelsProps extends Form {
  /** The settings that the router has now. */
  committed: OspfSettings
}

/** What only networks with MPLS need. VyOS has it only outside of VRFs. */
export function Labels({ committed, ...form }: LabelsProps) {
  const { values } = form
  const field = fieldOf(form)
  const isStuck = areLabelsStuck(committed) && !values.segmentRouting
  return (
    <>
      <OptionGroup legend="Segment routing (MPLS)" values={values} keys={['segmentRouting']}>
        <CheckField
          label="Announce labels with OSPF"
          {...field('segmentRouting')}
          error={isStuck ? STUCK : undefined}
          hint="Routers find their way with labels, without LDP. MPLS also has to be on for the interfaces."
        />
        {values.segmentRouting && <SegmentRouting {...form} committed={committed} />}
        <MplsNote />
      </OptionGroup>
      <OptionGroup
        legend="Traffic engineering and LDP (MPLS)"
        values={values}
        keys={['trafficEngineering', 'trafficEngineeringAddress', 'ldpSync']}
      >
        <CheckField
          label="Announce data for traffic engineering"
          {...field('trafficEngineering')}
          hint="Such as the bandwidth of the links, for programs that choose paths."
        />
        <LinksNote />
        <TextField
          label="Address of this router for it"
          placeholder="0.0.0.0"
          {...field('trafficEngineeringAddress')}
          error={ipAddressError(values.trafficEngineeringAddress, 'IPv4')}
          hint="One that is always reachable, such as that of a loopback or dummy interface."
        />
        <CheckField
          label="Avoid links until LDP is ready"
          {...field('ldpSync')}
          hint="Otherwise packets with labels can get lost for a moment. Only for interfaces of the type point-to-point."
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
      </OptionGroup>
    </>
  )
}

/** The labels of segment routing, also for IS-IS. */
export function LabelBlockFields({ committed, values, update }: PartialForm<LabelBlocks> & { committed: LabelBlocks }) {
  const errors = labelBlockErrors(values)
  const isStuck =
    areLabelsStuck({ ...committed, segmentRouting: true }) && !values.globalLow.trim() && !values.globalHigh.trim()
  const field = (key: keyof LabelBlocks) => ({ value: values[key], onChange: (value: string) => update(key, value) })

  return (
    <>
      {BLOCKS.map(({ title, low, high }) => {
        const error = low === 'globalLow' ? (isStuck ? STUCK : errors.global) : errors.local
        return (
          <SimpleGrid key={title} cols={COLUMNS} spacing="xs">
            <TextField
              label={`First label ${title}`}
              inputMode="numeric"
              placeholder={DEFAULT_LABELS[low]}
              {...field(low)}
              error={numberError(values[low], 16, 1048575) ?? error}
              hint={low === 'globalLow' ? 'Use the same labels on all routers.' : undefined}
            />
            <TextField
              label={`Last label ${title}`}
              inputMode="numeric"
              placeholder={DEFAULT_LABELS[high]}
              {...field(high)}
              error={numberError(values[high], 16, 1048575) ?? error}
            />
          </SimpleGrid>
        )
      })}
    </>
  )
}

function SegmentRouting({ committed, ...form }: LabelsProps) {
  const { values, update, submitted } = form
  const field = fieldOf(form)
  const stuck = stuckSegments(committed, values)

  return (
    <Stack gap="xs">
      <LabelBlockFields {...form} committed={committed} />
      <TextField
        label="Labels in a packet, at most"
        inputMode="numeric"
        placeholder="not announced"
        {...field('labelDepth')}
        error={numberError(values.labelDepth, 1, 16)}
        hint="How many this router can handle."
      />
      <EntriesField
        legend="Prefixes"
        entryName="prefix"
        entries={values.segments}
        onChange={(segments) => update('segments', segments)}
        blank={() => ({ prefix: '', index: '', explicitNull: false, keepLabel: false })}
        error={
          stuck.length > 0 &&
          `VyOS can't delete ${stuck.join(', ')} in one step. Set its last hop to the default and commit, then delete it.`
        }
      >
        {(segment, change, isNew) => (
          <Stack gap="xs">
            <SimpleGrid cols={COLUMNS} spacing="xs">
              <EntryNameField
                label="Prefix"
                names={values.segments.map(({ prefix }) => prefix)}
                value={segment.prefix}
                onChange={(prefix) => change({ prefix })}
                isNew={isNew}
                submitted={submitted}
                placeholder="10.255.0.1/32"
                check={(prefix) => prefixError(prefix, false)}
                hint="An address of the loopback interface lo. VyOS rejects those of other interfaces."
              />
              <TextField
                label="Index"
                required={isNew}
                inputMode="numeric"
                placeholder="1"
                value={segment.index}
                onChange={(index) => change({ index })}
                error={indexError(segment, isNew && submitted, values)}
                hint="Its label is the first label for all routers plus this number. Each prefix in the network needs another one."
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
    </Stack>
  )
}

function indexError({ index, explicitNull, keepLabel }: OspfSegment, needed: boolean, settings: OspfSettings) {
  if (!index.trim()) return (needed || explicitNull || keepLabel) && 'Enter a number.'
  return segmentIndexError(index, settings)
}

/** Also for IS-IS, like LinksNote. */
export function MplsNote() {
  const { has } = useRouterOptions()
  return (
    <Text size="xs" c="dimmed">
      Switch MPLS on under{' '}
      <Anchor component={Link} to="/protocols/mpls" inherit>
        Protocols › MPLS
      </Anchor>
      .
      {has(['protocols', 'segment-routing', 'traffic-engineering']) && (
        <>
          {' '}
          Lists of labels for a certain way are under{' '}
          <Anchor component={Link} to="/protocols/segment-routing" inherit>
            Protocols › Segment Routing
          </Anchor>
          .
        </>
      )}
    </Text>
  )
}

export function LinksNote() {
  const { has } = useRouterOptions()
  if (!has(['protocols', 'traffic-engineering'])) return null
  return (
    <Text size="xs" c="dimmed">
      Describe the links under{' '}
      <Anchor component={Link} to="/protocols/traffic-engineering" inherit>
        Protocols › Traffic Engineering
      </Anchor>
      .
    </Text>
  )
}
