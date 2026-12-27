import { Loader } from '@mantine/core'
import type { ReactNode } from 'react'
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
 * the error. A failed refresh shows the error above the old content. */
export default function LoadState({ loaded, isError, error, children }: LoadStateProps) {
  return (
    <>
      {isError && <LoadError>{error}</LoadError>}
      {loaded ? children : !isError && <Loader size="sm" role="status" aria-label="Loading" />}
    </>
  )
}
