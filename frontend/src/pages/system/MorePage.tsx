import MoreList, { type PageUse } from '../../components/MoreList'
import { child } from '../../lib/configTree'
import { countOf } from '../../lib/countOf'
import { archivePath, countLocations } from '../../lib/systemArchiveForm'
import { parseLoginOptions, parseOperatorGroups } from '../../lib/systemLoginForm'
import { hasSystemOptions, OPTION_NODES } from '../../lib/systemOptionsForm'
import { parseTasks } from '../../lib/systemTaskForm'

const USES: Record<string, PageUse> = {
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
  return <MoreList area="system" uses={USES} kind="Page" error="Failed to load system configuration." />
}
