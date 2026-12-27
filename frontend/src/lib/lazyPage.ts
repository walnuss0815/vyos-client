import { lazy, type ComponentType } from 'react'

/** A page's code couldn't be downloaded. Browsers word that error
 * differently, so it gets its own type for ErrorBoundary to recognize. */
export class PageLoadError extends Error {}

/** A page that is downloaded when it is first opened. React keeps a
 * failed download, so only reloading the app tries again. */
export function lazyPage(load: () => Promise<{ default: ComponentType }>) {
  return lazy(() =>
    load().catch((cause: unknown) => {
      throw new PageLoadError("Couldn't load the page", { cause })
    }),
  )
}
