import { SimpleGrid, Stack } from '@mantine/core'
import { useIsSince } from '../../hooks/useIsSince'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf, missingError, type FormState } from '../../lib/formFields'
import type { PolicyNode } from '../../lib/policyParse'
import { distinguisherError, EARLY_EVPN_ROUTE_TYPES, EVPN_ROUTE_LABELS, EVPN_ROUTE_TYPES, isBlank, type RouteMapRuleValues } from '../../lib/routeMapForm'
import CheckField from '../CheckField'
import InterfaceField from '../InterfaceField'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import VrfField from '../VrfField'

export interface RouteMapGroupsProps extends FormState<RouteMapRuleValues> {
  /** The lists that exist, see usePolicyNames. */
  names: (node: PolicyNode) => string[]
}

const RPKI_STATES = { options: ['valid', 'invalid', 'notfound'], labels: { notfound: 'not found' } }

/** The less common conditions of a route map rule. */
export default function RouteMapMatchGroups({ names, ...form }: RouteMapGroupsProps) {
  const { values } = form
  const field = fieldOf(form)
  const hasAllTypes = useIsSince(2026, 5)
  const areEmpty = (...keys: (keyof RouteMapRuleValues)[]) => keys.every((key) => isBlank(values[key]))

  return (
    <>
      <OptionalFieldset
        legend="Match by access list or length"
        empty={areEmpty('matchAccessList', 'matchAccessList6', 'matchPrefixLength', 'matchPrefixLength6')}
      >
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <SuggestField
            label="IPv4 access list"
            inputMode="numeric"
            placeholder="any"
            suggestions={names('access-list')}
            {...field('matchAccessList')}
            hint="A prefix list can do the same and is easier to read."
          />
          <SuggestField
            label="IPv6 access list"
            placeholder="any"
            suggestions={names('access-list6')}
            {...field('matchAccessList6')}
          />
          <TextField
            label="IPv4 length"
            inputMode="numeric"
            placeholder="any"
            {...field('matchPrefixLength')}
            error={numberError(values.matchPrefixLength, 0, 32)}
            hint="24 stands for all /24 networks. The lengths only work for what the router puts into its own routing table (System > IP Options). BGP and OSPF ignore the condition, so that the rule matches every route there: use a prefix list."
          />
          <TextField
            label="IPv6 length"
            inputMode="numeric"
            placeholder="any"
            {...field('matchPrefixLength6')}
            error={numberError(values.matchPrefixLength6, 0, 128)}
          />
        </SimpleGrid>
      </OptionalFieldset>

      <OptionalFieldset
        legend="Match by next hop"
        empty={areEmpty(
          'matchNextHop',
          'matchNextHopPrefixList',
          'matchNextHopAccessList',
          'matchNextHopLength',
          'matchNextHopType',
          'matchNextHop6',
          'matchNextHopPrefixList6',
          'matchNextHopAccessList6',
          'matchNextHopType6',
        )}
      >
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="IPv4 next hop"
            placeholder="192.0.2.1"
            {...field('matchNextHop')}
            error={ipAddressError(values.matchNextHop, 'IPv4')}
            hint="The router that the route leads to. Only BGP knows this condition."
          />
          <TextField
            label="IPv6 next hop"
            placeholder="2001:db8::1"
            {...field('matchNextHop6')}
            error={ipAddressError(values.matchNextHop6, 'IPv6')}
          />
          <SuggestField
            label="Next hop in IPv4 prefix list"
            placeholder="any"
            suggestions={names('prefix-list')}
            {...field('matchNextHopPrefixList')}
            hint="The list has to permit the address of the next hop, which counts as a /32 network."
          />
          <SuggestField
            label="Next hop in IPv6 prefix list"
            placeholder="any"
            suggestions={names('prefix-list6')}
            {...field('matchNextHopPrefixList6')}
            error={missingError(values.matchNextHopPrefixList6.trim(), names('prefix-list6'), 'IPv6 prefix list')}
          />
          <SuggestField
            label="Next hop in IPv4 access list"
            inputMode="numeric"
            placeholder="any"
            suggestions={names('access-list')}
            {...field('matchNextHopAccessList')}
          />
          <SuggestField
            label="Next hop in IPv6 access list"
            placeholder="any"
            suggestions={names('access-list6')}
            {...field('matchNextHopAccessList6')}
            error={missingError(values.matchNextHopAccessList6.trim(), names('access-list6'), 'IPv6 access list')}
          />
          <SelectField
            label="Kind of IPv4 next hop"
            options={['blackhole']}
            labels={{ blackhole: 'none, traffic is dropped' }}
            empty="any"
            {...field('matchNextHopType')}
          />
          <SelectField
            label="Kind of IPv6 next hop"
            options={['blackhole']}
            labels={{ blackhole: 'none, traffic is dropped' }}
            empty="any"
            {...field('matchNextHopType6')}
          />
          <TextField
            label="Length of the next hop"
            inputMode="numeric"
            placeholder="any"
            {...field('matchNextHopLength')}
            error={numberError(values.matchNextHopLength, 0, 32)}
            hint="Only for what the router puts into its own routing table. BGP and OSPF ignore the condition, so that the rule matches every route there."
          />
        </SimpleGrid>
      </OptionalFieldset>

      <OptionalFieldset
        legend="Match by neighbor, interface or VRF"
        empty={areEmpty(
          'matchPeer',
          'matchSourcePeer',
          'matchSourcePrefixList',
          'matchSourceAccessList',
          'matchInterface',
          'matchSourceVrf',
        )}
      >
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="BGP neighbor"
            placeholder="192.0.2.1"
            {...field('matchPeer')}
            error={ipAddressError(values.matchPeer)}
            hint="The neighbor that the route comes from or goes to. 0.0.0.0 stands for routes of this router itself."
          />
          <TextField
            label="Learned from neighbor"
            placeholder="192.0.2.1"
            {...field('matchSourcePeer')}
            error={/\s/.test(values.matchSourcePeer.trim()) && 'Leave out the spaces.'}
            hint="When a route is sent on: the neighbor that it came from. Also takes the name of a peer group or an interface."
          />
          <SuggestField
            label="Sender in IPv4 prefix list"
            placeholder="any"
            suggestions={names('prefix-list')}
            {...field('matchSourcePrefixList')}
            hint="The list has to permit the address of the BGP neighbor that has sent the route."
          />
          <SuggestField
            label="Sender in access list"
            inputMode="numeric"
            placeholder="any"
            suggestions={names('access-list')}
            {...field('matchSourceAccessList')}
          />
          <InterfaceField
            label="Interface"
            placeholder="any"
            {...field('matchInterface')}
            hint="The interface that the route leads to."
          />
          <VrfField
            label="From VRF"
            placeholder="any"
            {...field('matchSourceVrf')}
            hint="For routes that BGP takes over from another VRF. default is the one without a name."
          />
        </SimpleGrid>
      </OptionalFieldset>

      <OptionalFieldset
        legend="Match by other communities"
        empty={areEmpty('matchLargeCommunity', 'matchExtendedCommunity')}
      >
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <SuggestField
            label="Large community list"
            placeholder="any"
            suggestions={names('large-community-list')}
            {...field('matchLargeCommunity')}
            error={missingError(values.matchLargeCommunity.trim(), names('large-community-list'), 'large community list')}
          />
          <SuggestField
            label="Extended community list"
            placeholder="any"
            suggestions={names('extcommunity-list')}
            {...field('matchExtendedCommunity')}
            error={missingError(values.matchExtendedCommunity.trim(), names('extcommunity-list'), 'extended community list')}
          />
        </SimpleGrid>
      </OptionalFieldset>

      <OptionalFieldset legend="Match by RPKI" empty={areEmpty('matchRpki', 'matchRpkiCommunity')}>
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <SelectField
            label="Result of the check"
            {...RPKI_STATES}
            empty="any"
            {...field('matchRpki')}
            hint="RPKI knows which AS may announce a network. invalid means that only another one may, and not found that nobody has said. The router needs an RPKI server for it."
          />
          <SelectField
            label="Result from a neighbor"
            {...RPKI_STATES}
            empty="any"
            {...field('matchRpkiCommunity')}
            hint="What a neighbor in the same AS has found out and sends as an extended community."
          />
        </SimpleGrid>
      </OptionalFieldset>

      <OptionalFieldset
        legend="Match EVPN routes"
        empty={areEmpty('matchEvpnType', 'matchEvpnVni', 'matchEvpnDistinguisher', 'matchEvpnDefault')}
      >
        <Stack gap="xs">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <SelectField
              label="Kind of route"
              options={hasAllTypes ? Object.keys(EVPN_ROUTE_TYPES) : EARLY_EVPN_ROUTE_TYPES}
              labels={EVPN_ROUTE_LABELS}
              empty="any"
              {...field('matchEvpnType')}
              hint="EVPN connects switched networks of several places with VXLAN."
            />
            <TextField
              label="VXLAN network (VNI)"
              inputMode="numeric"
              placeholder="any"
              {...field('matchEvpnVni')}
              error={numberError(values.matchEvpnVni, 0, 16777214)}
            />
            <TextField
              label="Route distinguisher"
              placeholder="64512:100"
              {...field('matchEvpnDistinguisher')}
              error={distinguisherError(values.matchEvpnDistinguisher)}
            />
          </SimpleGrid>
          <CheckField label="Only the default route (type 5)" {...field('matchEvpnDefault')} />
        </Stack>
      </OptionalFieldset>
    </>
  )
}
