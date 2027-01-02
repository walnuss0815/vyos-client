import { useRouterOptions } from '../../hooks/useRouterOptions'

/** For OSPF and IS-IS. */
export const MPLS_HELP = 'Also switch on MPLS for the interfaces to the other routers.'

/** Only if the router has the page. */
export function useLinksHelp() {
  const { has } = useRouterOptions()
  return has(['protocols', 'traffic-engineering']) ? 'Describe the links under Traffic Engineering.' : undefined
}
