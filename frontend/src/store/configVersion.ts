import { create } from 'zustand'

/** Counts how often the configuration can have changed since the app was
 * opened, see invalidateConfigQueries. Tells a form whether it is from before. */
export const useConfigVersionStore = create<{ version: number }>(() => ({ version: 0 }))
