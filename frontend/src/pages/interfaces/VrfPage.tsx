import { Alert, Badge, Button, Stack } from '@mantine/core'
import { useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import CheckField from '../../components/CheckField'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import DisableAction from '../../components/DisableAction'
import FormDrawer from '../../components/FormDrawer'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import RouteMapsField from '../../components/RouteMapsField'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { useIsSince } from '../../hooks/useIsSince'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useUsesWarning } from '../../hooks/useUsesWarning'
import { child, childEntries, hasOtherKeys, isRecord } from '../../lib/configTree'
import { descriptionError, numberError } from '../../lib/fieldChecks'
import { keptEntries } from '../../lib/formFields'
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
  type IpFamilyOptions,
  type VrfSettings,
} from '../../lib/vrfForm'
import { vrfUses } from '../../lib/vrfUses'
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

const DISABLE_WARNING =
  'The interfaces of this VRF can then no longer reach each other or the router. If you reach the router through one of them, you lose access to this app. Use Safe apply for the commit.'

export default function VrfPage() {
  const { data, rows, node, loaded, isError } = useQueuedConfig('vrf')
  const uses = useUsesWarning()
  const deletesTogether = useIsSince(2026, 2)
  const [form, setForm] = useState<{ vrf?: VrfSettings }>()

  const vrfs = rows(parseVrfSettings, (vrf) => vrfPath(vrf.name))
  const { committed, bindToAll } = node(parseVrfServices, ['vrf'])

  function deleteWarning(name: string) {
    const vrf = child(child(data?.data, 'name'), name)
    return [
      uses.warning((config) => vrfUses(config, name)),
      servicesWarning(child(vrf, 'service')),
      protocolsWarning(name, child(vrf, 'protocols'), deletesTogether),
    ]
      .filter(Boolean)
      .join(' ')
  }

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
                <DisableAction row={vrf} path={vrfPath(vrf.name)} target={target} warning={DISABLE_WARNING} />
                <DeleteAction
                  row={vrf}
                  path={vrfPath(vrf.name)}
                  target={target}
                  warning={deleteWarning(vrf.name)}
                  warnNew
                  disabled={uses.loading}
                />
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

/** The DHCP servers that are lost with a VRF. */
function servicesWarning(services: unknown) {
  const lost = [
    ['dhcp-server', 'DHCP server'],
    ['dhcpv6-server', 'DHCPv6 server'],
  ].flatMap(([node, title]) => {
    const networks = childEntries(child(services, node), 'shared-network-name').map(([name]) => name)
    return networks.length > 0 ? [`Its ${title} is deleted too, with ${new Intl.ListFormat('en').format(networks)}.`] : []
  })
  return lost.join(' ')
}

/** What is lost with a VRF, and what VyOS 2025.11 rejects. It also does so if
 * both are deleted in the same commit. */
function protocolsWarning(name: string, protocols: unknown, deletesTogether: boolean) {
  if (!hasOtherKeys(protocols, ['failover'])) return
  const { static: routes, failover: _, ...others } = protocols as Record<string, unknown>
  const isLeftover = isRecord(routes) && Object.keys(routes).length === 0 && Object.keys(others).length === 0
  if (deletesTogether) return isLeftover ? undefined : 'Its routes and routing protocols are deleted too.'
  return isLeftover
    ? `It has no routes, but an empty “static” is left over from them. This version of VyOS can reject the commit then: delete “vrf name ${name} protocols static” in the Config Tree, commit, and then delete the VRF.`
    : 'Its routes and routing protocols are deleted too. This version of VyOS can reject the commit then: delete those first, commit, and then delete the VRF.'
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
    if (existing) return `VRF ${name} already exists. Enter another one.`
  }

  function tableError() {
    if (!table) return 'Enter a routing table ID.'
    if (!/^\d+$/.test(table)) return 'Enter a whole number.'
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
            locked={!!vrf}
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
            locked={!!vrf}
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
            <Alert color="red" py="xs">
              {DISABLE_WARNING}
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
  values: IpFamilyOptions
  onChange: (values: IpFamilyOptions) => void
  submitted: boolean
}

function VrfFamilyFields({ family, values, onChange, submitted }: VrfFamilyFieldsProps) {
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
        <RouteMapsField
          entryName={`${label} route map`}
          options={VRF_PROTOCOLS[family]}
          entries={protocols}
          onChange={(protocols) => onChange({ ...values, protocols })}
          submitted={submitted}
          hint="Decides which of these routes the VRF really uses, and can change them."
        />
      </Stack>
    </OptionalFieldset>
  )
}
