import { AreaAction } from '../../components/AreaLayout'
import InterfacesTable from '../../components/InterfacesTable'
import LoadState from '../../components/LoadState'
import RefreshControl from '../../components/RefreshControl'
import { useInterfaceLinks } from '../../hooks/useInterfaceLinks'
import { useInterfaces } from '../../hooks/useInterfaces'

/** The state of all interfaces on the router, not what is configured. */
export default function LiveStatePage() {
  const { data: interfaces, isError } = useInterfaces()
  const links = useInterfaceLinks()

  return (
    <>
      <AreaAction>
        <RefreshControl />
      </AreaAction>

      <LoadState loaded={interfaces !== undefined} isError={isError} error="Failed to load interfaces.">
        <InterfacesTable interfaces={interfaces ?? []} links={links.data} linksLoading={links.isPending} />
      </LoadState>
    </>
  )
}
