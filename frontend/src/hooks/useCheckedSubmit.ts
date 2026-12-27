import { useState } from 'react'
import { flushSync } from 'react-dom'

/** The `onSubmit` of a form: calls `onValid` unless a field shows an
 * `error`, and otherwise focuses the first of them. `submitted` turns true
 * with the first attempt, for the errors of empty required fields. */
export function useCheckedSubmit(onValid: () => void) {
  const [submitted, setSubmitted] = useState(false)

  function onSubmit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    // Renders the errors now, so that the query below finds them.
    flushSync(() => setSubmitted(true))
    const invalid = form.querySelector<HTMLElement>('[aria-invalid="true"]')
    if (invalid) invalid.focus()
    else onValid()
  }

  return { submitted, onSubmit, clearSubmitted: () => setSubmitted(false) }
}
