import { Alert, Button, Fieldset, Group, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import CheckGroupField from '../../components/CheckGroupField'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import EntriesField from '../../components/EntriesField'
import EntryNameField from '../../components/EntryNameField'
import FormDrawer from '../../components/FormDrawer'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import RowAction from '../../components/RowAction'
import SecretField from '../../components/SecretField'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import SnmpV3 from '../../components/service/SnmpV3'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import VrfField from '../../components/VrfField'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { useSnmpUsers } from '../../hooks/useSnmpUsers'
import { child } from '../../lib/configTree'
import { descriptionError, ipAddressError, newNameError, numberError, prefixError } from '../../lib/fieldChecks'
import { MASK_PLACEHOLDER } from '../../lib/masking'
import type { Queued, QueuedNode } from '../../lib/queuedRows'
import {
  BLANK_SNMP_COMMUNITY,
  engineIdError,
  parseSnmpCommunities,
  SNMP_ACCESS_MODES,
  SNMP_INTERFACE_TYPES,
  SNMP_OIDS,
  SNMP_PROTOCOLS,
  snmpCommunityPath,
  snmpCommunityToOps,
  snmpPath,
  snmpToOps,
  snmpTrapTargetPath,
  type SnmpCommunity,
  type SnmpCommunityValues,
  type SnmpConfig,
  type SnmpValues,
} from '../../lib/serviceSnmpForm'
import { queueChanges } from '../../store/pendingChanges'

const NAME = 'SNMP'

export default function SnmpPage() {
  const { snmp, rows, loaded, isError } = useServiceConfig()
  const communities = rows(
    (service) => parseSnmpCommunities(child(service, 'snmp')),
    (community) => snmpCommunityPath(community.name),
  )

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <ServiceSwitch name={NAME} path={snmpPath()} service={snmp}>
        <Communities communities={communities} />
        <SnmpV3 />
        <Section title="Settings">
          <SnmpSettings config={snmp} />
        </Section>
      </ServiceSwitch>
    </LoadState>
  )
}

function SnmpSettings({ config }: { config: QueuedNode<SnmpConfig> }) {
  const users = useSnmpUsers()
  const hasHashes = users.some((user) => user.isAuthHashed || user.isPrivacyHashed)

  return (
    <SettingsForm<SnmpValues> target={NAME} long saved={config} committed={config.committed} toOps={snmpToOps}>
      {({ values, update, submitted }) => {
        const field = <K extends keyof SnmpValues>(key: K) => ({
          value: values[key],
          onChange: (value: SnmpValues[K]) => update(key, value),
        })
        const { listenAddresses, trapTargets, enabledOids, interfaceTypes } = values
        return (
          <Stack gap="sm">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Contact"
                placeholder="none"
                {...field('contact')}
                error={descriptionError(values.contact)}
                hint="Who is responsible for the router, such as an email address."
              />
              <TextField
                label="Location"
                placeholder="none"
                {...field('location')}
                error={descriptionError(values.location)}
              />
              <TextField
                label="Description"
                placeholder="automatic"
                {...field('description')}
                error={descriptionError(values.description)}
              />
              <SelectField label="Protocol" options={SNMP_PROTOCOLS} empty="Default (udp)" {...field('protocol')} />
              <VrfField
                {...field('vrf')}
                hint="SNMP is then only reachable in this VRF, and the listen addresses have to be in it."
              />
            </SimpleGrid>
            <EntriesField
              legend="Listen addresses"
              entryName="listen address"
              entries={listenAddresses}
              onChange={field('listenAddresses').onChange}
              blank={() => ({ address: '', port: '' })}
            >
              {({ address, port }, change, isNew) => (
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <EntryNameField
                    label="Address"
                    names={listenAddresses.map((entry) => entry.address)}
                    value={address}
                    onChange={(address) => change({ address })}
                    isNew={isNew}
                    submitted={submitted}
                    placeholder="192.0.2.1"
                    check={ipAddressError}
                    hint="An address of the router. Without any, SNMP is open on all of them."
                  />
                  <TextField
                    label="Port"
                    inputMode="numeric"
                    placeholder="161"
                    value={port}
                    onChange={(port) => change({ port })}
                    error={numberError(port, 1, 65535)}
                  />
                </SimpleGrid>
              )}
            </EntriesField>
            <Fieldset legend="Traps (v2c)">
              <Stack gap="xs">
                <TextField
                  label="Source address"
                  placeholder="automatic"
                  {...field('trapSource')}
                  error={ipAddressError(values.trapSource)}
                  hint="The address of the router that traps come from."
                />
                <EntriesField
                  legend="Targets"
                  entryName="trap target"
                  entries={trapTargets}
                  onChange={field('trapTargets').onChange}
                  blank={() => ({ address: '', community: undefined, hasCommunity: false, port: '' })}
                >
                  {({ address, community, hasCommunity, port }, change, isNew) => (
                    <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
                      <EntryNameField
                        label="Address"
                        names={trapTargets.map((entry) => entry.address)}
                        value={address}
                        onChange={(address) => change({ address })}
                        isNew={isNew}
                        submitted={submitted}
                        placeholder="192.0.2.10"
                        check={ipAddressError}
                        hint="Gets a message when something happens on the router."
                      />
                      <SecretField
                        label="Community"
                        required
                        value={community}
                        onChange={(community) => change({ community })}
                        isSet={hasCommunity}
                        path={[...snmpTrapTargetPath(address.trim()), 'community']}
                        error={
                          community?.includes("'")
                            ? "Leave out the single quote (')."
                            : submitted && !hasCommunity && !community?.trim() && 'Enter the community of the target.'
                        }
                      />
                      <TextField
                        label="Port"
                        inputMode="numeric"
                        placeholder="162"
                        value={port}
                        onChange={(port) => change({ port })}
                        error={numberError(port, 1, 65535)}
                      />
                    </SimpleGrid>
                  )}
                </EntriesField>
              </Stack>
            </Fieldset>
            <OptionalFieldset
              legend="What can be read"
              empty={!enabledOids.length && !interfaceTypes.length && !values.maxInterfaces && !values.smuxPeers.length}
            >
              <Stack gap="xs">
                <CheckGroupField
                  label="Also offer"
                  options={SNMP_OIDS}
                  {...field('enabledOids')}
                  hint="Routes (ip-forward, ip-route-table) and neighbors. They are off because a large table slows the router down when it is read."
                />
                <CheckGroupField
                  label="Only interfaces of these types"
                  options={SNMP_INTERFACE_TYPES}
                  {...field('interfaceTypes')}
                  hint="Without a choice, all interfaces are offered."
                />
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <TextField
                    label="At most this many interfaces"
                    inputMode="numeric"
                    placeholder="no limit"
                    {...field('maxInterfaces')}
                    error={numberError(values.maxInterfaces, 1, 4294967295)}
                    hint="For routers with thousands of interfaces, such as those of dial-in users."
                  />
                  <ListField
                    label="SMUX peers"
                    placeholder="none"
                    {...field('smuxPeers')}
                    hint="Object IDs of other programs on the router that add values of their own. Hardly any program still uses this."
                  />
                </SimpleGrid>
              </Stack>
            </OptionalFieldset>
            <OptionalFieldset legend="Own values from programs" empty={values.scripts.length === 0}>
              <EntriesField
                legend="Programs"
                entryName="program"
                entries={values.scripts}
                onChange={field('scripts').onChange}
                blank={() => ({ name: '', script: '' })}
              >
                {({ name, script }, change, isNew) => (
                  <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                    <EntryNameField
                      names={values.scripts.map((entry) => entry.name)}
                      value={name}
                      onChange={(name) => change({ name })}
                      isNew={isNew}
                      submitted={submitted}
                      placeholder="temperature"
                      check={(name) =>
                        !/^[a-z0-9._-]+$/.test(name) && 'Use only small letters, digits, dots, - and _.'
                      }
                    />
                    <TextField
                      label="Program"
                      required
                      placeholder="/config/user-data/temperature.sh"
                      value={script}
                      onChange={(script) => change({ script })}
                      error={
                        (submitted && !script.trim() && 'Enter a program.') ||
                        (script.trim() !== '' &&
                          !/^[a-z0-9._/-]+$/.test(script.trim()) &&
                          'Use only small letters, digits, dots, /, - and _.')
                      }
                      hint="Runs on the router each time someone asks for the value, which is what it prints. VyOS makes the file executable, but doesn't create it."
                    />
                  </SimpleGrid>
                )}
              </EntriesField>
            </OptionalFieldset>
            <Fieldset legend="Version 3">
              <Stack gap="xs">
                <TextField
                  label="Engine ID"
                  placeholder="none"
                  {...field('engineId')}
                  error={
                    engineIdError(values.engineId) ??
                    (submitted && !values.engineId.trim() && users.length > 0 && 'Users need an engine ID.')
                  }
                  hint="Identifies this router. It has to be different on every device."
                />
                {hasHashes && values.engineId.trim() !== config.engineId && (
                  <Alert color="red" py="xs">
                    The passwords of all users stop working with another engine ID. Enter them again for each user, in
                    the same commit.
                  </Alert>
                )}
              </Stack>
            </Fieldset>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}

function Communities({ communities }: { communities: Queued<SnmpCommunity>[] }) {
  const [shown, setShown] = useState(false)
  const [form, setForm] = useState<{ community?: SnmpCommunity }>()
  const addButton = <Button onClick={() => setForm({})}>Add community</Button>

  const columns: Column<SnmpCommunity>[] = [
    { label: 'Community', render: ({ name }) => (shown ? name : MASK_PLACEHOLDER), mono: true },
    { label: 'Access', render: ({ authorization }) => (authorization === 'rw' ? 'read and write' : 'read') },
    {
      label: 'Allowed clients',
      render: ({ clients, networks }) => [...clients, ...networks].join(', ') || 'everyone',
      mono: true,
    },
  ]

  /** Without the name, because that is what grants access. */
  const describe = (community: SnmpCommunity) =>
    `SNMP community ${communities.findIndex(({ name }) => name === community.name) + 1}`

  return (
    <Section
      title="Communities (v1, v2c)"
      help="The name of a community works like a password. It is sent unencrypted, so version 3 is safer."
      action={
        <Group gap="xs" justify="flex-end">
          {communities.length > 0 && (
            <Button variant="default" onClick={() => setShown(!shown)}>
              {shown ? 'Hide names' : 'Show names'}
            </Button>
          )}
          {addButton}
        </Group>
      }
    >
      <DataTable
        rows={communities}
        rowKey={(community) => community.name}
        columns={columns}
        actions={(community) => (
          <>
            {community.queued !== 'deleted' && (
              <RowAction kind="edit" target={describe(community)} onClick={() => setForm({ community })} />
            )}
            <DeleteAction row={community} path={snmpCommunityPath(community.name)} target={describe(community)} />
          </>
        )}
        empty="No communities yet."
        emptyAction={addButton}
      />
      {form && (
        <CommunityForm
          community={form.community}
          title={form.community ? `Edit ${describe(form.community)}` : 'Add SNMP community'}
          communities={communities}
          onClose={() => setForm(undefined)}
        />
      )}
    </Section>
  )
}

interface CommunityFormProps {
  /** undefined = adding a new community. */
  community?: SnmpCommunity
  title: string
  communities: Queued<SnmpCommunity>[]
  onClose: () => void
}

function CommunityForm({ community, title, communities, onClose }: CommunityFormProps) {
  const [nameInput, setNameInput] = useState('')
  const [values, setValues] = useState<SnmpCommunityValues>(community ?? BLANK_SNMP_COMMUNITY)

  const name = community?.name ?? nameInput.trim()
  const ops = snmpCommunityToOps(name, community, values)

  function field<K extends keyof SnmpCommunityValues>(key: K) {
    return {
      value: values[key],
      onChange: (value: SnmpCommunityValues[K]) => setValues((v) => ({ ...v, [key]: value })),
    }
  }

  function nameError() {
    if (!/^[A-Za-z0-9\-_!@*#]{0,100}$/.test(name)) return 'Use only letters, digits and - _ ! @ * #.'
    // The other errors of newNameError contain the name.
    const error = newNameError(name, communities)
    return name && error ? 'This community already exists, or its deletion is not committed yet. Enter another one.' : error
  }

  return (
    <FormDrawer
      title={title}
      dirty={community ? ops.length > 0 : name !== '' || ops.length > 1}
      onSubmit={() => queueChanges(ops, { kind: community ? 'changed' : 'new', text: 'SNMP community' })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          {!community && (
            <TextField
              label="Community"
              required
              data-autofocus
              type="password"
              autoComplete="new-password"
              value={nameInput}
              onChange={setNameInput}
              error={(submitted || name) && nameError()}
              hint="Whoever knows it has access, so don't use public or private."
            />
          )}
          <SelectField
            label="Access"
            data-autofocus={community ? true : undefined}
            options={SNMP_ACCESS_MODES}
            empty="Default (ro)"
            {...field('authorization')}
            hint="ro can only read values, rw can also change some."
          />
          <ListField
            label="Allowed clients"
            placeholder={values.networks.length > 0 ? 'none' : 'everyone'}
            {...field('clients')}
            check={ipAddressError}
            hint="Addresses of the servers that monitor the router."
          />
          <ListField
            label="Allowed networks"
            placeholder={values.clients.length > 0 ? 'none' : 'everyone'}
            {...field('networks')}
            check={(value) => prefixError(value, value.includes(':'))}
          />
          {values.clients.length === 0 && values.networks.length === 0 && (
            <Alert color="yellow" py="xs">
              Everyone who reaches the router and knows the community has access. Enter the clients or their network.
            </Alert>
          )}
        </Stack>
      )}
    </FormDrawer>
  )
}
