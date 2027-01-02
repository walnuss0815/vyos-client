import { create } from 'zustand'
import { createJSONStorage, type PersistStorage } from 'zustand/middleware'

/** The names of the stores that are only in memory, because they didn't fit into
 * the browser's storage of about 5 MB. */
export const useStorageStore = create<{ failed: Record<string, boolean> }>()(() => ({ failed: {} }))

/**
 * For `persist`: keeps a store in memory if the storage is full. Otherwise,
 * every change of it throws, and what comes after that never happens.
 *
 * What was stored before goes, or stays with `keepsOld`.
 */
export function safeStorage<S>(getStorage: () => Storage, keepsOld = false): PersistStorage<S> | undefined {
  const storage = createJSONStorage<S>(getStorage)
  return (
    storage && {
      ...storage,
      setItem: (name, value) => {
        let failed = false
        try {
          storage.setItem(name, value)
        } catch {
          failed = true
          if (!keepsOld) storage.removeItem(name)
        }
        if (failed !== (useStorageStore.getState().failed[name] ?? false)) {
          useStorageStore.setState((state) => ({ failed: { ...state.failed, [name]: failed } }))
        }
      },
    }
  )
}
