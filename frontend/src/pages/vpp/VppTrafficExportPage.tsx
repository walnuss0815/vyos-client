import { Alert, Anchor, SimpleGrid, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import CheckField from '../../components/CheckField'
import CheckGroupField from '../../components/CheckGroupField'
import EntriesField from '../../components/EntriesField'
import EntryNameField from '../../components/EntryNameField'
import ListField from '../../components/ListField'
import SelectField from '../../components/SelectField'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import SuggestField from '../../components/SuggestField'
import { OptionGroup } from '../../components/system/OptionGroup'
import TextField from '../../components/TextField'
import { useVpp, useVppInterfaceError } from '../../hooks/useVpp'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import type { QueuedNode } from '../../lib/queuedRows'
import { parseSflow } from '../../lib/trafficExportForm'
import {
  blankIpfixCollector,
  blankIpfixInterface,
  collectorSourceError,
  ipfixPath,
  ipfixToOps,
  parseIpfix,
  parseVppSflow,
  SFLOW_HEADERS,
  timeoutsError,
  vppSflowPath,
  vppSflowToOps,
  type IpfixValues,
  type VppSflow,
} from '../../lib/vppExportForm'

const SFLOW = 'sFlow of VPP'

export default function VppTrafficExportPage() {
  const { node, trees } = useVpp()
  const ipfix = node(parseIpfix, ipfixPath())
  const vppSflow = node(parseVppSflow, vppSflowPath())
  const sflow = parseSflow(trees.system)

  return (
    <Stack gap="lg">
      <Text size="sm" c="dimmed">
        Tells another computer who uses how much of the network. That computer needs a program that collects and shows the
        data, a collector. NetFlow and sFlow of the router itself don&apos;t see what VPP forwards.
      </Text>
      <Stack gap="xs">
        <Text size="sm">IPFIX lists every connection with its addresses, packets and bytes. It is the successor of NetFlow.</Text>
        <ServiceSwitch
          name="IPFIX"
          path={ipfixPath()}
          service={ipfix}
          start={(onClose) => <IpfixForm config={ipfix} onClose={onClose} />}
        >
          <IpfixForm config={ipfix} />
        </ServiceSwitch>
      </Stack>
      <Stack gap="xs">
        <Text size="sm">
          sFlow sends only a few of the packets, for an estimate with little load. Its collectors and how many packets it
          takes are the same as for the router itself:{' '}
          <Anchor component={Link} to="/system/traffic-export" inherit>
            Traffic Export
          </Anchor>
          .
        </Text>
        <ServiceSwitch
          name={SFLOW}
          path={vppSflowPath()}
          service={vppSflow}
          start={(onClose) => (
            <SflowForm config={vppSflow} takesVpp={sflow.vpp} hasCollector={sflow.servers.length > 0} onClose={onClose} />
          )}
        >
          <SflowForm config={vppSflow} takesVpp={sflow.vpp} hasCollector={sflow.servers.length > 0} />
        </ServiceSwitch>
      </Stack>
    </Stack>
  )
}

function IpfixForm({ config, onClose }: { config: QueuedNode<IpfixValues>; onClose?: () => void }) {
  const { names } = useVpp()
  const notInVpp = useVppInterfaceError()

  return (
    <SettingsForm<IpfixValues>
      target="IPFIX"
      saved={config}
      committed={config.committed}
      toOps={ipfixToOps}
      onClose={onClose}
    >
      {(form) => {
        const { values, update, submitted } = form
        const field = fieldOf(form)
        const { interfaces, collectors, activeTimeout, inactiveTimeout } = values
        const used = interfaces.map(({ name }) => name.trim())

        return (
          <Stack gap="sm">
            <EntriesField
              legend="Interfaces"
              entryName="interface"
              entries={interfaces}
              onChange={(interfaces) => update('interfaces', interfaces)}
              blank={blankIpfixInterface}
              error={submitted && interfaces.length === 0 && 'Add at least one interface.'}
            >
              {(iface, change, isNew) => {
                const name = iface.name.trim()
                return (
                  <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
                    <SuggestField
                      label="Interface"
                      required={isNew}
                      locked={!isNew}
                      placeholder="eth1"
                      suggestions={names.filter((other) => !used.includes(other))}
                      value={iface.name}
                      onChange={(name) => change({ name })}
                      error={
                        isNew &&
                        (name
                          ? used.filter((other) => other === name).length > 1
                            ? 'Already in the list. Enter another one.'
                            : notInVpp(name)
                          : submitted && 'Enter an interface.')
                      }
                    />
                    <SelectField
                      label="Direction"
                      options={['rx', 'tx', 'both']}
                      labels={{ rx: 'Incoming', tx: 'Outgoing', both: 'Both' }}
                      empty="Default (both)"
                      value={iface.direction}
                      onChange={(direction) => change({ direction })}
                    />
                    <SelectField
                      label="Traffic"
                      options={['ipv4', 'ipv6', 'l2']}
                      labels={{ ipv4: 'IPv4', ipv6: 'IPv6', l2: 'Ethernet, in bridges' }}
                      empty="Default (IPv4)"
                      value={iface.variant}
                      onChange={(variant) => change({ variant })}
                      hint="Only one kind for each interface."
                    />
                  </SimpleGrid>
                )
              }}
            </EntriesField>
            <EntriesField
              legend="Collector"
              entryName="IPFIX collector"
              entries={collectors}
              onChange={(collectors) => update('collectors', collectors)}
              blank={blankIpfixCollector}
              error={
                collectors.length > 1 ? 'VPP can only use one.' : submitted && collectors.length === 0 && 'Add a collector.'
              }
            >
              {(collector, change, isNew) => (
                <Stack gap="xs">
                  <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                    <EntryNameField
                      label="Address"
                      names={collectors.map(({ address }) => address)}
                      value={collector.address}
                      onChange={(address) => change({ address })}
                      isNew={isNew}
                      submitted={submitted}
                      placeholder="192.0.2.10"
                      check={(address) => ipAddressError(address)}
                    />
                    <TextField
                      label="Port"
                      inputMode="numeric"
                      placeholder="4739"
                      value={collector.port}
                      onChange={(port) => change({ port })}
                      error={numberError(collector.port, 1, 65535)}
                    />
                    <TextField
                      label="Source address"
                      required
                      placeholder="192.0.2.1"
                      value={collector.sourceAddress}
                      onChange={(sourceAddress) => change({ sourceAddress })}
                      error={
                        (submitted && !collector.sourceAddress.trim() && 'Enter an address of this router.') ||
                        collectorSourceError(collector)
                      }
                      hint="An address of this router, by which the collector knows it."
                    />
                    <TextField
                      label="Explain the format every (seconds)"
                      inputMode="numeric"
                      placeholder="20"
                      value={collector.templateInterval}
                      onChange={(templateInterval) => change({ templateInterval })}
                      error={numberError(collector.templateInterval, 1, 300)}
                      hint="A collector that was just started understands nothing before that (template interval)."
                    />
                    <TextField
                      label="Largest packet (bytes)"
                      inputMode="numeric"
                      placeholder="512"
                      value={collector.pathMtu}
                      onChange={(pathMtu) => change({ pathMtu })}
                      error={numberError(collector.pathMtu, 68, 1450)}
                    />
                  </SimpleGrid>
                  <CheckField
                    label="Send UDP checksums"
                    value={collector.checksum}
                    onChange={(checksum) => change({ checksum })}
                    hint="For a collector that rejects packets without. With IPv6, they are always sent."
                  />
                </Stack>
              )}
            </EntriesField>
            <CheckGroupField
              label="What it reports"
              options={['l2', 'l3', 'l4']}
              labels={{ l2: 'MAC addresses', l3: 'IP addresses', l4: 'Ports' }}
              {...field('layers')}
              hint="Without a choice, only IP addresses."
            />
            <OptionGroup legend="Timing" values={[activeTimeout, inactiveTimeout]}>
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <TextField
                  label="Report long connections every (seconds)"
                  inputMode="numeric"
                  placeholder="15"
                  {...field('activeTimeout')}
                  error={numberError(activeTimeout, 0, 2_147_483_647) ?? timeoutsError(values)}
                />
                <TextField
                  label="Report quiet connections after (seconds)"
                  inputMode="numeric"
                  placeholder="120"
                  {...field('inactiveTimeout')}
                  error={numberError(inactiveTimeout, 0, 2_147_483_647)}
                />
              </SimpleGrid>
            </OptionGroup>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}

interface SflowFormProps {
  config: QueuedNode<VppSflow>
  /** Whether the sFlow service of the router takes the samples of VPP. */
  takesVpp: boolean
  hasCollector: boolean
  onClose?: () => void
}

function SflowForm({ config, takesVpp, hasCollector, onClose }: SflowFormProps) {
  const { cards } = useVpp()

  return (
    <SettingsForm<VppSflow>
      target={SFLOW}
      saved={config}
      committed={config.committed}
      toOps={vppSflowToOps(takesVpp)}
      onClose={onClose}
    >
      {(form) => {
        const { values, submitted } = form
        const field = fieldOf(form)
        return (
          <Stack gap="sm">
            {!hasCollector && (
              <Alert color="yellow" py="xs">
                There is no collector for sFlow yet. Add one under{' '}
                <Anchor component={Link} to="/system/traffic-export" inherit>
                  Traffic Export
                </Anchor>{' '}
                too, before you commit.
              </Alert>
            )}
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <ListField
                label="Network cards"
                required
                placeholder="eth1"
                suggestions={cards}
                {...field('interfaces')}
                check={(name) => (cards.includes(name) ? undefined : 'Not a network card of VPP.')}
                error={submitted && values.interfaces.length === 0 && 'Add at least one card.'}
                hint="Only cards of VPP, without VLANs, bonds or tunnels."
              />
              <SelectField
                label="Bytes of each packet"
                options={SFLOW_HEADERS}
                empty="Default (128)"
                {...field('headerBytes')}
                hint="How much of the start of a packet the collector gets."
              />
            </SimpleGrid>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}
