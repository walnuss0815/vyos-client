import { Badge, Button, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import CheckField from '../../components/CheckField'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import DisableAction from '../../components/DisableAction'
import FormDrawer from '../../components/FormDrawer'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import StatusPanel from '../../components/StatusPanel'
import SuggestField from '../../components/SuggestField'
import TextField from '../../components/TextField'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { useLldpNeighbors } from '../../hooks/useServiceStatus'
import { child } from '../../lib/configTree'
import { ipAddressError, newNameError } from '../../lib/fieldChecks'
import type { Queued, QueuedNode } from '../../lib/queuedRows'
import {
  BLANK_LLDP_INTERFACE,
  LLDP_DATUMS,
  LLDP_MODES,
  lldpInterfacePath,
  lldpInterfaceToOps,
  lldpPath,
  lldpToOps,
  parseLldpInterfaces,
  type LldpConfig,
  type LldpInterface,
  type LldpInterfaceValues,
  type LldpValues,
} from '../../lib/serviceLldpForm'
import { compareNames } from '../../lib/sortable'
import type { LldpNeighbor } from '../../lib/vyosApi'
import { queueChanges } from '../../store/pendingChanges'

const NAME = 'LLDP'

const MODES: Record<string, string> = {
  '': 'send and receive',
  'rx-tx': 'send and receive',
  tx: 'only send',
  rx: 'only receive',
}

const columns: Column<LldpInterface>[] = [
  { label: 'Interface', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
  { label: 'Messages', render: ({ mode }) => (mode === 'disable' ? 'none' : (MODES[mode] ?? mode)) },
  { label: 'Position', render: ({ latitude, longitude }) => latitude && `${latitude} ${longitude}`, mono: true },
  { label: 'Emergency number', render: ({ elin }) => elin, mono: true },
]

const neighborColumns: Column<LldpNeighbor>[] = [
  {
    label: 'Device',
    render: ({ device }) => device || 'unnamed',
    compare: (a, b) => compareNames(a.device, b.device),
    mono: true,
  },
  {
    label: 'Local port',
    render: ({ localPort }) => localPort,
    compare: (a, b) => compareNames(a.localPort, b.localPort),
    mono: true,
  },
  { label: 'Remote port', render: ({ remotePort }) => remotePort, mono: true },
  { label: 'Platform', render: ({ platform }) => platform },
]

export default function LldpPage() {
  const { lldp, snmp, rows, loaded, isError } = useServiceConfig()
  const interfaces = rows(
    (service) => parseLldpInterfaces(child(service, 'lldp')),
    (row) => lldpInterfacePath(row.name),
  )
  const [form, setForm] = useState<{ row?: LldpInterface }>()
  const neighbors = useLldpNeighbors(lldp.committed.enabled)
  const addButton = <Button onClick={() => setForm({})}>Add interface</Button>

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <ServiceSwitch name={NAME} path={lldpPath()} service={lldp}>
        {lldp.committed.enabled && (
          <StatusPanel title="Neighbors" query={neighbors} error="Failed to load the LLDP neighbors.">
            {(rows) => (
              <DataTable
                rows={rows}
                rowKey={(neighbor) => String(rows.indexOf(neighbor))}
                columns={neighborColumns}
                empty="No neighbors found."
              />
            )}
          </StatusPanel>
        )}
        <Section
          title="Interfaces"
          help="Through LLDP, devices on the same cable tell each other who they are. Limit it to networks where everyone may know that."
        >
          <AreaAction>{addButton}</AreaAction>
          <DataTable
            rows={interfaces}
            rowKey={(row) => row.name}
            columns={columns}
            badges={(row) => row.mode === 'disable' && <Badge color="gray">Disabled</Badge>}
            actions={(row) => {
              const target = `LLDP interface ${row.name}`
              return (
                <>
                  {row.queued !== 'deleted' && (
                    <RowAction kind="edit" target={target} onClick={() => setForm({ row })} />
                  )}
                  <DisableAction
                    row={{ disabled: row.mode === 'disable', queued: row.queued }}
                    path={lldpInterfacePath(row.name)}
                    option="mode"
                    value="disable"
                    target={target}
                    warning={
                      ['tx', 'rx'].includes(row.mode)
                        ? `Disabling replaces the mode ${row.mode}. If you enable the interface again, it sends and receives, as it does by default.`
                        : undefined
                    }
                  />
                  <DeleteAction row={row} path={lldpInterfacePath(row.name)} target={target} />
                </>
              )
            }}
            empty="No interfaces yet. Without any, LLDP runs on all of them."
            emptyAction={addButton}
          />
        </Section>
        <Section title="Settings">
          <LldpSettings config={lldp} hasSnmp={snmp.enabled} />
        </Section>
      </ServiceSwitch>
      {form && <InterfaceForm row={form.row} rows={interfaces} onClose={() => setForm(undefined)} />}
    </LoadState>
  )
}

interface InterfaceFormProps {
  /** undefined = adding a new interface. */
  row?: LldpInterface
  rows: Queued<LldpInterface>[]
  onClose: () => void
}

function InterfaceForm({ row, rows, onClose }: InterfaceFormProps) {
  const [nameInput, setNameInput] = useState(row?.name ?? '')
  const [values, setValues] = useState<LldpInterfaceValues>(row ?? BLANK_LLDP_INTERFACE)
  const interfaceNames = useInterfaceNames()

  const name = nameInput.trim()
  const ops = lldpInterfaceToOps(name, row, values)
  const { latitude, longitude, altitude, datum, elin } = values
  const hasPosition = [latitude, longitude, altitude, datum].some((text) => text.trim())

  function field<K extends keyof LldpInterfaceValues>(key: K) {
    return { value: values[key], onChange: (value: string) => setValues((v) => ({ ...v, [key]: value })) }
  }

  function coordinateError(input: string, pattern: RegExp, example: string, submitted: boolean) {
    const value = input.trim()
    if (value ? !pattern.test(value) : submitted && hasPosition) return `Enter a value like ${example}.`
  }

  return (
    <FormDrawer
      title={row ? `Edit LLDP interface ${name}` : 'Add LLDP interface'}
      dirty={row ? ops.length > 0 : name !== '' || ops.length > 1}
      onSubmit={() => queueChanges(ops, { kind: row ? 'changed' : 'new', text: `LLDP interface ${name}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <SuggestField
            label="Interface"
            required={!row}
            locked={!!row}
            data-autofocus={row ? undefined : true}
            placeholder="eth0"
            suggestions={['all', ...interfaceNames]}
            value={nameInput}
            onChange={setNameInput}
            error={
              !row && (name ? newNameError(name, rows) : submitted && 'Enter an interface, or all for every interface.')
            }
            hint="Or all for every interface. As soon as one is listed, LLDP only runs on those in the list."
          />
          <SelectField
            label="Mode"
            data-autofocus={row ? true : undefined}
            options={LLDP_MODES}
            empty="Default (rx-tx)"
            {...field('mode')}
            hint="tx only sends messages, rx only receives them."
          />
          <OptionalFieldset legend="Position" empty={!hasPosition && !elin.trim()}>
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Latitude"
                placeholder="52.516274N"
                {...field('latitude')}
                error={coordinateError(latitude, /^\d+(\.\d+)?[ns]$/i, '52.516274N', submitted)}
              />
              <TextField
                label="Longitude"
                placeholder="13.377704E"
                {...field('longitude')}
                error={coordinateError(longitude, /^\d+(\.\d+)?[ew]$/i, '13.377704E', submitted)}
              />
              <TextField label="Altitude (meters)" placeholder="0" {...field('altitude')} />
              <SelectField
                label="Reference system"
                options={LLDP_DATUMS}
                empty="Default (WGS84)"
                {...field('datum')}
                hint="GPS and most maps use WGS84."
              />
              <TextField
                label="Emergency number (ELIN)"
                inputMode="numeric"
                placeholder="none"
                {...field('elin')}
                error={elin.trim() && !/^\d{10,25}$/.test(elin.trim()) && 'Enter 10 to 25 digits.'}
                hint="IP phones pass it on in an emergency call, so that the caller can be found."
              />
            </SimpleGrid>
          </OptionalFieldset>
        </Stack>
      )}
    </FormDrawer>
  )
}

function LldpSettings({ config, hasSnmp }: { config: QueuedNode<LldpConfig>; hasSnmp: boolean }) {
  return (
    <SettingsForm<LldpValues> target={NAME} saved={config} committed={config.committed} toOps={lldpToOps}>
      {({ values, update }) => {
        const field = <K extends keyof LldpValues>(key: K) => ({
          value: values[key],
          onChange: (value: LldpValues[K]) => update(key, value),
        })
        return (
          <Stack gap="sm">
            <ListField
              label="Management addresses"
              placeholder="automatic"
              {...field('managementAddresses')}
              check={ipAddressError}
              hint="The addresses of the router that neighbors are told to manage it with."
            />
            {(hasSnmp || values.snmp) && (
              <CheckField
                label="Offer the neighbors over SNMP"
                {...field('snmp')}
                hint="Only possible while SNMP is switched on."
              />
            )}
            <Fieldset legend="Also understand">
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <CheckField label="CDP (Cisco)" {...field('legacyCdp')} />
                <CheckField label="EDP (Extreme)" {...field('legacyEdp')} />
                <CheckField label="FDP (Foundry)" {...field('legacyFdp')} />
                <CheckField label="SONMP (Nortel)" {...field('legacySonmp')} />
              </SimpleGrid>
            </Fieldset>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}
