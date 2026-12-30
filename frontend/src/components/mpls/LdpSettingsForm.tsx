import { Alert, SimpleGrid, Stack, Text } from '@mantine/core'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf, type FormState } from '../../lib/formFields'
import {
  changesSharedChoice,
  endedSessions,
  isFamilyUnused,
  LDP_FAMILIES,
  ldpSettingsToOps,
  type Ldp,
  type LdpFamily,
  type LdpSettings,
} from '../../lib/mplsForm'
import type { QueuedNode } from '../../lib/queuedRows'
import OptionGroup from '../bgp/OptionGroup'
import CheckField from '../CheckField'
import ListField from '../ListField'
import PolicyNameField from '../PolicyNameField'
import SettingsForm from '../SettingsForm'
import TextField from '../TextField'
import { LdpRouterIdField } from './LdpStartForm'
import TransportAddressField from './TransportAddressField'

const COLUMNS = { base: 1, xs: 2 }
const NAMES = { ipv4: 'IPv4', ipv6: 'IPv6' }

export default function LdpSettingsForm({ ldp }: { ldp: QueuedNode<Ldp> }) {
  return (
    <SettingsForm<LdpSettings> long target="LDP" saved={ldp} committed={ldp.committed} toOps={ldpSettingsToOps}>
      {(form) => {
        const { values, update, submitted } = form
        const field = fieldOf(form)
        const needsAddress = submitted && !values.ipv4.transportAddress.trim() && !values.ipv6.transportAddress.trim()
        return (
          <Stack gap="sm">
            <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
              <LdpRouterIdField {...field('routerId')} submitted={submitted} />
              {LDP_FAMILIES.map((family) => (
                <TransportAddressField
                  key={family}
                  label={`Transport address, ${NAMES[family]}`}
                  family={family}
                  value={values[family].transportAddress}
                  onChange={(transportAddress) => update(family, { ...values[family], transportAddress })}
                  error={
                    ipAddressError(values[family].transportAddress, NAMES[family] as 'IPv4' | 'IPv6') ??
                    (needsAddress && 'Enter at least one transport address.')
                  }
                />
              ))}
            </SimpleGrid>
            {LDP_FAMILIES.map((family) => (
              <Family key={family} family={family} {...form} />
            ))}
            <OptionGroup legend="More options" values={values} keys={['orderedControl', 'preferIpv4', 'ciscoInterop']}>
              <CheckField
                label="Only announce labels for complete paths"
                {...field('orderedControl')}
                hint="Waits until the next router on the way has announced its label (ordered control). Fewer packets get lost when paths change, but it takes longer."
              />
              <CheckField
                label="Prefer IPv4 for sessions"
                {...field('preferIpv4')}
                hint="If both routers have IPv4 and IPv6. Otherwise they use IPv6."
              />
              <CheckField
                label="Work with old Cisco routers over IPv6"
                {...field('ciscoInterop')}
                hint="They announce IPv4 and IPv6 in a format of their own."
              />
            </OptionGroup>
            {ldp.committed.enabled && <SessionsNote before={ldp.committed} after={values} />}
          </Stack>
        )
      }}
    </SettingsForm>
  )
}

const ENDED = {
  ipv4: 'over IPv4',
  ipv6: 'over IPv6',
  bothFamilies: 'with neighbors that have both IPv4 and IPv6',
  targeted: 'with neighbors that are only reached over other routers',
}

function SessionsNote({ before, after }: { before: LdpSettings; after: LdpSettings }) {
  const ended = endedSessions(before, after)
  if (ended.length === 0) return null
  const sessions = ended === 'all' ? 'all LDP sessions' : `the LDP sessions ${ended.map((kind) => ENDED[kind]).join(' and ')}`
  return (
    <Alert color="yellow" py="xs">
      The commit ends {sessions}. The labels from these neighbors are missing until they are connected again, and VPNs of
      BGP that need them are interrupted.
      {changesSharedChoice(before, after) &&
        ' Neighbors with IPv4 and IPv6 stay disconnected until they have the same choice under More options.'}
    </Alert>
  )
}

/** The rare options of one family, in closed groups. */
function Family({ family, values: all, update: updateAll, hasField }: FormState<LdpSettings> & { family: 'ipv4' | 'ipv6' }) {
  const values = all[family]
  const update = <K extends keyof LdpFamily>(key: K, value: LdpFamily[K]) => updateAll(family, { ...values, [key]: value })
  const field = fieldOf<LdpFamily>({ values, update, hasField })
  const name = NAMES[family]
  const seconds = (key: 'helloInterval' | 'helloHoldtime' | 'sessionHoldtime' | 'targetedInterval' | 'targetedHoldtime', from = 1) => ({
    inputMode: 'numeric' as const,
    ...field(key),
    error: numberError(values[key], from, 65535),
  })
  const tooLong = (interval: string, holdtime: string, usual: [number, number]) =>
    Number(interval.trim() || usual[0]) >= Number(holdtime.trim() || usual[1]) && (
      <Alert color="yellow" py="xs">
        The time between two hellos has to be shorter than the time until a neighbor counts as not heard. Otherwise it
        is lost again and again.
      </Alert>
    )

  const list = (key: 'importNetworks' | 'importNeighbors' | 'exportNetworks' | 'exportNeighbors' | 'allocate', label: string, hint: string) => (
    <PolicyNameField
      label={label}
      placeholder="all"
      node={family === 'ipv6' ? 'access-list6' : 'access-list'}
      ifMissing="Until there is one, nothing matches."
      {...field(key)}
      error={numberError(values[key], 1, 2699) && 'Enter the number of a list, from 1 to 2699.'}
      hint={hint}
    />
  )
  const lacksNetworks = [
    values.importNeighbors.trim() && !values.importNetworks.trim() && 'accepted',
    values.exportNeighbors.trim() && !values.exportNetworks.trim() && 'announced',
  ].filter(Boolean)

  return (
    <>
      <OptionGroup legend={`Filters for ${name}`} values={values} keys={['importNetworks', 'importNeighbors', 'exportNetworks', 'exportNeighbors', 'allocate', 'explicitNull']}>
        <SimpleGrid cols={COLUMNS} spacing="xs">
          {list('importNetworks', 'Accept labels for', 'An access list with the networks.')}
          {list('importNeighbors', 'Accept them from', 'An access list with the router IDs of the neighbors.')}
          {list('exportNetworks', 'Announce labels for', 'An access list with the networks.')}
          {list('exportNeighbors', 'Announce them to', 'An access list with the router IDs of the neighbors.')}
        </SimpleGrid>
        {lacksNetworks.length > 0 && (
          <Alert color="yellow" py="xs">
            VyOS ignores the list of neighbors for {lacksNetworks.join(' and ')} labels as long as there is none for the
            networks.
          </Alert>
        )}
        <SimpleGrid cols={COLUMNS} spacing="xs">
          <PolicyNameField
            label="Create labels for"
            placeholder={family === 'ipv6' ? 'only /128' : 'only /32'}
            node={family === 'ipv6' ? 'access-list6' : 'access-list'}
            ifMissing="Until there is one, the router creates no labels."
            {...field('allocate')}
            error={numberError(values.allocate, 1, 2699) && 'Enter the number of a list, from 1 to 2699.'}
            hint="An access list with networks. Without it, only single addresses get a label, such as the transport addresses. That is enough for VPNs."
          />
        </SimpleGrid>
        <CheckField
          label="Keep a label on the last hop"
          {...field('explicitNull')}
          hint="Neighbors then send packets for this router with an empty label (explicit null), which keeps their priority."
        />
      </OptionGroup>
      <OptionGroup legend={`Times for ${name}`} values={values} keys={['helloInterval', 'helloHoldtime', 'sessionHoldtime']}>
        <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
          <TextField label="Hello every (seconds)" placeholder="5" {...seconds('helloInterval')} />
          <TextField label="Not heard after (seconds)" placeholder="15" {...seconds('helloHoldtime')} />
          <TextField
            label="Session lost after (seconds)"
            placeholder="180"
            {...seconds('sessionHoldtime', 15)}
            hint="Without a message for this long. The lower value of both routers counts."
          />
        </SimpleGrid>
        {tooLong(values.helloInterval, values.helloHoldtime, [5, 15])}
      </OptionGroup>
      <OptionGroup
        legend={`Neighbors behind other routers, ${name}`}
        values={values}
        keys={['targetedAccept', 'targetedNeighbors', 'targetedInterval', 'targetedHoldtime']}
      >
        <ListField
          label="Connect to"
          placeholder="none"
          {...field('targetedNeighbors')}
          check={(address) => ipAddressError(address, name as 'IPv4' | 'IPv6')}
          hint="The transport addresses of routers that are not connected directly (targeted neighbors)."
        />
        <CheckField
          label="Answer other routers that do the same"
          {...field('targetedAccept')}
          hint="From any address. One side has to connect, the other to answer or to connect too."
        />
        <SimpleGrid cols={COLUMNS} spacing="xs">
          <TextField label="Hello every (seconds)" placeholder="10" {...seconds('targetedInterval')} />
          <TextField label="Not heard after (seconds)" placeholder="45" {...seconds('targetedHoldtime')} />
        </SimpleGrid>
        {tooLong(values.targetedInterval, values.targetedHoldtime, [10, 45])}
      </OptionGroup>
      {isFamilyUnused(values) && (
        <Text size="xs" c="var(--mantine-color-yellow-text)">
          The options for {name} do nothing without a transport address for {name}.
        </Text>
      )}
    </>
  )
}
