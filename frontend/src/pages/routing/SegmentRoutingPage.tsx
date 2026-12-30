import { Alert, Anchor, Button, SimpleGrid, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import CheckField from '../../components/CheckField'
import CommitProblems from '../../components/CommitProblems'
import EntriesField from '../../components/EntriesField'
import EntryDrawer from '../../components/EntryDrawer'
import EntryList from '../../components/EntryList'
import EntryNameField from '../../components/EntryNameField'
import FlagSelectField from '../../components/FlagSelectField'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import NeighborBadge from '../../components/routing/NeighborBadge'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import SettingsForm from '../../components/SettingsForm'
import SuggestField from '../../components/SuggestField'
import TextField from '../../components/TextField'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useIsSince } from '../../hooks/useIsSince'
import { useLiveState } from '../../hooks/useLiveState'
import { useOwnAddresses } from '../../hooks/useOwnAddresses'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import { useSystemInfo } from '../../hooks/useSystemInfo'
import { useUsesWarning } from '../../hooks/useUsesWarning'
import { ipAddressError, numberError, prefixError } from '../../lib/fieldChecks'
import { fieldOf, keptEntries, type FormState } from '../../lib/formFields'
import type { Queued, QueuedNode } from '../../lib/queuedRows'
import {
  blankLocator,
  blankSegment,
  describeSegments,
  LOCATOR_DEFAULTS,
  LOCATOR_FORMATS,
  locatorPath,
  locatorSizeError,
  locatorToOps,
  locatorUses,
  nextIndex,
  openLocators,
  parseLocators,
  parseSegmentLists,
  parseSegmentRouting,
  parseSrv6Interfaces,
  segmentListPath,
  segmentListToOps,
  segmentRoutingPath,
  segmentRoutingProblems,
  segmentRoutingToOps,
  srv6InterfaceToOps,
  usualSizes,
  type Segment,
  type SegmentList,
  type SegmentRoutingSettings,
  type Srv6Interface,
  type Srv6Locator,
} from '../../lib/segmentRoutingForm'
import { compareNames } from '../../lib/sortable'
import { getSrv6Locators } from '../../lib/vyosApi'
import { isSince } from '../../lib/vyosVersion'

const COLUMNS = { base: 1, xs: 2 }
const HMAC = { drop: 'Required', ignore: 'Not checked' }

const nameError = (name: string) =>
  /^[-_a-zA-Z0-9]+$/.test(name) ? undefined : 'Use only letters, digits, - and _.'

const isisLink = (
  <Anchor component={Link} to="/protocols/more/isis" inherit>
    IS-IS
  </Anchor>
)

export default function SegmentRoutingPage() {
  // Not only segment routing: VyOS answers for an empty node as if there was none.
  const { rows, node, loaded, isError } = useQueuedConfig('protocols')
  const uses = useUsesWarning()
  const settings = node(parseSegmentRouting, segmentRoutingPath())
  const interfaces = rows(parseSrv6Interfaces, ({ name }) => segmentRoutingPath('interface', name))
  const { committed } = node((protocols) => ({ interfaces: parseSrv6Interfaces(protocols) }), segmentRoutingPath())
  const locators = rows(parseLocators, ({ name }) => locatorPath(name))
  const lists = rows(parseSegmentLists, ({ name }) => segmentListPath(name))
  const { problems } = node((protocols) => ({ problems: segmentRoutingProblems(protocols) }), segmentRoutingPath())
  const kept = keptEntries(locators)
  const { has } = useRouterOptions()
  const hasSettings = [['srv6', 'encapsulation'], ['traffic-engineering']].some((path) => has(segmentRoutingPath(...path)))

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load the configuration of segment routing.">
      <Text size="sm" mb="md">
        The first router writes the way of a packet into it, as a list of segments. Only for networks of providers and
        data centers, a home network doesn&apos;t need it. This page has the variant with IPv6 addresses (SRv6). For the
        one with{' '}
        <Anchor component={Link} to="/protocols/more/mpls" inherit>
          MPLS
        </Anchor>{' '}
        labels, add the prefixes under{' '}
        <Anchor component={Link} to="/protocols/ospf" inherit>
          OSPF
        </Anchor>{' '}
        or {isisLink}.
      </Text>
      <CommitProblems problems={problems} />
      <LocatorTrap locators={locators} />
      <EntryList
        title="SRv6 interfaces"
        help="VyOS only accepts locators with at least one interface here, and each has a setting for signatures. Segments also work on interfaces that aren't in the list."
        area="SRv6"
        noun="interface"
        rows={interfaces}
        path={(name) => segmentRoutingPath('interface', name)}
        // VyOS doesn't reset it, also if another value is queued.
        warning={({ name }) =>
          committed.interfaces.some((iface) => iface.name === name && iface.hmac === 'drop')
            ? `The router keeps dropping packets with segments on ${name}, because the required signature stays after the deletion. First set the signature to “${HMAC.ignore}” and commit, then delete the interface.`
            : undefined
        }
        columns={[
          {
            label: 'Interface',
            render: ({ name }) => name,
            compare: (a, b) => compareNames(a.name, b.name),
            mono: true,
          },
          { label: 'Signature', render: ({ hmac }) => HMAC[hmac as keyof typeof HMAC] ?? 'Checked if there is one' },
        ]}
        form={(iface, onClose) => <InterfaceForm iface={iface} interfaces={interfaces} onClose={onClose} />}
      />
      <Locators
        locators={locators}
        warning={({ name }) => uses.warning((config) => locatorUses(config, name))}
        loading={uses.loading}
        // VyOS still wants an interface for an empty "srv6".
        emptyParent={kept.length === 1 && !settings.sourceAddress ? segmentRoutingPath('srv6') : undefined}
      />
      {has(segmentListPath('')) && (
        <EntryList
          title="Segment lists"
          help="Ways through the network for segment routing with MPLS. VyOS has no options for the policies that choose a list for some traffic, so a list alone changes nothing."
          noun="segment list"
          rows={lists}
          path={segmentListPath}
          columns={[
            { label: 'Name', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name) },
            { label: 'Way', render: describeSegments, mono: true },
          ]}
          form={(list, onClose) => <SegmentListForm list={list} lists={lists} onClose={onClose} />}
        />
      )}
      {hasSettings && (
        <Section title="Settings">
          <Settings settings={settings} hasLocators={kept.length > 0} />
        </Section>
      )}
    </LoadState>
  )
}

/** VyOS 2025.11 can't load the configuration of FRR a second time if there is a
 * locator in it: FRR shows a "formats" node of its own that can't be deleted. */
function LocatorTrap({ locators }: { locators: Queued<Srv6Locator>[] }) {
  const { data } = useSystemInfo()
  if (locators.length === 0 || !data || isSince(data.version, 2026, 2)) return null
  return (
    <Alert color="yellow" py="xs" mb="md" title="A locator can block later commits">
      With a locator, older versions of VyOS reject every later commit that changes interfaces, the firewall, routes,
      policies or routing protocols, also another locator. Commit everything else before the locators or together with them. To
      change something later, delete all locators in the same commit, and add them again in the next one.
    </Alert>
  )
}

interface InterfaceFormProps {
  iface?: Srv6Interface
  interfaces: Queued<Srv6Interface>[]
  onClose: () => void
}

function InterfaceForm({ iface, interfaces, onClose }: InterfaceFormProps) {
  const interfaceNames = useInterfaceNames()
  return (
    <EntryDrawer
      noun="interface"
      area="SRv6"
      entry={iface}
      blank={{ name: '', hmac: '' }}
      rows={interfaces}
      toOps={srv6InterfaceToOps}
      nameLabel="Interface"
      namePlaceholder="eth1"
      nameHint="One to other routers of the SRv6 network."
      nameSuggestions={interfaceNames}
      onClose={onClose}
    >
      {(form) => (
        <SelectField
          label="Signature (HMAC)"
          options={['drop', 'ignore']}
          labels={HMAC}
          empty="Checked if there is one"
          {...fieldOf(form)('hmac')}
          hint="It would prove that the segments come from a trusted router. But VyOS has no option for the keys, so the router can't check any signature."
          description={
            form.values.hmac === 'drop' && 'Without keys, this drops all packets with segments that arrive here.'
          }
          inputWrapperOrder={['label', 'input', 'description', 'error']}
        />
      )}
    </EntryDrawer>
  )
}

interface LocatorsProps {
  locators: Queued<Srv6Locator>[]
  warning: (locator: Srv6Locator) => string | undefined
  loading: boolean
  emptyParent?: string[]
}

function Locators({ locators, warning, loading, emptyParent }: LocatorsProps) {
  const isRunning = locators.some(({ queued }) => queued !== 'new')
  const firewall = useQueuedConfig('firewall')
  const { open } = firewall.node((tree) => ({ open: openLocators(keptEntries(locators), tree) }), ['firewall'])
  const query = useLiveState({
    queryKey: ['srv6-locators'],
    queryFn: getSrv6Locators,
    enabled: isRunning,
    select: (res) => res.locators,
  })

  function stateOf({ name, queued }: Queued<Srv6Locator>) {
    if (!query.data || (queued && queued !== 'deleted')) return ''
    const isUp = query.data.find((locator) => locator.name === name)?.up
    return isUp ? <NeighborBadge label="Up" color="green" /> : <NeighborBadge label="Down" color="red" />
  }

  return (
    <>
      {query.isError && <LoadError>Failed to load the state of the locators.</LoadError>}
      <EntryList
        title="Locators"
        help="Each router has an IPv6 network of its own for its segments. OSPF, IS-IS or a static route has to lead there."
        area="SRv6"
        noun="locator"
        rows={locators}
        path={locatorPath}
        // Without a deleted locator, a new one is all there is.
        emptyParent={({ queued }) =>
          queued !== 'new' || locators.some((other) => other.queued === 'deleted') ? emptyParent : undefined
        }
        warning={warning}
        loading={loading}
        columns={[
          { label: 'Name', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name) },
          ...(isRunning ? [{ label: 'State', render: stateOf }] : []),
          { label: 'Prefix', render: ({ prefix }) => prefix, mono: true },
          { label: 'Options', render: describeLocator },
        ]}
        form={(locator, onClose) => <LocatorForm locator={locator} locators={locators} onClose={onClose} />}
      />
      <Text size="xs" c="dimmed" mt={-16} mb="md">
        <Anchor component={Link} to="/protocols/bgp/networks" inherit>
          BGP
        </Anchor>{' '}
        and {isisLink} use a locator by its name, also in VRFs.
      </Text>
      {(firewall.loaded || firewall.isError) && open.length > 0 && (
        <Alert color="yellow" py="xs" mb="md" title="Keep out segments from others">
          Whoever can send packets to {open.join(' or ')} can get into the VRFs behind the locator, on every interface.
          Drop these packets on the interfaces to customers and the internet, in the raw IPv6 ruleset{' '}
          <Anchor component={Link} to="/firewall/rulesets/ipv6/raw/prerouting" inherit>
            Prerouting
          </Anchor>
          , with the prefix as destination. The rulesets Input and Forward don&apos;t see them.
        </Alert>
      )}
    </>
  )
}

const describeLocator = ({ blockBits, nodeBits, functionBits, usid, format }: Srv6Locator) =>
  [
    (blockBits || nodeBits) &&
      `block ${blockBits || LOCATOR_DEFAULTS.blockBits}, node ${nodeBits || LOCATOR_DEFAULTS.nodeBits}`,
    functionBits && `function ${functionBits}`,
    usid && 'short segments',
    format,
  ]
    .filter(Boolean)
    .join(', ')

interface LocatorFormProps {
  locator?: Srv6Locator
  locators: Queued<Srv6Locator>[]
  onClose: () => void
}

function LocatorForm({ locator, locators, onClose }: LocatorFormProps) {
  return (
    <EntryDrawer
      noun="locator"
      area="SRv6"
      entry={locator}
      blank={blankLocator()}
      rows={locators}
      toOps={locatorToOps}
      namePlaceholder="MAIN"
      checkName={nameError}
      onClose={onClose}
    >
      {(form) => <LocatorFields {...form} />}
    </EntryDrawer>
  )
}

function LocatorFields(form: FormState<Srv6Locator>) {
  const { values, update, submitted } = form
  const field = fieldOf(form)
  const sizeError = locatorSizeError(values)
  const usual = usualSizes(values.prefix)
  // When this changed exactly is not known.
  const acceptsLong = useIsSince(2026, 12)
  const canFix = sizeError && usual && locatorSizeError({ ...values, ...usual }) === undefined

  return (
    <>
      <TextField
        label="Prefix"
        required
        placeholder="2001:db8:a::/48"
        {...field('prefix')}
        error={(submitted && !values.prefix.trim() && 'Enter a prefix.') || prefixError(values.prefix, true)}
        hint="All routers share the first part, the block. The rest is the number of this router, the node. Common are /48 and /64."
      />
      <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
        <TextField
          label="Block (bits)"
          inputMode="numeric"
          placeholder={LOCATOR_DEFAULTS.blockBits}
          {...field('blockBits')}
          error={numberError(values.blockBits, 16, 64) ?? !!sizeError}
        />
        <TextField
          label="Node (bits)"
          inputMode="numeric"
          placeholder={LOCATOR_DEFAULTS.nodeBits}
          {...field('nodeBits')}
          error={numberError(values.nodeBits, 16, 64) ?? !!sizeError}
        />
        <TextField
          label="Function (bits)"
          inputMode="numeric"
          placeholder={LOCATOR_DEFAULTS.functionBits}
          {...field('functionBits')}
          error={numberError(values.functionBits, 0, 64)}
          hint={`Follows the prefix and says what the router does with the packet.${acceptsLong ? '' : ' Older versions of VyOS reject the commit with more than 20.'}`}
        />
      </SimpleGrid>
      {sizeError && (
        <Alert color="red" py="xs" role="alert">
          <Stack gap="xs" align="flex-start">
            {sizeError}
            {canFix && (
              <Button
                size="compact-xs"
                variant="default"
                onClick={() => {
                  update('blockBits', usual.blockBits)
                  update('nodeBits', usual.nodeBits)
                }}
              >
                Use {usual.blockBits || LOCATOR_DEFAULTS.blockBits} and {usual.nodeBits || LOCATOR_DEFAULTS.nodeBits}
              </Button>
            )}
          </Stack>
        </Alert>
      )}
      <SelectField
        label="Format"
        options={Object.keys(LOCATOR_FORMATS)}
        labels={{
          'usid-f3216': 'usid-f3216, short segments with /48',
          'uncompressed-f4024': 'uncompressed-f4024, full segments with /64',
        }}
        empty="By the sizes above"
        {...field('format')}
        hint="A fixed layout that other vendors use too."
      />
      <CheckField
        label="Short segments (uSID)"
        {...field('usid')}
        hint="Several segments fit into one address, so packets stay smaller. All routers have to support it."
      />
    </>
  )
}

interface SegmentListFormProps {
  list?: SegmentList
  lists: Queued<SegmentList>[]
  onClose: () => void
}

function SegmentListForm({ list, lists, onClose }: SegmentListFormProps) {
  return (
    <EntryDrawer
      noun="segment list"
      entry={list}
      blank={{ name: '', segments: [] }}
      rows={lists}
      toOps={segmentListToOps}
      namePlaceholder="VIA-BERLIN"
      checkName={nameError}
      onClose={onClose}
    >
      {({ values, update, submitted }) => (
        <EntriesField
          legend="Segments"
          entryName="segment"
          entries={values.segments}
          onChange={(segments) => update('segments', segments)}
          blank={() => blankSegment(nextIndex(values.segments))}
          error={submitted && values.segments.length === 0 && 'Add at least one segment.'}
        >
          {(segment, change, isNew) => (
            <SegmentFields
              segment={segment}
              change={change}
              isNew={isNew}
              names={values.segments.map(({ index }) => index)}
              submitted={submitted}
            />
          )}
        </EntriesField>
      )}
    </EntryDrawer>
  )
}

interface SegmentFieldsProps {
  segment: Segment
  change: (values: Partial<Segment>) => void
  isNew: boolean
  names: string[]
  submitted: boolean
}

function SegmentFields({ segment, change, isNew, names, submitted }: SegmentFieldsProps) {
  const { label, kind, source, destination, prefix, algorithm } = segment
  const family = source.includes(':') ? 'IPv6' : 'IPv4'
  const missing = (value: string, error: string) => submitted && !value.trim() && error

  return (
    <Stack gap="xs">
      <SimpleGrid cols={COLUMNS} spacing="xs">
        <EntryNameField
          label="Number"
          names={names}
          value={segment.index}
          onChange={(index) => change({ index })}
          isNew={isNew}
          submitted={submitted}
          placeholder="10"
          check={(index) => numberError(index, 0, 4294967295)}
          hint="The packet passes the segments in this order."
        />
        <SelectField
          label="Leads to"
          options={['prefix', 'adjacency']}
          labels={{ prefix: 'A router', adjacency: 'A link' }}
          empty="As the label says"
          value={kind}
          onChange={(kind) => change({ kind })}
          hint="The router finds the label for a router or link itself, if it takes over the topology from OSPF or IS-IS, see the settings."
        />
      </SimpleGrid>
      {kind === 'prefix' && (
        <SimpleGrid cols={COLUMNS} spacing="xs">
          <TextField
            label="Its prefix"
            required
            placeholder="10.255.0.2/32"
            value={prefix}
            onChange={(prefix) => change({ prefix })}
            error={missing(prefix, 'Enter a prefix.') || prefixError(prefix, prefix.includes(':'))}
          />
          <SelectField
            label="On the way there"
            options={['strict-spf']}
            labels={{ 'strict-spf': 'Always the shortest path' }}
            empty="Policies of routers count"
            value={algorithm === 'spf' ? '' : algorithm}
            onChange={(value) => change({ algorithm: value || 'spf' })}
          />
        </SimpleGrid>
      )}
      {kind === 'adjacency' && (
        <SimpleGrid cols={COLUMNS} spacing="xs">
          <TextField
            label="From address"
            required
            placeholder="192.0.2.1"
            value={source}
            onChange={(source) => change({ source })}
            error={missing(source, 'Enter an address.') || ipAddressError(source)}
          />
          <TextField
            label="To address"
            required
            placeholder="192.0.2.2"
            value={destination}
            onChange={(destination) => change({ destination })}
            error={missing(destination, 'Enter an address.') || ipAddressError(destination, source.trim() ? family : undefined)}
          />
        </SimpleGrid>
      )}
      <TextField
        label="Label"
        required={!kind}
        inputMode="numeric"
        placeholder={kind ? 'found by itself' : '16002'}
        value={label}
        onChange={(label) => change({ label })}
        error={(!kind && missing(label, 'Enter a label.')) || numberError(label, 16, 1048575)}
        w={{ base: '100%', xs: '50%' }}
      />
    </Stack>
  )
}

interface SettingsProps {
  settings: QueuedNode<SegmentRoutingSettings>
  hasLocators: boolean
}

function Settings({ settings, hasLocators }: SettingsProps) {
  const ownAddresses = useOwnAddresses().filter((address) => address.includes(':'))
  return (
    <SettingsForm<SegmentRoutingSettings>
      target="Segment routing"
      saved={settings}
      committed={settings.committed}
      toOps={(before, after) => segmentRoutingToOps(before, after, hasLocators)}
    >
      {({ values, update, hasField }) => {
        const field = fieldOf({ values, update, hasField })
        return (
          <SimpleGrid cols={COLUMNS} spacing="xs">
            <SuggestField
              label="Source address of SRv6 packets"
              placeholder="automatic"
              suggestions={ownAddresses}
              {...field('sourceAddress')}
              error={ipAddressError(values.sourceAddress, 'IPv6')}
              hint="For packets that this router sends into the SRv6 network. Best is the address of a dummy or loopback interface."
            />
            <FlagSelectField
              label="Topology for segment lists"
              choices={{ OSPF: ['importOspf'], 'IS-IS': ['importIsis'] }}
              values={values}
              hidden={!hasField(values, 'importOspf')}
              onChange={({ importOspf, importIsis }) => {
                update('importOspf', importOspf)
                update('importIsis', importIsis)
              }}
              empty="None"
              hint="Finds the labels for segments that name a router or a link. The protocol has to announce data for traffic engineering."
            />
          </SimpleGrid>
        )
      }}
    </SettingsForm>
  )
}
