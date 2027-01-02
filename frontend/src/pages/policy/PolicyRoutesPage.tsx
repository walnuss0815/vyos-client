import { Alert, Anchor, Badge, Button, Combobox, Group, NativeSelect, Stack } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AreaAction, AreaHelp } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import Fieldset from '../../components/Fieldset'
import FormDrawer from '../../components/FormDrawer'
import InfoTooltip from '../../components/InfoTooltip'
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
      <AreaHelp text="Sends some devices through a VPN or a second line, by the interface that they come in through. For traffic of the router itself, use Local Route." />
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
        empty="No policy routes yet. Add one for the interface that your devices are connected to."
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
                rightSectionWidth={48}
                rightSection={
                  <Group gap={4} wrap="nowrap">
                    {/* The section lets clicks through to the select below it. */}
                    <span className="pointer-events-auto flex">
                      <InfoTooltip text="Devices with both IPv4 and IPv6 need a policy route for each. Otherwise the other traffic takes the normal route." />
                    </span>
                    <Combobox.Chevron size="xs" />
                  </Group>
                }
              />
              <PolicyRouteFields
                values={values}
                update={(key, value) => setValues((v) => ({ ...v, [key]: value }))}
                submitted={submitted}
                hasField={hasField}
              />
            </Stack>
          </Fieldset>
          {values.interfaces.length === 0 && (
            <Alert color="yellow" py="xs">
              Without an interface, the policy does nothing.
            </Alert>
          )}
        </Stack>
      )}
    </FormDrawer>
  )
}
