import { Alert, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { useInterfaceNamesIn } from '../../hooks/useInterfaceNamesIn'
import { numberError } from '../../lib/fieldChecks'
import { fieldOf, updateAll, type FormState } from '../../lib/formFields'
import {
  blankIsisInterface,
  dropsLevel,
  ISIS_LEVEL_NAMES,
  ISIS_LEVELS,
  isisInterfaceToOps,
  isIsisPassive,
  withRerouteMethod,
  type IsisInterface,
  type IsisLevel,
  type IsisReroute,
} from '../../lib/isisForm'
import type { Queued } from '../../lib/queuedRows'
import { neighborLossWarning } from '../../lib/routingNeighborState'
import OptionGroup from '../bgp/OptionGroup'
import CheckField from '../CheckField'
import EntryDrawer from '../EntryDrawer'
import FlagSelectField from '../FlagSelectField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import BfdProfileField from '../routing/BfdProfileField'
import SelectField from '../SelectField'
import TextField from '../TextField'
import IsisPasswordFields from './IsisPasswordFields'

const COLUMNS = { base: 1, xs: 2 }

interface IsisInterfaceFormProps {
  protocol: 'isis' | 'openfabric'
  /** Such as "IS-IS in VRF red". */
  area: string
  vrf?: string
  /** Those that the router has. */
  levels?: string[]
  /** Where an interface is in the configuration. */
  path: (name: string) => string[]
  iface?: Queued<IsisInterface>
  interfaces: Queued<IsisInterface>[]
  /** What else is wrong with the name of a new one. */
  checkName?: (name: string) => string | undefined
  onClose: () => void
}

/** The drawer for an interface of IS-IS, or of a domain of OpenFabric. */
export default function IsisInterfaceForm({
  protocol,
  area,
  vrf = '',
  levels = [],
  path,
  iface,
  interfaces,
  checkName,
  onClose,
}: IsisInterfaceFormProps) {
  const { names, outsideError } = useInterfaceNamesIn(vrf)
  const isIsis = protocol === 'isis'

  return (
    <EntryDrawer
      noun="interface"
      area={area}
      entry={iface}
      // Most fabrics carry both.
      blank={{ ...blankIsisInterface(), ipv4: !isIsis, ipv6: !isIsis }}
      rows={interfaces}
      toOps={(before, after) => isisInterfaceToOps(path(after.name.trim()), before, after)}
      nameLabel="Interface"
      namePlaceholder="eth1"
      nameHint={
        isIsis
          ? 'It has to carry Ethernet: interfaces that only carry IP, such as WireGuard, can’t be used.'
          : 'One that leads to another router of the fabric, or lo for its own address.'
      }
      nameSuggestions={names}
      checkName={(name) => outsideError(name) ?? checkName?.(name)}
      onClose={onClose}
    >
      {(form) => {
        const { values, submitted } = form
        const field = fieldOf(form)
        return (
          <>
            {!isIsis && (
              <Fieldset legend="Carries routes for">
                <Stack gap="xs">
                  <CheckField
                    label="IPv4"
                    {...field('ipv4')}
                    error={submitted && !values.ipv4 && !values.ipv6 ? 'Choose at least one.' : undefined}
                  />
                  <CheckField label="IPv6" {...field('ipv6')} />
                </Stack>
              </Fieldset>
            )}
            <SimpleGrid cols={COLUMNS} spacing="xs">
              <TextField
                label="Metric"
                inputMode="numeric"
                placeholder="10"
                {...field('metric')}
                error={numberError(values.metric, 0, 16777215)}
                hint="Routers take the way with the lowest total metric."
              />
              {isIsis && (
                <SelectField
                  label="Neighbors in"
                  options={['level-1', 'level-1-2', 'level-2-only']}
                  labels={ISIS_LEVEL_NAMES}
                  empty="As in the settings"
                  {...field('circuitType')}
                  hint="Only for a router with both levels. On a link to another area, level 2 is enough."
                />
              )}
            </SimpleGrid>
            <CheckField
              label="Passive"
              {...field('passive')}
              hint="Announces the network of the interface, but looks for no neighbors there. For networks without other routers."
            />
            {isIsis && (
              <CheckField
                label="Point-to-point"
                {...field('pointToPoint')}
                hint="For a link with only two routers. Has to be the same on both sides, or they don't become neighbors."
              />
            )}
            {isIsis && (
              <>
                <CheckField
                  label="BFD"
                  {...field('bfd')}
                  hint="Notices a lost neighbor within a second. The neighbor needs it too."
                />
                {values.bfd && <BfdProfileField {...field('bfdProfile')} />}
              </>
            )}
            <LostNeighbors {...form} iface={iface} area={area} levels={levels} />

            <Fieldset legend="Password">
              <IsisPasswordFields
                value={values}
                onChange={updateAll(form.update)}
                submitted={submitted}
                saved={iface}
                path={[...path(values.name.trim()), 'password']}
                hint="Has to be the same on all routers of the link. Without one, every device there can become a neighbor and change routes. Devices on the link can read a password that isn't encrypted."
              />
            </Fieldset>

            <OptionGroup
              legend="Timers"
              values={values}
              keys={['helloInterval', 'helloMultiplier', 'psnpInterval', 'csnpInterval']}
            >
              <SimpleGrid cols={COLUMNS} spacing="xs">
                <TextField
                  label="Hello every (seconds)"
                  inputMode="numeric"
                  placeholder="3"
                  {...field('helloInterval')}
                  error={numberError(values.helloInterval, 1, 600)}
                />
                <TextField
                  label="Lost after (hellos)"
                  inputMode="numeric"
                  placeholder="10"
                  {...field('helloMultiplier')}
                  error={numberError(values.helloMultiplier, 2, 100)}
                  hint="After how many missing hellos the neighbors count this router as gone."
                />
                <TextField
                  label="Confirm every (seconds)"
                  inputMode="numeric"
                  placeholder="2"
                  {...field('psnpInterval')}
                  error={numberError(values.psnpInterval, 1, 120)}
                  hint="How long received announcements are collected before they are confirmed together (PSNP)."
                />
                {!isIsis && (
                  <TextField
                    label="Compare every (seconds)"
                    inputMode="numeric"
                    placeholder="10"
                    {...field('csnpInterval')}
                    error={numberError(values.csnpInterval, 1, 600)}
                    hint="How often it sends a list of all it knows, so that the neighbors notice what they miss (CSNP)."
                  />
                )}
              </SimpleGrid>
            </OptionGroup>

            {isIsis && (
              <>
                <BackupRoutes {...form} vrf={vrf} />
                <OptionGroup
                  legend="More options"
                  values={values}
                  keys={['priority', 'helloPadding', 'noHandshake', 'ldpSyncOff', 'ldpSyncHolddown']}
                >
                  <TextField
                    label="Priority"
                    inputMode="numeric"
                    placeholder="64"
                    {...field('priority')}
                    error={numberError(values.priority, 0, 127)}
                    hint="The router with the highest one speaks for all on a link with several routers."
                  />
                  <CheckField
                    label="Without three-way handshake"
                    {...field('noHandshake')}
                    hint="For old routers on point-to-point links that don't know it. A link that works in only one direction is then not noticed."
                  />
                  <CheckField
                    label="Fill up hello packets"
                    {...field('helloPadding')}
                    hint="Notices different MTUs. The routing service already does so, so this changes nothing."
                  />
                  {(!vrf || values.ldpSyncOff || values.ldpSyncHolddown) && (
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
              </>
            )}
          </>
        )
      }}
    </EntryDrawer>
  )
}

/** What the change does to the neighbors that are there now. */
function LostNeighbors({
  values,
  iface,
  area,
  levels,
}: FormState<IsisInterface> & { iface?: Queued<IsisInterface>; area: string; levels: string[] }) {
  if (!iface || iface.queued === 'new' || isIsisPassive(iface)) return
  if (values.passive) {
    return (
      <Alert color="yellow" py="xs">
        {neighborLossWarning(`${area} routers on ${iface.name}`)}
      </Alert>
    )
  }
  const isOther =
    values.pointToPoint !== iface.pointToPoint ||
    dropsLevel(iface.circuitType, values.circuitType, levels) ||
    values.authentication !== iface.authentication ||
    !!values.password
  return (
    isOther && (
      <Alert color="yellow" py="xs">
        The neighbors on {iface.name} are lost until they have the same settings, and with them their routes. If you
        reach this app through them, change the other side first.
      </Alert>
    )
  )
}

const isUsed = (reroute: IsisReroute) => Object.values(reroute).some((value) => (Array.isArray(value) ? value.length > 0 : value))

/** Another way for each destination, calculated before the link fails. */
function BackupRoutes({ values, update, vrf }: FormState<IsisInterface> & { vrf: string }) {
  return (
    <OptionalFieldset legend="Backup routes" empty={!ISIS_LEVELS.some((level) => isUsed(values.reroute[level]))}>
      <Stack gap="xs">
        {ISIS_LEVELS.map((level) => (
          <RerouteFields
            key={level}
            level={level}
            vrf={vrf}
            value={values.reroute[level]}
            onChange={(changed) =>
              update('reroute', { ...values.reroute, [level]: { ...values.reroute[level], ...changed } })
            }
          />
        ))}
      </Stack>
    </OptionalFieldset>
  )
}

interface RerouteFieldsProps {
  level: IsisLevel
  vrf: string
  value: IsisReroute
  onChange: (changed: Partial<IsisReroute>) => void
}

function RerouteFields({ level, vrf, value, onChange }: RerouteFieldsProps) {
  const { names } = useInterfaceNamesIn(vrf)
  const suffix = `, ${ISIS_LEVEL_NAMES[level].toLowerCase()}`
  const field = <K extends keyof IsisReroute>(key: K) => ({
    value: value[key],
    onChange: (changed: IsisReroute[K]) => onChange({ [key]: changed }),
  })
  return (
    <>
      <FlagSelectField
        label={`If this link fails${suffix}`}
        choices={{ 'Another neighbor takes over (LFA)': ['lfa'], 'Any other way, with labels (TI-LFA)': ['tiLfa'] }}
        values={{ lfa: value.lfa, tiLfa: value.tiLfa }}
        onChange={(method) => onChange(withRerouteMethod(value, method))}
        empty="Calculate a new way then"
        hint="Traffic changes over at once instead of after a calculation. LFA only finds a way if a neighbor has one that doesn't lead back here. TI-LFA nearly always does, but needs segment routing in the settings."
      />
      {(value.lfa || value.exclude.length > 0) && (
        <ListField
          label={`Never over${suffix}`}
          placeholder="none"
          suggestions={names}
          {...field('exclude')}
          hint="Interfaces that don't take over."
        />
      )}
      {(value.lfa || value.tunnel) && (
        <CheckField
          label={`Also through a tunnel to a farther router${suffix}`}
          {...field('tunnel')}
          hint="If no neighbor has another way (remote LFA). Needs MPLS with LDP."
        />
      )}
      {(value.tunnel || value.maxMetric) && (
        <TextField
          label={`Metric to that router, at most${suffix}`}
          inputMode="numeric"
          placeholder="no limit"
          {...field('maxMetric')}
          error={numberError(value.maxMetric, 1, 16777215)}
        />
      )}
      {value.tiLfa && (
        <CheckField
          label={`Avoid the whole neighbor${suffix}`}
          {...field('nodeProtection')}
          hint="The other way then also works if the neighbor fails, not only the link."
        />
      )}
      {value.nodeProtection && (
        <CheckField
          label={`If there is none, avoid only the link${suffix}`}
          {...field('linkFallback')}
        />
      )}
    </>
  )
}
