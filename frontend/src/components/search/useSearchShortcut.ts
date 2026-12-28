import { useEffect, useEffectEvent } from 'react'

// On a Mac, Ctrl+K deletes the rest of the line in a text field.
const isMac = /Mac|iP(hone|ad|od)/.test(navigator.platform)

export const SEARCH_KEYS = isMac ? { label: '⌘ K', aria: 'Meta+K' } : { label: 'Ctrl K', aria: 'Control+K' }

/** Runs `open` on Ctrl+K, or Cmd+K on a Mac, unless a dialog or drawer is
 * open. The browser never gets the key: it would open its own search. */
export function useSearchShortcut(open: () => void) {
  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.key.toLowerCase() !== 'k' || e.shiftKey || e.altKey) return
    if (isMac ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey) return
    e.preventDefault()
    if (!document.querySelector('[aria-modal="true"]')) open()
  })

  useEffect(() => {
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
