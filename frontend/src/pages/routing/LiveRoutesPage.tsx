import { AreaAction } from '../../components/AreaLayout'
import LoadState from '../../components/LoadState'
import RefreshControl from '../../components/RefreshControl'
import RoutesTable from '../../components/RoutesTable'
import VrfScope from '../../components/routing/VrfScope'
import Section from '../../components/Section'
import { useRoutes } from '../../hooks/useRoutes'

const HELP = 'What the router uses now, from all sources. A * marks the best route to its destination.'

export default function LiveRoutesPage() {
  return (
    <>
      <AreaAction>
        <RefreshControl />
      </AreaAction>
      <VrfScope live>{(_, vrf) => <LiveRoutes vrf={vrf} />}</VrfScope>
    </>
  )
}

function LiveRoutes({ vrf }: { vrf: string }) {
  const { data, isError } = useRoutes(vrf)

  return (
    <LoadState loaded={data !== undefined} isError={isError} error="Failed to load the live routes.">
      <Section title="IPv4 routes" help={HELP}>
        <RoutesTable routes={data?.ipv4 ?? []} />
      </Section>
      <Section title="IPv6 routes" help={HELP}>
        <RoutesTable routes={data?.ipv6 ?? []} />
      </Section>
    </LoadState>
  )
}
