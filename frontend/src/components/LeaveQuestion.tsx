import { useEffect } from 'react'
import { useBlocker, type BlockerFunction } from 'react-router-dom'
import { forgetUnqueuedInput, useUnqueuedInputStore } from '../store/unqueuedInput'
import DiscardDialog from './DiscardDialog'

const losesInput: BlockerFunction = ({ currentLocation, nextLocation }) =>
  currentLocation.pathname !== nextLocation.pathname && useUnqueuedInputStore.getState().forms.length > 0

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
