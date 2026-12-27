import { useSelfUpgrade } from './useSelfUpgrade'

const LOSS = 'After the commit, you can no longer reach the app, and need the command line of VyOS to bring it back.'

/** What is known about the container that this app runs in. The app only
 * knows its name if self-upgrade is set up. */
export function useOwnContainer() {
  const { data } = useSelfUpgrade()
  const ownName = data?.enabled ? data.containerName : undefined

  return {
    ownName,
    /** The warning for deleting a container, if it needs one. */
    deleteWarning(name: string): string | undefined {
      if (!ownName) return `If this is the container that this app runs in, you lose access to it. ${LOSS}`
      if (name === ownName) return `This app runs in this container. ${LOSS}`
    },
  }
}
