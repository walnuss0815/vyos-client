import { createContext } from 'react'

/** Whether nothing in the tree can be changed now, because a path can lead to
 * something else, see useLockReason. */
export const TreeLocked = createContext(false)
