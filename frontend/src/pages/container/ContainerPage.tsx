import { Alert, Badge, Checkbox, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { useParams } from 'react-router-dom'
import {
  DevicesField,
  EnvironmentField,
  LabelsField,
  NetworkFields,
  PortsField,
  SysctlField,
  TmpfsField,
  VolumesField,
  type ContainerFieldsProps,
} from '../../components/container/ContainerFields'
import CheckField from '../../components/CheckField'
import ContainerImageField from '../../components/container/ContainerImageField'
import ContainerImageUpdateCheck from '../../components/container/ContainerImageUpdateCheck'
import ContainerLog from '../../components/container/ContainerLog'
import ContainerStateBadge from '../../components/container/ContainerStateBadge'
import EntryPage from '../../components/EntryPage'
import ListField from '../../components/ListField'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { useContainerStates } from '../../hooks/useContainerStates'
import { useIsSince } from '../../hooks/useIsSince'
import { useOwnContainer } from '../../hooks/useOwnContainer'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useSystemInfo } from '../../hooks/useSystemInfo'
import { containerFormToOps, containerToFormValues } from '../../lib/containerForm'
import {
  containerNamePath,
  containerNetworkPath,
  parseContainerNetworks,
  parseContainers,
} from '../../lib/containerParse'
import {
  blankContainerDefinition,
  CONTAINER_CAPABILITIES,
  CONTAINER_LOG_DRIVERS,
  CONTAINER_RESTART_POLICIES,
} from '../../lib/containerTypes'
import { descriptionError, ipAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'

export default function ContainerPage() {
  const { name = '' } = useParams()
  const { rows, node, loaded, isError } = useQueuedConfig('container')
  const path = containerNamePath(name)
  const container = rows(parseContainers, (row) => containerNamePath(row.name)).find((row) => row.name === name)
  const networks = rows(parseContainerNetworks, (network) => containerNetworkPath(network.name))
  const { committed } = node(
    (tree) => parseContainers(tree).find((row) => row.name === name) ?? { name, ...blankContainerDefinition() },
    path,
  )
  const { ownName, lossWarning, enableWarning } = useOwnContainer()
  const isOwn = name === ownName
  const { stateOf, isError: isStateError } = useContainerStates()
  const state = stateOf(name)
  const updateChecks = useSystemInfo().data?.containerUpdateChecksEnabled

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load container configuration.">
      <EntryPage
        back={{ to: '/container/containers', label: 'Containers' }}
        kind="container"
        name={name}
        row={container}
        path={path}
        warning={lossWarning(name)}
        badges={
          <>
            {state && <ContainerStateBadge state={state} />}
            {isOwn && <Badge>This app</Badge>}
            {container?.disabled && <Badge color="gray">Disabled</Badge>}
            {container?.privileged && <Badge color="yellow">Privileged</Badge>}
          </>
        }
      >
        {(row) => (
          <>
            {isStateError && <LoadError>Failed to load the state of the container.</LoadError>}
            {isOwn && (
              <Alert color="red" mb="md" py="xs">
                This app runs in this container, and each change restarts it. With a wrong setting it stays
                unreachable, and you need the command line of VyOS to go back.
              </Alert>
            )}
            {updateChecks && row.image && <ContainerImageUpdateCheck container={row} isOwn={isOwn} />}
            {/* The router only has a log once the container is committed, and keeps it when it stops. */}
            {row.queued !== 'new' && <ContainerLog key={name} name={name} />}
            <Section title="Settings">
              <SettingsForm
                target={`container ${name}`}
                long
                saved={containerToFormValues(row)}
                committed={containerToFormValues(committed)}
                toOps={(before, after) => containerFormToOps(name, before, after)}
              >
                {(form) => (
                  <Stack gap="sm">
                    <GeneralFields
                      {...form}
                      notice={
                        form.values.disabled === row.disabled
                          ? undefined
                          : form.values.disabled
                            ? lossWarning(name)
                            : enableWarning(name, form.values.allowHostNetworks)
                      }
                    />
                    <NetworkFields {...form} networks={networks}>
                      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                        <MacField {...form} />
                        <ListField
                          label="DNS servers"
                          placeholder="automatic"
                          value={form.values.nameServers}
                          onChange={(value) => form.update('nameServers', value)}
                          check={ipAddressError}
                          hint="Only possible if the DNS plugin of the network is disabled, or with the router's network."
                        />
                      </SimpleGrid>
                    </NetworkFields>
                    <PortsField {...form} />
                    <VolumesField {...form} />
                    <EnvironmentField {...form} path={path} />
                    <ProgramFields {...form} />
                    <LimitFields {...form} />
                    <HealthCheckFields {...form} />
                    <TmpfsField {...form} />
                    <LabelsField {...form} path={path} />
                    <SysctlField {...form} path={path} />
                    <AccessFields {...form} />
                    <DevicesField {...form} />
                  </Stack>
                )}
              </SettingsForm>
            </Section>
          </>
        )}
      </EntryPage>
    </LoadState>
  )
}

function GeneralFields({ values, update, submitted, notice }: ContainerFieldsProps & { notice?: string }) {
  return (
    <Fieldset legend="General">
      <Stack gap="xs">
        <ContainerImageField value={values.image} onChange={(image) => update('image', image)} submitted={submitted} />
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Description"
            value={values.description}
            onChange={(value) => update('description', value)}
            error={descriptionError(values.description)}
          />
          <SelectField
            label="Restart"
            options={CONTAINER_RESTART_POLICIES}
            empty="Default (on-failure)"
            value={values.restart}
            onChange={(value) => update('restart', value)}
            hint="What happens when the container stops: on-failure starts it again after an error, always also after a normal end."
          />
        </SimpleGrid>
        <Checkbox
          label="Disable this container"
          checked={values.disabled}
          onChange={(e) => update('disabled', e.target.checked)}
        />
        {notice && (
          <Alert color="red" py="xs">
            {notice}
          </Alert>
        )}
      </Stack>
    </Fieldset>
  )
}

function MacField({ values, update }: ContainerFieldsProps) {
  const mac = values.mac.trim()
  return (
    <TextField
      label="MAC address"
      disabled={values.allowHostNetworks}
      placeholder="automatic"
      value={values.allowHostNetworks ? '' : values.mac}
      onChange={(value) => update('mac', value)}
      error={mac && mac !== 'auto' && !/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac) && 'Enter an address like 02:00:00:12:34:56.'}
      hint="If it is empty, VyOS chooses one and saves it here."
    />
  )
}

/** VyOS writes these texts into a file in which quotes have a meaning. */
function commandError(text: string) {
  if (/["']/.test(text)) return 'Leave out the quotes. Write &quot; for a double and &apos; for a single one.'
  if (/[^ -~]/.test(text)) return 'Use only letters without accents, digits and signs.'
}

function ProgramFields({ values, update, submitted }: ContainerFieldsProps) {
  const { entrypoint, command, hostName, uid, gid } = values
  const isEmpty = [entrypoint, command, values.arguments, hostName, uid, gid].every((text) => text === '')

  return (
    <OptionalFieldset legend="Program" empty={isEmpty}>
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
          <TextField
            label="Entrypoint"
            placeholder="from the image"
            value={entrypoint}
            onChange={(value) => update('entrypoint', value)}
            error={commandError(entrypoint)}
          />
          <TextField
            label="Command"
            placeholder="from the image"
            value={command}
            onChange={(value) => update('command', value)}
            error={commandError(command)}
          />
          <TextField
            label="Arguments"
            placeholder="none"
            value={values.arguments}
            onChange={(value) => update('arguments', value)}
            error={commandError(values.arguments)}
          />
          <TextField
            label="Host name"
            placeholder="automatic"
            value={hostName}
            onChange={(value) => update('hostName', value)}
            error={
              hostName.trim() &&
              !/^[A-Za-z0-9][-.A-Za-z0-9]*[A-Za-z0-9]$/.test(hostName.trim()) &&
              'Use at least two letters, digits, dots or -, with a letter or digit at both ends.'
            }
          />
          <TextField
            label="User ID"
            inputMode="numeric"
            placeholder="from the image"
            value={uid}
            onChange={(value) => update('uid', value)}
            error={numberError(uid, 0, 65535) ?? (submitted && gid.trim() && !uid.trim() && 'A group ID needs a user ID.')}
          />
          <TextField
            label="Group ID"
            inputMode="numeric"
            placeholder="from the image"
            value={gid}
            onChange={(value) => update('gid', value)}
            error={numberError(gid, 0, 65535)}
          />
        </SimpleGrid>
      </Stack>
    </OptionalFieldset>
  )
}

function LimitFields(form: ContainerFieldsProps) {
  const { cpuQuota, memory, sharedMemory, logDriver, stopTimeout } = form.values
  const field = fieldOf(form)

  return (
    <OptionalFieldset
      legend="Limits and log"
      empty={[cpuQuota, memory, sharedMemory, logDriver, stopTimeout].every((text) => text === '')}
    >
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="Memory in MB"
          inputMode="numeric"
          placeholder="512"
          {...field('memory')}
          error={numberError(memory, 0, 16384)}
          hint="0 removes the limit."
        />
        <TextField
          label="Shared memory in MB"
          inputMode="numeric"
          placeholder="64"
          {...field('sharedMemory')}
          error={numberError(sharedMemory, 0, 8192)}
          hint="0 removes the limit."
        />
        <TextField
          label="CPU cores"
          inputMode="decimal"
          placeholder="no limit"
          {...field('cpuQuota')}
          error={
            cpuQuota.trim() && !/^(0|[1-9]\d*)(\.\d{1,3})?$/.test(cpuQuota.trim()) && 'Enter a number like 2 or 0.5.'
          }
        />
        <SelectField
          label="Log"
          options={CONTAINER_LOG_DRIVERS}
          empty="Default (journald)"
          {...field('logDriver')}
          hint="journald writes to the log of the router, k8s-file to a file, and none discards everything."
        />
        <TextField
          label="Time to stop in seconds"
          inputMode="numeric"
          placeholder="10"
          {...field('stopTimeout')}
          error={numberError(stopTimeout, 1, 60)}
          hint="Then it is killed. A database can need longer to save its data."
        />
      </SimpleGrid>
    </OptionalFieldset>
  )
}

function HealthCheckFields(form: ContainerFieldsProps) {
  const { healthCommand, healthInterval, healthTimeout, healthRetry } = form.values
  const field = fieldOf(form)

  return (
    <OptionalFieldset
      legend="Health check"
      empty={[healthCommand, healthInterval, healthTimeout, healthRetry].every((text) => text === '')}
    >
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="Check command"
          placeholder="from the image"
          {...field('healthCommand')}
          error={healthCommand.includes("'") && "Leave out the single quote (')."}
          hint="Runs in the container and has to succeed. If this whole group is empty, nothing is checked, even if the image has a command for it."
        />
        <TextField
          label="Interval in seconds"
          placeholder="from the image"
          {...field('healthInterval')}
          error={
            healthInterval.trim() !== 'disable' &&
            numberError(healthInterval, 1, 16384) &&
            'Enter a number from 1 to 16384, or disable.'
          }
          hint="With disable, it is never checked on its own."
        />
        <TextField
          label="Timeout in seconds"
          inputMode="numeric"
          placeholder="from the image"
          {...field('healthTimeout')}
          error={numberError(healthTimeout, 1, 16384)}
        />
        <TextField
          label="Retries"
          inputMode="numeric"
          placeholder="from the image"
          {...field('healthRetry')}
          error={numberError(healthRetry, 0, 255)}
          hint="How many checks have to fail in a row before the container counts as unhealthy."
        />
      </SimpleGrid>
    </OptionalFieldset>
  )
}

/** Those that VyOS accepts since 2026.11. */
const NEW_CAPABILITIES = ['chown', 'sys-rawio']

function AccessFields({ values, update, hasField }: ContainerFieldsProps) {
  const hasAll = useIsSince(2026, 11)
  const capabilities = CONTAINER_CAPABILITIES.filter(
    (name) => hasAll || !NEW_CAPABILITIES.includes(name) || values.capabilities.includes(name),
  )
  return (
    <Fieldset legend="Access to the router">
      <Stack gap="xs">
        <Checkbox
          label="Privileged"
          description="Almost no isolation: whoever controls the container controls the router."
          checked={values.privileged}
          onChange={(e) => update('privileged', e.target.checked)}
        />
        <Checkbox
          label="Share the router's processes"
          description="The container can see and stop the programs of the router."
          checked={values.allowHostPid}
          onChange={(e) => update('allowHostPid', e.target.checked)}
        />
        <CheckField
          label="Share the router's control groups"
          hint="The container sees how the router divides its resources. Some monitoring tools and containers with systemd need it."
          value={values.allowHostCgroups}
          onChange={(value) => update('allowHostCgroups', value)}
          hidden={!hasField(values, 'allowHostCgroups')}
        />
        <Checkbox.Group
          label="Capabilities"
          description={`Each one gives the container more power over the router. ${capabilities.includes('sys-rawio') ? 'sys-admin, sys-module and sys-rawio' : 'sys-admin and sys-module'} come close to privileged.`}
          value={values.capabilities}
          onChange={(value) => update('capabilities', value)}
        >
          <SimpleGrid cols={{ base: 2, xs: 3 }} spacing={6} mt="xs">
            {capabilities.map((capability) => (
              <Checkbox key={capability} value={capability} label={capability} />
            ))}
          </SimpleGrid>
        </Checkbox.Group>
      </Stack>
    </Fieldset>
  )
}
