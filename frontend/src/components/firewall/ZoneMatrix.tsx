import { ActionIcon, Anchor, Badge, Group, Paper, Stack, Table, Text, Tooltip } from '@mantine/core'
import IconPencil from '@tabler/icons-react/icons/IconPencil'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  FAMILY_LABELS,
  FIREWALL_FAMILIES,
  type FirewallFamily,
  type FirewallRuleset,
  type FirewallZone,
  type RulesetNames,
} from '../../lib/firewallTypes'
import { zoneToOps } from '../../lib/firewallZoneForm'
import type { Queued } from '../../lib/queuedRows'
import { compareStrings } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'
import FormDrawer from '../FormDrawer'
import LocalZoneWarning from './LocalZoneWarning'
import RulesetNameFields from './RulesetNameFields'

const NO_RULESETS: RulesetNames = { name: '', ipv6Name: '' }

interface ZoneMatrixProps {
  zones: Queued<FirewallZone>[]
  rulesets: Queued<FirewallRuleset>[]
}

/** Which rulesets apply between the zones: from the zone of the row to the
 * zone of the column. */
export default function ZoneMatrix({ zones, rulesets }: ZoneMatrixProps) {
  const [cell, setCell] = useState<{ from: string; to: FirewallZone }>()

  const targets = zones.filter((zone) => zone.queued !== 'deleted')
  // Also zones that only exist as a source, so that no entry is hidden.
  const sources = [...new Set(targets.flatMap((zone) => [zone.name, ...zone.from.map((source) => source.zone)]))].sort(
    compareStrings,
  )

  return (
    <Paper withBorder style={{ overflowX: 'auto' }}>
      <Table withColumnBorders verticalSpacing={6} horizontalSpacing="sm">
        <Table.Thead>
          <Table.Tr>
            <Table.Th w={1} style={{ whiteSpace: 'nowrap' }}>
              From ↓ To →
            </Table.Th>
            {targets.map((zone) => (
              <Table.Th key={zone.name} ff="monospace">
                {zone.name} {zone.localZone && <Badge>Local</Badge>}
              </Table.Th>
            ))}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {sources.map((from) => (
            <Table.Tr key={from}>
              <Table.Th scope="row" ff="monospace">
                {from} {!targets.some((zone) => zone.name === from) && <Badge color="red" miw="max-content">Missing</Badge>}
              </Table.Th>
              {targets.map((to) => {
                const names = to.from.find((source) => source.zone === from)
                return (
                  <Table.Td key={to.name}>
                    {from === to.name && !names ? (
                      <Text size="xs" c="dimmed">
                        same zone
                      </Text>
                    ) : (
                      <Group justify="space-between" gap="xs" wrap="nowrap">
                        <Stack gap={2}>
                          {FIREWALL_FAMILIES.map((family) => (
                            <CellRuleset key={family} family={family} names={names} zone={to} rulesets={rulesets} />
                          ))}
                        </Stack>
                        <Tooltip label="Edit">
                          <ActionIcon
                            aria-label={`Edit traffic from ${from} to ${to.name}`}
                            onClick={() => setCell({ from, to })}
                          >
                            <IconPencil aria-hidden size={16} stroke={1.75} />
                          </ActionIcon>
                        </Tooltip>
                      </Group>
                    )}
                  </Table.Td>
                )
              })}
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {cell && (
        <CellForm
          {...cell}
          isLocal={zones.some((zone) => zone.localZone && [cell.from, cell.to.name].includes(zone.name))}
          onClose={() => setCell(undefined)}
        />
      )}
    </Paper>
  )
}

interface CellRulesetProps {
  family: FirewallFamily
  names?: RulesetNames
  zone: FirewallZone
  rulesets: Queued<FirewallRuleset>[]
}

/** The ruleset of one family, or what applies without one. */
function CellRuleset({ family, names = NO_RULESETS, zone, rulesets }: CellRulesetProps) {
  const key = family === 'ipv6' ? 'ipv6Name' : 'name'
  const name = names[key] || zone.defaultRulesets[key]
  const exists = rulesets.some(
    (ruleset) =>
      ruleset.kind === 'custom' && ruleset.family === family && ruleset.id === name && ruleset.queued !== 'deleted',
  )

  return (
    <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
      {FAMILY_LABELS[family]}:{' '}
      {name ? (
        <>
          <Anchor component={Link} to={`/firewall/rulesets/${family}/custom/${encodeURIComponent(name)}`} inherit ff="monospace">
            {name}
          </Anchor>
          {!names[key] && ' (default)'} {!exists && <Badge color="red" miw="max-content">Missing</Badge>}
        </>
      ) : (
        zone.defaultAction || 'drop'
      )}
    </Text>
  )
}

interface CellFormProps {
  from: string
  to: FirewallZone
  /** Whether one of the two is the local zone. */
  isLocal: boolean
  onClose: () => void
}

function CellForm({ from, to, isLocal, onClose }: CellFormProps) {
  const before = to.from.find((source) => source.zone === from)
  const [values, setValues] = useState<RulesetNames>(before ?? NO_RULESETS)

  const others = to.from.filter((source) => source !== before)
  const isEmpty = !values.name.trim() && !values.ipv6Name.trim()
  const after = { ...to, from: isEmpty ? others : [...others, { ...values, zone: from }] }
  const ops = zoneToOps(to.name, to, after, to.oldMemberPath)

  return (
    <FormDrawer
      title={`Traffic from ${from} to ${to.name}`}
      dirty={ops.length > 0}
      onSubmit={() => queueChanges(ops, { kind: 'changed', text: `zone ${to.name}: traffic from ${from}` })}
      onClose={onClose}
    >
      {() => (
        <Stack gap="sm">
          {isLocal && <LocalZoneWarning />}
          <RulesetNameFields values={values} onChange={(names) => setValues((v) => ({ ...v, ...names }))} />
          <Text size="xs" c="dimmed">
            Without a ruleset, the default of {to.name} applies.
          </Text>
        </Stack>
      )}
    </FormDrawer>
  )
}
