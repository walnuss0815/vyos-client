import { Alert, Anchor, SimpleGrid, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import type { Column } from '../../components/DataTable'
import EntryDrawer from '../../components/EntryDrawer'
import EntryList from '../../components/EntryList'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import NeighborBadge from '../../components/routing/NeighborBadge'
import VrfScope from '../../components/VrfScope'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import SuggestField from '../../components/SuggestField'
import TextField from '../../components/TextField'
import { useLiveState } from '../../hooks/useLiveState'
import { useOwnAddresses } from '../../hooks/useOwnAddresses'
import { usePkiNames } from '../../hooks/usePkiNames'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { ipAddressError, numberError, targetError } from '../../lib/fieldChecks'
import { fieldOf, keptEntries, missingError } from '../../lib/formFields'
import type { Queued, QueuedNode } from '../../lib/queuedRows'
import {
  blankRpkiCache,
  expiresTooEarly,
  freePreference,
  matchesRpki,
  parseRpki,
  parseRpkiCaches,
  RPKI_DEFAULTS,
  rpkiCacheToOps,
  rpkiPath,
  rpkiSettingsToOps,
  type Rpki,
  type RpkiCache,
  type RpkiSettings,
} from '../../lib/rpkiForm'
import { compareNames } from '../../lib/sortable'
import { getRpkiConnections } from '../../lib/vyosApi'

const routeMaps = (
  <Anchor component={Link} to="/policy/route-maps" inherit>
    Policy › Route Maps
  </Anchor>
)

const NO_DATA =
  'Route maps then find no RPKI state anymore. If they only accept valid routes, BGP loses all of them.'

export default function RpkiPage() {
  return (
    <>
      <Text size="sm" mb="md">
        Checks whether a provider may announce a network, so that BGP can refuse hijacked ones. Only for routers that
        take routes from the internet over BGP, a home network doesn't need it. The caches only deliver the data: for
        an effect, a route map has to match the RPKI state, such as deny with the state invalid. Add one under{' '}
        {routeMaps} and choose it for the accepted routes of your{' '}
        <Anchor component={Link} to="/protocols/bgp/neighbors" inherit>
          BGP neighbors
        </Anchor>
        .
      </Text>
      <VrfScope>{(base, vrf) => <RpkiOf base={base} vrf={vrf} />}</VrfScope>
    </>
  )
}

function RpkiOf({ base, vrf }: { base: string[]; vrf: string }) {
  // Not only RPKI: VyOS answers for an empty node as if there was none.
  const { rows, node, loaded, isError } = useQueuedConfig(base.join(' '))
  const policy = useQueuedConfig('policy')
  const rpki = node(parseRpki, rpkiPath(base))
  const caches = rows(parseRpkiCaches, ({ name }) => rpkiPath(base, 'cache', name))
  const { isMatched } = policy.node((tree) => ({ isMatched: matchesRpki(tree) }), ['policy'])
  const area = vrf ? `VRF ${vrf} RPKI` : 'RPKI'

  const query = useLiveState({
    queryKey: ['rpki-connections', vrf],
    queryFn: () => getRpkiConnections(vrf),
    enabled: rpki.committed.enabled,
    select: (res) => res.connected,
  })

  const state: Column<Queued<RpkiCache>> = {
    label: 'State',
    render: ({ name, port, queued }) => {
      if (!query.data || (queued && queued !== 'deleted')) return ''
      // The routing service gets names with - instead of _.
      const isConnected = query.data.some((cache) => cache.host === name.replaceAll('_', '-') && cache.port === port)
      if (isConnected) return <NeighborBadge label="Connected" color="green" />
      return query.data.length > 0 ? (
        <NeighborBadge label="Standby" color="gray" />
      ) : (
        <NeighborBadge label="Not connected" color="red" />
      )
    },
  }

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load the RPKI configuration.">
      <ServiceSwitch
        name={area}
        path={rpkiPath(base)}
        service={rpki}
        warning={NO_DATA}
      >
        <div>
          {policy.loaded && !isMatched && keptEntries(caches).length > 0 && (
            <Alert color="yellow" py="xs" mb="md">
              No route map matches the RPKI state, so the caches change nothing yet. Add a rule under {routeMaps}.
            </Alert>
          )}
          {query.isError && <LoadError>Failed to load which caches are connected.</LoadError>}
          <EntryList
            title="Caches"
            help="Servers that check the published data and hand it to this router, such as Routinator. The router uses the one with the lowest preference that answers."
            area={area}
            noun="cache"
            rows={caches}
            path={(name) => rpkiPath(base, 'cache', name)}
            columns={[
              { label: 'Server', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
              ...(rpki.committed.enabled ? [state] : []),
              { label: 'Port', render: ({ port }) => port },
              {
                label: 'Preference',
                render: ({ preference }) => preference,
                compare: (a, b) => compareNames(a.preference, b.preference),
              },
              { label: 'Connection', render: ({ transport }) => (transport ? 'SSH' : 'TCP, not encrypted') },
            ]}
            warning={() => (keptEntries(caches).length === 1 ? NO_DATA : undefined)}
            form={(cache, onClose) => (
              <CacheForm base={base} area={area} cache={cache} caches={caches} onClose={onClose} />
            )}
          />
          <Section title="Settings">
            <Settings base={base} area={area} rpki={rpki} />
          </Section>
        </div>
      </ServiceSwitch>
    </LoadState>
  )
}

interface CacheFormProps {
  base: string[]
  area: string
  cache?: RpkiCache
  caches: Queued<RpkiCache>[]
  onClose: () => void
}

function CacheForm({ base, area, cache, caches, onClose }: CacheFormProps) {
  const others = keptEntries(caches).filter(({ name }) => name !== cache?.name)
  const ownAddresses = useOwnAddresses().filter((address) => !address.includes(':'))
  const { opensshKeyPairs } = usePkiNames()
  const pki = useQueuedConfig('pki')

  return (
    <EntryDrawer
      noun="cache"
      area={area}
      entry={cache}
      blank={{ ...blankRpkiCache(), preference: freePreference(others) }}
      rows={caches}
      toOps={(before, after) => rpkiCacheToOps(base, before, after)}
      nameLabel="Address or name"
      namePlaceholder="rtr.example.net"
      checkName={targetError}
      onClose={onClose}
    >
      {(form) => {
        const { values, submitted } = form
        const field = fieldOf(form)
        const same = others.find(({ preference }) => Number(preference) === Number(values.preference))
        const required = (value: string, error: string) => submitted && !value.trim() && error
        return (
          <>
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Port"
                required
                inputMode="numeric"
                placeholder={values.transport ? '22' : '323'}
                {...field('port')}
                error={required(values.port, 'Enter a port.') || numberError(values.port, 1, 65535)}
                hint="323 is the official one, but many servers use 3323 or 8282."
              />
              <TextField
                label="Preference"
                required
                inputMode="numeric"
                {...field('preference')}
                error={
                  required(values.preference, 'Enter a number.') ||
                  numberError(values.preference, 1, 255) ||
                  (values.preference.trim() && same && `${same.name} has it already.`)
                }
                hint="The lowest one is used first. Each cache needs a different one."
              />
            </SimpleGrid>
            <SelectField
              label="Connection"
              options={['ssh']}
              labels={{ ssh: 'SSH' }}
              empty="TCP, not encrypted"
              {...field('transport')}
              hint="Use TCP only in a network that you trust: others could change the data."
            />
            {values.transport === 'ssh' && (
              <>
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <TextField
                    label="User name"
                    required
                    {...field('username')}
                    error={required(values.username, 'Enter a user name.')}
                  />
                  <SuggestField
                    label="Key"
                    required
                    suggestions={opensshKeyPairs}
                    {...field('key')}
                    error={
                      required(values.key, 'Choose a key.') ||
                      (pki.loaded && missingError(values.key.trim(), opensshKeyPairs, 'OpenSSH key with both parts'))
                    }
                    hint="An OpenSSH key with its public and private part."
                  />
                </SimpleGrid>
                <Text size="xs" c="dimmed">
                  Add keys under{' '}
                  <Anchor component={Link} to="/pki/key-material" inherit>
                    PKI › Key Material
                  </Anchor>
                  .
                </Text>
                <Alert color="yellow" py="xs">
                  With VyOS so far, SSH doesn't connect: it hands the public part of your key to its routing service as if
                  it were the key of the server. Check the state after the commit, and use TCP if it isn't connected.
                </Alert>
              </>
            )}
            <SuggestField
              label="Own address"
              placeholder="automatic"
              suggestions={ownAddresses}
              {...field('sourceAddress')}
              error={ipAddressError(values.sourceAddress, 'IPv4')}
              hint="The IPv4 address of this router that the server expects."
            />
          </>
        )
      }}
    </EntryDrawer>
  )
}

function Settings({ base, area, rpki }: { base: string[]; area: string; rpki: QueuedNode<Rpki> }) {
  return (
    <SettingsForm<RpkiSettings>
      target={area}
      saved={rpki}
      committed={rpki.committed}
      toOps={(before, after) => rpkiSettingsToOps(base, before, after)}
    >
      {({ values, update, hasField }) => {
        const field = fieldOf({ values, update, hasField })
        return (
          <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
            <TextField
              label="Ask for changes every (seconds)"
              inputMode="numeric"
              placeholder={RPKI_DEFAULTS.pollingPeriod}
              {...field('pollingPeriod')}
              error={numberError(values.pollingPeriod, 1, 86400)}
            />
            <TextField
              label="Try again after (seconds)"
              inputMode="numeric"
              placeholder={RPKI_DEFAULTS.retryInterval}
              {...field('retryInterval')}
              error={numberError(values.retryInterval, 1, 7200)}
              hint="If a cache doesn't answer."
            />
            <TextField
              label="Forget data after (seconds)"
              inputMode="numeric"
              placeholder={RPKI_DEFAULTS.expireInterval}
              {...field('expireInterval')}
              error={
                numberError(values.expireInterval, 600, 172800) ??
                (expiresTooEarly(values) && 'Has to be at least as long as the time between two requests.')
              }
              hint="If no cache answers for this long, all routes count as not found."
            />
          </SimpleGrid>
        )
      }}
    </SettingsForm>
  )
}
