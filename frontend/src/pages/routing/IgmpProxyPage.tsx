import { Alert, Anchor, Badge, SimpleGrid, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import CheckField from '../../components/CheckField'
import CommitProblems from '../../components/CommitProblems'
import DataTable from '../../components/DataTable'
import EntriesField from '../../components/EntriesField'
import InterfaceField from '../../components/InterfaceField'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import SelectField from '../../components/SelectField'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import StatusPanel from '../../components/StatusPanel'
import TextField from '../../components/TextField'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useLiveState } from '../../hooks/useLiveState'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { child } from '../../lib/configTree'
import { numberError, prefixError } from '../../lib/fieldChecks'
import { missingError } from '../../lib/formFields'
import {
  igmpInterfacesError,
  igmpProxyPath,
  igmpProxyToOps,
  newIgmpInterface,
  parseIgmpProxy,
  type IgmpProxy,
  type IgmpProxyInterface,
  type IgmpProxySettings,
} from '../../lib/igmpProxyForm'
import type { QueuedNode } from '../../lib/queuedRows'
import { compareNames } from '../../lib/sortable'
import { getIgmpProxyStatus, type IgmpProxyStatus } from '../../lib/vyosApi'

const NAME = 'IGMP proxy'

const ROLES: Record<string, string> = {
  upstream: 'To the provider (upstream)',
  downstream: 'Devices watch here (downstream)',
  disabled: 'Not used',
}

export default function IgmpProxyPage() {
  const { node, loaded, isError } = useQueuedConfig('protocols')
  const proxy = node(parseIgmpProxy, igmpProxyPath())
  const { usesPim } = node((protocols) => ({ usesPim: child(protocols, 'pim') !== undefined }), ['protocols'])

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load the configuration of the IGMP proxy.">
      <Text size="sm" mb="md">
        Brings the TV channels of your provider (IPTV) into your networks, each while a device watches it. Only for
        IPv4.
      </Text>
      {proxy.enabled && !proxy.disabled && usesPim && (
        <CommitProblems problems={['PIM is configured too, and VyOS runs only one of both. Pause or remove the IGMP proxy, or remove PIM.']} />
      )}
      <ServiceSwitch
        name={NAME}
        path={igmpProxyPath()}
        service={proxy}
        start={(onClose) => <ProxyForm proxy={proxy} onClose={onClose} />}
      >
        <div>
          <FirewallNote />
          <Status proxy={proxy.committed} />
          <ProxyForm proxy={proxy} />
        </div>
      </ServiceSwitch>
    </LoadState>
  )
}

const ruleset = (chain: string) => (
  <Anchor component={Link} to={`/firewall/rulesets/ipv4/base/${chain}`} inherit>
    {chain}
  </Anchor>
)

function FirewallNote() {
  return (
    <Alert color="blue" py="xs" mb="md">
      If your firewall blocks by default, add two rules that accept: the protocol igmp in {ruleset('input')}, and UDP to
      224.0.0.0/4 in {ruleset('forward')}. With zones, add them to the rulesets from the provider and from your networks
      to the router, and from the provider to your networks.
    </Alert>
  )
}

function Status({ proxy }: { proxy: IgmpProxy }) {
  const query = useLiveState({
    queryKey: ['igmp-proxy-status'],
    queryFn: getIgmpProxyStatus,
    enabled: proxy.enabled && !proxy.disabled,
  })
  const upstream = proxy.interfaces.find(({ role }) => role === 'upstream')?.name

  return (
    <StatusPanel
      query={query}
      error="Failed to load the status of the IGMP proxy."
      help="The traffic since the proxy was started. Each change here starts it again. What is sent also counts if the firewall then blocks it."
      notRunning={
        !proxy.enabled ? 'It starts with the next commit.' : proxy.disabled && 'The IGMP proxy is paused.'
      }
    >
      {(status) =>
        status.running ? (
          <Traffic status={status} upstream={upstream} />
        ) : (
          <Alert color="red" py="xs">
            The IGMP proxy has stopped. Usually an interface has no IPv4 address, or was not there when it started. Check
            the addresses, then pause and resume it, each with a commit.
          </Alert>
        )
      }
    </StatusPanel>
  )
}

function Traffic({ status, upstream }: { status: IgmpProxyStatus; upstream?: string }) {
  const watched = status.groups.filter((group) => group.interface === upstream).map(({ address }) => address)
  return (
    <Stack gap="xs">
      <Text size="sm">
        {watched.length > 0 ? (
          <>
            Watched now:{' '}
            <Text span inherit ff="monospace">
              {watched.join(', ')}
            </Text>
          </>
        ) : (
          'Nobody watches anything now.'
        )}
      </Text>
      <DataTable
        rows={status.interfaces}
        rowKey={({ name }) => name}
        columns={[
          { label: 'Interface', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
          { label: 'Received', render: ({ packetsIn, bytesIn }) => traffic(packetsIn, bytesIn) },
          { label: 'Sent', render: ({ packetsOut, bytesOut }) => traffic(packetsOut, bytesOut) },
        ]}
        badges={({ name }) => name === upstream && <Badge color="gray">Provider</Badge>}
        empty="The proxy uses no interface."
      />
    </Stack>
  )
}

const traffic = (packets: number, bytes: string) =>
  packets === 0 ? 'nothing' : `${bytes} in ${packets.toLocaleString('en')} packet${packets === 1 ? '' : 's'}`

function ProxyForm({ proxy, onClose }: { proxy: QueuedNode<IgmpProxy>; onClose?: () => void }) {
  const settings = ({ interfaces, noQuickleave }: IgmpProxySettings) => ({ interfaces, noQuickleave })
  return (
    <SettingsForm<IgmpProxySettings>
      target={NAME}
      saved={onClose ? { interfaces: [newIgmpInterface('upstream'), newIgmpInterface()], noQuickleave: false } : settings(proxy)}
      committed={settings(proxy.committed)}
      toOps={igmpProxyToOps}
      onClose={onClose}
    >
      {({ values, update, submitted }) => (
        <Stack gap="sm">
          <EntriesField
            legend="Interfaces"
            entryName="interface"
            entries={values.interfaces}
            onChange={(interfaces) => update('interfaces', interfaces)}
            blank={() => newIgmpInterface()}
            error={submitted && !proxy.disabled && igmpInterfacesError(values.interfaces)}
          >
            {(entry, change, isNew) => (
              <InterfaceFields
                entry={entry}
                change={change}
                isNew={isNew || !!onClose}
                names={values.interfaces.map(({ name }) => name)}
                submitted={submitted}
              />
            )}
          </EntriesField>
          <CheckField
            label="Leave channels slowly"
            value={values.noQuickleave}
            onChange={(noQuickleave) => update('noQuickleave', noQuickleave)}
            hint="Normally the proxy tells the provider at once when the last device leaves a channel, so that old channels don't fill the line. Only switch this on if the picture stops when one of several devices changes the channel."
          />
        </Stack>
      )}
    </SettingsForm>
  )
}

interface InterfaceFieldsProps {
  entry: IgmpProxyInterface
  change: (values: Partial<IgmpProxyInterface>) => void
  isNew: boolean
  names: string[]
  submitted: boolean
}

function InterfaceFields({ entry, change, isNew, names, submitted }: InterfaceFieldsProps) {
  const existing = useInterfaceNames()
  const isUpstream = entry.role === 'upstream'
  const name = entry.name.trim()

  const senders = (
    <ListField
      label={isUpstream ? 'Senders in other networks' : 'Devices in other networks'}
      placeholder={isUpstream ? '203.0.113.0/24' : 'none'}
      value={entry.altSubnets}
      onChange={(altSubnets) => change({ altSubnets })}
      check={(value) => prefixError(value, false)}
      hint={
        isUpstream
          ? 'The proxy only accepts streams from the network of the interface and from these. Providers usually send from others: ask yours, or enter 0.0.0.0/0 for all.'
          : 'Networks of devices behind another router here. The proxy only listens to devices in the network of the interface and in these.'
      }
    />
  )

  return (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <InterfaceField
          label="Interface"
          required={isNew}
          disabled={!isNew}
          placeholder={isUpstream ? 'eth0.8' : 'eth1'}
          value={entry.name}
          onChange={(name) => change({ name })}
          error={
            names.filter((other) => other.trim() === name && name).length > 1
              ? 'Already in the list.'
              : name
                ? existing.length > 0 && missingError(name, existing, 'interface')
                : submitted && 'Enter an interface.'
          }
          hint="Needs an IPv4 address."
        />
        <SelectField
          label="Side"
          options={['upstream', 'disabled']}
          labels={ROLES}
          empty={ROLES.downstream}
          value={entry.role}
          onChange={(role) => change({ role })}
          hint="One interface leads to the provider, often a VLAN of its own for TV."
        />
      </SimpleGrid>
      {isUpstream && senders}
      <OptionalFieldset
        legend="More options"
        empty={entry.whitelist.length === 0 && !entry.threshold && (isUpstream || entry.altSubnets.length === 0)}
      >
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <ListField
            label="Only these channels"
            placeholder="all"
            value={entry.whitelist}
            onChange={(whitelist) => change({ whitelist })}
            check={(value) => prefixError(value, false)}
            hint="Multicast addresses, such as 239.35.0.0/16. Requests for others are ignored."
          />
          <TextField
            label="Lowest TTL"
            inputMode="numeric"
            placeholder="1"
            value={entry.threshold}
            onChange={(threshold) => change({ threshold })}
            error={numberError(entry.threshold, 1, 255)}
            hint="Streams with a lower TTL are not sent out here."
          />
          {!isUpstream && senders}
        </SimpleGrid>
      </OptionalFieldset>
    </Stack>
  )
}
