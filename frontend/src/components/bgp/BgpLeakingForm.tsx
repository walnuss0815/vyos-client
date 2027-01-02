import { Alert, SimpleGrid, Stack, Text } from '@mantine/core'
import { useBgpByVrf } from '../../hooks/useBgpByVrf'
import { useIsSince } from '../../hooks/useIsSince'
import { useRoutesAdvice } from '../../hooks/useRoutesAdvice'
import { useVrfChoices } from '../../hooks/useVrfNames'
import { BGP_FAMILIES, inVrf, vrfOf, type BgpFamily, type BgpFamilyInfo } from '../../lib/bgpForm'
import {
  bgpLeakingsToOps,
  leakingConflict,
  routeTargetError,
  type BgpLeaking,
  type BgpLeakings,
} from '../../lib/bgpNetworkForm'
import { importedError, importError, lostImports, missingForImport, ROUTER } from '../../lib/bgpVrfRoutes'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf, missingError, type HasField } from '../../lib/formFields'
import type { QueuedNode } from '../../lib/queuedRows'
import CheckField from '../CheckField'
import Fieldset from '../Fieldset'
import ListField from '../ListField'
import LoadError from '../LoadError'
import PolicyNameField from '../PolicyNameField'
import LocatorField, { LocatorNote } from '../routing/LocatorField'
import SettingsForm from '../SettingsForm'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import MissingSteps from './MissingSteps'
import OptionGroup from './OptionGroup'

const COLUMNS = { base: 1, xs: 2 }

interface BgpLeakingFormProps {
  root: string[]
  leakings: QueuedNode<BgpLeakings>
}

/** Which routes BGP takes over from other VRFs, and exchanges with VPNs. */
export default function BgpLeakingForm({ root, leakings }: BgpLeakingFormProps) {
  const vrf = vrfOf(root)
  const choices = useVrfChoices()
  const { bgps, loaded, isError } = useBgpByVrf()
  const advice = useRoutesAdvice(root)
  // When this changed exactly is not known.
  const usesOwnLocator = useIsSince(2026, 12)
  const own = vrf || ROUTER

  function checkSource(name: string) {
    if (name === own) return 'This is where the routes go.'
    return missingError(name, choices, 'VRF')
  }

  return (
    <SettingsForm<BgpLeakings>
      target={`BGP VRF and VPN${inVrf(root)}`}
      saved={leakings}
      committed={leakings.committed}
      toOps={(before, after) => bgpLeakingsToOps(root, before, after)}
      long
    >
      {({ values, update, hasField }) => {
        const srv6 = (changed: Partial<BgpLeakings['srv6']>) => update('srv6', { ...values.srv6, ...changed })
        const hasImport = ({ importVrfs, importVrfRouteMap }: BgpLeaking) => importVrfs.length > 0 || importVrfRouteMap !== ''
        const sources = (choices ?? []).filter((name) => name !== own)
        const lost = lostImports(leakings.committed, values)
        const steps = BGP_FAMILIES.flatMap(({ key }) =>
          missingForImport(bgps, own, key, values[key].importVrfs),
        )
        return (
          <Stack gap="sm">
            {isError && (
              <LoadError>Failed to load the BGP of the other VRFs, so nothing is checked against it.</LoadError>
            )}
            {(sources.length > 0 || BGP_FAMILIES.some(({ key }) => hasImport(values[key]))) && (
              <Fieldset legend="Routes from other VRFs">
                <Stack gap="xs">
                  <Text size="xs" c="dimmed">
                    Devices in different VRFs can&apos;t reach each other. To connect{' '}
                    {vrf ? `VRF ${vrf} and another one` : 'a VRF and the networks outside of it'}, both sides have to
                    take over the BGP routes of the other one. Each side brings its networks into BGP with the source
                    &quot;connected&quot; under Redistribution. The firewall still decides what may pass.
                  </Text>
                  {BGP_FAMILIES.map(({ key }) => (
                    <ImportFields
                      key={key}
                      family={key}
                      sources={sources}
                      check={checkSource}
                      values={values[key]}
                      onChange={(changed) => update(key, changed)}
                      hasField={hasField}
                      error={leakingConflict(values[key]) ?? importError(bgps, key, values[key].importVrfs)}
                    />
                  ))}
                  {loaded && <MissingSteps title="Not all devices can reach each other yet" steps={steps} />}
                </Stack>
              </Fieldset>
            )}
            {BGP_FAMILIES.map((family) => (
              <VpnFields
                key={family.key}
                family={family}
                values={values[family.key]}
                onChange={(changed) => update(family.key, changed)}
                hasField={hasField}
                importedError={importedError(bgps, family.key, own)}
                hasOwnSid={values.srv6.sid.trim() !== ''}
              />
            ))}
            <OptionGroup legend="SRv6 instead of MPLS" values={values.srv6} keys={['locator', 'sid']}>
              <SimpleGrid cols={COLUMNS} spacing="xs">
                <LocatorField
                  placeholder={vrf ? "as in the router's BGP" : undefined}
                  hint={
                    vrf
                      ? `The IPv6 prefix that this VRF makes its segments from.${usesOwnLocator ? '' : " This version of VyOS may ignore it and always use the locator of the router's BGP."}`
                      : undefined
                  }
                  value={values.srv6.locator}
                  onChange={(locator) => srv6({ locator })}
                />
                <SuggestField
                  label="SRv6 segment for all routes"
                  placeholder="none"
                  suggestions={['auto']}
                  value={values.srv6.sid}
                  onChange={(sid) => srv6({ sid })}
                  error={labelOrSidError(values.srv6.sid, 1)}
                  hint="One segment for IPv4 and IPv6 together."
                />
              </SimpleGrid>
              <LocatorNote />
            </OptionGroup>
            {lost.length > 0 && (
              <Alert color="red" py="xs">
                After the commit, {lost.join(' and ')} are gone{advice}
              </Alert>
            )}
          </Stack>
        )
      }}
    </SettingsForm>
  )
}

const labelOrSidError = (value: string, from: number) =>
  value.trim() && value.trim() !== 'auto' && numberError(value, from, 1048575)
    ? `Enter a number from ${from} to 1048575, or auto.`
    : undefined

interface LeakingProps {
  values: BgpLeaking
  onChange: (values: BgpLeaking) => void
  hasField: HasField
}

const leakingField = ({ values, onChange, hasField }: LeakingProps) =>
  fieldOf<BgpLeaking>({ values, update: (key, value) => onChange({ ...values, [key]: value }), hasField })

interface ImportFieldsProps extends LeakingProps {
  family: BgpFamily
  /** The VRFs to choose from. */
  sources: string[]
  check: (source: string) => string | undefined
  error?: string
}

function ImportFields({ family, sources, check, error, ...props }: ImportFieldsProps) {
  const field = leakingField(props)
  const label = family === 'ipv4' ? 'IPv4' : 'IPv6'
  return (
    <SimpleGrid cols={COLUMNS} spacing="xs">
      <ListField
        label={`${label} routes from`}
        placeholder="none"
        suggestions={sources}
        {...field('importVrfs')}
        check={check}
        error={error}
        hint={sources.includes(ROUTER) ? 'default is the router outside of any VRF.' : undefined}
      />
      <PolicyNameField
        label={`Route map for ${label}`}
        node="route-map"
        {...field('importVrfRouteMap')}
        hint="Decides which routes are taken over. Without one, all of them are, also a default route."
      />
    </SimpleGrid>
  )
}

const VPN_KEYS: (keyof BgpLeaking)[] = [
  'importVpn',
  'exportVpn',
  'importRouteMap',
  'exportRouteMap',
  'routeDistinguisher',
  'targetsBoth',
  'targetsImport',
  'targetsExport',
  'label',
  'labelPerNexthop',
  'nexthop',
  'sid',
]

interface VpnFieldsProps extends LeakingProps {
  family: BgpFamilyInfo
  /** Why the routes can't have a distinguisher or targets. */
  importedError?: string
  /** Whether there is a segment for both families. */
  hasOwnSid: boolean
}

function VpnFields({ family: { label }, importedError, hasOwnSid, ...props }: VpnFieldsProps) {
  const field = leakingField(props)
  const { values } = props
  const both = values.targetsBoth.trim()

  return (
    <OptionGroup legend={`VPNs, ${label}`} values={values} keys={VPN_KEYS}>
      <Text size="xs" c="dimmed">
        For routers of a provider, whose customers each have a VRF. Set it up in the BGP of the VRF. The neighbors that
        get the routes are in the BGP of the router itself, with {label} VPN routes.
      </Text>
      <CheckField
        label="Accept routes from VPNs"
        {...field('importVpn')}
        hint="Those whose target is in the list below. For providers with MPLS or SRv6."
      />
      <CheckField label="Announce routes to VPNs" {...field('exportVpn')} />
      <SimpleGrid cols={COLUMNS} spacing="xs">
        <PolicyNameField label="Route map for routes from VPNs" node="route-map" {...field('importRouteMap')} />
        <PolicyNameField label="Route map for routes to VPNs" node="route-map" {...field('exportRouteMap')} />
        <TextField
          label="Route distinguisher"
          placeholder="64512:100"
          {...field('routeDistinguisher')}
          error={routeTargetError(values.routeDistinguisher, false) ?? (values.routeDistinguisher.trim() && importedError)}
          hint="Keeps the same networks of different customers apart. Needs a router ID in the settings."
        />
        <TextField
          label="Route targets"
          placeholder="64512:100"
          {...field('targetsBoth')}
          error={
            both && (values.targetsImport.trim() || values.targetsExport.trim())
              ? 'Not possible together with the targets for one direction.'
              : (routeTargetError(values.targetsBoth) ?? (both && importedError))
          }
          hint="Say which VPN a route belongs to: added to announced routes, and wanted in received ones."
        />
        <TextField
          label="Route targets, only wanted"
          placeholder="none"
          {...field('targetsImport')}
          error={routeTargetError(values.targetsImport) ?? (values.targetsImport.trim() && importedError)}
        />
        <TextField
          label="Route targets, only added"
          placeholder="none"
          {...field('targetsExport')}
          error={routeTargetError(values.targetsExport) ?? (values.targetsExport.trim() && importedError)}
        />
        <SuggestField
          label="MPLS label"
          placeholder="none"
          suggestions={['auto']}
          {...field('label')}
          error={labelOrSidError(values.label, 0)}
        />
        <TextField
          label="Next hop for VPNs"
          placeholder="automatic"
          {...field('nexthop')}
          error={ipAddressError(values.nexthop)}
        />
        <SuggestField
          label="SRv6 segment"
          placeholder="none"
          suggestions={['auto']}
          {...field('sid')}
          error={
            values.sid.trim() && hasOwnSid
              ? 'Not possible together with the segment for all routes.'
              : labelOrSidError(values.sid, 1)
          }
        />
      </SimpleGrid>
      <CheckField label="An MPLS label for each next hop" {...field('labelPerNexthop')} />
    </OptionGroup>
  )
}
