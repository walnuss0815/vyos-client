import { SimpleGrid, Stack } from '@mantine/core'
import { useVrfNames } from '../../hooks/useVrfNames'
import { BGP_FAMILIES, type BgpFamilyInfo } from '../../lib/bgpForm'
import {
  bgpLeakingsToOps,
  leakingConflict,
  routeTargetError,
  type BgpLeaking,
  type BgpLeakings,
} from '../../lib/bgpNetworkForm'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import type { QueuedNode } from '../../lib/queuedRows'
import CheckField from '../CheckField'
import ListField from '../ListField'
import PolicyNameField from '../PolicyNameField'
import SettingsForm from '../SettingsForm'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import OptionGroup from './OptionGroup'

const COLUMNS = { base: 1, xs: 2 }

interface BgpLeakingFormProps {
  root: string[]
  leakings: QueuedNode<BgpLeakings>
}

/** Which routes BGP takes over from other VRFs, and exchanges with VPNs. */
export default function BgpLeakingForm({ root, leakings }: BgpLeakingFormProps) {
  return (
    <SettingsForm<BgpLeakings>
      target="BGP VRF and VPN"
      saved={leakings}
      committed={leakings.committed}
      toOps={(before, after) => bgpLeakingsToOps(root, before, after)}
    >
      {({ values, update }) => (
        <Stack gap="sm">
          {BGP_FAMILIES.map((family) => (
            <LeakingFields
              key={family.key}
              family={family}
              values={values[family.key]}
              onChange={(changed) => update(family.key, changed)}
            />
          ))}
        </Stack>
      )}
    </SettingsForm>
  )
}

interface LeakingFieldsProps {
  family: BgpFamilyInfo
  values: BgpLeaking
  onChange: (values: BgpLeaking) => void
}

function LeakingFields({ family: { label }, values, onChange }: LeakingFieldsProps) {
  const vrfNames = useVrfNames()
  const field = <K extends keyof BgpLeaking>(key: K) => ({
    value: values[key],
    onChange: (value: BgpLeaking[K]) => onChange({ ...values, [key]: value }),
  })
  const labelOrSidError = (value: string, from: number) =>
    value.trim() && value.trim() !== 'auto' && numberError(value, from, 1048575)
      ? `Enter a number from ${from} to 1048575, or auto.`
      : undefined
  const both = values.targetsBoth.trim()

  return (
    <OptionGroup
      legend={`${label} routes`}
      values={values}
      keys={Object.keys(values) as (keyof BgpLeaking)[]}
    >
      <SimpleGrid cols={COLUMNS} spacing="xs">
        <ListField
          label="Take over routes from VRFs"
          placeholder="none"
          suggestions={['default', ...vrfNames]}
          {...field('importVrfs')}
          error={leakingConflict(values)}
          hint="Their BGP routes, so that devices here can reach networks there. default is the router outside of any VRF. Each of them needs BGP."
        />
        <PolicyNameField
          label="Route map for them"
          node="route-map"
          {...field('importVrfRouteMap')}
          hint="Decides which routes are taken over. Older versions of VyOS don't have this option."
        />
      </SimpleGrid>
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
          error={routeTargetError(values.routeDistinguisher, false)}
          hint="Keeps the same networks of different customers apart. Needs a router ID in the settings."
        />
        <TextField
          label="Route targets"
          placeholder="64512:100"
          {...field('targetsBoth')}
          error={
            both && (values.targetsImport.trim() || values.targetsExport.trim())
              ? 'Not possible together with the targets for one direction.'
              : routeTargetError(values.targetsBoth)
          }
          hint="Say which VPN a route belongs to: added to announced routes, and wanted in received ones."
        />
        <TextField
          label="Route targets, only wanted"
          placeholder="none"
          {...field('targetsImport')}
          error={routeTargetError(values.targetsImport)}
        />
        <TextField
          label="Route targets, only added"
          placeholder="none"
          {...field('targetsExport')}
          error={routeTargetError(values.targetsExport)}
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
          error={labelOrSidError(values.sid, 1)}
        />
      </SimpleGrid>
      <CheckField label="An MPLS label for each next hop" {...field('labelPerNexthop')} />
    </OptionGroup>
  )
}
