import LoadState from '../../components/LoadState'
import UsageList from '../../components/UsageList'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { child } from '../../lib/configTree'
import { countOf } from '../../lib/countOf'
import { archivePath, countLocations } from '../../lib/systemArchiveForm'
import { parseLoginOptions, parseOperatorGroups } from '../../lib/systemLoginForm'
import { hasSystemOptions, OPTION_NODES } from '../../lib/systemOptionsForm'
import { parseTasks } from '../../lib/systemTaskForm'
import { MORE_PAGES } from '../areaTabs'

interface Use {
  /** Where its settings are. */
  paths: string[][]
  isUsed: (system: unknown) => boolean
  entries?: (system: unknown) => string | undefined
}

const USES: Record<string, Use> = {
  '/system/more/tasks': {
    paths: [['system', 'task-scheduler']],
    isUsed: (system) => parseTasks(system).length > 0,
    entries: (system) => countOf(parseTasks(system).length, 'task'),
  },
  '/system/more/commit-archive': {
    paths: [archivePath()],
    isUsed: (system) => countLocations(system) > 0,
    entries: (system) => countOf(countLocations(system), 'destination'),
  },
  '/system/more/login': {
    paths: ['timeout', 'max-login-session', 'banner', 'operator-group'].map((name) => ['system', 'login', name]),
    // VyOS comes with a group for everything, called default.
    isUsed: (system) =>
      Object.values(parseLoginOptions(system)).some(Boolean) ||
      parseOperatorGroups(system).some(({ name }) => name !== 'default'),
  },
  '/system/more/remote-login': {
    paths: ['radius', 'tacacs'].map((name) => ['system', 'login', name]),
    isUsed: (system) => ['radius', 'tacacs'].some((name) => child(child(system, 'login'), name) !== undefined),
  },
  '/system/more/options': {
    paths: OPTION_NODES.map((name) => ['system', name]),
    isUsed: hasSystemOptions,
  },
}

/** The rare parts of the system, and which of them are used. */
export default function MorePage() {
  const { node, loaded, isError } = useQueuedConfig('system')

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load system configuration.">
      <UsageList
        kind="Page"
        rows={MORE_PAGES.system.map(({ to, title }) => {
          const { paths, isUsed, entries } = USES[to]
          const { system } = node((system) => ({ system }), ['system'])
          return {
            name: title,
            to,
            state: {
              enabled: isUsed(system),
              queued: paths.some((path) => node(() => ({}), path).queued) ? 'changed' : undefined,
            },
            entries: entries?.(system),
          }
        })}
        words={{ on: 'In use', off: 'Not used' }}
      />
    </LoadState>
  )
}
