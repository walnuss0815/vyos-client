import { Fieldset, Group, SimpleGrid, Stack, Text } from '@mantine/core'
import type { BgpFamilyInfo, BgpPeerFamily } from '../../lib/bgpForm'
import { numberError } from '../../lib/fieldChecks'
import CheckField from '../CheckField'
import PolicyNameField from '../PolicyNameField'
import TextField from '../TextField'
import { inheritingFields } from './inheritingFields'
import OptionGroup from './OptionGroup'

const MAX_PREFIXES = 4294967295
const NOTHING_PASSES = 'Until there is one, nothing passes.'
const COLUMNS = { base: 1, xs: 2 }

interface BgpPeerFamilyFieldsProps {
  family: BgpFamilyInfo
  /** The family of the peer group, if the neighbor is in one. */
  group?: BgpPeerFamily
  value: BgpPeerFamily
  onChange: (value: BgpPeerFamily) => void
  /** Why VyOS rejects some of the options for this neighbor. */
  errors: { reflectorClient?: string; removePrivateAs?: string; asOverride?: string; addpathPerAs?: string }
}

/** The routes of one address family that a neighbor or peer group exchanges. */
export default function BgpPeerFamilyFields({ family, group, value, onChange, errors }: BgpPeerFamilyFieldsProps) {
  const { label, isIpv6 } = family
  const inherited = !!group?.active
  const { text, check } = inheritingFields(value, (changed) => onChange({ ...value, ...changed }), group)
  const groupOf = { values: value, group }

  const advertises = value.advertiseMap.trim() !== ''
  const conditions = [value.existMap, value.nonExistMap].filter((map) => map.trim()).length
  const conditionError =
    conditions === 2
      ? 'Only one of the two conditions is possible.'
      : advertises && conditions === 0
        ? 'Choose what it depends on: one of the two route maps.'
        : undefined

  return (
    <Fieldset legend={`${label} routes`}>
      <Stack gap="xs">
        <CheckField
          label={inherited ? `Own settings for ${label} routes` : `Exchange ${label} routes`}
          value={value.active}
          onChange={(active) => onChange({ ...value, active })}
          hint={
            inherited
              ? 'The peer group exchanges them already. What you leave empty comes from the group.'
              : 'Switching this off removes all options of these routes.'
          }
        />
        {value.active && (
          <>
            <SimpleGrid cols={COLUMNS} spacing="xs">
              <PolicyNameField
                label="Route map for receiving"
                node="route-map"
                {...text('routeMapIn', 'none')}
                hint="Decides which routes this router accepts from the neighbor, and can change them."
              />
              <PolicyNameField
                label="Route map for announcing"
                node="route-map"
                {...text('routeMapOut', 'none')}
                hint="Decides which routes the neighbor gets, and can change them."
              />
              <PolicyNameField
                label="Prefix list for receiving"
                node={isIpv6 ? 'prefix-list6' : 'prefix-list'}
                {...text('prefixListIn', 'none')}
                hint="Only accepts the networks that the list permits. Simpler than a route map."
              />
              <PolicyNameField
                label="Prefix list for announcing"
                node={isIpv6 ? 'prefix-list6' : 'prefix-list'}
                {...text('prefixListOut', 'none')}
                hint="Only announces the networks that the list permits, such as your own ones."
              />
            </SimpleGrid>

            <OptionGroup
              legend={`Limits and preference, ${label}`}
              keys={['maximumPrefix', 'maximumPrefixOut', 'weight', 'softReconfiguration']}
              {...groupOf}
            >
              <SimpleGrid cols={COLUMNS} spacing="xs">
                <TextField
                  label="Maximum prefixes"
                  inputMode="numeric"
                  {...text('maximumPrefix', 'no limit')}
                  error={numberError(value.maximumPrefix, 1, MAX_PREFIXES)}
                  hint="Ends the session if the neighbor announces more."
                />
                <TextField
                  label="Maximum announced prefixes"
                  inputMode="numeric"
                  {...text('maximumPrefixOut', 'no limit')}
                  error={numberError(value.maximumPrefixOut, 1, MAX_PREFIXES)}
                  hint="The neighbor gets no more than this many."
                />
                <TextField
                  label="Weight"
                  inputMode="numeric"
                  {...text('weight', '0')}
                  error={numberError(value.weight, 1, 65535)}
                  hint="If several neighbors know a network, this router prefers the one with the highest weight. Only counts on this router."
                />
              </SimpleGrid>
              <CheckField
                {...check('softReconfiguration', 'Keep received routes')}
                hint="Soft reconfiguration: a changed filter applies without asking the neighbor again, and you can see what was filtered. Needs more memory."
              />
            </OptionGroup>

            <OptionGroup
              legend={`Next hop and AS path, ${label}`}
              keys={[
                'nexthopSelf',
                'nexthopLocalUnchanged',
                'removePrivateAs',
                'asOverride',
                'allowOwnAs',
                'unchanged',
              ]}
              {...groupOf}
            >
              <CheckField
                {...check('nexthopSelf', 'Next hop self')}
                hint="Announces this router as the next hop, for neighbors that can't reach the original one."
              />
              {value.nexthopSelf && (
                <CheckField
                  {...check('nexthopSelfForce', 'Next hop self also for reflected routes')}
                  hint="For a route reflector that all traffic goes through."
                />
              )}
              {isIpv6 && (
                <CheckField
                  {...check('nexthopLocalUnchanged', 'Keep the link-local next hop')}
                  hint="For neighbors on the same link that can reach each other directly."
                />
              )}
              <CheckField
                {...check('removePrivateAs', 'Remove private AS numbers')}
                error={errors.removePrivateAs}
                hint="From the AS path of the routes that this neighbor gets. By default only if the path has no public ones."
              />
              {value.removePrivateAs && (
                <CheckField {...check('removePrivateAsAll', 'Also from paths with public AS numbers')} />
              )}
              <CheckField
                {...check('asOverride', "Replace the neighbor's AS number")}
                error={errors.asOverride}
                hint="Puts your own AS number in its place, so that several sites with the same AS number accept routes from each other."
              />
              <CheckField
                {...check('allowOwnAs', 'Accept routes with your own AS number')}
                hint="They are normally dropped as a loop. For several sites with the same AS number."
              />
              {value.allowOwnAs && (
                <TextField
                  label="How often it can be in the path"
                  inputMode="numeric"
                  {...text('allowOwnAsNumber', '3')}
                  error={numberError(value.allowOwnAsNumber, 1, 10)}
                />
              )}
              <CheckField
                {...check('unchanged', 'Pass on attributes unchanged')}
                hint="The routes look as if they came from the original router. For route servers. Without a choice below, it applies to all three."
              />
              {value.unchanged && (
                <Group gap="md">
                  <CheckField {...check('unchangedAsPath', 'AS path')} />
                  <CheckField {...check('unchangedMed', 'MED')} />
                  <CheckField {...check('unchangedNextHop', 'Next hop')} />
                </Group>
              )}
            </OptionGroup>

            <OptionGroup
              legend={`Default route and conditions, ${label}`}
              keys={['defaultOriginate', 'advertiseMap', 'existMap', 'nonExistMap']}
              {...groupOf}
            >
              <CheckField
                {...check('defaultOriginate', 'Announce a default route')}
                hint="Tells the neighbor to send all traffic without a better route here, even if this router has no default route itself."
              />
              {value.defaultOriginate && (
                <PolicyNameField
                  label="Route map for the default route"
                  node="route-map"
                  ifMissing="Until there is one, the default route is not announced."
                  {...text('defaultOriginateRouteMap', 'none')}
                  hint="Announces it only while a route exists that the route map permits."
                />
              )}
              <PolicyNameField
                label="Only announce under a condition"
                node="route-map"
                {...text('advertiseMap', 'none')}
                error={conditions > 0 && !advertises && 'Choose the route map for the routes that depend on it.'}
                hint="A route map with the routes that depend on others. For example, a second provider only gets your network while the first one is down."
              />
              <SimpleGrid cols={COLUMNS} spacing="xs">
                <PolicyNameField
                  label="If these routes exist"
                  node="route-map"
                  {...text('existMap', 'none')}
                  error={conditionError}
                />
                <PolicyNameField label="If these routes are missing" node="route-map" {...text('nonExistMap', 'none')} />
              </SimpleGrid>
            </OptionGroup>

            <OptionGroup
              legend={`More filters, ${label}`}
              keys={[
                'asPathListIn',
                'asPathListOut',
                'accessListIn',
                'accessListOut',
                'unsuppressMap',
                'orfSend',
                'orfReceive',
              ]}
              {...groupOf}
            >
              <SimpleGrid cols={COLUMNS} spacing="xs">
                <PolicyNameField
                  label="AS path list for receiving"
                  node="as-path-list"
                  ifMissing={NOTHING_PASSES}
                  {...text('asPathListIn', 'none')}
                />
                <PolicyNameField
                  label="AS path list for announcing"
                  node="as-path-list"
                  ifMissing={NOTHING_PASSES}
                  {...text('asPathListOut', 'none')}
                />
                <PolicyNameField
                  label="Access list for receiving"
                  node={isIpv6 ? 'access-list6' : 'access-list'}
                  ifMissing={NOTHING_PASSES}
                  {...text('accessListIn', 'none')}
                  error={numberError(value.accessListIn, 1, 65535)}
                />
                <PolicyNameField
                  label="Access list for announcing"
                  node={isIpv6 ? 'access-list6' : 'access-list'}
                  ifMissing={NOTHING_PASSES}
                  {...text('accessListOut', 'none')}
                  error={numberError(value.accessListOut, 1, 65535)}
                />
              </SimpleGrid>
              <PolicyNameField
                label="Route map for routes in a summary"
                node="route-map"
                ifMissing="Until there is one, it does nothing."
                {...text('unsuppressMap', 'none')}
                hint="Announces the networks that it permits to this neighbor, although a summary hides them."
              />
              <Text size="xs" c="dimmed">
                Exchange prefix lists, so that the other side doesn&apos;t send what is filtered anyway:
              </Text>
              <Group gap="md">
                <CheckField {...check('orfSend', 'Send own list')} />
                <CheckField {...check('orfReceive', "Use the neighbor's list")} />
              </Group>
            </OptionGroup>

            <OptionGroup
              legend={`Reflection, communities and more paths, ${label}`}
              keys={[
                'routeReflectorClient',
                'routeServerClient',
                'noStandardCommunities',
                'noExtendedCommunities',
                'addpathAll',
                'addpathPerAs',
              ]}
              {...groupOf}
            >
              <CheckField
                {...check('routeReflectorClient', 'Route reflector client')}
                error={errors.reflectorClient}
                hint="Passes on routes between neighbors in your own AS, so that not all of them need a session with each other."
              />
              <CheckField
                {...check('routeServerClient', 'Route server client')}
                hint="Passes on routes between external neighbors without showing up in the path, as at an internet exchange."
              />
              <CheckField {...check('noStandardCommunities', "Don't send standard communities")} />
              <CheckField {...check('noExtendedCommunities', "Don't send extended communities")} />
              <CheckField
                {...check('addpathAll', 'Announce all paths')}
                hint="Not only the best one for each network."
              />
              <CheckField
                {...check('addpathPerAs', 'Announce the best path of each AS')}
                error={errors.addpathPerAs}
              />
            </OptionGroup>
          </>
        )}
      </Stack>
    </Fieldset>
  )
}
