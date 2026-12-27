import { Anchor, Button, Fieldset, NativeSelect, SimpleGrid, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import DefaultActionField from '../../components/firewall/DefaultActionField'
import FormDrawer from '../../components/FormDrawer'
import LoadState from '../../components/LoadState'
import Section from '../../components/Section'
import TextField from '../../components/TextField'
import { useFirewallConfig } from '../../hooks/useFirewallConfig'
import { descriptionError, newNameError } from '../../lib/fieldChecks'
import { firewallNameError, rulesetPath } from '../../lib/firewallParse'
import {
  defaultActionOf,
  rulesetDeleteWarning,
  rulesetSettings,
  rulesetToOps,
  rulesetUsers,
} from '../../lib/firewallRulesetForm'
import { FAMILY_LABELS, FIREWALL_FAMILIES, type FirewallFamily, type FirewallRuleset } from '../../lib/firewallTypes'
import type { Queued } from '../../lib/queuedRows'
import { compareStrings } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'

const nameColumn: Column<FirewallRuleset> = {
  label: 'Name',
  render: ({ family, kind, id }) => (
    <Anchor component={Link} to={`/firewall/rulesets/${family}/${kind}/${encodeURIComponent(id)}`} inherit>
      {id}
    </Anchor>
  ),
  mono: true,
}

const columns: Column<FirewallRuleset>[] = [
  { label: 'Family', render: ({ family }) => FAMILY_LABELS[family] },
  { label: 'Default action', render: defaultActionOf },
  { label: 'Rules', render: ({ rules }) => rules.length },
  { label: 'Description', render: ({ description }) => description },
]

const rowKey = ({ family, id }: FirewallRuleset) => `${family} ${id}`

export default function RulesetsPage() {
  const { rulesets, after, loaded, isError } = useFirewallConfig()
  const [adding, setAdding] = useState(false)

  const custom = rulesets.filter((ruleset) => ruleset.kind === 'custom')
  const addButton = <Button onClick={() => setAdding(true)}>Add ruleset</Button>

  return (
    <>
      <LoadState loaded={loaded} isError={isError} error="Failed to load firewall configuration.">
        <Section
          title="Base rulesets"
          help="They see all traffic: forward what passes through the router, input what is for the router itself, and output what comes from it."
        >
          <DataTable
            rows={rulesets.filter((ruleset) => ruleset.kind === 'base')}
            rowKey={rowKey}
            columns={[nameColumn, ...columns]}
            empty=""
          />
        </Section>
        <Section
          title="Custom rulesets"
          help="They only see the traffic that is sent to them: between two zones, or by a rule with the action jump."
          action={addButton}
        >
          <DataTable
            rows={custom}
            rowKey={rowKey}
            columns={[{ ...nameColumn, compare: (a, b) => compareStrings(a.id, b.id) }, ...columns]}
            actions={(ruleset) => {
              const users = rulesetUsers(after, ruleset)
              return (
                <DeleteAction
                  row={ruleset}
                  path={rulesetPath(ruleset)}
                  target={`${FAMILY_LABELS[ruleset.family]} ruleset ${ruleset.id}`}
                  warning={rulesetDeleteWarning(ruleset, users)}
                  warnNew={users.length > 0}
                />
              )
            }}
            empty="No custom rulesets yet."
            emptyAction={addButton}
          />
        </Section>
      </LoadState>

      {adding && <AddRuleset rulesets={custom} onClose={() => setAdding(false)} />}
    </>
  )
}

function AddRuleset({ rulesets, onClose }: { rulesets: Queued<FirewallRuleset>[]; onClose: () => void }) {
  const [family, setFamily] = useState<FirewallFamily>('ipv4')
  const [nameInput, setNameInput] = useState('')
  const [values, setValues] = useState({ ...rulesetSettings(undefined), defaultAction: 'drop' })

  const id = nameInput.trim()
  const ref = { id, kind: 'custom', family } as const
  const ops = rulesetToOps(ref, undefined, values)

  function nameError() {
    const sameFamily = rulesets.filter((other) => other.family === family).map((other) => ({ ...other, name: other.id }))
    return newNameError(id, sameFamily) ?? firewallNameError(id)
  }

  return (
    <FormDrawer
      title="Add ruleset"
      dirty={id !== '' || values.description !== ''}
      onSubmit={() =>
        // Without any option, only the bare node creates the ruleset.
        queueChanges(ops.length > 0 ? ops : [{ op: 'set', path: rulesetPath(ref) }], {
          kind: 'new',
          text: `${FAMILY_LABELS[family]} ruleset ${id}`,
        })
      }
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
                placeholder={family === 'ipv6' ? 'WAN-LAN-v6' : 'WAN-LAN-v4'}
                value={nameInput}
                onChange={setNameInput}
                error={(submitted || id) && nameError()}
              />
              <NativeSelect
                label="Family"
                value={family}
                onChange={(e) => setFamily(e.target.value as FirewallFamily)}
                data={FIREWALL_FAMILIES.map((value) => ({ value, label: FAMILY_LABELS[value] }))}
              />
              <SimpleGrid cols={2} spacing="xs">
                <DefaultActionField
                  kind="custom"
                  value={values.defaultAction}
                  onChange={(defaultAction) => setValues({ ...values, defaultAction })}
                />
                <TextField
                  label="Description"
                  value={values.description}
                  onChange={(description) => setValues({ ...values, description })}
                  error={descriptionError(values.description)}
                />
              </SimpleGrid>
            </Stack>
          </Fieldset>
          <Text size="xs" c="dimmed">
            You add its rules on the page of the ruleset, also before you commit it.
          </Text>
        </Stack>
      )}
    </FormDrawer>
  )
}
