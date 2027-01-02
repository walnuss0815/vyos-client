import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { safeStorage } from './storage'

export interface VyosRestart {
  /** The image that ran before, and the one that was chosen. */
  from: string
  to: string
  /** What `from` writes into its configuration. */
  fromVersion: string
  /** `Date.now()` timestamp of when the reboot was asked for. */
  since: number
  /** The update that it takes back, if it goes back to the older image. */
  undoes?: VyosRestart
  /** What the app answered to the reboot. VyOS can reboot all the same. */
  error?: string
  /** Whether the router has restarted since. */
  done?: boolean
  /** Whether the user has made `from` the default again since, in this app. VyOS
   * does the same when it gives up the new version. */
  switched?: boolean
}

interface VyosUpdateState {
  restart: VyosRestart | null
  /** Where the newest image came from, to install it again. In memory only,
   * because it can contain a password. */
  address: string
}

/**
 * A restart into another version of VyOS. If it fails, VyOS goes back by
 * itself, and only this record tells that another version was expected. It has no
 * secrets, and is in localStorage so that it also survives a new login and
 * a closed tab.
 */
export const useVyosUpdateStore = create<VyosUpdateState>()(
  persist((): VyosUpdateState => ({ restart: null, address: '' }), {
    name: 'vyos-client-vyos-update',
    storage: safeStorage(() => localStorage, true),
    partialize: ({ restart }) => ({ restart }),
  }),
)
