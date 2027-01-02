import { Alert, Badge, Button, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useIsSince } from '../../hooks/useIsSince'
import { useOps } from '../../hooks/useOps'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { asString, child } from '../../lib/configTree'
import { newNameError, numberError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import { interfaceNode } from '../../lib/interfaceParse'
import {
  blankOspfInterface,
  isSameOspfArea,
  OSPF_NETWORK_TYPES,
  ospfAreaIdError,
  ospfInterfacePath,
  ospfInterfaceToOps,
  ospfInterfaceWarning,
  type OspfArea,
  type OspfInterface,
  type OspfInterfaceValues,
} from '../../lib/ospfForm'
import type { Queued } from '../../lib/queuedRows'
import { neighborLossWarning } from '../../lib/routingNeighborState'
import { compareNames } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'
import CheckField from '../CheckField'
import DataTable, { type Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import OptionGroup from '../bgp/OptionGroup'
import Fieldset from '../Fieldset'
import FormDrawer from '../FormDrawer'
import BfdProfileField from '../routing/BfdProfileField'
import RowAction from '../RowAction'
import Section from '../Section'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import OspfAuthenticationFields from './OspfAuthenticationFields'
import type { OspfScope } from './OspfProcess'

interface OspfInterfaceSectionProps extends OspfScope {
  /** Whether only interfaces marked as never passive have neighbors. */
  passiveByDefault: boolean
  areas: Queued<OspfArea>[]
  interfaces: Queued<OspfInterface>[]
}

export default function OspfInterfaceSection(props: OspfInterfaceSectionProps) {
  const { base, version, name, place, passiveByDefault, interfaces } = props
  const [form, setForm] = useState<{ iface?: Queued<OspfInterface> }>()
  const isPassive = (iface: OspfInterfaceValues) => iface.passive || (passiveByDefault && !iface.neverPassive)

  const columns: Column<OspfInterface>[] = [
    {
      label: 'Interface',
      render: (iface) => iface.name,
      compare: (a, b) => compareNames(a.name, b.name),
      mono: true,
    },
    { label: 'Area', render: (iface) => iface.area || (version === 'ospf' ? 'by network' : 'none') },
    { label: 'Cost', render: (iface) => iface.cost || 'automatic' },
    { label: 'Network type', render: (iface) => iface.networkType || 'default' },
    ...(version === 'ospf'
      ? [{ label: 'Authentication', render: (iface: OspfInterface) => describeAuthentication(iface) }]
      : []),
  ]

  const addButton = <Button onClick={() => setForm({})}>Add interface</Button>

  return (
    <Section title="Interfaces" action={addButton}>
      <DataTable
        rows={interfaces}
        rowKey={(iface) => iface.name}
        columns={columns}
        badges={(iface) => isPassive(iface) && <Badge color="gray">Passive</Badge>}
        actions={(iface) => {
          const target = `${name} interface ${iface.name}${place}`
          return (
            <>
              {iface.queued !== 'deleted' && (
                <RowAction kind="edit" target={target} onClick={() => setForm({ iface })} />
              )}
              <DeleteAction
                row={iface}
                path={ospfInterfacePath(base, version, iface.name)}
                target={target}
                warning={ospfInterfaceWarning(iface, version, passiveByDefault)}
              />
            </>
          )
        }}
        empty="No interfaces yet."
        emptyAction={addButton}
      />
      {form && (
        <InterfaceForm {...props} isPassive={isPassive} iface={form.iface} onClose={() => setForm(undefined)} />
      )}
    </Section>
  )
}

function describeAuthentication({ authentication, keys }: OspfInterface) {
  if (authentication === 'md5') return `md5, key ${keys.map((key) => key.id).join(', ') || 'missing'}`
  if (authentication === 'null') return 'off'
  return authentication || 'as the area'
}

interface InterfaceFormProps extends OspfInterfaceSectionProps {
  isPassive: (iface: OspfInterfaceValues) => boolean
  /** undefined = adding a new one. */
  iface?: Queued<OspfInterface>
  onClose: () => void
}

function InterfaceForm({
  base,
  vrf,
  version,
  name,
  place,
  areas,
  interfaces,
  isPassive,
  iface,
  onClose,
}: InterfaceFormProps) {
  const [ifaceInput, setIfaceInput] = useState(iface?.name ?? '')
  const [values, setValues] = useState<OspfInterfaceValues>(iface ?? blankOspfInterface())

  const interfaceNames = useInterfaceNames()
  const { tree } = useQueuedConfig('interfaces').node((tree) => ({ tree }), ['interfaces'])

  const isIpv4 = version === 'ospf'
  const ifaceName = ifaceInput.trim()
  const { ops, hasField } = useOps(
    () => ospfInterfaceToOps(base, version, ifaceName, iface, values),
    (clean) => setValues((v) => clean(v, iface)),
  )
  // Before, the password of a single interface did nothing on its own.
  const usesOwnPassword = useIsSince(2026, 3)
  const path = ospfInterfacePath(base, version, ifaceName)
  const keptAreas = areas.filter((area) => area.queued !== 'deleted')
  const withNetworks = keptAreas.filter((area) => area.networks.length > 0)
  // Which of the networks the interface is in is not known here.
  const ownAreas = values.area.trim()
    ? keptAreas.filter((area) => isSameOspfArea(area.id, values.area.trim()))
    : withNetworks
  const areaHasPassword =
    ownAreas.length > 0 && ownAreas.every((area) => area.authentication === 'plaintext-password')
  const losesNeighbors =
    iface && iface.queued !== 'new' && (isIpv4 || iface.area) && !isPassive(iface) && isPassive(values)

  const field = fieldOf<OspfInterfaceValues>({
    values,
    update: (key, value) => setValues((v) => ({ ...v, [key]: value })),
    hasField,
  })

  function areaError() {
    const area = values.area.trim()
    if (area && withNetworks.length > 0) {
      return `Leave this empty: area ${withNetworks[0].id} has networks, and VyOS accepts only one of both.`
    }
    return area && ospfAreaIdError(area)
  }

  const vrfOf = (iface: string) => asString(child(interfaceNode(iface, tree), 'vrf')) ?? ''

  function nameError() {
    if (!ifaceName) return 'Enter an interface.'
    const isOutside = vrf && interfaceNode(ifaceName, tree) !== undefined && vrfOf(ifaceName) !== vrf
    return isOutside ? `${ifaceName} doesn't belong to VRF ${vrf}.` : newNameError(ifaceName, interfaces)
  }

  return (
    <FormDrawer
      title={iface ? `Edit ${name} interface ${ifaceName}${place}` : `Add ${name} interface${place}`}
      dirty={iface ? ops.length > 0 : ifaceName !== '' || ops.length > 1}
      onSubmit={() => queueChanges(ops, { kind: iface ? 'changed' : 'new', text: `${name} interface ${ifaceName}${place}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <SuggestField
              label="Interface"
              required={!iface}
              data-autofocus={iface ? undefined : true}
              locked={!!iface}
              placeholder="eth1"
              suggestions={interfaceNames.filter((other) => vrfOf(other) === vrf)}
              value={ifaceInput}
              onChange={setIfaceInput}
              error={!iface && (submitted || ifaceName) && nameError()}
            />
            <SuggestField
              label="Area"
              data-autofocus={iface ? true : undefined}
              placeholder={version === 'ospf' ? 'by network' : 'none'}
              suggestions={keptAreas.map((area) => area.id)}
              {...field('area')}
              error={areaError()}
              hint={
                version === 'ospf'
                  ? 'Only if no area has networks.'
                  : 'OSPFv3 only runs on interfaces with an area.'
              }
            />
          </SimpleGrid>

          <Fieldset legend="Link">
            <Stack gap="xs">
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <TextField
                  label="Cost"
                  inputMode="numeric"
                  placeholder="automatic"
                  {...field('cost')}
                  error={numberError(values.cost, 1, 65535)}
                  hint="Routers take the way with the lowest total cost."
                />
                <TextField
                  label="Priority"
                  inputMode="numeric"
                  placeholder="1"
                  {...field('priority')}
                  error={numberError(values.priority, 0, 255)}
                  hint="The router with the highest priority becomes the designated router of the link. With 0, never this one."
                />
                <TextField
                  label="Hello interval (seconds)"
                  inputMode="numeric"
                  placeholder="10"
                  {...field('helloInterval')}
                  error={numberError(values.helloInterval, 1, 65535)}
                  hint="Has to be the same on all routers of the link."
                />
                <TextField
                  label="Dead interval (seconds)"
                  inputMode="numeric"
                  placeholder={values.helloMultiplier.trim() ? '1' : '40'}
                  {...field('deadInterval')}
                  error={
                    values.deadInterval.trim() && values.helloMultiplier.trim()
                      ? 'Leave this empty: with several hellos per second, it is always 1 second.'
                      : numberError(values.deadInterval, 1, 65535)
                  }
                  hint="How long a neighbor can be silent before it counts as down. Has to be the same on all routers of the link."
                />
              </SimpleGrid>
              <SelectField
                label="Network type"
                options={OSPF_NETWORK_TYPES[version]}
                empty="Default"
                {...field('networkType')}
                hint="Point-to-point is for links with only two routers. Has to be the same on both sides."
              />
              <CheckField
                label="Passive"
                value={values.passive}
                onChange={(passive) => setValues((v) => ({ ...v, passive, neverPassive: v.neverPassive && !passive }))}
                hint="Announces the network of the interface, but looks for no neighbors there. For networks without other routers."
              />
              {isIpv4 && (
                <CheckField
                  label="Never passive"
                  value={values.neverPassive}
                  onChange={(neverPassive) => setValues((v) => ({ ...v, neverPassive, passive: v.passive && !neverPassive }))}
                  hint="An exception if the settings make all interfaces passive."
                />
              )}
              {losesNeighbors && (
                <Alert color="red" py="xs">
                  {neighborLossWarning(`${name} routers on ${ifaceName}`)}
                </Alert>
              )}
              <CheckField
                label="Ignore different MTUs"
                {...field('mtuIgnore')}
                hint="Otherwise routers with different MTUs don't become neighbors."
              />
              <CheckField
                label="BFD"
                {...field('bfd')}
                hint="Notices a lost neighbor within a second. The neighbor needs it too."
              />
              {values.bfd && <BfdProfileField {...field('bfdProfile')} />}
            </Stack>
          </Fieldset>

          {isIpv4 && (
            <Fieldset legend="Authentication">
              <OspfAuthenticationFields
                values={values}
                onChange={(changed) => setValues((v) => ({ ...v, ...changed }))}
                submitted={submitted}
                saved={iface}
                neighborsOn={iface && iface.queued !== 'new' && !isPassive(iface) ? ifaceName : undefined}
                path={[...path, 'authentication']}
                empty="As set for the area"
                hint="Has to be the same on all routers of the link."
              />
              {values.authentication === 'plaintext-password' && !usesOwnPassword && !areaHasPassword && (
                <Alert color="yellow" py="xs" mt="xs">
                  This version of VyOS only uses the password if the area has the authentication plaintext-password.
                  Until then, the interface works without a check, and everyone on the link can become a neighbor.
                </Alert>
              )}
            </Fieldset>
          )}

          <OptionGroup
            legend="More timers"
            values={values}
            keys={['helloMultiplier', 'retransmitInterval', 'retransmitWindow', 'transmitDelay']}
          >
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Retransmit interval (seconds)"
                inputMode="numeric"
                placeholder="5"
                {...field('retransmitInterval')}
                error={numberError(values.retransmitInterval, 1, 65535)}
                hint="How long to wait for a confirmation before something is sent again."
              />
              <TextField
                label="Transmit delay (seconds)"
                inputMode="numeric"
                placeholder="1"
                {...field('transmitDelay')}
                error={numberError(values.transmitDelay, 1, 65535)}
                hint="How long packets take over the link. Only for very slow ones."
              />
              {isIpv4 && (
                <>
                  <TextField
                    label="Retransmit window (ms)"
                    inputMode="numeric"
                    placeholder="50"
                    {...field('retransmitWindow')}
                    error={numberError(values.retransmitWindow, 20, 1000)}
                    hint="What is due within this time is sent again together."
                  />
                  <TextField
                    label="Hellos per second"
                    inputMode="numeric"
                    placeholder="none"
                    {...field('helloMultiplier')}
                    error={numberError(values.helloMultiplier, 1, 10)}
                    hint="Notices a lost neighbor after 1 second, without BFD. Replaces the hello and dead interval, and all routers of the link need a dead interval of 1 second."
                  />
                </>
              )}
            </SimpleGrid>
          </OptionGroup>

          {isIpv4 ? (
            <OptionGroup legend="More options" values={values} keys={['bandwidth', 'ldpSyncOff', 'ldpSyncHolddown']}>
              <TextField
                label="Bandwidth (Mbit/s)"
                inputMode="numeric"
                placeholder="that of the interface"
                {...field('bandwidth')}
                error={numberError(values.bandwidth, 1, 100000)}
                hint="Only to calculate the cost if none is set. Doesn't limit anything."
              />
              {!vrf && (
                <>
                  <TextField
                    label="Wait for LDP (seconds)"
                    inputMode="numeric"
                    placeholder="as in the settings"
                    {...field('ldpSyncHolddown')}
                    error={numberError(values.ldpSyncHolddown, 0, 10000)}
                    hint="For MPLS with LDP: the link is avoided until LDP is ready, but at most for this time. 0 waits without a limit."
                  />
                  <CheckField label="Don't wait for LDP" {...field('ldpSyncOff')} />
                </>
              )}
            </OptionGroup>
          ) : (
            <OptionGroup legend="More options" values={values} keys={['instanceId', 'mtu']}>
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <TextField
                  label="Instance ID"
                  inputMode="numeric"
                  placeholder="0"
                  {...field('instanceId')}
                  error={numberError(values.instanceId, 0, 255)}
                  hint="Separates several OSPFv3 networks on one link. Only routers with the same ID become neighbors."
                />
                <TextField
                  label="MTU for OSPFv3"
                  inputMode="numeric"
                  placeholder="that of the interface"
                  {...field('mtu')}
                  error={numberError(values.mtu, 1, 65535)}
                  hint="At most that of the interface. A change restarts the neighbors on it, and they need the same MTU."
                />
              </SimpleGrid>
            </OptionGroup>
          )}
        </Stack>
      )}
    </FormDrawer>
  )
}
