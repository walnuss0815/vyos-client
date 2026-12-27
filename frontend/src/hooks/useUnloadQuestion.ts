import { useEffect } from 'react'

/** While `active`, the browser asks before the tab is closed or reloaded. */
export function useUnloadQuestion(active: boolean) {
  useEffect(() => {
    if (!active) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [active])
}
