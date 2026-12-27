import type { KeyboardEvent } from 'react'

/** An `onKeyDown` for a text field that adds something: Enter runs `action`
 * instead of submitting the form around it. */
export function onEnter(action: () => void) {
  return (e: KeyboardEvent) => {
    // Enter also confirms the text of an input method editor.
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    e.preventDefault()
    action()
  }
}
