import { useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import LoadState from '../../components/LoadState'
import RefreshControl from '../../components/RefreshControl'
import RoutesTable from '../../components/RoutesTable'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useRoutes } from '../../hooks/useRoutes'
import { parseVrfs } from '../../lib/interfaceParse'

const HELP = 'What the router uses now, from all sources. A * marks the best route to its destination.'

export default function LiveRoutesPage() {
  // Those on the router: what is only queued has no routes yet.
  const vrfs = parseVrfs(useQueuedConfig('vrf').data?.data).map(({ name }) => name)
  const [choice, setChoice] = useState('')
  const vrf = vrfs.includes(choice) ? choice : ''
  const { data, isError } = useRoutes(vrf)

  return (
    <>
      <AreaAction>
        <RefreshControl />
      </AreaAction>

      {vrfs.length > 0 && (
        <SelectField label="VRF" options={vrfs} empty="default" value={vrf} onChange={setChoice} maw={400} mb="md" />
      )}

      <LoadState loaded={data !== undefined} isError={isError} error="Failed to load the live routes.">
        <Section title="IPv4 routes" help={HELP}>
          <RoutesTable routes={data?.ipv4 ?? []} />
        </Section>
        <Section title="IPv6 routes" help={HELP}>
          <RoutesTable routes={data?.ipv6 ?? []} />
        </Section>
      </LoadState>
    </>
  )
}
