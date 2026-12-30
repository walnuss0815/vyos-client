import { useLocation } from 'react-router-dom'
import { usePageExists } from '../hooks/usePageExists'
import { useQueuedConfig } from '../hooks/useQueuedConfig'
import { MORE_PAGES } from '../pages/areaTabs'
import type { QueuedStatus } from '../lib/queuedRows'
import LoadState from './LoadState'
import UsageList from './UsageList'

export interface PageUse {
  /** Where its settings are. */
  paths: string[][]
  /** `tree` is the configuration of the area. */
  isUsed: (tree: unknown) => boolean
  /** Such as "2 tasks". */
  entries?: (tree: unknown) => string | undefined
  /** What it is for, if the name doesn't say it. */
  about?: string
}

interface MoreListProps {
  /** The state of pages whose settings aren't in the area. */
  states?: Record<string, { enabled: boolean; queued?: QueuedStatus }>
  /** Also the name of its node in the configuration. */
  area: keyof typeof MORE_PAGES
  /** By the address of the page. */
  uses: Record<string, PageUse>
  /** What a row is, such as "Page". */
  kind: string
  /** Shown if the configuration can't be loaded. */
  error: string
}

/** The pages below the tab "More" of an area, and which of them are used. */
export default function MoreList({ area, uses, states = {}, kind, error }: MoreListProps) {
  // Keeps the VRF that is chosen on other pages of Protocols, see VrfScope.
  const { search } = useLocation()
  const { node, loaded, isError } = useQueuedConfig(area)
  const exists = usePageExists()
  const { tree } = node((tree) => ({ tree }), [area])

  return (
    <LoadState loaded={loaded} isError={isError} error={error}>
      <UsageList
        kind={kind}
        rows={MORE_PAGES[area].filter(({ to }) => exists(to)).map(({ to, title }) => {
          if (states[to]) return { name: title, to: to + search, state: states[to] }
          const { paths, isUsed, entries, about } = uses[to]
          return {
            name: title,
            to: to + search,
            state: {
              enabled: isUsed(tree),
              queued: paths.some((path) => node(() => ({}), path).queued) ? 'changed' : undefined,
            },
            entries: entries?.(tree),
            about,
          }
        })}
        words={{ on: 'In use', off: 'Not used' }}
      />
    </LoadState>
  )
}
