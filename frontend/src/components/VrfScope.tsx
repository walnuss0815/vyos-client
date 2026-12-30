import { Alert } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { Fragment, useMemo, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQueuedConfig } from '../hooks/useQueuedConfig'
import { parseVrfs, vrfPath } from '../lib/interfaceParse'
import { getConfigTree } from '../lib/vyosApi'
import LoadError from './LoadError'
import LoadState from './LoadState'
import SelectField from './SelectField'

interface VrfScopeProps {
  /** What the page shows of a VRF, or of the router itself. */
  node?: 'protocols' | 'service'
  /** Offers what is on the router now instead of after the commit, for live
   * data. */
  live?: boolean
  /** The page for a VRF, or for '' the router itself. `base` is where the
   * `node` is in the configuration. */
  children: (base: string[], vrf: string) => ReactNode
}

/** Chooses the VRF that a page shows. The address of the page
 * keeps it as `?vrf=`. Without VRFs, there is no choice. */
export default function VrfScope({ node = 'protocols', live, children }: VrfScopeProps) {
  const [params, setParams] = useSearchParams()
  const vrf = params.get('vrf') ?? ''
  const base = useMemo(() => (vrf ? vrfPath(vrf, node) : [node]), [vrf, node])

  const { rows, loaded, isError } = useQueuedConfig('vrf')
  // If the page itself fails too, its error is enough. Only looks at that request.
  const page = useQuery({
    queryKey: ['config-tree', node],
    queryFn: () => getConfigTree([node]),
    enabled: false,
  })
  const vrfs = rows(parseVrfs, ({ name }) => vrfPath(name))
    .filter(({ queued }) => queued !== (live ? 'new' : 'deleted'))
    .map(({ name }) => name)

  function choose(name: string) {
    setParams((params) => {
      if (name) params.set('vrf', name)
      else params.delete('vrf')
      return params
    })
  }

  return (
    <>
      {isError && !vrf && !page.isError && <LoadError>Failed to load the VRFs.</LoadError>}
      {(vrfs.length > 0 || vrf) && (
        <SelectField label="VRF" options={vrfs} empty="default" value={vrf} onChange={choose} maw={400} mb="md" />
      )}
      {vrf ? (
        <LoadState loaded={loaded} isError={isError} error="Failed to load the VRFs.">
          {vrfs.includes(vrf) ? (
            // An open form must not carry over to another VRF.
            <Fragment key={vrf}>{children(base, vrf)}</Fragment>
          ) : (
            <Alert color="yellow" py="xs">
              {live ? `The router has no VRF ${vrf} yet.` : `There is no VRF ${vrf}, or it is queued for deletion.`}
            </Alert>
          )}
        </LoadState>
      ) : (
        children(base, vrf)
      )}
    </>
  )
}
