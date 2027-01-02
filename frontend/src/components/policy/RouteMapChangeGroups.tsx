import { SimpleGrid, Stack } from '@mantine/core'
import { useOwnAddresses } from '../../hooks/useOwnAddresses'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf, missingError } from '../../lib/formFields'
import {
  BANDWIDTHS,
  bandwidthError,
  communityError,
  extendedCommunityError,
  isBlank,
  largeCommunityValueError,
  nextHop6Error,
  WELL_KNOWN_COMMUNITIES,
  type RouteMapRuleValues,
} from '../../lib/routeMapForm'
import CheckField from '../CheckField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import type { RouteMapGroupsProps } from './RouteMapMatchGroups'

const MAX_32_BIT = 4294967295

/** The less common changes of a route map rule. */
export default function RouteMapChangeGroups({ names, ...form }: RouteMapGroupsProps) {
  const { values } = form
  const field = fieldOf(form)
  const areEmpty = (...keys: (keyof RouteMapRuleValues)[]) => keys.every((key) => isBlank(values[key]))
  const ownAddresses = useOwnAddresses()
  const own4 = ownAddresses.filter((address) => !address.includes(':'))
  const own6 = ownAddresses.filter((address) => address.includes(':'))

  const removesExtended =
    values.removeExtendedCommunities && "Can't be combined with removing all extended communities."

  return (
    <>
      <OptionalFieldset
        legend="Change the next hop"
        empty={areEmpty('setNextHop', 'setNextHop6', 'setNextHop6Local', 'setNextHop6Peer', 'setNextHop6PreferGlobal')}
      >
        <Stack gap="xs">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <SuggestField
              label="Set IPv4 next hop"
              placeholder="unchanged"
              suggestions={['peer-address', 'unchanged', ...own4]}
              {...field('setNextHop')}
              error={
                !['peer-address', 'unchanged'].includes(values.setNextHop.trim()) &&
                ipAddressError(values.setNextHop, 'IPv4')
              }
              hint="The router that traffic for this route goes to. peer-address is the BGP neighbor, and unchanged keeps the address that came with the route, which BGP often replaces with its own."
            />
            <SuggestField
              label="Set IPv6 next hop"
              placeholder="unchanged"
              suggestions={own6}
              {...field('setNextHop6')}
              error={nextHop6Error(values.setNextHop6, false)}
              hint="The global address."
            />
            <TextField
              label="Set link-local next hop"
              placeholder="fe80::1"
              {...field('setNextHop6Local')}
              error={nextHop6Error(values.setNextHop6Local, true)}
            />
          </SimpleGrid>
          <CheckField label="Use the neighbor as IPv6 next hop" {...field('setNextHop6Peer')} />
          <CheckField
            label="Prefer the global IPv6 address"
            {...field('setNextHop6PreferGlobal')}
            hint="For routes that come with a global and a link-local next hop. BGP takes the link-local one otherwise."
          />
        </Stack>
      </OptionalFieldset>

      <CommunityFields
        {...form}
        names={names}
        legend="Change communities"
        kind="communities"
        listKind="community list"
        node="community-list"
        example="64512:100"
        suggestions={WELL_KNOWN_COMMUNITIES}
        check={communityError}
        add="addCommunities"
        replace="replaceCommunities"
        remove="removeCommunityList"
        removeAll="removeCommunities"
      />
      <CommunityFields
        {...form}
        names={names}
        legend="Change large communities"
        kind="large communities"
        listKind="large community list"
        node="large-community-list"
        example="64512:1:100"
        check={largeCommunityValueError}
        add="addLargeCommunities"
        replace="replaceLargeCommunities"
        remove="removeLargeCommunityList"
        removeAll="removeLargeCommunities"
      />

      <OptionalFieldset
        legend="Change extended communities"
        empty={areEmpty(
          'setRouteTargets',
          'setSitesOfOrigin',
          'setBandwidth',
          'setBandwidthNonTransitive',
          'removeExtendedCommunities',
        )}
      >
        <Stack gap="xs">
          <ListField
            label="Set route targets"
            placeholder="64512:100"
            {...field('setRouteTargets')}
            check={extendedCommunityError}
            error={values.setRouteTargets.length > 0 && removesExtended}
            hint="They decide which VRFs take over the route of a VPN."
          />
          <ListField
            label="Set site of origin"
            placeholder="64512:200"
            {...field('setSitesOfOrigin')}
            check={extendedCommunityError}
            error={values.setSitesOfOrigin.length > 0 && removesExtended}
            hint="Says where a route comes from, so that a place with several lines doesn't get its own routes back."
          />
          <SuggestField
            label="Set bandwidth (Mbit/s)"
            placeholder="1000"
            suggestions={BANDWIDTHS}
            {...field('setBandwidth')}
            error={
              (values.setBandwidth.trim() && (bandwidthError(values.setBandwidth) || removesExtended)) ||
              (values.setBandwidthNonTransitive && !values.setBandwidth.trim() && 'Enter a bandwidth.')
            }
            hint="Lets routers share traffic between several ways by their speed. cumulative is the sum of all ways, and num-multipaths counts them."
          />
          <CheckField label="Keep the bandwidth within the own AS" {...field('setBandwidthNonTransitive')} />
          <CheckField label="Remove all extended communities" {...field('removeExtendedCommunities')} />
        </Stack>
      </OptionalFieldset>

      <OptionalFieldset
        legend="Change how this router uses the route"
        empty={areEmpty('setSource', 'setDistance', 'setTable')}
      >
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <SuggestField
            label="Set source address"
            placeholder="unchanged"
            suggestions={ownAddresses}
            {...field('setSource')}
            error={ipAddressError(values.setSource)}
            hint="The own address that the router uses for its own connections over this route. Only works for what it puts into its routing table (System > IP Options)."
          />
          <TextField
            label="Set distance"
            inputMode="numeric"
            placeholder="unchanged"
            {...field('setDistance')}
            error={numberError(values.setDistance, 1, 255)}
            hint="Of several protocols with the same route, the one with the lowest distance wins. Only for routes from BGP neighbors."
          />
          <TextField
            label="Set routing table"
            inputMode="numeric"
            placeholder="unchanged"
            {...field('setTable')}
            error={numberError(values.setTable, 1, MAX_32_BIT)}
            hint="Puts routes from BGP neighbors into this table instead of the normal one."
          />
        </SimpleGrid>
      </OptionalFieldset>

      <OptionalFieldset
        legend="Change rare BGP attributes"
        empty={areEmpty(
          'setAsPathPrependLast',
          'setOriginatorId',
          'setAggregatorAs',
          'setAggregatorIp',
          'setAtomicAggregate',
        )}
      >
        <Stack gap="xs">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Repeat the last AS"
              inputMode="numeric"
              placeholder="0"
              {...field('setAsPathPrependLast')}
              error={numberError(values.setAsPathPrependLast, 1, 10)}
              hint="How many times the AS number in front of the path is added again, to make it longer."
            />
            <TextField
              label="Set originator"
              placeholder="unchanged"
              {...field('setOriginatorId')}
              error={ipAddressError(values.setOriginatorId, 'IPv4')}
              hint="The router ID of the one that brought the route into the own AS. Route reflectors use it against loops."
            />
            <TextField
              label="Set aggregator AS"
              inputMode="numeric"
              placeholder="unchanged"
              {...field('setAggregatorAs')}
              error={numberError(values.setAggregatorAs, 1, MAX_32_BIT)}
              hint="Who has summed up several networks into this route. Needs the address too."
            />
            <TextField
              label="Set aggregator address"
              placeholder="unchanged"
              {...field('setAggregatorIp')}
              error={ipAddressError(values.setAggregatorIp, 'IPv4')}
            />
          </SimpleGrid>
          <CheckField
            label="Mark as summarized"
            {...field('setAtomicAggregate')}
            hint="Tells others that the path of the single networks got lost (atomic aggregate)."
          />
        </Stack>
      </OptionalFieldset>

      <OptionalFieldset
        legend="Change EVPN and VPN routes"
        empty={areEmpty('setEvpnGateway4', 'setEvpnGateway6', 'setVpnOverGre')}
      >
        <Stack gap="xs">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Set EVPN gateway (IPv4)"
              placeholder="unchanged"
              {...field('setEvpnGateway4')}
              error={ipAddressError(values.setEvpnGateway4, 'IPv4')}
              hint="The gateway inside the overlay network, for routes to IP networks (type 5)."
            />
            <TextField
              label="Set EVPN gateway (IPv6)"
              placeholder="unchanged"
              {...field('setEvpnGateway6')}
              error={ipAddressError(values.setEvpnGateway6, 'IPv6')}
            />
          </SimpleGrid>
          <CheckField
            label="Accept VPN routes over GRE"
            {...field('setVpnOverGre')}
            hint="For layer 3 VPNs whose traffic goes through a GRE tunnel instead of MPLS."
          />
        </Stack>
      </OptionalFieldset>
    </>
  )
}

/** The names of the fields with a certain type of value. */
type KeysOf<T> = { [K in keyof RouteMapRuleValues]: RouteMapRuleValues[K] extends T ? K : never }[keyof RouteMapRuleValues]

interface CommunityFieldsProps extends RouteMapGroupsProps {
  legend: string
  /** What they are, such as "large communities". */
  kind: string
  listKind: string
  node: 'community-list' | 'large-community-list'
  example: string
  suggestions?: string[]
  check: (value: string) => string | undefined
  add: KeysOf<string[]>
  replace: KeysOf<string[]>
  remove: KeysOf<string>
  removeAll: KeysOf<boolean>
}

function CommunityFields({
  legend,
  kind,
  listKind,
  node,
  example,
  suggestions,
  check,
  add,
  replace,
  remove,
  removeAll,
  names,
  ...form
}: CommunityFieldsProps) {
  const field = fieldOf(form)
  const { values } = form
  const adds = values[add].length > 0
  const replaces = values[replace].length > 0
  const removed = values[remove].trim()
  const removesAll = values[removeAll] && `Can't be combined with removing all ${kind}.`

  return (
    <OptionalFieldset legend={legend} empty={!adds && !replaces && !removed && !values[removeAll]}>
      <Stack gap="xs">
        <ListField
          label={`Add ${kind}`}
          placeholder={example}
          suggestions={suggestions}
          {...field(add)}
          check={check}
          error={adds && removesAll}
        />
        <ListField
          label={`Replace all ${kind} with`}
          placeholder={example}
          suggestions={suggestions}
          {...field(replace)}
          check={check}
          error={replaces && (adds ? `Can't be combined with adding ${kind}.` : removesAll)}
        />
        <SuggestField
          label={`Remove those in ${listKind}`}
          placeholder="none"
          suggestions={names(node)}
          {...field(remove)}
          error={
            missingError(removed, names(node), listKind) ??
            (removed && (replaces ? `Can't be combined with replacing all ${kind}.` : removesAll))
          }
        />
        <CheckField label={`Remove all ${kind}`} {...field(removeAll)} />
      </Stack>
    </OptionalFieldset>
  )
}
