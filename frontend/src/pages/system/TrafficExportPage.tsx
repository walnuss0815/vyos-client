import { SimpleGrid, Stack, Text } from '@mantine/core'
import CheckField from '../../components/CheckField'
import EntriesField from '../../components/EntriesField'
import EntryNameField from '../../components/EntryNameField'
import InterfaceField from '../../components/InterfaceField'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import SelectField from '../../components/SelectField'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import VrfField from '../../components/VrfField'
import { OptionGroup } from '../../components/system/OptionGroup'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useIsSince } from '../../hooks/useIsSince'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { ipAddressError, listenAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import type { QueuedNode } from '../../lib/queuedRows'
import {
  blankNetflowServer,
  netflowPath,
  netflowToOps,
  parseNetflow,
  parseSflow,
  sflowPath,
  sflowToOps,
  type Netflow,
  type NetflowServer,
  type NetflowValues,
  type Sflow,
  type SflowValues,
} from '../../lib/trafficExportForm'
import { parseVppSflow, vppSflowPath } from '../../lib/vppExportForm'
import { parseVpp, vppPath } from '../../lib/vppForm'

export default function TrafficExportPage() {
  const { node, loaded, isError } = useQueuedConfig('system')
  const netflow = node(parseNetflow, netflowPath())
  const sflow = node(parseSflow, sflowPath())

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load system configuration.">
      <Text size="sm" c="dimmed" mb="md">
        Tells another computer who uses how much of the network. That computer needs a program that collects and shows
        the data, a collector. The router itself shows nothing of it here.
      </Text>
      <Stack gap="lg">
        <Stack gap="xs">
          <Text size="sm">
            NetFlow lists every connection with its addresses, packets and bytes, for example to see who used the
            bandwidth last night. The router looks at every packet for it, which takes time on fast lines.
          </Text>
          <ServiceSwitch
            name="NetFlow"
            path={netflowPath()}
            service={netflow}
            start={(onClose) => <NetflowForm config={netflow} onClose={onClose} />}
          >
            <NetflowForm config={netflow} />
          </ServiceSwitch>
        </Stack>
        <Stack gap="xs">
          <Text size="sm">
            sFlow sends only a few of the packets and the counters of the interfaces, for an estimate with little load,
            also on fast lines.
          </Text>
          <ServiceSwitch
            name="sFlow"
            path={sflowPath()}
            service={sflow}
            start={(onClose) => <SflowForm config={sflow} onClose={onClose} />}
          >
            <SflowForm config={sflow} />
          </ServiceSwitch>
        </Stack>
      </Stack>
    </LoadState>
  )
}

interface FormProps<T> {
  config: QueuedNode<T>
  onClose?: () => void
}

const EGRESS_HINT =
  'Otherwise only those that come in. With all interfaces in the list, traffic through the router then counts twice.'

function NetflowForm({ config, onClose }: FormProps<Netflow>) {
  // Before, VyOS accepted it, but the export didn't start.
  const canUseVersion5 = useIsSince(2026, 3)
  const interfaceNames = useInterfaceNames()

  return (
    <SettingsForm<NetflowValues>
      target="NetFlow"
      saved={config}
      committed={config.committed}
      toOps={netflowToOps}
      onClose={onClose}
    >
      {({ values, update, submitted, hasField }) => {
        const field = fieldOf({ values, update, hasField })
        const { servers, interfaces, version, engineId } = values

        function engineError() {
          if (!engineId.trim()) return
          if (version === '5') return "VyOS can't use an ID with version 5."
          return numberError(engineId, 0, 4_294_967_295)
        }

        return (
          <Stack gap="sm">
            <EntriesField
              legend="Collectors"
              entryName="NetFlow collector"
              entries={servers}
              onChange={(servers) => update('servers', servers)}
              blank={blankNetflowServer}
              error={submitted && servers.length === 0 && 'Add at least one collector.'}
            >
              {(server, change, isNew) => (
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <EntryNameField
                    label="Address"
                    names={servers.map((other) => other.address)}
                    value={server.address}
                    onChange={(address) => change({ address })}
                    isNew={isNew}
                    submitted={submitted}
                    placeholder="192.0.2.10"
                    check={(address) => ipAddressError(address)}
                  />
                  <TextField
                    label="Port"
                    inputMode="numeric"
                    placeholder="2055"
                    value={server.port}
                    onChange={(port) => change({ port })}
                    error={numberError(server.port, 1025, 65535)}
                  />
                  <TextField
                    label="Source address"
                    placeholder="automatic"
                    value={server.sourceAddress}
                    onChange={(sourceAddress) => change({ sourceAddress })}
                    error={sourceError(server)}
                    hint="Has to be set on an interface of the router."
                  />
                  <InterfaceField
                    label="Source interface"
                    placeholder="automatic"
                    value={server.sourceInterface}
                    onChange={(sourceInterface) => change({ sourceInterface })}
                  />
                </SimpleGrid>
              )}
            </EntriesField>
            <ListField
              label="Interfaces"
              required
              suggestions={interfaceNames}
              {...field('interfaces')}
              error={submitted && interfaces.length === 0 && 'Add at least one interface.'}
              hint="Whose traffic is counted. For the internet access, the interfaces of the LAN show the devices behind NAT."
            />
            <CheckField label="Count outgoing packets too" {...field('egress')} hint={EGRESS_HINT} />
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <SelectField
                label="Version"
                options={canUseVersion5 ? ['5', '9', '10'] : ['9', '10']}
                labels={{ 5: '5 (only IPv4)', 10: '10 (IPFIX)' }}
                empty="Default (9)"
                {...field('version')}
                hint="What the collector understands."
              />
              <TextField
                label="Count one of (packets)"
                inputMode="numeric"
                placeholder="all"
                {...field('samplingRate')}
                error={numberError(values.samplingRate, 0, 4_294_967_295)}
                hint="100 for one of 100 packets, chosen at random. Lowers the load, but short connections can be missing."
              />
            </SimpleGrid>
            <OptionGroup
              legend="Timing, memory and VRF"
              values={[values.activeTimeout, values.inactiveTimeout, values.maxFlows, engineId, values.vrf]}
            >
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <TextField
                  label="Report long connections every (seconds)"
                  inputMode="numeric"
                  placeholder="1800"
                  {...field('activeTimeout')}
                  error={numberError(values.activeTimeout, 0, 2_147_483_647)}
                  hint="With 60, the collector shows a long download while it runs. More reports, more traffic."
                />
                <TextField
                  label="Report quiet connections after (seconds)"
                  inputMode="numeric"
                  placeholder="15"
                  {...field('inactiveTimeout')}
                  error={numberError(values.inactiveTimeout, 0, 2_147_483_647)}
                />
                <TextField
                  label="Connections in memory"
                  inputMode="numeric"
                  placeholder="2000000"
                  {...field('maxFlows')}
                  error={numberError(values.maxFlows, 0, 4_294_967_295)}
                  hint="At most. Traffic of further connections isn't reported."
                />
                <TextField
                  label="ID of this router (engine ID)"
                  inputMode="numeric"
                  placeholder="none"
                  {...field('engineId')}
                  error={engineError()}
                  hint="A number, if the collector has to tell several routers apart."
                />
                <VrfField {...field('vrf')} hint="Through which the collectors are reached." />
              </SimpleGrid>
            </OptionGroup>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}

function sourceError({ address, sourceAddress, sourceInterface }: NetflowServer) {
  if (!sourceAddress.trim()) return
  if (sourceInterface.trim()) return 'Enter either an address or an interface.'
  const family = address.trim() ? (address.includes(':') ? 'IPv6' : 'IPv4') : undefined
  return ipAddressError(sourceAddress, family)
}

function SflowForm({ config, onClose }: FormProps<Sflow>) {
  const interfaceNames = useInterfaceNames()
  const vpp = useQueuedConfig('vpp')
  const usesVpp = vpp.node(parseVpp, vppPath()).enabled
  const vppSamples = vpp.node(parseVppSflow, vppSflowPath()).enabled

  return (
    <SettingsForm<SflowValues>
      target="sFlow"
      saved={config}
      committed={config.committed}
      toOps={sflowToOps}
      onClose={onClose}
    >
      {({ values, update, submitted, hasField }) => {
        const field = fieldOf({ values, update, hasField })
        const { servers, interfaces, agentAddress, agentInterface, dropLimit, vrf } = values
        return (
          <Stack gap="sm">
            <EntriesField
              legend="Collectors"
              entryName="sFlow collector"
              entries={servers}
              onChange={(servers) => update('servers', servers)}
              blank={() => ({ address: '', port: '' })}
              error={submitted && servers.length === 0 && 'Add at least one collector.'}
            >
              {(server, change, isNew) => (
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <EntryNameField
                    label="Address"
                    names={servers.map((other) => other.address)}
                    value={server.address}
                    onChange={(address) => change({ address })}
                    isNew={isNew}
                    submitted={submitted}
                    placeholder="192.0.2.10"
                    check={(address) => ipAddressError(address)}
                  />
                  <TextField
                    label="Port"
                    inputMode="numeric"
                    placeholder="6343"
                    value={server.port}
                    onChange={(port) => change({ port })}
                    error={numberError(server.port, 1, 65535)}
                  />
                </SimpleGrid>
              )}
            </EntriesField>
            <ListField
              label="Interfaces"
              required={!values.vpp}
              suggestions={interfaceNames}
              {...field('interfaces')}
              error={submitted && interfaces.length === 0 && !values.vpp && 'Add at least one interface.'}
              hint="Whose packets are sampled."
            />
            <CheckField label="Sample outgoing packets too" {...field('egress')} hint={EGRESS_HINT} />
            {(usesVpp || config.vpp) && (
              <CheckField
                label="Also take the samples of the VPP dataplane"
                {...field('vpp')}
                error={vppSamples && !values.vpp ? 'Switch off sFlow on the pages of VPP first.' : undefined}
                hint="Which of its cards are sampled is on the pages of VPP, under Traffic Export."
              />
            )}
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Sample one of (packets)"
                inputMode="numeric"
                placeholder="1000"
                {...field('samplingRate')}
                error={numberError(values.samplingRate, 1, 65535)}
                hint="A lower number is more exact, but causes more load."
              />
              <TextField
                label="Send counters every (seconds)"
                inputMode="numeric"
                placeholder="30"
                {...field('polling')}
                error={numberError(values.polling, 1, 600)}
                hint="How many bytes, packets and errors each interface had."
              />
            </SimpleGrid>
            <OptionGroup
              legend="Dropped packets, identity and VRF"
              values={[dropLimit, agentAddress, agentInterface, vrf]}
            >
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <TextField
                  label="Dropped packets per second"
                  inputMode="numeric"
                  placeholder="none"
                  {...field('dropLimit')}
                  error={numberError(dropLimit, 1, 65535)}
                  hint="Also reports packets that the router drops, at most this many."
                />
                <VrfField {...field('vrf')} hint="Through which the collectors are reached." />
                <TextField
                  label="Address of this router"
                  placeholder="automatic"
                  {...field('agentAddress')}
                  error={listenAddressError(agentAddress)}
                  hint="By which the collector knows it. Has to be set on an interface of the router."
                />
                <InterfaceField
                  label="Or the address of interface"
                  placeholder="automatic"
                  {...field('agentInterface')}
                />
              </SimpleGrid>
            </OptionGroup>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}
