import { Alert, Badge, Button, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { useIsSince } from '../../hooks/useIsSince'
import { useOps } from '../../hooks/useOps'
import { ipAddressError, newNameError, numberError, prefixError } from '../../lib/fieldChecks'
import {
  blankOspfArea,
  blankOspfRange,
  blankOspfVirtualLink,
  hasNeighborsByAreaMethod,
  hasNeighborsInArea,
  isSameOspfArea,
  ospfAreaIdError,
  ospfAreaPath,
  ospfAreaToOps,
  type OspfArea,
  type OspfAreaValues,
  type OspfInterface,
  type OspfRange,
  type OspfVirtualLink,
} from '../../lib/ospfForm'
import { fieldOf } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import { neighborLossWarning, settingsLossWarning } from '../../lib/routingNeighborState'
import { compareNames } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'
import OptionGroup from '../bgp/OptionGroup'
import CheckField from '../CheckField'
import DataTable, { type Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import Fieldset from '../Fieldset'
import FormDrawer from '../FormDrawer'
import ListField from '../ListField'
import PolicyNameField from '../PolicyNameField'
import RowAction from '../RowAction'
import Section from '../Section'
import SelectField from '../SelectField'
import TextField from '../TextField'
import OspfAuthenticationFields from './OspfAuthenticationFields'
import type { OspfScope } from './OspfProcess'

const MAX_COST = 16777215

interface OspfAreaSectionProps extends OspfScope {
  /** Whether only interfaces marked as never passive have neighbors. */
  passiveByDefault: boolean
  /** As they are on the router now. */
  committedAreas: OspfArea[]
  areas: Queued<OspfArea>[]
  interfaces: Queued<OspfInterface>[]
}

function describeType({ type, noSummary }: OspfArea) {
  if (!type) return 'normal'
  return type + (noSummary ? ', no summary' : '')
}

const describeRange = ({ prefix, notAdvertise, cost, substitute }: OspfRange) =>
  [prefix, notAdvertise && '(not announced)', cost && `cost ${cost}`, substitute && `as ${substitute}`]
    .filter(Boolean)
    .join(' ')

export default function OspfAreaSection(props: OspfAreaSectionProps) {
  const { base, version, name, place, areas, interfaces } = props
  const [form, setForm] = useState<{ area?: Queued<OspfArea> }>()

  const columns: Column<OspfArea>[] = [
    { label: 'Area', render: (area) => area.id, compare: (a, b) => compareNames(a.id, b.id), mono: true },
    { label: 'Type', render: describeType },
    ...(version === 'ospf'
      ? [
          { label: 'Networks', render: (area: OspfArea) => area.networks.join(', '), mono: true },
          { label: 'Authentication', render: (area: OspfArea) => area.authentication || 'none' },
        ]
      : []),
    { label: 'Ranges', render: (area) => area.ranges.map(describeRange).join(', '), mono: true },
    ...(areas.some((area) => area.virtualLinks.length > 0)
      ? [
          {
            label: 'Virtual links',
            render: (area: OspfArea) => area.virtualLinks.map(({ router }) => router).join(', '),
            mono: true,
          },
        ]
      : []),
  ]

  const addButton = <Button onClick={() => setForm({})}>Add area</Button>

  return (
    <Section
      title="Areas"
      help={
        version === 'ospf'
          ? 'OSPF runs on all interfaces with an address in one of the networks. Instead of networks, you can also set the area of each interface below.'
          : 'Which interfaces belong to an area is set for each interface below.'
      }
      action={addButton}
    >
      <DataTable
        rows={areas}
        rowKey={(area) => area.id}
        columns={columns}
        badges={(area) => (area.importList || area.exportList) && <Badge color="gray">Filtered</Badge>}
        actions={(area) => {
          const target = `${name} area ${area.id}${place}`
          const isUsed = area.networks.length > 0 || interfaces.some((iface) => isSameOspfArea(iface.area, area.id))
          return (
            <>
              {area.queued !== 'deleted' && (
                <RowAction kind="edit" target={target} onClick={() => setForm({ area })} />
              )}
              <DeleteAction
                row={area}
                path={ospfAreaPath(base, version, area.id)}
                target={target}
                warning={isUsed ? neighborLossWarning(`${name} routers in area ${area.id}`) : undefined}
              />
            </>
          )
        }}
        empty="No areas yet."
        emptyAction={addButton}
      />
      {form && <AreaForm {...props} area={form.area} onClose={() => setForm(undefined)} />}
    </Section>
  )
}

interface AreaFormProps extends OspfAreaSectionProps {
  /** undefined = adding a new one. */
  area?: Queued<OspfArea>
  onClose: () => void
}

function AreaForm({
  base,
  version,
  name,
  place,
  passiveByDefault,
  committedAreas,
  areas,
  interfaces,
  area,
  onClose,
}: AreaFormProps) {
  const [idInput, setId] = useState(area?.id ?? (areas.length === 0 ? '0' : ''))
  const [values, setValues] = useState<OspfAreaValues>(area ?? blankOspfArea())

  const ipv6 = version === 'ospfv3'
  const id = idInput.trim()
  const { ops, hasField } = useOps(
    () => ospfAreaToOps(base, version, id, area, values),
    (clean) => setValues((v) => clean(v, area)),
  )
  const committed = area && committedAreas.find((other) => other.id === area.id)
  const withArea = interfaces.filter((iface) => iface.area && iface.queued !== 'deleted')

  const field = fieldOf<OspfAreaValues>({
    values,
    update: (key, value) => setValues((v) => ({ ...v, [key]: value })),
    hasField,
  })

  function idError(submitted: boolean) {
    if (area || (!submitted && !id)) return
    if (!id) return 'Enter a number.'
    return (
      ospfAreaIdError(id) ??
      newNameError(
        id,
        areas.map((other) => ({ name: other.id, queued: other.queued })),
      )
    )
  }

  function networkError(network: string) {
    const other = areas.find((row) => row.id !== id && row.queued !== 'deleted' && row.networks.includes(network))
    return other ? `Already in area ${other.id}.` : prefixError(network, false)
  }

  function rangeError(prefix: string, index: number, submitted: boolean) {
    if (!prefix.trim()) return submitted && 'Enter a prefix.'
    if (values.ranges.findIndex((range) => range.prefix.trim() === prefix.trim()) !== index) {
      return `${prefix.trim()} is already in the list.`
    }
    return prefixError(prefix, ipv6)
  }

  const isBackbone = (id: string) => isSameOspfArea(id, '0')

  /** VyOS accepts these options in area 0. The routing service of OSPFv2 ignores
   * them, and that of OSPFv3 rejects a stub area there. */
  function backboneError(key: 'type' | 'shortcut') {
    const value = values[key]
    const isRejected = ipv6 ? value === 'stub' : !!value && value !== 'normal'
    if (isBackbone(id) && isRejected && value !== area?.[key]) return 'Not possible in area 0.'
  }

  function linksError() {
    if (values.virtualLinks.length === 0) return
    if (isBackbone(id)) return 'Not possible in area 0. Add the link to the area between the two routers.'
    if (['stub', 'nssa'].includes(values.type)) return `Not possible in an area of the type ${values.type}.`
  }

  const backbone = areas.find((other) => isBackbone(other.id) && other.queued !== 'deleted')

  return (
    <FormDrawer
      title={area ? `Edit ${name} area ${id}${place}` : `Add ${name} area${place}`}
      dirty={area ? ops.length > 0 : ops.length > 1 || ops[0].path.length > ospfAreaPath(base, version, id).length}
      onSubmit={() => queueChanges(ops, { kind: area ? 'changed' : 'new', text: `${name} area ${id}${place}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Area"
            required={!area}
            data-autofocus={area ? undefined : true}
            locked={!!area}
            placeholder="0"
            value={idInput}
            onChange={setId}
            error={idError(submitted)}
            hint={area ? undefined : 'A number, also in the form 0.0.0.1. Area 0 connects all others.'}
          />
          {!ipv6 && (
            <>
              <ListField
                label="Networks"
                data-autofocus={area ? true : undefined}
                placeholder="192.0.2.0/24"
                {...field('networks')}
                check={networkError}
                error={
                  values.networks.length > 0 &&
                  withArea.length > 0 &&
                  `Not possible together with an area for interfaces, which ${withArea.map((iface) => iface.name).join(', ')} ${withArea.length === 1 ? 'has' : 'have'}.`
                }
                hint="OSPF runs on the interfaces with an address in one of them."
              />
              <SelectField
                label="Authentication"
                options={['plaintext-password', 'md5']}
                empty="None"
                {...field('authentication')}
                hint="For all interfaces of the area. The password or the keys are set for each interface."
              />
              {committed &&
                committed.authentication !== values.authentication &&
                hasNeighborsByAreaMethod(committed, committedAreas, interfaces, passiveByDefault) && (
                  <Alert color="red" py="xs">
                    {settingsLossWarning(`the links of area ${id} that use its method`)}
                  </Alert>
                )}
            </>
          )}

          <Fieldset legend="Type">
            <Stack gap="xs">
              <SelectField
                label="Area type"
                data-autofocus={area && ipv6 ? true : undefined}
                options={['stub', 'nssa']}
                empty="Normal"
                {...field('type')}
                error={backboneError('type')}
                hint="A stub area gets a default route instead of external routes; an NSSA can also have external routes of its own. Set the same on all routers of the area."
              />
              {committed &&
                (committed.type || 'normal') !== (values.type || 'normal') &&
                hasNeighborsInArea(committed, committedAreas, interfaces, passiveByDefault) && (
                  <Alert color="red" py="xs">
                    {settingsLossWarning(`the links of area ${id}`)}
                  </Alert>
                )}
              {['stub', 'nssa'].includes(values.type) && (
                <>
                  <CheckField
                    label="No summary"
                    {...field('noSummary')}
                    hint="Also replaces the routes to other areas with the default route."
                  />
                  {!ipv6 && (
                    <TextField
                      label="Cost of the default route"
                      inputMode="numeric"
                      placeholder="1"
                      {...field('defaultCost')}
                      error={numberError(values.defaultCost, 0, MAX_COST)}
                    />
                  )}
                </>
              )}
              {values.type === 'nssa' && !ipv6 && (
                <SelectField
                  label="Translate external routes"
                  options={['always', 'candidate', 'never']}
                  empty="Default (candidate)"
                  {...field('translate')}
                  hint="Whether this router passes the area's external routes on to other areas. As candidate, the border routers choose one of them."
                />
              )}
              {values.type === 'nssa' && ipv6 && (
                <CheckField label="Announce a default route into the area" {...field('originateDefault')} />
              )}
            </Stack>
          </Fieldset>

          <EntriesField
            legend="Ranges"
            entryName="range"
            {...field('ranges')}
            entries={values.ranges}
            blank={blankOspfRange}
          >
            {(range, updateRange, isNew) => (
              <Stack gap="xs">
                <TextField
                  label="Prefix"
                  locked={!isNew}
                  placeholder={ipv6 ? '2001:db8::/32' : '192.0.2.0/24'}
                  value={range.prefix}
                  onChange={(prefix) => updateRange({ prefix })}
                  error={rangeError(range.prefix, values.ranges.indexOf(range), submitted)}
                  hint="Other areas get this one route instead of one for each network in it."
                />
                {!ipv6 && (
                  <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                    <TextField
                      label="Cost"
                      inputMode="numeric"
                      placeholder="automatic"
                      value={range.cost}
                      onChange={(cost) => updateRange({ cost })}
                      error={hiddenRangeError(range, range.cost) ?? numberError(range.cost, 0, MAX_COST)}
                    />
                    <TextField
                      label="Announce as"
                      placeholder="the same prefix"
                      value={range.substitute}
                      onChange={(substitute) => updateRange({ substitute })}
                      error={hiddenRangeError(range, range.substitute) ?? prefixError(range.substitute, false)}
                    />
                  </SimpleGrid>
                )}
                <CheckField
                  label="Don't announce"
                  value={range.notAdvertise}
                  onChange={(notAdvertise) =>
                    updateRange({ notAdvertise, advertise: range.advertise && !notAdvertise })
                  }
                  hint="Hides the networks in the range from other areas."
                />
              </Stack>
            )}
          </EntriesField>

          <OptionGroup legend="Filters between areas" values={values} keys={['importList', 'exportList']}>
            {(
              [
                ['importList', 'Networks from other areas', 'Decides which networks of other areas this one gets.'],
                ['exportList', 'Networks for other areas', 'Decides which networks of this area others get.'],
              ] as const
            ).map(([key, label, hint]) => (
              <PolicyNameField
                key={key}
                label={label}
                node={ipv6 ? 'access-list6' : 'access-list'}
                placeholder="all"
                ifMissing={ipv6 ? 'Until there is one, nothing is filtered.' : undefined}
                {...field(key)}
                hint={`An access list. ${hint} Only works on a router that is in both areas, after up to half a minute.`}
              />
            ))}
          </OptionGroup>

          {!ipv6 && (
            <>
              <OptionGroup legend="Virtual links" values={values} keys={['virtualLinks']}>
                <EntriesField
                  legend="Routers at the other end"
                  entryName="virtual link"
                  {...field('virtualLinks')}
                  entries={values.virtualLinks}
                  blank={blankOspfVirtualLink}
                  error={linksError()}
                >
                  {(link, updateLink, isNew) => (
                    <VirtualLinkFields
                      link={link}
                      update={updateLink}
                      isNew={isNew}
                      links={values.virtualLinks}
                      saved={area?.virtualLinks.find(({ router }) => !isNew && router === link.router)}
                      neighborsOn={
                        committed?.virtualLinks.some(({ router }) => router === link.router)
                          ? `the virtual link to ${link.router}`
                          : undefined
                      }
                      path={[...ospfAreaPath(base, version, id), 'virtual-link', link.router.trim()]}
                      backboneMethod={backbone?.authentication ?? ''}
                      submitted={submitted}
                    />
                  )}
                </EntriesField>
              </OptionGroup>
              <OptionGroup legend="Shortcut" values={values} keys={['shortcut']}>
                <SelectField
                  label="Direct routes through this area"
                  options={['enable', 'disable']}
                  labels={{ enable: 'Allowed', disable: 'Not allowed', default: 'Default' }}
                  empty="Default"
                  {...field('shortcut')}
                  error={backboneError('shortcut')}
                  hint="Lets traffic between other areas take this one instead of area 0. Only if the settings have the type shortcut for border routers."
                />
              </OptionGroup>
            </>
          )}
        </Stack>
      )}
    </FormDrawer>
  )
}

/** With one of the other options, the routing service announces the range again. */
function hiddenRangeError({ notAdvertise }: OspfRange, value: string) {
  if (notAdvertise && value.trim()) return 'Leave this empty for a range that is not announced.'
}

interface VirtualLinkFieldsProps {
  link: OspfVirtualLink
  update: (values: Partial<OspfVirtualLink>) => void
  isNew: boolean
  links: OspfVirtualLink[]
  /** As it was when the form opened. */
  saved?: OspfVirtualLink
  neighborsOn?: string
  path: string[]
  /** The authentication of area 0. */
  backboneMethod: string
  submitted: boolean
}

const LINK_TIMERS = [
  { key: 'helloInterval', label: 'Hello interval (seconds)', placeholder: '10', from: 1, to: 65535 },
  { key: 'deadInterval', label: 'Dead interval (seconds)', placeholder: '40', from: 1, to: 65535 },
  { key: 'retransmitInterval', label: 'Retransmit interval (seconds)', placeholder: '5', from: 1, to: 65535 },
  { key: 'transmitDelay', label: 'Transmit delay (seconds)', placeholder: '1', from: 1, to: 65535 },
  { key: 'retransmitWindow', label: 'Retransmit window (ms)', placeholder: '50', from: 20, to: 1000 },
] as const

function VirtualLinkFields({
  link,
  update,
  isNew,
  links,
  saved,
  neighborsOn,
  path,
  backboneMethod,
  submitted,
}: VirtualLinkFieldsProps) {
  const { authentication } = link
  // Before, the password of a single link or interface did nothing on its own.
  const usesOwnPassword = useIsSince(2026, 3)

  return (
    <Stack gap="xs">
      <EntryNameField
        label="Router ID"
        names={links.map(({ router }) => router)}
        value={link.router}
        onChange={(router) => update({ router })}
        isNew={isNew}
        submitted={submitted}
        placeholder="192.0.2.2"
        check={(router) => ipAddressError(router, 'IPv4')}
        hint="Of a router in this area that is also in area 0, or has another way to it. It needs a virtual link back to this router."
      />
      <OspfAuthenticationFields
        values={link}
        onChange={update}
        submitted={submitted}
        saved={saved}
        neighborsOn={neighborsOn}
        path={[...path, 'authentication']}
        empty="As set for area 0"
        hint="Has to be the same on both ends."
      />
      {(authentication === 'md5' || (authentication === 'plaintext-password' && !usesOwnPassword)) &&
        backboneMethod !== authentication && (
        <Alert color="yellow" py="xs">
          {authentication === 'md5'
            ? 'VyOS only uses the keys if area 0 has the authentication md5. Until then, the link works without a check, and everyone can pretend to be the other end.'
            : 'This version of VyOS only uses the password if area 0 has the authentication plaintext-password. Until then, the link works without a check.'}
        </Alert>
      )}
      <OptionGroup legend="Timers" values={link} keys={LINK_TIMERS.map(({ key }) => key)}>
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          {LINK_TIMERS.map(({ key, label, placeholder, from, to }) => (
            <TextField
              key={key}
              label={label}
              inputMode="numeric"
              placeholder={placeholder}
              value={link[key]}
              onChange={(value) => update({ [key]: value })}
              error={numberError(link[key], from, to)}
              hint={key.endsWith('Interval') && key !== 'retransmitInterval' ? 'Has to be the same on both ends.' : undefined}
            />
          ))}
        </SimpleGrid>
      </OptionGroup>
    </Stack>
  )
}
