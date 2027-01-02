import { Paper, SimpleGrid, Stack } from '@mantine/core'
import { AreaHelp } from '../../components/AreaLayout'
import CheckField from '../../components/CheckField'
import EntriesField from '../../components/EntriesField'
import Fact from '../../components/Fact'
import Fieldset from '../../components/Fieldset'
import InterfaceField from '../../components/InterfaceField'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import StatusPanel from '../../components/StatusPanel'
import TextField from '../../components/TextField'
import { useConntrackSyncStatus } from '../../hooks/useConntrackSyncStatus'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { ipAddressError, ipv4Error, ipv6Error, numberError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import {
  CONNTRACK_SYNC_PROTOCOLS,
  conntrackSyncPath,
  conntrackSyncToOps,
  EXPECT_SYNC_PROTOCOLS,
  type ConntrackSync,
  type ConntrackSyncValues,
} from '../../lib/haConntrackSyncForm'
import { parseVrrpSyncGroups, vrrpSyncGroupPath } from '../../lib/haVrrpForm'
import type { QueuedNode } from '../../lib/queuedRows'
import type { ConntrackSyncStatus } from '../../lib/vyosApi'

const NAME = 'Conntrack-sync'

export default function ConntrackSyncPage() {
  const service = useServiceConfig()
  const ha = useQueuedConfig('high-availability')
  const { conntrackSync } = service
  const isCommitted = conntrackSync.committed.enabled
  const status = useConntrackSyncStatus(isCommitted)

  const syncGroups = ha
    .rows(parseVrrpSyncGroups, (group) => vrrpSyncGroupPath(group.name))
    .filter((group) => group.queued !== 'deleted')
    .map((group) => group.name)

  return (
    <LoadState
      loaded={service.loaded && ha.loaded}
      isError={service.isError || ha.isError}
      error="Failed to load the high availability configuration."
    >
      <AreaHelp text="Copies the open connections to the other router, so that they survive if it takes over." />
      <ServiceSwitch
        name={NAME}
        path={conntrackSyncPath()}
        service={conntrackSync}
        start={(onClose) => <ConntrackSyncForm config={conntrackSync} syncGroups={syncGroups} onClose={onClose} />}
      >
        {isCommitted && (
          <StatusPanel query={status} error="Failed to load the conntrack-sync status.">
            {(status) => <StatusFacts status={status} />}
          </StatusPanel>
        )}
        <Section title="Settings">
          <ConntrackSyncForm config={conntrackSync} syncGroups={syncGroups} />
        </Section>
      </ServiceSwitch>
    </LoadState>
  )
}

function StatusFacts({ status }: { status: ConntrackSyncStatus }) {
  const query = { data: status, isError: false }
  return (
    <Paper withBorder px="md" py="sm">
      <SimpleGrid component="dl" cols={{ base: 1, xs: 2, md: 4 }} spacing="md" verticalSpacing="xs">
        <Fact label="Interfaces" query={query} value={status.syncInterfaces.join(', ') || 'none'} />
        <Fact
          label="Failover"
          query={query}
          value={`${status.failoverMechanism}${status.syncGroup && `, sync group ${status.syncGroup}`}`}
        />
        <Fact label="Last change" query={query} value={status.lastTransition} />
        <Fact
          label="Expected connections"
          query={query}
          value={status.expectSyncProtocols.join(', ') || 'not synchronized'}
        />
      </SimpleGrid>
    </Paper>
  )
}

interface ConntrackSyncFormProps {
  config: QueuedNode<ConntrackSync>
  /** The names of the VRRP sync groups. */
  syncGroups: string[]
  onClose?: () => void
}

function ConntrackSyncForm({ config, syncGroups, onClose }: ConntrackSyncFormProps) {
  function syncGroupError(name: string, submitted: boolean) {
    if (name && !syncGroups.includes(name)) return `There is no sync group ${name}. Choose another one.`
    if (!submitted || name) return
    return syncGroups.length > 0 ? 'Choose a sync group.' : 'Add a sync group on the VRRP page first.'
  }

  return (
    <SettingsForm<ConntrackSyncValues>
      target={NAME}
      saved={config}
      committed={config.committed}
      toOps={conntrackSyncToOps}
      onClose={onClose}
      long
    >
      {(form) => {
        const { values, update, submitted } = form
        const { interfaces } = values
        const field = fieldOf(form)
        const usesPeers = interfaces.some(({ peer }) => peer.trim())

        return (
          <Stack gap="sm">
            <SelectField
              label="VRRP sync group"
              required
              options={syncGroups}
              empty="Choose a sync group"
              {...field('syncGroup')}
              error={syncGroupError(values.syncGroup, submitted)}
              hint="When this sync group takes over, the connections of the other router go on here."
            />
            <EntriesField
              legend="Interfaces to the other router"
              entryName="interface"
              entries={interfaces}
              onChange={(interfaces) => update('interfaces', interfaces)}
              blank={() => ({ name: '', peer: '', port: '' })}
              error={submitted && interfaces.length === 0 && 'Add at least one interface.'}
            >
              {(entry, change, isNew) => {
                const name = entry.name.trim()
                const listedTwice = interfaces.filter((other) => other.name.trim() === name).length > 1
                return (
                  <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
                    <InterfaceField
                      label="Interface"
                      required={isNew}
                      locked={!isNew}
                      placeholder="eth1"
                      value={entry.name}
                      onChange={(name) => change({ name })}
                      error={
                        isNew &&
                        ((submitted && !name && 'Enter an interface.') || (name && listedTwice && 'Already in the list. Enter another one.'))
                      }
                      hint="Needs an address of the same kind, IPv4 or IPv6, as the peer or the multicast group."
                    />
                    <TextField
                      label="Peer address"
                      placeholder="none, uses multicast"
                      value={entry.peer}
                      onChange={(peer) => change({ peer })}
                      error={
                        (submitted && usesPeers && !entry.peer.trim() && 'Enter a peer for every interface or for none.') ||
                        ipAddressError(entry.peer)
                      }
                      hint="The other router's address. Without one, the connections are sent to the multicast group."
                    />
                    <TextField
                      label="Port"
                      inputMode="numeric"
                      placeholder="3780"
                      value={entry.port}
                      onChange={(port) => change({ port })}
                      error={numberError(entry.port, 1, 65535)}
                    />
                  </SimpleGrid>
                )
              }}
            </EntriesField>
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Multicast group"
                placeholder="225.0.0.50"
                {...field('multicastGroup')}
                error={multicastError(values.multicastGroup)}
              />
              <ListField
                label="Listen addresses"
                placeholder="all"
                {...field('listenAddresses')}
                check={(value) => (value.includes('%') ? undefined : ipAddressError(value))}
                hint="Addresses of this router, only used together with peers."
              />
            </SimpleGrid>

            <Fieldset legend="Connections">
              <Stack gap="xs">
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <ListField
                    label="Protocols"
                    placeholder="all"
                    suggestions={CONNTRACK_SYNC_PROTOCOLS}
                    {...field('protocols')}
                    check={oneOf(CONNTRACK_SYNC_PROTOCOLS)}
                    hint="Only connections with these protocols are sent to the other router."
                  />
                  <ListField
                    label="Expected connections"
                    placeholder="none"
                    suggestions={EXPECT_SYNC_PROTOCOLS}
                    {...field('expectProtocols')}
                    check={oneOf(EXPECT_SYNC_PROTOCOLS)}
                    error={
                      values.expectProtocols.length > 1 &&
                      values.expectProtocols.includes('all') &&
                      "all can't be combined with others."
                    }
                    hint="Protocols that open further connections, such as the data connection of FTP."
                  />
                </SimpleGrid>
                <ListField
                  label="Ignored addresses"
                  placeholder="none"
                  {...field('ignoreAddresses')}
                  check={(value) => (value.includes(':') ? ipv6Error(value) : ipv4Error(value))}
                  hint="Connections from or to these addresses or networks aren't sent to the other router."
                />
                <CheckField
                  label="No external cache"
                  {...field('disableExternalCache')}
                  hint="Puts the connections of the other router straight into the kernel instead of keeping them aside until a takeover."
                />
                <CheckField
                  label="Request all connections at startup"
                  {...field('startupResync')}
                  hint="Asks the other router for its complete table when the service starts."
                />
                <CheckField label="No messages in the system log" {...field('disableSyslog')} />
              </Stack>
            </Fieldset>

            <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
              <TextField
                label="Purge timeout (seconds)"
                inputMode="numeric"
                placeholder="60"
                {...field('purgeTimeout')}
                error={numberError(values.purgeTimeout, 1, 2147483647)}
                hint="How long old entries are kept after a takeover."
              />
              <TextField
                label="Event queue (MB)"
                inputMode="numeric"
                placeholder="8"
                {...field('eventQueueSize')}
                hint="Memory for changes of this router's own connections."
              />
              <TextField
                label="Sync queue (MB)"
                inputMode="numeric"
                placeholder="1"
                {...field('syncQueueSize')}
                hint="Memory for the messages to and from the other router."
              />
            </SimpleGrid>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}

const oneOf = (options: string[]) => (value: string) =>
  options.includes(value) ? undefined : `Use ${options.join(', ')}.`

function multicastError(input: string) {
  const value = input.trim()
  const first = Number(value.split('.')[0])
  if (value === '' || (!ipAddressError(value) && (/^ff/i.test(value) || (first >= 224 && first <= 239)))) return
  return 'Enter a multicast address like 225.0.0.50 or ff15::50.'
}
