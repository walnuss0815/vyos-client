import { MantineProvider } from '@mantine/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, type RenderOptions } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement, ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { theme } from '../lib/mantineTheme'

/** A fresh, retry-disabled QueryClient per call, so tests don't share
 * cache state or wait through React Query's default retry/backoff. */
export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  })
}

/** Renders a component wrapped with the same providers main.tsx wires
 * up in the real app (QueryClientProvider, MemoryRouter), for
 * components that use react-query hooks and/or routing but don't need
 * to test the full app shell. */
export function renderWithProviders(
  ui: ReactElement,
  options: { queryClient?: QueryClient; route?: string } & Omit<RenderOptions, 'wrapper'> = {},
) {
  const { queryClient = createTestQueryClient(), route = '/', ...renderOptions } = options

  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <MantineProvider theme={theme} env="test" withCssVariables={false} withGlobalClasses={false}>
          <MemoryRouter initialEntries={[route]}>{children}</MemoryRouter>
        </MantineProvider>
      </QueryClientProvider>
    )
  }

  return { queryClient, ...render(ui, { wrapper: Wrapper, ...renderOptions }) }
}

/** Replaces the text of a field in one step. Typing renders the whole form
 * for each key, which makes the tests of big forms slow. */
export async function fill(field: HTMLElement, text: string) {
  await userEvent.clear(field)
  await userEvent.paste(text)
}
