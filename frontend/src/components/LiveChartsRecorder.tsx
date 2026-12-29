import { useLiveChartsRecorder } from '../hooks/useLiveChartsRecorder'

/** Runs the app-wide recording for the live charts in its own component, so its
 * 2s poll re-renders only this (nothing), not the whole app shell. */
export default function LiveChartsRecorder() {
  useLiveChartsRecorder()
  return null
}
