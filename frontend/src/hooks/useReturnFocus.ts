import { useEffect, useState } from 'react'

/** Returns the focus to where it was before the component appeared.
 * Mantine only does that for dialogs that stay mounted while closed. */
export function useReturnFocus() {
  const [trigger] = useState(() => document.activeElement)

  useEffect(
    () => () => {
      if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true })
    },
    [trigger],
  )
}
