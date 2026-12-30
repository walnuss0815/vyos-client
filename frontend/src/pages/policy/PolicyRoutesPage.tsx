import { Anchor, Badge, Button, NativeSelect, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import Fieldset from '../../components/Fieldset'
import FormDrawer from '../../components/FormDrawer'
import LoadState from '../../components/LoadState'
import PolicyRouteFields from '../../components/policy/PolicyRouteFields'
import TextField from '../../components/TextField'
import { useOps } from '../../hooks/useOps'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useRoutingTables } from '../../hooks/useRoutingTables'
import { newNameError } from '../../lib/fieldChecks'
import { firewallNameError, rulesetPath, rulesetTitle } from '../../lib/firewallParse'
import { FAMILY_LABELS, FIREWALL_FAMILIES, type FirewallFamily } from '../../lib/firewallTypes'
import {
  blankPolicyRoute,
  deletePolicyWarning,
  parsePolicyRoutes,
  policyRouteRef,
  policyRouteToOps,
  ruleTarget,
  type PolicyRoute,
} from '../../lib/policyRoutes'
import type { Queued } from '../../lib/queuedRows'
import { tableLabel, type RoutingTable } from '../../lib/routingTables'
import { compareNames } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'

const columns = (tables: RoutingTable[]): Column<PolicyRoute>[] => [
  {
    label: 'Name',
    render: ({ family, name }) => (
      <Anchor component={Link} to={`/policy/routes/${family}/${encodeURIComponent(name)}`} inherit>
        {name}
      </Anchor>
    ),
    compare: (a, b) => compareNames(a.name, b.name),
    mono: true,
  },
  { label: 'Family', render: ({ family }) => FAMILY_LABELS[family] },
  { label: 'Interfaces', render: ({ interfaces }) => interfaces.join(', '), mono: true },
  { label: 'Rules', render: ({ rules }) => rules.length },
  {
    label: 'Routes with',
    render: ({ rules }) => {
      const targets = rules.map(ruleTarget).map(({ table, vrf }) => {
        if (vrf) return `VRF ${vrf}`
        return table && `table ${tableLabel(table, tables)}`
      })
      return [...new Set(targets)].filter(Boolean).join(', ')
    },
  },
  { label: 'Description', render: ({ description }) => description },
]

export default function PolicyRoutesPage() {
  const { rows, loaded, isError } = useQueuedConfig('policy')
  const { tables } = useRoutingTables()
  const [adding, setAdding] = useState(false)

  const policies = rows(parsePolicyRoutes, (policy) => rulesetPath(policyRouteRef(policy)))
  const addButton = <Button onClick={() => setAdding(true)}>Add policy route</Button>

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load policy configuration.">
      <AreaAction>{addButton}</AreaAction>
      <Text size="sm" c="dimmed" mb="md">
        Send some devices through a VPN or a second line: add a policy for the interface they are connected to, in it a
        rule with their addresses and a routing table, and a default route in that table. Policies decide about traffic
        that comes in through their interfaces. For traffic of the router itself, use{' '}
        <Anchor component={Link} to="/policy/local-route" inherit>
          Local Route
        </Anchor>
        .
      </Text>
      <DataTable
        rows={policies}
        rowKey={({ family, name }) => `${family} ${name}`}
        columns={columns(tables)}
        badges={({ interfaces }) => interfaces.length === 0 && <Badge color="gray">No interface</Badge>}
        actions={(policy) => (
          <DeleteAction
            row={policy}
            path={rulesetPath(policyRouteRef(policy))}
            target={rulesetTitle(policyRouteRef(policy))}
            warning={deletePolicyWarning(policy)}
          />
        )}
        empty="No policy routes yet."
        emptyAction={addButton}
      />
      {adding && <AddPolicyRoute policies={policies} onClose={() => setAdding(false)} />}
    </LoadState>
  )
}

function AddPolicyRoute({ policies, onClose }: { policies: Queued<PolicyRoute>[]; onClose: () => void }) {
  const [family, setFamily] = useState<FirewallFamily>('ipv4')
  const [nameInput, setNameInput] = useState('')
  const [values, setValues] = useState(blankPolicyRoute())

  const name = nameInput.trim()
  const ref = policyRouteRef({ family, name })
  const { ops, hasField } = useOps(
    () => policyRouteToOps(ref, undefined, values),
    (clean) => setValues((v) => clean(v)),
  )
  const nameError = () =>
    newNameError(
      name,
      policies.filter((other) => other.family === family),
    ) ?? firewallNameError(name)

  return (
    <FormDrawer
      title="Add policy route"
      dirty={name !== '' || policyRouteToOps(ref, blankPolicyRoute(), values).length > 0}
      onSubmit={() => queueChanges(ops, { kind: 'new', text: rulesetTitle(ref) })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <Fieldset legend="General">
            <Stack gap="xs">
              <TextField
                label="Name"
                required
                data-autofocus
                placeholder="LAN"
                value={nameInput}
                onChange={setNameInput}
                error={(submitted || name) && nameError()}
              />
              <NativeSelect
                label="Family"
                value={family}
                onChange={(e) => setFamily(e.target.value as FirewallFamily)}
                data={FIREWALL_FAMILIES.map((value) => ({ value, label: FAMILY_LABELS[value] }))}
              />
              <PolicyRouteFields
                values={values}
                update={(key, value) => setValues((v) => ({ ...v, [key]: value }))}
                submitted={submitted}
                hasField={hasField}
              />
            </Stack>
          </Fieldset>
          <Text size="xs" c="dimmed">
            You add its rules on the page of the policy, also before you commit it. If your devices also have IPv6, they
            need a second policy for it: otherwise that traffic keeps the normal route.
          </Text>
        </Stack>
      )}
    </FormDrawer>
  )
}
