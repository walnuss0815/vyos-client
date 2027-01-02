import { useSelfUpgrade } from './useSelfUpgrade'

const LOSS = 'After the commit, you can no longer reach the app, and need the command line of VyOS to bring it back.'

/** What is known about the container that this app runs in. The app only
 * knows its name from SELF_UPGRADE_CONTAINER_NAME. */
export function useOwnContainer() {
  const { data } = useSelfUpgrade()
  const ownName = data?.containerName || undefined

  return {
    ownName,
    /** The warning for deleting or disabling a container, if it needs one. */
    lossWarning(name: string): string | undefined {
      if (!ownName) return `If this is the container that this app runs in, you lose access to it. ${LOSS}`
      if (name === ownName) return `This app runs in this container. ${LOSS}`
    },
  }
}
