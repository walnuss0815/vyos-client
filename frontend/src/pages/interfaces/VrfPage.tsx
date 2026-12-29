import { Alert, Badge, Button, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import CheckField from '../../components/CheckField'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import EntriesField from '../../components/EntriesField'
import FormDrawer from '../../components/FormDrawer'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import SettingsForm from '../../components/SettingsForm'
import SuggestField from '../../components/SuggestField'
import TextField from '../../components/TextField'
import { usePolicyNames } from '../../hooks/usePolicyNames'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { descriptionError, numberError } from '../../lib/fieldChecks'
import { keptEntries, missingError } from '../../lib/formFields'
import { vrfPath } from '../../lib/interfaceParse'
import type { Queued } from '../../lib/queuedRows'
import { compareNumbers, compareStrings } from '../../lib/sortable'
import {
  BLANK_VRF,
  parseVrfServices,
  parseVrfSettings,
  VRF_PROTOCOLS,
  vrfServicesToOps,
  vrfToOps,
  type VrfFamily,
  type VrfSettings,
} from '../../lib/vrfForm'
import { isValidVyOSIdentifier } from '../../lib/vyosIdentifier'
import { queueChanges } from '../../store/pendingChanges'

const columns: Column<VrfSettings>[] = [
  { label: 'Name', render: (vrf) => vrf.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  {
    label: 'Routing table',
    render: (vrf) => vrf.table,
    compare: (a, b) => compareNumbers(Number(a.table), Number(b.table)),
    mono: true,
  },
  { label: 'Description', render: (vrf) => vrf.description },
]

export default function VrfPage() {
  const { rows, node, loaded, isError } = useQueuedConfig('vrf')
  const [form, setForm] = useState<{ vrf?: VrfSettings }>()

  const vrfs = rows(parseVrfSettings, (vrf) => vrfPath(vrf.name))
  const { committed, bindToAll } = node(parseVrfServices, ['vrf'])

  const addButton = <Button onClick={() => setForm({})}>Add VRF</Button>

  return (
    <>
      <AreaAction>{addButton}</AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load VRF configuration.">
        <DataTable
          rows={vrfs}
          rowKey={(vrf) => vrf.name}
          columns={columns}
          badges={(vrf) => vrf.disabled && <Badge color="gray">Disabled</Badge>}
          actions={(vrf) => {
            const target = `VRF ${vrf.name}`
            return (
              <>
                {vrf.queued !== 'deleted' && <RowAction kind="edit" target={target} onClick={() => setForm({ vrf })} />}
                <DeleteAction row={vrf} path={vrfPath(vrf.name)} target={target} />
              </>
            )
          }}
          empty="No VRFs yet."
          emptyAction={addButton}
        />
        {(vrfs.length > 0 || bindToAll) && (
          <div className="mt-6">
            <Section title="Services of the router">
              <SettingsForm
                target="VRF services"
                saved={{ bindToAll }}
                committed={committed}
                toOps={vrfServicesToOps}
              >
                {({ values, update }) => (
                  <CheckField
                    label="Reachable from every VRF"
                    value={values.bindToAll}
                    onChange={(value) => update('bindToAll', value)}
                    hint="Services without a VRF of their own, such as SSH and this API, then also answer in all VRFs, unless the firewall stops it."
                  />
                )}
              </SettingsForm>
            </Section>
          </div>
        )}
      </LoadState>

      {form && <VrfForm vrf={form.vrf} vrfs={vrfs} onClose={() => setForm(undefined)} />}
    </>
  )
}

interface VrfFormProps {
  /** undefined = adding a new VRF. */
  vrf?: VrfSettings
  vrfs: Queued<VrfSettings>[]
  onClose: () => void
}

function VrfForm({ vrf, vrfs, onClose }: VrfFormProps) {
  const [values, setValues] = useState(vrf ?? BLANK_VRF)
  const update = (changed: Partial<VrfSettings>) => setValues((v) => ({ ...v, ...changed }))

  const name = values.name.trim()
  const table = values.table.trim()
  const ops = vrfToOps(vrf, values)

  function nameError() {
    if (!name) return 'Enter a name.'
    if (!isValidVyOSIdentifier(name)) return 'Use only letters, digits, - and _, starting with a letter or digit.'
    const existing = vrfs.find((vrf) => vrf.name === name)
    if (existing?.queued === 'deleted') return `Commit the deletion of VRF ${name} before you use the name again.`
    if (existing) return `VRF ${name} already exists.`
  }

  function tableError() {
    if (!table) return 'Enter a routing table ID.'
    if (!/^\d+$/.test(table)) return 'Must be a whole number.'
  }

  function vniError() {
    const vni = values.vni.trim()
    const other = keptEntries(vrfs).find((other) => other.name !== vrf?.name && other.vni === vni)
    if (vni && other) return `Already used by ${other.name}.`
    return numberError(vni, 0, 16777214)
  }

  function queue() {
    queueChanges(ops, {
      kind: vrf ? 'changed' : 'new',
      text: vrf ? `VRF ${name}` : `VRF ${name}: routing table ${table}`,
    })
  }

  return (
    <FormDrawer
      title={vrf ? `Edit VRF ${name}` : 'Add VRF'}
      dirty={vrf ? ops.length > 0 : values !== BLANK_VRF}
      onSubmit={queue}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Name"
            required={!vrf}
            disabled={!!vrf}
            data-autofocus={vrf ? undefined : true}
            placeholder="red"
            value={values.name}
            onChange={(name) => update({ name })}
            error={!vrf && (submitted || name) && nameError()}
            hint="A VRF is a separate, isolated routing table. Interfaces are assigned to it on the Ethernet, Bonding and Bridge tabs."
          />
          <TextField
            label="Routing table ID"
            required={!vrf}
            disabled={!!vrf}
            inputMode="numeric"
            placeholder="100"
            value={values.table}
            onChange={(table) => update({ table })}
            error={!vrf && (submitted || table) && tableError()}
            hint="Can't be changed later. To use another one, delete the VRF and create it again."
          />
          <TextField
            label="Description"
            data-autofocus={vrf ? true : undefined}
            value={values.description}
            onChange={(description) => update({ description })}
            error={descriptionError(values.description)}
          />
          <CheckField label="Disabled" value={values.disabled} onChange={(disabled) => update({ disabled })} />
          {values.disabled && !vrf?.disabled && (
            <Alert color="yellow" py="xs">
              The interfaces of this VRF can then no longer reach each other or the router. If you reach the router
              through one of them, you lose access to this app. Use Safe apply for the commit.
            </Alert>
          )}
          {(['ipv4', 'ipv6'] as const).map((family) => (
            <VrfFamilyFields
              key={family}
              family={family}
              values={values[family]}
              onChange={(changed) => update({ [family]: changed })}
              submitted={submitted}
            />
          ))}
          <OptionalFieldset legend="Overlay network" empty={!values.vni}>
            <TextField
              label="VNI"
              inputMode="numeric"
              placeholder="none"
              value={values.vni}
              onChange={(vni) => update({ vni })}
              error={vniError()}
              hint="The number of the VXLAN that carries the routes of this VRF between routers, for BGP EVPN."
            />
          </OptionalFieldset>
        </Stack>
      )}
    </FormDrawer>
  )
}

interface VrfFamilyFieldsProps {
  family: 'ipv4' | 'ipv6'
  values: VrfFamily
  onChange: (values: VrfFamily) => void
  submitted: boolean
}

function VrfFamilyFields({ family, values, onChange, submitted }: VrfFamilyFieldsProps) {
  const routeMaps = usePolicyNames()('route-map')
  const label = family === 'ipv4' ? 'IPv4' : 'IPv6'
  const { noForwarding, noDefaultNextHop, protocols } = values

  return (
    <OptionalFieldset legend={label} empty={!noForwarding && !noDefaultNextHop && protocols.length === 0}>
      <Stack gap="xs">
        <CheckField
          label={`Don't forward ${label}`}
          value={noForwarding}
          onChange={(noForwarding) => onChange({ ...values, noForwarding })}
          hint="The router still answers in this VRF, but passes nothing on between its interfaces."
        />
        <CheckField
          label={`${label}: don't look for next hops through the default route`}
          value={noDefaultNextHop}
          onChange={(noDefaultNextHop) => onChange({ ...values, noDefaultNextHop })}
          hint="A route whose next hop only the default route leads to is then not used. For routing protocols such as BGP."
        />
        <EntriesField
          legend="Route maps"
          entryName={`${label} route map`}
          entries={protocols}
          onChange={(protocols) => onChange({ ...values, protocols })}
          blank={() => ({ protocol: '', routeMap: '' })}
        >
          {(entry, change, isNew) => (
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <SelectField
                label="Routes from"
                disabled={!isNew}
                options={VRF_PROTOCOLS[family]}
                labels={{ any: 'all sources' }}
                empty="Choose a source"
                value={entry.protocol}
                onChange={(protocol) => change({ protocol })}
                error={
                  (submitted && !entry.protocol && 'Choose a source.') ||
                  (entry.protocol &&
                    protocols.filter(({ protocol }) => protocol === entry.protocol).length > 1 &&
                    'Already in the list.')
                }
              />
              <SuggestField
                label="Route map"
                required
                suggestions={routeMaps}
                value={entry.routeMap}
                onChange={(routeMap) => change({ routeMap })}
                error={
                  (submitted && !entry.routeMap.trim() && 'Choose a route map.') ||
                  missingError(entry.routeMap.trim(), routeMaps, 'route map')
                }
                hint="Decides which of these routes the VRF really uses, and can change them."
              />
            </SimpleGrid>
          )}
        </EntriesField>
      </Stack>
    </OptionalFieldset>
  )
}
