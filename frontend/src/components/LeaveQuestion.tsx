import { useEffect } from 'react'
import { useBlocker, type BlockerFunction, type Location } from 'react-router-dom'
import { forgetUnqueuedInput, useUnqueuedInputStore } from '../store/unqueuedInput'
import DiscardDialog from './DiscardDialog'

// Another VRF is another page, see VrfScope.
const pageOf = ({ pathname, search }: Location) => `${pathname} ${new URLSearchParams(search).get('vrf') ?? ''}`

const losesInput: BlockerFunction = ({ currentLocation, nextLocation }) =>
  pageOf(currentLocation) !== pageOf(nextLocation) && useUnqueuedInputStore.getState().forms.length > 0

/** Asks before another page is opened, or the tab closed, while a form has
 * input that isn't queued. Rendered once, because the router only supports a
 * single blocker. */
export default function LeaveQuestion() {
  const hasInput = useUnqueuedInputStore((s) => s.forms.length > 0)
  const blocker = useBlocker(losesInput)
  const asking = blocker.state === 'blocked'

  useEffect(() => {
    if (!hasInput) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [hasInput])

  useEffect(() => useUnqueuedInputStore.setState({ asking }), [asking])

  if (!asking) return null
  return (
    <DiscardDialog
      onKeep={blocker.reset}
      onDiscard={() => {
        forgetUnqueuedInput()
        blocker.proceed()
      }}
    />
  )
}
