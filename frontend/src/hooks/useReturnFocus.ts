import { useEffect, useState } from 'react'

/** Puts the focus on the page if it is lost, because what had it is gone. */
export function keepFocusVisible() {
  if (document.activeElement === document.body) document.getElementById('content')?.focus({ preventScroll: true })
}

const nameOf = (button: HTMLElement) => button.getAttribute('aria-label') ?? button.textContent

/** Returns the focus to where it was before the component appeared.
 * Mantine only does that for dialogs that stay mounted while closed. */
export function useReturnFocus() {
  const [trigger] = useState(() => document.activeElement)

  useEffect(
    () => () => {
      if (!(trigger instanceof HTMLElement) || trigger === document.body) return
      trigger.focus({ preventScroll: true })
      // The button below an empty list is gone once there is an entry, but there
      // is the same one above the list. Several could belong to other lists.
      if (!trigger.isConnected && nameOf(trigger)) {
        const same = [...document.querySelectorAll('button')].filter((button) => nameOf(button) === nameOf(trigger))
        if (same.length === 1) same[0].focus({ preventScroll: true })
      }
      keepFocusVisible()
    },
    [trigger],
  )
}
