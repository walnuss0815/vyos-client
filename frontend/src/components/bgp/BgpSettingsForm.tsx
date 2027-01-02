import { Alert, Anchor, SimpleGrid, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useRoutesAdvice } from '../../hooks/useRoutesAdvice'
import { asNumberError, BGP_FAMILIES, FLOWSPEC_NOT_APPLIED, holdTimeError, inVrf, timesHint, vrfOf, type BgpPeer } from '../../lib/bgpForm'
import {
  bgpSettingsToOps,
  blankBmpTarget,
  hasDistances,
  restartedNeighbors,
  restartsAllSessions,
  type BgpDistances,
  type BgpSettings,
  type BmpTarget,
} from '../../lib/bgpSettingsForm'
import { asString, child } from '../../lib/configTree'
import { ipAddressError, numberError, prefixError } from '../../lib/fieldChecks'
import { fieldOf, keptEntries, type FormState, type HasField } from '../../lib/formFields'
import { interfaceNode } from '../../lib/interfaceParse'
import type { Queued, QueuedNode } from '../../lib/queuedRows'
import CheckField from '../CheckField'
import CheckGroupField from '../CheckGroupField'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import Fieldset from '../Fieldset'
import InterfaceField from '../InterfaceField'
import ListField from '../ListField'
import SelectField from '../SelectField'
import SettingsForm from '../SettingsForm'
import TextField from '../TextField'
import { RouterIdField, SystemAsField } from './BgpStartForm'
import OptionGroup from './OptionGroup'

const COLUMNS = { base: 1, xs: 2 }
const THREE_COLUMNS = { base: 1, xs: 3 }

type Form = FormState<BgpSettings>

interface BgpSettingsFormProps {
  root: string[]
  settings: QueuedNode<BgpSettings>
  peerGroups: Queued<BgpPeer>[]
}

export default function BgpSettingsForm({ root, settings, peerGroups }: BgpSettingsFormProps) {
  const isRouter = !vrfOf(root)
  return (
    <SettingsForm<BgpSettings>
      target={`BGP${inVrf(root)}`}
      saved={settings}
      committed={settings.committed}
      toOps={(before, after) => bgpSettingsToOps(root, before, after)}
      long
    >
      {(form) => (
        <Stack gap="sm">
          <General {...form} />
          <Timers {...form} />
          <BestPath {...form} />
          <Policy {...form} />
          <Sessions {...form} isRouter={isRouter} />
          <Reflection {...form} />
          <Distances {...form} />
          <Mpls {...form} root={root} />
          {isRouter && <Flowspec {...form} />}
          <Dampening {...form} />
          <ListenRanges {...form} peerGroups={peerGroups} />
          <Monitoring {...form} committed={settings.committed} />
          <RestartNote root={root} before={settings.committed} after={form.values} />
        </Stack>
      )}
    </SettingsForm>
  )
}

function RestartNote({ root, before, after }: { root: string[]; before: BgpSettings; after: BgpSettings }) {
  const advice = useRoutesAdvice(root)
  const neighbors = restartedNeighbors(before, after)
  const isAll = restartsAllSessions(before, after)
  if (!isAll && neighbors.length === 0) return null
  return (
    <Alert color="red" py="xs">
      {isAll && after.shutdown && !before.shutdown
        ? `The commit ends all sessions, and the routes from the neighbors are gone${advice}`
        : `The commit restarts ${isAll ? 'all sessions' : `the sessions with neighbors ${neighbors.join(' and ')}`}. The routes from ${isAll ? 'the neighbors' : 'them'} are gone until the sessions are up again${advice}`}
    </Alert>
  )
}

function General(form: Form) {
  const { values, update, submitted } = form
  const field = fieldOf(form)
  return (
    <>
      <SimpleGrid cols={COLUMNS} spacing="xs">
        <SystemAsField {...field('systemAs')} submitted={submitted} />
        <RouterIdField {...field('routerId')} />
      </SimpleGrid>
      <CheckField
        label="Log when a session starts or ends"
        {...field('logChanges')}
        hint="With the reason. You find it under Logs."
      />
      <CheckField
        label="Graceful restart"
        {...field('gracefulRestart')}
        hint="Neighbors keep sending traffic here while the routing service of this router restarts. Without it, this router only does so for them."
      />
      {values.gracefulRestart && (
        <TextField
          label="Keep the routes of a restarting neighbor (seconds)"
          inputMode="numeric"
          placeholder="360"
          {...field('stalepathTime')}
          error={numberError(values.stalepathTime, 1, 3600)}
        />
      )}
      <Fieldset legend="Several paths at the same time">
        <Stack gap="xs">
          <SimpleGrid cols={COLUMNS} spacing="xs">
            {BGP_FAMILIES.flatMap(({ key, label }) =>
              (
                [
                  ['pathsExternal', `${label} paths over other ASes`],
                  ['pathsInternal', `${label} paths in your own AS`],
                ] as const
              ).map(([name, title]) => (
                <TextField
                  key={key + name}
                  label={title}
                  inputMode="numeric"
                  placeholder="as many as there are"
                  value={values[key][name]}
                  onChange={(value) => update(key, { ...values[key], [name]: value })}
                  error={numberError(values[key][name], 1, 256)}
                  hint="How many equally good paths to one network share its traffic. 1 only uses the best one."
                />
              )),
            )}
          </SimpleGrid>
          <CheckField
            label="Also through different ASes"
            {...field('multipathAnyPath')}
            hint="Shares the traffic between paths of the same length, for example over two providers. Otherwise only between paths with the same AS numbers."
          />
        </Stack>
      </Fieldset>
    </>
  )
}

function Timers(form: Form) {
  const { values } = form
  const field = fieldOf(form)
  const hint = timesHint(values.keepalive, values.holdtime)
  const tcp = [values.tcpIdle, values.tcpInterval, values.tcpProbes]
  const tcpError = (value: string, to: number) =>
    !value.trim() && tcp.some((other) => other.trim()) ? 'Enter all three, or none.' : numberError(value, 1, to)
  const waitError = () => {
    if (!values.establishWait.trim()) return
    if (!values.maxDelay.trim()) return 'Enter the maximum wait too.'
    if (Number(values.establishWait) > Number(values.maxDelay)) return "Can't be longer than the maximum wait."
    return numberError(values.establishWait, 1, 3600)
  }

  return (
    <OptionGroup
      legend="Timers"
      values={values}
      keys={[
        'keepalive',
        'holdtime',
        'minimumHoldtime',
        'conditionalTimer',
        'maxDelay',
        'establishWait',
        'tcpIdle',
        'tcpInterval',
        'tcpProbes',
      ]}
    >
      <SimpleGrid cols={COLUMNS} spacing="xs">
        <TextField
          label="Keepalive interval (seconds)"
          inputMode="numeric"
          placeholder="60"
          {...field('keepalive')}
          error={numberError(values.keepalive, 1, 65535)}
        />
        <TextField
          label="Hold time (seconds)"
          inputMode="numeric"
          placeholder="180"
          {...field('holdtime')}
          error={holdTimeError(values.holdtime)}
          hint="A session ends if nothing arrives for this long. New times apply when a session starts the next time."
        />
        <TextField
          label="Shortest accepted hold time (seconds)"
          inputMode="numeric"
          placeholder="any"
          {...field('minimumHoldtime')}
          error={numberError(values.minimumHoldtime, 1, 65535)}
          hint="Neighbors that want a shorter one can't connect."
        />
        <TextField
          label="Check conditions every (seconds)"
          inputMode="numeric"
          placeholder="60"
          {...field('conditionalTimer')}
          error={numberError(values.conditionalTimer, 5, 240)}
          hint="For neighbors that only get some routes under a condition."
        />
        <TextField
          label="After a start, wait at most (seconds)"
          inputMode="numeric"
          placeholder="no wait"
          {...field('maxDelay')}
          error={numberError(values.maxDelay, 0, 3600)}
          hint="Collects the routes of all neighbors before it chooses and announces any."
        />
        <TextField
          label="For neighbors to connect (seconds)"
          inputMode="numeric"
          placeholder="as above"
          {...field('establishWait')}
          error={waitError()}
          hint="Doesn't wait any longer for neighbors that haven't connected by then."
        />
      </SimpleGrid>
      {hint && (
        <Text size="xs" c="dimmed">
          {hint}
        </Text>
      )}
      <SimpleGrid cols={THREE_COLUMNS} spacing="xs">
        <TextField
          label="First after (seconds)"
          inputMode="numeric"
          placeholder="off"
          {...field('tcpIdle')}
          hint="Notices dead connections with TCP keepalive. It needs all three values."
          error={tcpError(values.tcpIdle, 65535)}
        />
        <TextField
          label="Then every (seconds)"
          inputMode="numeric"
          placeholder="off"
          {...field('tcpInterval')}
          error={tcpError(values.tcpInterval, 65535)}
        />
        <TextField
          label="Tries"
          inputMode="numeric"
          placeholder="off"
          {...field('tcpProbes')}
          error={tcpError(values.tcpProbes, 30)}
        />
      </SimpleGrid>
    </OptionGroup>
  )
}

function BestPath(form: Form) {
  const { values } = form
  const field = fieldOf(form)
  return (
    <OptionGroup
      legend="Choice of the best path"
      values={values}
      keys={[
        'localPref',
        'alwaysCompareMed',
        'deterministicMed',
        'med',
        'ignoreAsPath',
        'confedAsPath',
        'compareRouterId',
        'multipathAnyType',
        'bandwidth',
      ]}
    >
      <TextField
        label="Default local preference"
        inputMode="numeric"
        placeholder="100"
        {...field('localPref')}
        error={numberError(values.localPref, 0, 4294967295)}
        hint="For routes without one of their own. The path with the highest preference wins in your whole AS."
      />
      <CheckField
        label="Compare the MED of different ASes"
        {...field('alwaysCompareMed')}
        hint="With the MED, a neighbor says which of several links it prefers. It is normally only compared between links to the same AS."
      />
      <CheckField
        label="Compare the MED of each AS on its own"
        {...field('deterministicMed')}
        hint="Makes the choice independent of the order in which routes arrive."
      />
      <CheckGroupField
        label="MED"
        options={['missing-as-worst', 'confed']}
        labels={{ 'missing-as-worst': 'A missing one is the worst', confed: 'Also compare it in the confederation' }}
        {...field('med')}
      />
      <CheckField label="Ignore the length of the AS path" {...field('ignoreAsPath')} />
      <CheckField label="Count the confederation in the length of the AS path" {...field('confedAsPath')} />
      <CheckField
        label="Compare router IDs of external neighbors"
        {...field('compareRouterId')}
        hint="Otherwise the older of two equal paths wins, which changes less often."
      />
      <CheckField
        label="Use external and internal paths at the same time"
        {...field('multipathAnyType')}
        hint="If they are equally good otherwise."
      />
      <SelectField
        label="Bandwidth sent by neighbors"
        options={['ignore', 'skip-missing', 'default-weight-for-missing']}
        labels={{
          ignore: 'Ignored',
          'skip-missing': 'Only use paths that have one',
          'default-weight-for-missing': 'Paths without one get little traffic',
        }}
        empty="Shares traffic by it if all paths have one"
        {...field('bandwidth')}
      />
    </OptionGroup>
  )
}

function Policy(form: Form) {
  const { values } = form
  const field = fieldOf(form)
  return (
    <OptionGroup
      legend="Accepting and announcing routes"
      help="Neighbors marked with “No filter” exchange no routes in that direction."
      values={values}
      keys={[
        'requiresPolicy',
        'networkImportCheck',
        'suppressFibPending',
        'rejectAsSets',
        'noSuppressDuplicates',
        'allowMartianNexthop',
        'noConnectedCheck',
        'labeledUnicast',
      ]}
    >
      <CheckField
        label="Require a filter for neighbors in another AS"
        {...field('requiresPolicy')}
        hint="Without a route map or list, nothing is accepted from them or announced to them. This prevents that a forgotten filter leaks routes."
      />
      <CheckField
        label="Only announce networks that this router has a route to"
        {...field('networkImportCheck')}
        hint="For the entries under Networks. They are announced in any case otherwise."
      />
      <CheckField
        label="Only announce routes that are in use"
        {...field('suppressFibPending')}
        hint="Waits until the system has a route before neighbors get it."
      />
      <CheckField
        label="Reject routes with merged AS numbers"
        {...field('rejectAsSets')}
        hint="AS sets in the path hide where a route comes from. They are outdated."
      />
      <CheckField label="Also send updates that change nothing" {...field('noSuppressDuplicates')} />
      <CheckField
        label="Accept invalid next hops"
        {...field('allowMartianNexthop')}
        hint="Such as 0.0.0.0 or multicast addresses."
      />
      <CheckField
        label="Accept next hops that aren't directly connected"
        {...field('noConnectedCheck')}
        hint="From external neighbors."
      />
      <SelectField
        label="MPLS label for own routes"
        options={['explicit-null', 'ipv4-explicit-null', 'ipv6-explicit-null']}
        labels={{
          'explicit-null': 'Explicit null',
          'ipv4-explicit-null': 'Explicit null, only IPv4',
          'ipv6-explicit-null': 'Explicit null, only IPv6',
        }}
        empty="Implicit null"
        {...field('labeledUnicast')}
        hint="For routes with labels: the neighbor removes the label before this router gets the packets. With explicit null, it stays."
      />
    </OptionGroup>
  )
}

function Sessions({ isRouter, ...form }: Form & { isRouter: boolean }) {
  const { values, hasField } = form
  const field = fieldOf(form)
  return (
    <OptionGroup
      legend="Sessions"
      values={values}
      keys={[
        'shutdown',
        'gracefulShutdown',
        'fastConvergence',
        'noFastFailover',
        'noHardReset',
        'noAutoRa',
        'asNotation',
        'inputQueue',
        'outputQueue',
      ]}
    >
      <CheckField label="Shut down all sessions" {...field('shutdown')} hint="Keeps all settings." />
      <CheckField
        label="Move traffic away before maintenance"
        {...field('gracefulShutdown')}
        hint="Graceful shutdown: tells the neighbors to prefer other paths, while the sessions stay up."
      />
      <CheckField
        label="End a session as soon as the neighbor can't be reached"
        {...field('fastConvergence')}
        hint="Also for neighbors that aren't directly connected. Doesn't wait for the hold time."
      />
      <CheckField
        label="Keep sessions when the link goes down"
        {...field('noFastFailover')}
        hint="Sessions of direct external neighbors otherwise end at once."
      />
      <CheckField
        label="Let neighbors keep the routes after a manual reset"
        {...field('noHardReset')}
        hint="If both sides use graceful restart."
      />
      <CheckField
        label="Don't send router advertisements for neighbors on an interface"
        {...field('noAutoRa')}
        hint="They are how such neighbors find each other."
      />
      <SelectField
        label="Show AS numbers as"
        options={['asdot', 'asdot+']}
        labels={{ asdot: '1.10, but small ones like 64512', 'asdot+': '1.10, and small ones like 0.64512' }}
        empty="65546"
        {...field('asNotation')}
        hint="Only in the output of the router."
      />
      {isRouter && (hasField(values, 'inputQueue') || hasField(values, 'outputQueue')) && (
        <SimpleGrid cols={COLUMNS} spacing="xs">
          <TextField
            label="Waiting messages, received"
            inputMode="numeric"
            placeholder="10000"
            {...field('inputQueue')}
            error={numberError(values.inputQueue, 1, 4294967295)}
            hint="Per neighbor, also in VRFs. More need more memory."
          />
          <TextField
            label="Waiting messages, to be sent"
            inputMode="numeric"
            placeholder="10000"
            {...field('outputQueue')}
            error={numberError(values.outputQueue, 1, 4294967295)}
            hint="Per neighbor, also in VRFs. More need more memory."
          />
        </SimpleGrid>
      )}
    </OptionGroup>
  )
}

function Reflection(form: Form) {
  const { values } = form
  const field = fieldOf(form)
  return (
    <>
      <OptionGroup
        legend="Route reflector"
        values={values}
        keys={['clusterId', 'noClientReflection', 'reflectorOutboundPolicy']}
      >
        <TextField
          label="Cluster ID"
          placeholder="the router ID"
          {...field('clusterId')}
          error={ipAddressError(values.clusterId, 'IPv4')}
          hint="The same on all route reflectors for the same clients. A change restarts the sessions in your own AS."
        />
        <CheckField
          label="Don't pass on routes between clients"
          {...field('noClientReflection')}
          hint="If they all have sessions with each other."
        />
        <CheckField
          label="Let route maps change reflected routes"
          {...field('reflectorOutboundPolicy')}
          hint="A route map for announced routes can otherwise only filter them."
        />
      </OptionGroup>
      <OptionGroup legend="Confederation" values={values} keys={['confederationId', 'confederationPeers']}>
        <SimpleGrid cols={COLUMNS} spacing="xs">
          <TextField
            label="AS number to the outside"
            inputMode="numeric"
            placeholder="none"
            {...field('confederationId')}
            error={asNumberError(values.confederationId)}
            hint="Several ASes that look like one to everyone else. The system AS is then only known inside."
          />
          <ListField
            label="Other ASes inside"
            placeholder="65010, 65020"
            {...field('confederationPeers')}
            check={asNumberError}
          />
        </SimpleGrid>
      </OptionGroup>
    </>
  )
}

function Distances({ values, update, submitted }: Form) {
  const ipv4 = hasDistances(values.ipv4)
  const ipv6 = hasDistances(values.ipv6)
  const all = hasDistances(values.distances)
  const multicast = hasDistances(values.ipv4Multicast) || hasDistances(values.ipv6Multicast)
  const keys = { distances: all, ipv4, ipv6, multicast }
  return (
    <OptionGroup
      legend="Distances"
      help="If several protocols know the same network, the router uses the route with the lowest distance."
      values={keys}
      keys={['distances', 'ipv4', 'ipv6', 'multicast']}
    >
      {BGP_FAMILIES.map(({ key, label, isIpv6 }) => (
        <DistanceFields
          key={key}
          label={label}
          isIpv6={isIpv6}
          values={values[key]}
          needsAll={hasDistances(values[key])}
          submitted={submitted}
          onChange={(changed) => update(key, { ...values[key], ...changed })}
        />
      ))}
      {/* VyOS has a second place for IPv4, which some configurations use. */}
      {all && (
        <DistanceFields
          label="IPv4, for the whole process"
          isIpv6={false}
          values={values.distances}
          needsAll={hasDistances({ ...values.distances, prefixes: [] })}
          submitted={submitted}
          onChange={(changed) => update('distances', { ...values.distances, ...changed })}
        />
      )}
      <OptionGroup legend="Multicast routes" values={keys} keys={['multicast']}>
        {(
          [
            ['ipv4Multicast', 'IPv4 multicast'],
            ['ipv6Multicast', 'IPv6 multicast'],
          ] as const
        ).map(([key, label]) => (
          <DistanceFields
            key={key}
            label={label}
            isIpv6={key === 'ipv6Multicast'}
            values={values[key]}
            needsAll={hasDistances(values[key])}
            submitted={submitted}
            onChange={(changed) => update(key, { ...values[key], ...changed })}
          />
        ))}
      </OptionGroup>
    </OptionGroup>
  )
}

function Mpls({ root, ...form }: Form & { root: string[] }) {
  const { values, update, submitted, hasField } = form
  const field = fieldOf(form)
  const vrf = vrfOf(root)
  const { interfaces } = useQueuedConfig('interfaces').node((interfaces) => ({ interfaces }), ['interfaces'])

  function checkInterface(name: string) {
    const node = interfaceNode(name, interfaces)
    const other = asString(child(node, 'vrf')) ?? ''
    if (node === undefined || other === vrf) return
    return other ? `${name} belongs to VRF ${other}.` : `${name} doesn't belong to VRF ${vrf}.`
  }

  return (
    <OptionGroup
      legend="MPLS"
      help="For neighbors that exchange labeled or VPN routes, in networks of providers. The interfaces to them also need MPLS."
      values={values}
      keys={['mplsInterfaces', 'labeledPathsExternal', 'labeledPathsInternal']}
    >
      <EntriesField
        legend="Interfaces to such neighbors in another AS"
        entryName="interface"
        entries={values.mplsInterfaces}
        onChange={(mplsInterfaces) => update('mplsInterfaces', mplsInterfaces)}
        blank={() => ({ name: '', forwarding: true, multiDomain: false })}
      >
        {(entry, change, isNew) => (
          <Stack gap="xs">
            <EntryNameField
              label="Interface"
              names={values.mplsInterfaces.map(({ name }) => name)}
              value={entry.name}
              onChange={(name) => change({ name })}
              isNew={isNew}
              submitted={submitted}
              placeholder="eth1"
              check={checkInterface}
            />
            <CheckField
              label="Forward packets with labels"
              value={entry.forwarding}
              onChange={(forwarding) => change({ forwarding })}
              hint="To a directly connected neighbor, without another protocol for labels."
            />
            <CheckField
              label="Pass on VPN routes to the other AS"
              value={entry.multiDomain}
              onChange={(multiDomain) => change({ multiDomain })}
              hidden={!hasField(entry, 'multiDomain')}
              hint="Gives them labels of this router."
            />
          </Stack>
        )}
      </EntriesField>
      {!vrf && (
        <SimpleGrid cols={COLUMNS} spacing="xs">
          <TextField
            label="Labeled IPv4 paths over other ASes"
            inputMode="numeric"
            placeholder="as many as there are"
            {...field('labeledPathsExternal')}
            error={numberError(values.labeledPathsExternal, 1, 256)}
          />
          <TextField
            label="Labeled IPv4 paths in your own AS"
            inputMode="numeric"
            placeholder="as many as there are"
            {...field('labeledPathsInternal')}
            error={numberError(values.labeledPathsInternal, 1, 256)}
          />
        </SimpleGrid>
      )}
    </OptionGroup>
  )
}

function Flowspec(form: Form) {
  const { values } = form
  const interfaceNames = useInterfaceNames()
  const field = fieldOf(form)
  return (
    <OptionGroup
      legend="Flowspec"
      help="Rules that neighbors send only apply to packets from these interfaces."
      values={values}
      keys={['flowspecIpv4', 'flowspecIpv6']}
    >
      <SimpleGrid cols={COLUMNS} spacing="xs">
        {(['flowspecIpv4', 'flowspecIpv6'] as const).map((key) => (
          <ListField
            key={key}
            label={`Interfaces for ${key === 'flowspecIpv4' ? 'IPv4' : 'IPv6'} rules`}
            placeholder="all"
            suggestions={interfaceNames}
            {...field(key)}
          />
        ))}
      </SimpleGrid>
      {(values.flowspecIpv4.length > 0 || values.flowspecIpv6.length > 0) && (
        <Alert color="yellow" py="xs">
          {FLOWSPEC_NOT_APPLIED}
        </Alert>
      )}
    </OptionGroup>
  )
}

interface DistanceFieldsProps {
  label: string
  isIpv6: boolean
  values: BgpDistances
  /** VyOS rejects some of the three without the others. */
  needsAll: boolean
  submitted: boolean
  onChange: (changed: Partial<BgpDistances>) => void
}

function DistanceFields({ label, isIpv6, values, needsAll, submitted, onChange }: DistanceFieldsProps) {
  const distance = (key: 'external' | 'internal' | 'local', title: string, placeholder: string) => (
    <TextField
      label={`${title}, ${label}`}
      inputMode="numeric"
      placeholder={placeholder}
      value={values[key]}
      onChange={(value) => onChange({ [key]: value })}
      error={needsAll && !values[key].trim() ? 'Enter all three, or none.' : numberError(values[key], 1, 255)}
    />
  )
  return (
    <>
      <SimpleGrid cols={THREE_COLUMNS} spacing="xs">
        {distance('external', 'Other ASes', '20')}
        {distance('internal', 'Own AS', '200')}
        {distance('local', 'Own routes', '200')}
      </SimpleGrid>
      <EntriesField
        legend={`From certain neighbors, ${label}`}
        entryName={`${label} distance`}
        entries={values.prefixes}
        onChange={(prefixes) => onChange({ prefixes })}
        blank={() => ({ prefix: '', distance: '' })}
      >
        {(entry, change, isNew) => (
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <EntryNameField
              label="Address or network"
              names={values.prefixes.map(({ prefix }) => prefix)}
              value={entry.prefix}
              onChange={(prefix) => change({ prefix })}
              isNew={isNew}
              submitted={submitted}
              placeholder={isIpv6 ? '2001:db8::1/128' : '192.0.2.2/32'}
              check={(prefix) => prefixError(prefix, isIpv6)}
              hint="Where the neighbors are that the routes come from."
            />
            <TextField
              label="Distance"
              required
              inputMode="numeric"
              value={entry.distance}
              onChange={(value) => change({ distance: value })}
              error={(submitted && !entry.distance.trim() && 'Enter a distance.') || numberError(entry.distance, 1, 255)}
            />
          </SimpleGrid>
        )}
      </EntriesField>
    </>
  )
}

function Dampening(form: Form) {
  const { values } = form
  const field = fieldOf(form)
  const others = [values.dampeningReuse, values.dampeningSuppress, values.dampeningMaximum]
  const hasOthers = others.some((value) => value.trim())
  const otherError = (value: string, to: number) =>
    hasOthers && !value.trim() ? 'Enter all four, or only the half-life.' : numberError(value, 1, to)
  const [suppress, reuse] = [values.dampeningSuppress, values.dampeningReuse]
  const isTooLow = suppress.trim() !== '' && Number(suppress) < Number(reuse)
  return (
    <OptionGroup
      legend="Dampening of unstable routes"
      help="Ignores IPv4 routes that come and go too often. Each time costs a route 1000 points."
      values={values}
      keys={['dampeningHalfLife', 'dampeningReuse', 'dampeningSuppress', 'dampeningMaximum']}
    >
      <SimpleGrid cols={COLUMNS} spacing="xs">
        <TextField
          label="Half-life (minutes)"
          inputMode="numeric"
          placeholder="off"
          {...field('dampeningHalfLife')}
          error={
            hasOthers && !values.dampeningHalfLife.trim()
              ? 'Enter the half-life too.'
              : numberError(values.dampeningHalfLife, 1, 45)
          }
          hint="The time in which a route loses half of its points. Switches dampening on, usually with 15."
        />
        <TextField
          label="Ignore above (points)"
          inputMode="numeric"
          placeholder="2000"
          {...field('dampeningSuppress')}
          error={otherError(suppress, 20000) ?? (isTooLow && "Can't be lower than \"Use again below\".")}
        />
        <TextField
          label="Use again below (points)"
          inputMode="numeric"
          placeholder="750"
          {...field('dampeningReuse')}
          error={otherError(reuse, 20000)}
        />
        <TextField
          label="Ignore at most (minutes)"
          inputMode="numeric"
          placeholder="four half-lives"
          {...field('dampeningMaximum')}
          error={otherError(values.dampeningMaximum, 255)}
        />
      </SimpleGrid>
    </OptionGroup>
  )
}

function ListenRanges({ peerGroups, ...form }: Form & { peerGroups: Queued<BgpPeer>[] }) {
  const { values, update, submitted } = form
  const field = fieldOf(form)
  const groups = keptEntries(peerGroups)
  const unprotected = [...new Set(values.listenRanges.map(({ peerGroup }) => peerGroup))].filter((name) =>
    groups.some((group) => group.name === name && !group.hasPassword),
  )

  function groupError(name: string) {
    if (!name) return submitted && 'Choose a peer group.'
    const group = groups.find((other) => other.name === name)
    if (!group) return `There is no peer group ${name}.`
    return !group.remoteAs && 'Set a remote AS in the group first.'
  }

  return (
    <OptionGroup
      legend="Neighbors without an entry"
      help="Every router in these networks can connect and gets the settings of the group."
      values={values}
      keys={['listenLimit', 'listenRanges']}
    >
      <EntriesField
        legend="Listen ranges"
        entryName="listen range"
        entries={values.listenRanges}
        onChange={(listenRanges) => update('listenRanges', listenRanges)}
        blank={() => ({ prefix: '', peerGroup: '' })}
      >
        {(range, change, isNew) => (
          <SimpleGrid cols={COLUMNS} spacing="xs">
            <EntryNameField
              label="Network"
              names={values.listenRanges.map(({ prefix }) => prefix)}
              value={range.prefix}
              onChange={(prefix) => change({ prefix })}
              isNew={isNew}
              submitted={submitted}
              placeholder="192.0.2.0/24"
              check={(prefix) => prefixError(prefix, prefix.includes(':'))}
            />
            <SelectField
              label="Peer group"
              options={groups.map(({ name }) => name)}
              empty="Choose a group"
              value={range.peerGroup}
              onChange={(peerGroup) => change({ peerGroup })}
              error={groupError(range.peerGroup)}
            />
          </SimpleGrid>
        )}
      </EntriesField>
      {unprotected.length > 0 && (
        <Alert color="yellow" py="xs">
          Without a password in the group {unprotected.join(', ')}, every router in these networks can connect.
        </Alert>
      )}
      <TextField
        label="At most (neighbors)"
        inputMode="numeric"
        placeholder="100"
        {...field('listenLimit')}
        error={numberError(values.listenLimit, 1, 5000)}
      />
    </OptionGroup>
  )
}

const REPORTS = [
  ['Before', 'routes before the filters'],
  ['After', 'routes after the filters'],
  ['Table', 'chosen routes'],
] as const

function Monitoring({ committed: onRouter, ...form }: Form & { committed: BgpSettings }) {
  const { values, update, submitted, hasField } = form
  const field = fieldOf(form)
  const { committed } = useQueuedConfig('system frr').node(
    (frr) => ({ hasBmp: child(frr, 'bmp') !== undefined }),
    ['system', 'frr'],
  )
  return (
    <OptionGroup
      legend="Monitoring stations (BMP)"
      help="Reports sessions and routes to a program such as OpenBMP, without encryption."
      values={values}
      keys={['bmpBuffer', 'bmpTargets']}
    >
      {!committed.hasBmp && (
        <Text size="xs" c="dimmed">
          First load BMP in the{' '}
          <Anchor component={Link} to="/system/ip" inherit>
            IP Options
          </Anchor>
          , commit and restart the router. VyOS rejects a station before that.
        </Text>
      )}
      {committed.hasBmp && onRouter.bmpTargets.length === 0 && (
        <Text size="xs" c="dimmed">
          BMP is switched on. If the router has not restarted since, restart it before you add a station: VyOS rejects one
          until the routing service has started with BMP.
        </Text>
      )}
      <EntriesField
        legend="Stations"
        entryName="station"
        entries={values.bmpTargets}
        onChange={(bmpTargets) => update('bmpTargets', bmpTargets)}
        blank={blankBmpTarget}
      >
        {(target, change, isNew) => (
          <BmpTargetFields
            target={target}
            change={change}
            isNew={isNew}
            names={values.bmpTargets.map(({ name }) => name)}
            submitted={submitted}
            hasField={hasField}
          />
        )}
      </EntriesField>
      <TextField
        label="Memory for copied messages (bytes)"
        inputMode="numeric"
        placeholder="no limit"
        {...field('bmpBuffer')}
        error={numberError(values.bmpBuffer, 0, 4294967294)}
      />
    </OptionGroup>
  )
}

interface BmpTargetFieldsProps {
  target: BmpTarget
  change: (changed: Partial<BmpTarget>) => void
  isNew: boolean
  names: string[]
  submitted: boolean
  hasField: HasField
}

function BmpTargetFields({ target, change, isNew, names, submitted, hasField }: BmpTargetFieldsProps) {
  const field = fieldOf<BmpTarget>({ values: target, update: (key, value) => change({ [key]: value }), hasField })
  return (
    <Stack gap="xs">
      <SimpleGrid cols={COLUMNS} spacing="xs">
        <EntryNameField
          names={names}
          {...field('name')}
          isNew={isNew}
          submitted={submitted}
          placeholder="collector"
          check={(name) => /\s/.test(name) && 'Leave out the spaces.'}
        />
        <TextField
          label="Address"
          required
          placeholder="192.0.2.20"
          {...field('address')}
          error={(submitted && !target.address.trim() && 'Enter an address.') || ipAddressError(target.address)}
        />
        <TextField
          label="Port"
          inputMode="numeric"
          placeholder="5000"
          {...field('port')}
          error={numberError(target.port, 1, 65535)}
        />
        <InterfaceField
          label="Source interface"
          placeholder="automatic"
          {...field('sourceInterface')}
        />
        <TextField
          label="First retry after (ms)"
          inputMode="numeric"
          placeholder="1000"
          {...field('minRetry')}
          error={numberError(target.minRetry, 100, 86400000)}
        />
        <TextField
          label="Longest wait between tries (ms)"
          inputMode="numeric"
          placeholder="2000"
          {...field('maxRetry')}
          error={numberError(target.maxRetry, 100, 86400000)}
        />
      </SimpleGrid>
      <SimpleGrid cols={COLUMNS} spacing="xs">
        {(['ipv4', 'ipv6'] as const).map((family) => (
          <Stack key={family} gap="xs">
            {REPORTS.map(([kind, label]) => (
              <CheckField
                key={kind}
                label={`${family === 'ipv4' ? 'IPv4' : 'IPv6'} ${label}`}
                {...field(`${family}${kind}`)}
              />
            ))}
          </Stack>
        ))}
      </SimpleGrid>
      <CheckField label="Copy all received messages" {...field('mirror')} />
    </Stack>
  )
}
