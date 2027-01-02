import type { ContainerState } from './vyosApi'

/** What the live state of a container means. Red and yellow are a problem. */
export function describeContainerState(container: ContainerState | 'missing'): { label: string; color: string } {
  if (container === 'missing') return { label: 'Not running', color: 'red' }
  const { state, health, exitCode } = container
  if (state === 'running') {
    if (health === 'unhealthy') return { label: 'Unhealthy', color: 'red' }
    // Some releases of VyOS never get past this, although the container works.
    if (health === 'starting') return { label: 'Starting', color: 'gray' }
    return { label: health === 'healthy' ? 'Running, healthy' : 'Running', color: 'green' }
  }
  if (state === 'restarting') return { label: 'Restarting', color: 'yellow' }
  const label = state ? state[0].toUpperCase() + state.slice(1) : 'Unknown'
  if (exitCode === 0) return { label, color: 'gray' }
  // 137 and 143 are the codes of a stop with SIGKILL and SIGTERM, such as by `stop`.
  return { label: `${label}, exit code ${exitCode}`, color: [137, 143].includes(exitCode) ? 'gray' : 'red' }
}
