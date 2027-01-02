import { SimpleGrid, Stack } from '@mantine/core'
import CheckField from '../../components/CheckField'
import EntriesField from '../../components/EntriesField'
import EntryNameField from '../../components/EntryNameField'
import CommitProblems from '../../components/CommitProblems'
import Fieldset from '../../components/Fieldset'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import SecretField from '../../components/SecretField'
import SelectField from '../../components/SelectField'
import ServiceSwitch from '../../components/ServiceSwitch'
import BlackboxForm from '../../components/service/BlackboxForm'
import ListenFields from '../../components/service/ListenFields'
import OpenPortNote from '../../components/service/OpenPortNote'
import SlaServerForm from '../../components/service/SlaServerForm'
import TelegrafForm from '../../components/service/TelegrafForm'
import VppExporter from '../../components/service/VppExporter'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { numberError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import type { QueuedNode } from '../../lib/queuedRows'
import { blackboxPath } from '../../lib/serviceBlackboxForm'
import {
  frrExporterPath,
  frrExporterToOps,
  hasZabbixSecret,
  NETWORK_EVENT_LOG_LEVELS,
  networkEventPath,
  networkEventToOps,
  nodeExporterPath,
  nodeExporterToOps,
  PEER_DESCRIPTION_FORMATS,
  ZABBIX_DEBUG_LEVELS,
  zabbixAgentPath,
  zabbixAgentToOps,
  type FrrExporterValues,
  type NetworkEventValues,
  type NodeExporterValues,
  type ZabbixAgentValues,
} from '../../lib/serviceMonitoringForm'
import { slaServerPath } from '../../lib/serviceSlaForm'
import { frrMetricsProblem, telegrafPath } from '../../lib/serviceTelegrafForm'

const NODE_EXPORTER = 'Prometheus node exporter'
const FRR_EXPORTER = 'Prometheus FRR exporter'
const BLACKBOX = 'Prometheus Blackbox exporter'
const TELEGRAF = 'Telegraf'
const ZABBIX = 'Zabbix agent'
const NETWORK_EVENTS = 'Network events'
const OWAMP = 'OWAMP server'
const TWAMP = 'TWAMP server'

const NO_LOGIN = 'Addresses of the router. There is no login: whoever reaches the port can read the values.'

const NoLoginNote = () => (
  <OpenPortNote everywhere>There is no login: whoever reaches the port can read the values.</OpenPortNote>
)

export default function MonitoringPage() {
  const { monitoring, loaded, isError } = useServiceConfig()
  const { nodeExporter, frrExporter, blackbox, telegraf, zabbixAgent, networkEvent, owampServer, twampServer } =
    monitoring
  const frrProblem = frrMetricsProblem(telegraf, frrExporter)

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <CommitProblems problems={frrProblem ? [frrProblem] : []} />
      <Stack gap="xl">
        <ServiceSwitch name={NODE_EXPORTER} path={nodeExporterPath()} service={nodeExporter}>
          <NodeExporterForm config={nodeExporter} />
        </ServiceSwitch>
        <ServiceSwitch name={FRR_EXPORTER} path={frrExporterPath()} service={frrExporter}>
          <FrrExporterForm config={frrExporter} />
        </ServiceSwitch>
        <ServiceSwitch
          name={BLACKBOX}
          help="Prometheus asks the router to check another host. The request names the host and a check below, such as /probe?module=ping&target=192.0.2.1."
          path={blackboxPath()}
          service={blackbox}
        >
          <BlackboxForm name={BLACKBOX} config={blackbox} />
        </ServiceSwitch>
        <VppExporter />
        <ServiceSwitch
          name={TELEGRAF}
          help="Collects values of the router and sends them to other servers. If one can't be reached, later changes of Telegraf can take more than a minute."
          path={telegrafPath()}
          service={telegraf}
          start={(onClose) => <TelegrafForm name={TELEGRAF} config={telegraf} onClose={onClose} />}
        >
          <TelegrafForm name={TELEGRAF} config={telegraf} />
        </ServiceSwitch>
        <ServiceSwitch
          name={ZABBIX}
          path={zabbixAgentPath()}
          service={zabbixAgent}
          start={(onClose) => <ZabbixForm config={zabbixAgent} onClose={onClose} />}
        >
          <ZabbixForm config={zabbixAgent} />
        </ServiceSwitch>
        <ServiceSwitch name={NETWORK_EVENTS} path={networkEventPath()} service={networkEvent}>
          <NetworkEventForm config={networkEvent} />
        </ServiceSwitch>
        <ServiceSwitch
          name={OWAMP}
          help="Another device measures delay and lost packets to this router, for each direction. Both need an exact clock, for example with NTP."
          path={slaServerPath('owamp-server')}
          service={owampServer}
        >
          <SlaServerForm name={OWAMP} server="owamp-server" config={owampServer} />
        </ServiceSwitch>
        <ServiceSwitch
          name={TWAMP}
          help="Another device measures delay and lost packets to this router and back."
          path={slaServerPath('twamp-server')}
          service={twampServer}
        >
          <SlaServerForm name={TWAMP} server="twamp-server" config={twampServer} />
        </ServiceSwitch>
      </Stack>
    </LoadState>
  )
}

function NodeExporterForm({ config }: { config: QueuedNode<NodeExporterValues> }) {
  return (
    <SettingsForm<NodeExporterValues>
      target={NODE_EXPORTER}
      saved={config}
      committed={config.committed}
      toOps={nodeExporterToOps}
    >
      {({ values, update }) => (
        <Stack gap="sm">
          <ListenFields values={values} update={update} defaultPort="9100" hint={NO_LOGIN} />
          {values.listenAddresses.length === 0 && <NoLoginNote />}
          <CheckField
            label="Also offer values from files"
            value={values.textfile}
            onChange={(value) => update('textfile', value)}
            hint="Scripts can write values of their own to /run/node_exporter/collector."
          />
        </Stack>
      )}
    </SettingsForm>
  )
}

const FRR_OPTIONS = [
  { key: 'bgpFilteredPrefixes', label: 'BGP: accepted and filtered prefixes', hint: undefined },
  { key: 'bgpAdvertisedPrefixes', label: 'BGP: advertised prefixes', hint: undefined },
  { key: 'bgpPeerGroup', label: 'BGP: peer group of a neighbor', hint: undefined },
  { key: 'bgpPeerHostname', label: 'BGP: host name of a neighbor', hint: undefined },
  {
    key: 'bgpPeerType',
    label: 'BGP: neighbors by type',
    hint: 'Counts them by the "type" in their description, which has to be JSON for this.',
  },
  { key: 'bgpL2Vpn', label: 'BGP: L2VPN', hint: undefined },
  { key: 'pim', label: 'Multicast routing (PIM)', hint: undefined },
  { key: 'detailedRoutes', label: 'Routes by type', hint: 'Counts the routes of each type, not only all together.' },
] as const

function FrrExporterForm({ config }: { config: QueuedNode<FrrExporterValues> }) {
  return (
    <SettingsForm<FrrExporterValues>
      target={FRR_EXPORTER}
      saved={config}
      committed={config.committed}
      toOps={frrExporterToOps}
    >
      {({ values, update, hasField }) => (
        <Stack gap="sm">
          <ListenFields values={values} update={update} hasField={hasField} defaultPort="9342" hint={NO_LOGIN} />
          {values.listenAddresses.length === 0 && <NoLoginNote />}
          <Fieldset legend="Additional values">
            <Stack gap="xs">
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                {FRR_OPTIONS.map(({ key, label, hint }) => (
                  <CheckField
                    key={key}
                    label={label}
                    hint={hint}
                    value={values[key]}
                    onChange={(value) => update(key, value)}
                    hidden={!hasField(values, key)}
                  />
                ))}
              </SimpleGrid>
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <SelectField
                  label="Description of BGP neighbors"
                  options={PEER_DESCRIPTION_FORMATS}
                  empty="Default (json)"
                  value={values.bgpPeerDescription}
                  onChange={(value) => update('bgpPeerDescription', value)}
                  hint='json takes the "desc" out of a description in JSON, plain-text takes all of it.'
                  hidden={!hasField(values, 'bgpPeerDescription')}
                />
                <ListField
                  label="OSPF instances"
                  placeholder="only the main one"
                  value={values.ospfInstances}
                  onChange={(value) => update('ospfInstances', value)}
                  check={(value) => numberError(value, 1, 65535)}
                  hidden={!hasField(values, 'ospfInstances')}
                />
              </SimpleGrid>
            </Stack>
          </Fieldset>
        </Stack>
      )}
    </SettingsForm>
  )
}

function ZabbixForm({ config, onClose }: { config: QueuedNode<ZabbixAgentValues>; onClose?: () => void }) {
  return (
    <SettingsForm<ZabbixAgentValues>
      target={ZABBIX}
      saved={config}
      committed={config.committed}
      toOps={zabbixAgentToOps}
      onClose={onClose}
    >
      {(form) => {
        const { values, submitted } = form
        const field = fieldOf(form)
        const { activeServers, pskId, pskSecret, hostName } = values
        const { timeout, bufferFlushInterval, bufferSize, directory, debugLevel, logSize, logRemoteCommands } = values
        const hasSecret = hasZabbixSecret(values)

        return (
          <Stack gap="sm">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <ListField
                label="Zabbix servers"
                required
                placeholder="192.0.2.10"
                {...field('servers')}
                error={submitted && values.servers.length === 0 && 'Enter at least one server.'}
                hint="Addresses or host names of the servers that may ask this router for values."
              />
              <TextField
                label="Host name"
                placeholder="of the router"
                {...field('hostName')}
                error={
                  hostName.trim() &&
                  !/^[A-Za-z0-9][-.A-Za-z0-9]*[A-Za-z0-9]$/.test(hostName.trim()) &&
                  'Use at least two letters, digits, dots or -, with a letter or digit at both ends.'
                }
                hint="Has to be the same as the name of this host in Zabbix."
              />
            </SimpleGrid>
            <ListenFields {...form} defaultPort="10050" hint="Addresses of the router." />
            <EntriesField
              legend="Servers for active checks"
              entryName="active server"
              entries={activeServers}
              onChange={field('activeServers').onChange}
              blank={() => ({ address: '', port: '' })}
            >
              {({ address, port }, change, isNew) => (
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <EntryNameField
                    label="Server"
                    names={activeServers.map((server) => server.address)}
                    value={address}
                    onChange={(address) => change({ address })}
                    isNew={isNew}
                    submitted={submitted}
                    placeholder="192.0.2.10"
                    hint="The router sends its values to this server on its own."
                  />
                  <TextField
                    label="Port"
                    inputMode="numeric"
                    placeholder="10051"
                    value={port}
                    onChange={(port) => change({ port })}
                    error={numberError(port, 1, 65535)}
                  />
                </SimpleGrid>
              )}
            </EntriesField>
            <Fieldset legend="Encryption with a key">
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <TextField
                  label="Key ID"
                  placeholder="none"
                  {...field('pskId')}
                  error={submitted && hasSecret && !pskId.trim() && 'Enter an ID, or remove the key.'}
                  hint="The name of the key, as it is entered in Zabbix. Without a key, nothing is encrypted."
                />
                <SecretField
                  label="Key"
                  placeholder="none"
                  {...field('pskSecret')}
                  isSet={values.hasPskSecret}
                  path={[...zabbixAgentPath(), 'authentication', 'psk', 'secret']}
                  error={
                    pskSecret
                      ? !/^([0-9a-f]{2}){16,}$/i.test(pskSecret.trim()) &&
                        'Enter an even number of digits from 0 to 9 and a to f, at least 32.'
                      : submitted && !hasSecret && pskId.trim() && 'Enter the key, or remove its ID.'
                  }
                  hint="The same as in Zabbix, for example from openssl rand -hex 32."
                />
              </SimpleGrid>
            </Fieldset>
            <OptionalFieldset
              legend="Limits and log"
              empty={
                !logRemoteCommands &&
                [timeout, bufferFlushInterval, bufferSize, directory, debugLevel, logSize].every((text) => !text)
              }
            >
              <Stack gap="xs">
                <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
                  <TextField
                    label="Time for a value (seconds)"
                    inputMode="numeric"
                    placeholder="3"
                    {...field('timeout')}
                    error={numberError(timeout, 1, 30)}
                  />
                  <TextField
                    label="Send values after (seconds)"
                    inputMode="numeric"
                    placeholder="5"
                    {...field('bufferFlushInterval')}
                    error={numberError(bufferFlushInterval, 1, 3600)}
                    hint="Or earlier, when the buffer is full."
                  />
                  <TextField
                    label="Buffer (values)"
                    inputMode="numeric"
                    placeholder="100"
                    {...field('bufferSize')}
                    error={numberError(bufferSize, 2, 65535)}
                  />
                  <SelectField
                    label="Log level"
                    options={ZABBIX_DEBUG_LEVELS}
                    empty="Default (warning)"
                    {...field('debugLevel')}
                  />
                  <TextField
                    label="Log size (MB)"
                    inputMode="numeric"
                    placeholder="0"
                    {...field('logSize')}
                    error={numberError(logSize, 0, 1024)}
                    hint="When the file is this big, a new one is started. With 0, never."
                  />
                  <TextField
                    label="More settings in"
                    placeholder="none"
                    {...field('directory')}
                    hint="A directory that exists on the router. The agent also reads the configuration files in it."
                  />
                </SimpleGrid>
                <CheckField
                  label="Log commands from the server"
                  {...field('logRemoteCommands')}
                  hint="Notes every command that Zabbix runs on this router."
                />
              </Stack>
            </OptionalFieldset>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}

const EVENTS = [
  { key: 'link', label: 'Interfaces', hint: 'When one goes up or down.' },
  { key: 'addr', label: 'Addresses', hint: 'When an interface gets or loses one.' },
  { key: 'route', label: 'Routes', hint: 'Can be a lot with BGP or OSPF.' },
  { key: 'rule', label: 'Policy routing rules', hint: undefined },
  { key: 'neigh', label: 'Neighbors', hint: 'Devices that appear in the ARP or IPv6 neighbor table, or leave it.' },
] as const

function NetworkEventForm({ config }: { config: QueuedNode<NetworkEventValues> }) {
  return (
    <SettingsForm<NetworkEventValues>
      target={NETWORK_EVENTS}
      saved={config}
      committed={config.committed}
      toOps={networkEventToOps}
    >
      {({ values, update }) => (
        <Stack gap="sm">
          <Fieldset legend="Write to the log">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              {EVENTS.map(({ key, label, hint }) => (
                <CheckField
                  key={key}
                  label={label}
                  hint={hint}
                  value={values[key]}
                  onChange={(value) => update(key, value)}
                />
              ))}
            </SimpleGrid>
          </Fieldset>
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <SelectField
              label="Log level"
              options={NETWORK_EVENT_LOG_LEVELS}
              empty="Default"
              value={values.logLevel}
              onChange={(value) => update('logLevel', value)}
            />
            <TextField
              label="Queue (events)"
              inputMode="numeric"
              placeholder="automatic"
              value={values.queueSize}
              onChange={(value) => update('queueSize', value)}
              error={numberError(values.queueSize, 1, 2147483647)}
              hint="How many events can wait. If there are more at once, some are lost."
            />
          </SimpleGrid>
        </Stack>
      )}
    </SettingsForm>
  )
}
