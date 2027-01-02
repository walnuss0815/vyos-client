import '@testing-library/jest-dom/vitest'
import { configure } from '@testing-library/react'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { server } from './mocks/server'

// How long to wait for something to appear. On a busy machine, the default of
// one second is too short.
configure({ asyncUtilTimeout: 10_000 })

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

// Mantine's provider calls matchMedia, which jsdom doesn't implement.
window.matchMedia ??= (query: string) =>
  ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList

// Used by Mantine's dropdowns.
window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

// Used by the search and the Config Tree. jsdom doesn't scroll. Like in Chrome 159, it returns a promise, which an
// effect must not return to React.
Element.prototype.scrollIntoView ??= () => Promise.resolve() as unknown as void

// The app can also be served over plain HTTP, where browsers lack this.
Reflect.deleteProperty(Object.getPrototypeOf(crypto) as object, 'randomUUID')
