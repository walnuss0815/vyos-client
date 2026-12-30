import { Loader } from '@mantine/core'
import type { ReactNode } from 'react'
import { useRouterOptions } from '../hooks/useRouterOptions'
import LoadError from './LoadError'

interface LoadStateProps {
  /** Whether there is data to show, even if it is from before a failed
   * refresh. */
  loaded: boolean
  isError: boolean
  /** What failed, such as "Failed to load VRF configuration." */
  error: string
  children: ReactNode
}

/** Shows a page's content once it is loaded, and until then a loader or
 * the error. A failed refresh shows the error above the old content. The first
 * page also waits for the options of the router, so that no field shows up only
 * to disappear again. */
export default function LoadState({ loaded, isError, error, children }: LoadStateProps) {
  const { loaded: optionsLoaded } = useRouterOptions()
  return (
    <>
      {isError && <LoadError>{error}</LoadError>}
      {loaded && optionsLoaded ? children : (loaded || !isError) && <Loader size="sm" role="status" aria-label="Loading" />}
    </>
  )
}
