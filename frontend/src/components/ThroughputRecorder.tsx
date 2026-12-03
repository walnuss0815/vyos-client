import { useThroughputRecorder } from '../hooks/useThroughputRecorder'

/** Runs the app-wide throughput recording in its own component, so its
 * 2s poll re-renders only this (nothing), not the whole app shell. */
export default function ThroughputRecorder() {
  useThroughputRecorder()
  return null
}
