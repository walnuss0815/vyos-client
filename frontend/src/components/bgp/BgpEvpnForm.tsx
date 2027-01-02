import { Alert, SimpleGrid, Stack, Text } from '@mantine/core'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useRoutesAdvice } from '../../hooks/useRoutesAdvice'
import {
  announcesRoutes,
  bgpEvpnToOps,
  blankEvpnVni,
  missingForEvpn,
  parseBgpEvpn,
  stopsAnnouncing,
  type BgpEvpn,
} from '../../lib/bgpEvpnForm'
import { inVrf, ROUTER_PROTOCOLS, vrfOf } from '../../lib/bgpForm'
import { routeTargetError, siteOfOriginError } from '../../lib/bgpNetworkForm'
import { asString, child } from '../../lib/configTree'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf, updateAll, type FormState } from '../../lib/formFields'
import type { QueuedNode } from '../../lib/queuedRows'
import { LARGEST_VNI } from '../../lib/overlayForm'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import FlagSelectField from '../FlagSelectField'
import ListField from '../ListField'
import LoadError from '../LoadError'
import OptionalFieldset from '../OptionalFieldset'
import PolicyNameField from '../PolicyNameField'
import SettingsForm from '../SettingsForm'
import TextField from '../TextField'
import MissingSteps from './MissingSteps'
import OptionGroup from './OptionGroup'
import RouteTargetFields from './RouteTargetFields'

const COLUMNS = { base: 1, xs: 2 }

interface BgpEvpnFormProps {
  root: string[]
  evpn: QueuedNode<BgpEvpn>
}

/** The networks and routes that this router announces with EVPN. */
export default function BgpEvpnForm({ root, evpn }: BgpEvpnFormProps) {
  const vrf = vrfOf(root)
  const protocols = useQueuedConfig('protocols')
  const interfaces = useQueuedConfig('interfaces')
  const vrfs = useQueuedConfig('vrf')
  const router = protocols.node(
    (node) => ({ hasBgp: child(node, 'bgp') !== undefined, evpn: parseBgpEvpn(node) }),
    ROUTER_PROTOCOLS,
  )
  const { vni: vrfVni } = vrfs.node(
    (node) => ({ vni: asString(child(['name', vrf].reduce(child, node), 'vni')) ?? '' }),
    ['vrf'],
  )
  const { tree } = interfaces.node((tree) => ({ tree }), ['interfaces'])
  const sources = [protocols, interfaces, vrfs]
  const isLoaded = sources.every(({ loaded }) => loaded)
  const advice = useRoutesAdvice(root)

  return (
    <SettingsForm<BgpEvpn>
      target={`BGP EVPN${inVrf(root)}`}
      saved={evpn}
      committed={evpn.committed}
      toOps={(before, after) => bgpEvpnToOps(root, before, after)}
      long
    >
      {(form) => {
        const { values, submitted, update } = form
        const field = fieldOf(form)
        const needsAll = values.advertiseAll ? undefined : 'Only possible if all VXLAN networks are announced.'
        const announcesInVrf = vrf !== '' && router.hasBgp

        return (
          <Stack gap="sm">
            {sources.some(({ isError, loaded }) => isError && !loaded) && (
              <LoadError>Failed to load the rest of the configuration, so it is not known what EVPN still needs.</LoadError>
            )}
            {(!vrf || values.advertiseAll || (protocols.loaded && !router.hasBgp)) && (
              <CheckField
                label="Announce all VXLAN networks of this router"
                {...field('advertiseAll')}
                error={
                  values.advertiseAll && announcesInVrf ? 'Only possible in the BGP of the router itself.' : undefined
                }
                hint="Tells the neighbors with EVPN routes which networks and devices are here, so that all of them look like one switch."
              />
            )}
            {vrf && <VrfRoutes {...form} />}
            {isLoaded && (
              <MissingSteps
                title="EVPN still needs"
                steps={missingForEvpn(values, {
                  root,
                  interfaces: tree,
                  vrfVni,
                  routerAdvertises: router.evpn.advertiseAll,
                })}
              />
            )}

            {(!vrf || values.advertiseAll || values.vnis.length > 0) && (
              <OptionalFieldset legend="Single networks" empty={values.vnis.length === 0}>
                <EntriesField
                  legend="Networks with settings of their own"
                  entryName="network"
                  entries={values.vnis}
                  onChange={(vnis) => update('vnis', vnis)}
                  blank={blankEvpnVni}
                >
                  {(network, change, isNew) => (
                    <Stack gap="xs">
                      <EntryNameField
                        label="Network number (VNI)"
                        names={values.vnis.map(({ vni }) => vni)}
                        value={network.vni}
                        onChange={(vni) => change({ vni })}
                        isNew={isNew}
                        submitted={submitted}
                        placeholder="100"
                        check={(vni) => numberError(vni, 1, LARGEST_VNI)}
                        hint="The number of a VXLAN interface."
                      />
                      <RouteTargetFields values={network} onChange={change} error={needsAll} />
                      <CheckField
                        label="Announce the addresses of this router here"
                        value={network.advertiseSvi}
                        onChange={(advertiseSvi) => change({ advertiseSvi })}
                      />
                      <CheckField
                        label="Announce this router as the gateway here"
                        value={network.advertiseGateway}
                        onChange={(advertiseGateway) => change({ advertiseGateway })}
                      />
                    </Stack>
                  )}
                </EntriesField>
              </OptionalFieldset>
            )}

            <OptionGroup
              legend={vrf ? 'Identification of the routes' : 'Identification of the routes and gateways'}
              values={values}
              keys={[
                'rd',
                'targetsBoth',
                'targetsImport',
                'targetsExport',
                'targetsAutomatic',
                'siteOfOrigin',
                'advertiseSvi',
                'advertiseGateway',
                'primaryAddress',
              ]}
            >
              <RouteTargetFields values={values} onChange={updateAll<BgpEvpn>(update)} />
              <CheckField
                label="Automatic targets as in RFC 8365"
                {...field('targetsAutomatic')}
                hint="Another form of the automatic targets, which routers of some makers expect. The same on all routers."
              />
              {(!vrf || values.advertiseAll || values.siteOfOrigin) && (
                <TextField
                  label="Site of origin"
                  placeholder="none"
                  {...field('siteOfOrigin')}
                  error={siteOfOriginError(values.siteOfOrigin)}
                  hint="The same on all routers of one site, such as 64512:1. They then ignore each other's device addresses."
                />
              )}
              <CheckField
                label="Announce the addresses of this router in all networks"
                {...field('advertiseSvi')}
                hint="Those of its bridges, so that devices elsewhere reach them without asking everywhere."
              />
              <CheckField
                label="Announce this router as the gateway of all networks"
                {...field('advertiseGateway')}
                hint="Not if several routers have the same gateway address."
              />
              {vrf && (
                <TextField
                  label="Primary address"
                  placeholder="automatic"
                  {...field('primaryAddress')}
                  error={ipAddressError(values.primaryAddress, 'IPv4')}
                  hint="Where others send the traffic for the routes of this router, if two routers share one VXLAN address. The VRF needs a number (VNI) first."
                />
              )}
            </OptionGroup>

            <OptionGroup
              legend="Broadcasts and devices on two routers"
              values={values}
              keys={[
                'floodingOff',
                'floodingReplicate',
                'noEadReceive',
                'noEadSend',
                'eadLimit',
                'eadTargets',
              ]}
            >
              <FlagSelectField
                label="Broadcasts and unknown addresses"
                choices={{ 'Send a copy to each router': ['floodingReplicate'], "Don't send them": ['floodingOff'] }}
                values={{ floodingReplicate: values.floodingReplicate, floodingOff: values.floodingOff }}
                onChange={updateAll(update)}
                empty="Default (a copy to each router)"
              />
              <Text size="xs" c="dimmed">
                For devices that are connected to two routers at the same time (multihoming):
              </Text>
              <CheckField
                label="Use a router before it has announced the single network"
                {...field('noEadReceive')}
                hint="For routers that only announce the connection as a whole."
              />
              <CheckField label="Only announce the connection as a whole" {...field('noEadSend')} />
              <SimpleGrid cols={COLUMNS} spacing="xs">
                <TextField
                  label="Networks in each announcement"
                  inputMode="numeric"
                  placeholder="automatic"
                  {...field('eadLimit')}
                  error={numberError(values.eadLimit, 1, 1000)}
                />
                <ListField
                  label="Route targets of the connection"
                  placeholder="automatic"
                  {...field('eadTargets')}
                  check={(target) => routeTargetError(target, false)}
                />
              </SimpleGrid>
            </OptionGroup>

            {!vrf && announcesRoutes(values) && <VrfRoutes {...form} />}
            {stopsAnnouncing(evpn.committed, values) && (
              <Alert color="red" py="xs">
                After the commit, other routers no longer get networks from here with EVPN, and their routes to them are
                gone{advice}
              </Alert>
            )}
          </Stack>
        )
      }}
    </SettingsForm>
  )
}

/** The routes of a VRF, which others then reach through its own VXLAN. */
function VrfRoutes(form: FormState<BgpEvpn>) {
  const { values } = form
  const field = fieldOf(form)
  return (
    <OptionGroup
      legend="Routes of this VRF"
      values={values}
      keys={['advertiseIpv4', 'advertiseIpv6', 'defaultIpv4', 'defaultIpv6']}
    >
      <Text size="xs" c="dimmed">
        Other routers can then reach the networks of this VRF through a VXLAN of its own.
      </Text>
      {(
        [
          ['IPv4', 'advertiseIpv4', 'advertiseIpv4RouteMap', 'defaultIpv4'],
          ['IPv6', 'advertiseIpv6', 'advertiseIpv6RouteMap', 'defaultIpv6'],
        ] as const
      ).map(([label, routes, routeMap, defaultRoute]) => (
        <SimpleGrid key={label} cols={COLUMNS} spacing="xs">
          <Stack gap="xs">
            <CheckField
              label={`Announce the ${label} routes of BGP`}
              {...field(routes)}
              hint={`All ${label} networks and redistributed routes of this VRF.`}
            />
            <CheckField label={`Announce an ${label} default route`} {...field(defaultRoute)} />
          </Stack>
          {values[routes] && (
            <PolicyNameField
              label={`Route map for ${label}`}
              node="route-map"
              ifMissing="Create it before you rely on it."
              {...field(routeMap)}
              hint="Decides which routes are announced, and can change them."
            />
          )}
        </SimpleGrid>
      ))}
    </OptionGroup>
  )
}
