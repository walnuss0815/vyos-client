import { useSelfUpgrade } from './useSelfUpgrade'

const LOSS = 'After the commit, you can no longer reach the app, and need the command line of VyOS to bring it back.'
const RESTART = "Enabling it restarts the container, so you can't reach the app for a moment after the commit."
const SHARED =
  "It shares the router's network: once it runs, it can take ports that the router, its VPNs or this app use."

/** What is known about the container that this app runs in. The app only
 * knows its name from SELF_UPGRADE_CONTAINER_NAME. The warnings are the same wherever
 * a container is deleted, disabled or enabled, and a name that is unknown asks with a general text. */
export function useOwnContainer() {
  const { data, isPending, errorUpdateCount } = useSelfUpgrade()
  const ownName = data?.containerName || undefined

  return {
    ownName,
    /** Whether the name is still unknown, so that the warnings can't be right yet. Without
     * data, a failed query is pending again with each new try: only the first one counts. */
    loading: isPending && errorUpdateCount === 0,
    /** The warning for deleting or disabling a container, if it needs one. */
    lossWarning(name: string): string | undefined {
      if (!ownName) return `If this is the container that this app runs in, you lose access to it. ${LOSS}`
      if (name === ownName) return `This app runs in this container. ${LOSS}`
    },
    /** The warning for enabling a container, if it needs one. */
    enableWarning(name: string, sharesNetwork: boolean): string | undefined {
      const own = !ownName
        ? `If this is the container that this app runs in: ${RESTART}`
        : name === ownName
          ? `This app runs in this container. ${RESTART}`
          : undefined
      return [own, sharesNetwork && SHARED].filter(Boolean).join(' ') || undefined
    },
    /** The warning for moving a container network to another VRF, for the containers that use it. VyOS
     * puts its interface there at once. */
    networkVrfWarning(users: string[]): string | undefined {
      if (users.length === 0) return
      const effect = `Its interface then leaves the VRF where this app is reached. ${LOSS}`
      if (!ownName) return `If this app runs in ${new Intl.ListFormat('en').format(users)}: ${effect}`
      if (users.includes(ownName)) return `This app runs in a container on this network. ${effect}`
    },
  }
}
