import MoreList, { type PageUse } from '../../components/MoreList'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { child } from '../../lib/configTree'
import { conntrackPath, parseIgnoreRules, parseTimeoutRules, usesConntrack } from '../../lib/conntrackForm'
import { countOf } from '../../lib/countOf'
import { archivePath, countLocations } from '../../lib/systemArchiveForm'
import { parseLoginOptions, parseOperatorGroups } from '../../lib/systemLoginForm'
import { hasSystemOptions, OPTION_NODES } from '../../lib/systemOptionsForm'
import { usesSystemIp } from '../../lib/systemIpForm'
import { parseTasks } from '../../lib/systemTaskForm'
import { netflowPath, parseNetflow, parseSflow, sflowPath } from '../../lib/trafficExportForm'
import { parseVpp, vppPath } from '../../lib/vppForm'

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
  '/system/more/conntrack': {
    paths: [conntrackPath()],
    isUsed: usesConntrack,
    entries: (system) => countOf(parseIgnoreRules(system).length + parseTimeoutRules(system).length, 'rule'),
  },
  '/system/more/traffic-export': {
    paths: [netflowPath(), sflowPath()],
    isUsed: (system) => parseNetflow(system).enabled || parseSflow(system).enabled,
    entries: (system) =>
      [parseNetflow(system).enabled && 'NetFlow', parseSflow(system).enabled && 'sFlow'].filter(Boolean).join(', '),
  },
  '/system/more/ip': {
    paths: ['ip', 'ipv6', 'frr'].map((name) => ['system', name]),
    isUsed: usesSystemIp,
  },
}

/** The rare parts of the system, and which of them are used. */
export default function MorePage() {
  const vpp = useQueuedConfig('vpp').node(parseVpp, vppPath())
  return (
    <MoreList
      area="system"
      uses={USES}
      states={{ '/system/vpp': vpp }}
      kind="Page"
      error="Failed to load system configuration."
    />
  )
}
