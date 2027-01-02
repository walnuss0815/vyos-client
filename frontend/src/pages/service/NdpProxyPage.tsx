import { Badge, Button, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import CheckField from '../../components/CheckField'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import DisableAction from '../../components/DisableAction'
import EntriesField from '../../components/EntriesField'
import EntryNameField from '../../components/EntryNameField'
import FormDrawer from '../../components/FormDrawer'
import InterfaceField from '../../components/InterfaceField'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { child } from '../../lib/configTree'
import { ipv6Error, newNameError, numberError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import {
  BLANK_NDP_PROXY_INTERFACE,
  NDP_PROXY_MODES,
  ndpProxyInterfacePath,
  ndpProxyInterfaceToOps,
  ndpProxyPath,
  ndpProxySettingsToOps,
  parseNdpProxyInterfaces,
  type NdpProxyInterface,
  type NdpProxyInterfaceValues,
  type NdpProxyPrefix,
  type NdpProxySettings,
} from '../../lib/serviceNdpProxyForm'
import { compareNames } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'

const columns: Column<NdpProxyInterface>[] = [
  { label: 'Interface', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
  { label: 'Answers for', render: ({ prefixes }) => prefixes.map(describePrefix).join(', ') || 'nothing', mono: true },
]

function describePrefix({ prefix, mode, interface: target, disabled }: NdpProxyPrefix) {
  const details = [mode === 'interface' ? `through ${target}` : mode, disabled && 'disabled'].filter(Boolean)
  return prefix + (details.length > 0 ? ` (${details.join(', ')})` : '')
}

export default function NdpProxyPage() {
  const { ndpProxy, rows, loaded, isError } = useServiceConfig()
  const interfaces = rows(
    (service) => parseNdpProxyInterfaces(child(service, 'ndp-proxy')),
    (row) => ndpProxyInterfacePath(row.name),
  )
  const [form, setForm] = useState<{ row?: NdpProxyInterface }>()
  const addButton = <Button onClick={() => setForm({})}>Add interface</Button>

  /** VyOS keeps the service running without interfaces, so it goes with the
   * last, unless it has settings of its own. */
  function deletePath({ name, queued }: Queued<NdpProxyInterface>) {
    const isLast = interfaces.every((other) => other.name === name || other.queued === 'deleted')
    return isLast && queued !== 'new' && !ndpProxy.committed.routeRefresh ? ndpProxyPath() : ndpProxyInterfacePath(name)
  }

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <AreaAction>{addButton}</AreaAction>
      <Section
        title="Interfaces"
        help="The router answers on these interfaces in the name of devices that are behind another one. Needed if your provider expects all devices of a prefix in its own network."
      >
        <DataTable
          rows={interfaces}
          rowKey={(row) => row.name}
          columns={columns}
          badges={(row) => row.disabled && <Badge color="gray">Disabled</Badge>}
          actions={(row) => {
            const target = `NDP proxy interface ${row.name}`
            return (
              <>
                {row.queued !== 'deleted' && <RowAction kind="edit" target={target} onClick={() => setForm({ row })} />}
                <DisableAction row={row} path={ndpProxyInterfacePath(row.name)} target={target} />
                <DeleteAction row={row} path={deletePath(row)} target={target} />
              </>
            )
          }}
          empty="No NDP proxy interfaces yet."
          emptyAction={addButton}
        />
      </Section>
      <Section title="Settings">
        <SettingsForm<NdpProxySettings>
          target="NDP proxy"
          saved={ndpProxy}
          committed={ndpProxy.committed}
          toOps={ndpProxySettingsToOps}
        >
          {({ values, update }) => (
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Read routes every (milliseconds)"
                inputMode="numeric"
                placeholder="30000"
                value={values.routeRefresh}
                onChange={(value) => update('routeRefresh', value)}
                error={numberError(values.routeRefresh, 10000, 120000)}
                hint="Only matters for prefixes with the mode auto."
              />
            </SimpleGrid>
          )}
        </SettingsForm>
      </Section>
      {form && <InterfaceForm row={form.row} rows={interfaces} onClose={() => setForm(undefined)} />}
    </LoadState>
  )
}

interface InterfaceFormProps {
  /** undefined = adding a new interface. */
  row?: NdpProxyInterface
  rows: Queued<NdpProxyInterface>[]
  onClose: () => void
}

function InterfaceForm({ row, rows, onClose }: InterfaceFormProps) {
  const [nameInput, setNameInput] = useState(row?.name ?? '')
  const [values, setValues] = useState<NdpProxyInterfaceValues>(row ?? BLANK_NDP_PROXY_INTERFACE)

  const name = nameInput.trim()
  const ops = ndpProxyInterfaceToOps(name, row, values)

  function field<K extends keyof NdpProxyInterfaceValues>(key: K) {
    return {
      value: values[key],
      onChange: (value: NdpProxyInterfaceValues[K]) => setValues((v) => ({ ...v, [key]: value })),
    }
  }

  return (
    <FormDrawer
      title={row ? `Edit NDP proxy interface ${name}` : 'Add NDP proxy interface'}
      dirty={row ? ops.length > 0 : name !== '' || ops.length > 1}
      onSubmit={() => queueChanges(ops, { kind: row ? 'changed' : 'new', text: `NDP proxy interface ${name}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <InterfaceField
            label="Interface"
            required={!row}
            locked={!!row}
            data-autofocus={row ? undefined : true}
            placeholder="eth0"
            value={nameInput}
            onChange={setNameInput}
            error={!row && (name ? newNameError(name, rows) : submitted && 'Enter an interface.')}
            hint="Where the questions arrive, such as the interface to your provider."
          />
          <EntriesField
            legend="Prefixes"
            entryName="prefix"
            entries={values.prefixes}
            onChange={field('prefixes').onChange}
            blank={() => ({ prefix: '', mode: '', interface: '', disabled: false })}
          >
            {(entry, change, isNew) => (
              <Stack gap="xs">
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <EntryNameField
                    label="Prefix"
                    names={values.prefixes.map(({ prefix }) => prefix)}
                    value={entry.prefix}
                    onChange={(prefix) => change({ prefix })}
                    isNew={isNew}
                    submitted={submitted}
                    placeholder="2001:db8::/64"
                    check={ipv6Error}
                    hint="Or a single address."
                  />
                  <SelectField
                    label="Mode"
                    options={NDP_PROXY_MODES}
                    empty="Default (static)"
                    value={entry.mode}
                    onChange={(mode) => change({ mode })}
                    hint="static always answers, auto only if there is a route to the address, and interface asks on another interface first."
                  />
                  {entry.mode === 'interface' && (
                    <InterfaceField
                      label="Ask on"
                      required
                      placeholder="eth1"
                      value={entry.interface}
                      onChange={(value) => change({ interface: value })}
                      error={submitted && !entry.interface.trim() && !entry.disabled && 'Enter an interface.'}
                    />
                  )}
                </SimpleGrid>
                <CheckField
                  label="Disable this prefix"
                  value={entry.disabled}
                  onChange={(disabled) => change({ disabled })}
                />
              </Stack>
            )}
          </EntriesField>
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Wait for an answer (ms)"
              inputMode="numeric"
              placeholder="500"
              {...field('timeout')}
              error={numberError(values.timeout, 500, 120000)}
            />
            <TextField
              label="Remember answers (ms)"
              inputMode="numeric"
              placeholder="30000"
              {...field('ttl')}
              error={numberError(values.ttl, 10000, 120000)}
            />
          </SimpleGrid>
          <CheckField
            label="Present itself as a router"
            {...field('enableRouterBit')}
            hint="Sets the router flag in the answers."
          />
          <CheckField label="Disable this interface" {...field('disabled')} />
        </Stack>
      )}
    </FormDrawer>
  )
}
