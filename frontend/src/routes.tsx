import type { RouteObject } from 'react-router-dom'
import App from './App'
import ErrorBoundary from './components/ErrorBoundary'
import LeaveQuestion from './components/LeaveQuestion'

/** A single route for everything, because only a router with route objects can
 * ask before leaving a page. The routes of the pages are in App. The router
 * would show errors itself if the boundary were outside of it. */
export const routes: RouteObject[] = [
  {
    path: '*',
    element: (
      <ErrorBoundary>
        <App />
        <LeaveQuestion />
      </ErrorBoundary>
    ),
  },
]
