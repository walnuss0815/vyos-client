import { Anchor, Button, SimpleGrid, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import Fieldset from '../../components/Fieldset'
import FormDrawer from '../../components/FormDrawer'
import InterfaceField from '../../components/InterfaceField'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import SuggestField from '../../components/SuggestField'
import TextField from '../../components/TextField'
import { useOps } from '../../hooks/useOps'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useVrfNames } from '../../hooks/useVrfNames'
import { ipv4Error, ipv6Error, numberError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import {
  blankLocalRouteFormValues,
  localRouteFormToOps,
  localRouteToFormValues,
  type LocalRouteFormValues,
} from '../../lib/localRouteForm'
import { localRouteRulePath, parseLocalRoutes } from '../../lib/policyParse'
import type { LocalRouteFamily, LocalRouteRule } from '../../lib/policyTypes'
import type { Queued } from '../../lib/queuedRows'
import { nextRuleNumber, ruleNumberError } from '../../lib/ruleNumbers'
import { queueChanges } from '../../store/pendingChanges'

const FAMILIES = [
  { family: 'ipv4', label: 'IPv4', example: '192.0.2.0/24', addressError: ipv4Error },
  { family: 'ipv6', label: 'IPv6', example: '2001:db8::/32', addressError: ipv6Error },
] as const

const PROTOCOLS = ['tcp', 'udp', 'icmp', 'gre', 'esp', 'ah', 'ospf']

const columns: Column<LocalRouteRule>[] = [
  { label: '#', render: (rule) => rule.number, mono: true },
  { label: 'Source', render: (rule) => describeEnd(rule.sourceAddresses, rule.sourcePort), mono: true },
  { label: 'Destination', render: (rule) => describeEnd(rule.destinationAddresses, rule.destinationPort), mono: true },
  { label: 'Other conditions', render: describeOthers, mono: true },
  { label: 'Routed with', render: describeTarget, mono: true },
]

function describeEnd(addresses: string[], port?: string) {
  return [addresses.join(', '), port && `:${port}`].filter(Boolean).join(' ') || 'any'
}

function describeOthers({ protocol, inboundInterface, fwmark }: LocalRouteRule) {
  const conditions = [protocol, inboundInterface && `from ${inboundInterface}`, fwmark && `mark ${fwmark}`]
  return conditions.filter(Boolean).join(', ') || 'none'
}

function describeTarget({ table, vrf }: LocalRouteRule) {
  return vrf ? `VRF ${vrf}` : `table ${table ?? '?'}`
}

export default function LocalRoutePage() {
  const { rows, loaded, isError } = useQueuedConfig('policy')

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load policy configuration.">
      <Text size="sm" c="dimmed" mb="md">
        Decides about all traffic, also that of the router itself, by addresses, ports and protocol. For devices behind
        certain interfaces, with all the conditions of firewall rules, use{' '}
        <Anchor component={Link} to="/policy/routes" inherit>
          Policy Routes
        </Anchor>
        .
      </Text>
      {FAMILIES.map(({ family }) => (
        <RuleSection
          key={family}
          family={family}
          rules={rows(
            (policy) => parseLocalRoutes(policy, family),
            (rule) => localRouteRulePath(family, rule.number),
          )}
        />
      ))}
    </LoadState>
  )
}

function RuleSection({ family, rules }: { family: LocalRouteFamily; rules: Queued<LocalRouteRule>[] }) {
  const { label } = FAMILIES.find((f) => f.family === family)!
  const [form, setForm] = useState<{ rule?: LocalRouteRule }>()

  return (
    <Section title={`${label} rules`} action={<Button onClick={() => setForm({})}>Add {label} rule</Button>}>
      <DataTable
        rows={rules}
        rowKey={(rule) => rule.number}
        columns={columns}
        actions={(rule) => {
          const target = `${label} local route rule ${rule.number}`
          return (
            <>
              {rule.queued !== 'deleted' && <RowAction kind="edit" target={target} onClick={() => setForm({ rule })} />}
              <DeleteAction row={rule} path={localRouteRulePath(family, rule.number)} target={target} />
            </>
          )
        }}
        empty={`No ${label} rules yet.`}
      />
      {form && <RuleForm family={family} rule={form.rule} rules={rules} onClose={() => setForm(undefined)} />}
    </Section>
  )
}

interface RuleFormProps {
  family: LocalRouteFamily
  /** undefined = creating a new rule. */
  rule?: LocalRouteRule
  /** All rules of the family. */
  rules: Queued<LocalRouteRule>[]
  onClose: () => void
}

function RuleForm({ family, rule, rules, onClose }: RuleFormProps) {
  const { label, example, addressError } = FAMILIES.find((f) => f.family === family)!
  const [ruleNumber, setRuleNumber] = useState(rule?.number ?? nextRuleNumber(rules))
  const [values, setValues] = useState(rule ? localRouteToFormValues(rule) : blankLocalRouteFormValues())
  const vrfNames = useVrfNames()

  const number = ruleNumber.trim()
  const name = `${label} local route rule`
  const { ops, hasField } = useOps(
    () => localRouteFormToOps(family, number, rule, values),
    (clean) => setValues((v) => clean(v, rule && localRouteToFormValues(rule))),
  )

  const { table, vrf, ...conditions } = values
  const hasCondition = Object.values(conditions).some((value) => (Array.isArray(value) ? value.length : value.trim()))

  const field = fieldOf<LocalRouteFormValues>({
    values,
    update: (key, value) => setValues((v) => ({ ...v, [key]: value })),
    hasField,
  })

  return (
    <FormDrawer
      title={rule ? `Edit ${name} ${number}` : `Add ${name}`}
      dirty={ops.length > 0}
      onSubmit={() => queueChanges(ops, { kind: rule ? 'changed' : 'new', text: `${name} ${number}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Rule number"
            inputMode="numeric"
            locked={!!rule}
            value={ruleNumber}
            onChange={setRuleNumber}
            error={!rule && ruleNumberError(ruleNumber, rules, 32765)}
            hint={rule ? undefined : 'Rules are checked from the lowest to the highest number. The first match wins.'}
          />

          <Fieldset legend="Conditions">
            <Stack gap="xs">
              <ListField
                label="Source addresses"
                data-autofocus
                placeholder={example}
                {...field('sourceAddresses')}
                check={addressError}
                error={submitted && !hasCondition && 'Enter at least one condition, here or below.'}
              />
              <ListField
                label="Destination addresses"
                placeholder={example}
                {...field('destinationAddresses')}
                check={addressError}
              />
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <TextField
                  label="Source port"
                  inputMode="numeric"
                  placeholder="any"
                  {...field('sourcePort')}
                  error={numberError(values.sourcePort, 1, 65535)}
                />
                <TextField
                  label="Destination port"
                  inputMode="numeric"
                  placeholder="any"
                  {...field('destinationPort')}
                  error={numberError(values.destinationPort, 1, 65535)}
                />
                <SuggestField label="Protocol" placeholder="any" suggestions={PROTOCOLS} {...field('protocol')} />
                <InterfaceField label="Inbound interface" placeholder="any" {...field('inboundInterface')} />
              </SimpleGrid>
              <TextField
                label="Firewall mark"
                inputMode="numeric"
                placeholder="any"
                {...field('fwmark')}
                error={numberError(values.fwmark, 1, 2147483647)}
                hint="Matches traffic that a firewall rule has marked with this number."
              />
            </Stack>
          </Fieldset>

          <Fieldset legend="Route with">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <SuggestField
                label="Routing table"
                placeholder="100"
                suggestions={['main']}
                {...field('table')}
                error={submitted && !table.trim() && !vrf.trim() && 'Enter a routing table or a VRF.'}
                hint="The number of the table, or main for the router's normal one."
              />
              <SuggestField
                label="VRF"
                placeholder="none"
                suggestions={['default', ...vrfNames]}
                {...field('vrf')}
                error={table.trim() && vrf.trim() && "Can't be combined with a routing table."}
              />
            </SimpleGrid>
          </Fieldset>
        </Stack>
      )}
    </FormDrawer>
  )
}
