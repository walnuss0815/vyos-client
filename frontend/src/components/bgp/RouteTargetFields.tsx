import { SimpleGrid } from '@mantine/core'
import type { EvpnVni } from '../../lib/bgpEvpnForm'
import { routeTargetError } from '../../lib/bgpNetworkForm'
import ListField from '../ListField'
import TextField from '../TextField'

type Values = Pick<EvpnVni, 'rd' | 'targetsBoth' | 'targetsImport' | 'targetsExport'>

interface RouteTargetFieldsProps {
  values: Values
  onChange: (changed: Partial<Values>) => void
  /** Why VyOS rejects them all. */
  error?: string
}

/** What identifies the routes of EVPN, or of one network in it. */
export default function RouteTargetFields({ values, onChange, error }: RouteTargetFieldsProps) {
  const targets = (key: 'targetsBoth' | 'targetsImport' | 'targetsExport') => ({
    placeholder: 'automatic',
    value: values[key],
    onChange: (value: string[]) => onChange({ [key]: value }),
    check: (target: string) => routeTargetError(target, false),
    error: values[key].length > 0 && error,
  })
  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
      <TextField
        label="Route distinguisher"
        placeholder="automatic"
        value={values.rd}
        onChange={(rd) => onChange({ rd })}
        error={routeTargetError(values.rd, false) ?? (values.rd.trim() && error)}
        hint="Tells the same addresses in different networks apart. The automatic one contains the router ID."
      />
      <ListField
        label="Route targets"
        {...targets('targetsBoth')}
        hint="Added to announced routes, and wanted in received ones. The automatic one is the AS number and the VNI, so set it if the routers have different AS numbers."
      />
      <ListField label="Route targets, only wanted" {...targets('targetsImport')} />
      <ListField label="Route targets, only added" {...targets('targetsExport')} />
    </SimpleGrid>
  )
}
