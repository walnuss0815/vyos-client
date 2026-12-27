import { useEffect, useId } from 'react'
import { useUnqueuedInputStore } from '../store/unqueuedInput'

/** While `active`, the user is asked before leaving the page or closing the
 * tab, see LeaveQuestion. */
export function useUnqueuedInput(active: boolean) {
  const id = useId()

  useEffect(() => {
    if (!active) return
    useUnqueuedInputStore.setState(({ forms }) => ({ forms: [...forms, id] }))
    return () => useUnqueuedInputStore.setState(({ forms }) => ({ forms: forms.filter((form) => form !== id) }))
  }, [active, id])
}
