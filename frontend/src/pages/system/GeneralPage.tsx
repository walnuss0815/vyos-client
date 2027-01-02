import { Button, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import Fieldset from '../../components/Fieldset'
import FormDrawer from '../../components/FormDrawer'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import SettingsForm from '../../components/SettingsForm'
import SuggestField from '../../components/SuggestField'
import TextField from '../../components/TextField'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { ipAddressError } from '../../lib/fieldChecks'
import type { Queued, QueuedNode } from '../../lib/queuedRows'
import { compareStrings } from '../../lib/sortable'
import { generalFormToOps, generalToFormValues, hostMappingFormToOps } from '../../lib/systemGeneralForm'
import {
  parseGeneralSettings,
  parseStaticHostMappings,
  staticHostMappingPath,
  systemPath,
} from '../../lib/systemParse'
import type { StaticHostMapping, SystemGeneralSettings } from '../../lib/systemTypes'
import { TIME_ZONES } from '../../lib/timeZones'
import { queueChanges } from '../../store/pendingChanges'

const columns: Column<StaticHostMapping>[] = [
  {
    label: 'Host name',
    render: (mapping) => mapping.hostName,
    compare: (a, b) => compareStrings(a.hostName, b.hostName),
    mono: true,
  },
  { label: 'Addresses', render: (mapping) => mapping.addresses.join(', '), mono: true },
  { label: 'Aliases', render: (mapping) => mapping.aliases.join(', '), mono: true },
]

function hostNameError(name: string) {
  if (name && !/^[A-Za-z0-9][-.A-Za-z0-9]*[A-Za-z0-9]$/.test(name)) {
    return 'Use at least two letters or digits, with only dots and - between them.'
  }
}

function domainError(name: string) {
  if (name && !/^[A-Za-z0-9][-.A-Za-z0-9]*$/.test(name)) return 'Enter a domain like example.com.'
}

function nameServerError(server: string) {
  // Everything else can be the name of an interface.
  if (!/^[a-z][^\s:]*$/i.test(server) && ipAddressError(server)) return 'Enter an address or an interface.'
}

export default function GeneralPage() {
  const { node, rows, loaded, isError } = useQueuedConfig('system')
  const mappings = rows(parseStaticHostMappings, (mapping) => staticHostMappingPath(mapping.hostName))
  const [form, setForm] = useState<{ mapping?: StaticHostMapping }>()

  const addButton = <Button onClick={() => setForm({})}>Add host name</Button>

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load system configuration.">
      <AreaAction>{addButton}</AreaAction>

      <Stack gap="lg">
        <Section title="Static host names" help="Names that the router resolves itself, without asking a DNS server.">
          <DataTable
            rows={mappings}
            rowKey={(mapping) => mapping.hostName}
            columns={columns}
            actions={(mapping) => {
              const target = `host name ${mapping.hostName}`
              return (
                <>
                  {mapping.queued !== 'deleted' && (
                    <RowAction kind="edit" target={target} onClick={() => setForm({ mapping })} />
                  )}
                  <DeleteAction row={mapping} path={staticHostMappingPath(mapping.hostName)} target={target} />
                </>
              )
            }}
            empty="No static host names yet."
            emptyAction={addButton}
          />
        </Section>

        <Section title="Settings">
          <GeneralForm settings={node(parseGeneralSettings, systemPath())} />
        </Section>
      </Stack>

      {form && <HostMappingForm mapping={form.mapping} mappings={mappings} onClose={() => setForm(undefined)} />}
    </LoadState>
  )
}

function GeneralForm({ settings }: { settings: QueuedNode<SystemGeneralSettings> }) {
  const interfaceNames = useInterfaceNames()

  return (
    <SettingsForm
      target="General"
      saved={generalToFormValues(settings)}
      committed={generalToFormValues(settings.committed)}
      toOps={generalFormToOps}
    >
      {({ values, update }) => (
        <Stack gap="sm">
          <Fieldset legend="Router">
            <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
              <TextField
                label="Host name"
                placeholder="vyos"
                value={values.hostName}
                onChange={(value) => update('hostName', value)}
                error={
                  hostNameError(values.hostName.trim()) ??
                  (values.hostName.trim().length > 63 && 'Enter at most 63 characters.')
                }
              />
              <TextField
                label="Domain name"
                placeholder="example.com"
                value={values.domainName}
                onChange={(value) => update('domainName', value)}
                error={domainError(values.domainName.trim())}
              />
              <SuggestField
                label="Time zone"
                placeholder="UTC"
                suggestions={TIME_ZONES}
                limit={100}
                value={values.timeZone}
                onChange={(value) => update('timeZone', value)}
              />
            </SimpleGrid>
          </Fieldset>

          <Fieldset legend="DNS">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <ListField
                label="Name servers"
                placeholder="192.0.2.53"
                suggestions={interfaceNames}
                value={values.nameServers}
                onChange={(value) => update('nameServers', value)}
                check={nameServerError}
                hint="Used by the router itself. With an interface, it uses the servers that the interface gets by DHCP."
              />
              <ListField
                label="Search domains"
                placeholder="example.com"
                value={values.domainSearch}
                onChange={(value) => update('domainSearch', value)}
                check={domainError}
                hint="Tried in this order for names without a domain, such as printer."
              />
            </SimpleGrid>
          </Fieldset>

          <Fieldset legend="Safe apply">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <SelectField
                label="If a change is not confirmed"
                options={['reboot', 'reload']}
                empty="Default (reboot)"
                value={values.undoAction}
                onChange={(value) => update('undoAction', value)}
                hint="reboot starts the router with the last saved configuration, so other unsaved commits are lost too. reload restores the configuration from before the change and keeps the router running."
              />
            </SimpleGrid>
          </Fieldset>
        </Stack>
      )}
    </SettingsForm>
  )
}

interface HostMappingFormProps {
  /** undefined = adding a new host name. */
  mapping?: StaticHostMapping
  mappings: Queued<StaticHostMapping>[]
  onClose: () => void
}

function HostMappingForm({ mapping, mappings, onClose }: HostMappingFormProps) {
  const [nameInput, setNameInput] = useState(mapping?.hostName ?? '')
  const [addresses, setAddresses] = useState(mapping?.addresses ?? [])
  const [aliases, setAliases] = useState(mapping?.aliases ?? [])

  const name = nameInput.trim()
  const ops = hostMappingFormToOps(name, mapping, { addresses, aliases })

  function nameError() {
    if (!name) return 'Enter a host name.'
    const existing = mappings.find((other) => other.hostName === name)
    if (existing?.queued === 'deleted') return `Commit the deletion of ${name} before you add it again.`
    if (existing) return `${name} already exists. Enter another one.`
    return hostNameError(name)
  }

  return (
    <FormDrawer
      title={mapping ? `Edit host name ${name}` : 'Add host name'}
      dirty={ops.length > 0 || (!mapping && name !== '')}
      onSubmit={() =>
        queueChanges(ops, { kind: mapping ? 'changed' : 'new', text: `host name ${name}: ${addresses.join(', ')}` })
      }
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Host name"
            required={!mapping}
            data-autofocus={mapping ? undefined : true}
            locked={!!mapping}
            placeholder="fileserver"
            value={nameInput}
            onChange={setNameInput}
            error={!mapping && (submitted || name) && nameError()}
          />
          <ListField
            label="Addresses"
            required
            data-autofocus={mapping ? true : undefined}
            placeholder="192.0.2.10"
            value={addresses}
            onChange={setAddresses}
            check={ipAddressError}
            error={submitted && addresses.length === 0 && 'Enter an address.'}
          />
          <ListField
            label="Aliases"
            placeholder="files"
            value={aliases}
            onChange={setAliases}
            check={(alias) => hostNameError(alias) ?? (alias.length > 63 ? 'Enter at most 63 characters.' : undefined)}
            hint="Other names for the same addresses."
          />
        </Stack>
      )}
    </FormDrawer>
  )
}
