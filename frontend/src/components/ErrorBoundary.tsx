import { Button, Group, Text } from '@mantine/core'
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { PageLoadError } from '../lib/lazyPage'

interface Props {
  children: ReactNode
  /** Set (to the current path) only around the routed page. The boundary
   * then handles nothing but failed page downloads, until this changes;
   * every other error goes on to the boundary above. */
  pageKey?: string
}

interface State {
  error: Error | null
}

/**
 * Top-level React error boundary. Exists mainly as a graceful fallback
 * for DOM-reconciliation errors caused by browser extensions (password
 * managers, Grammarly, translators) injecting nodes into inputs that
 * React then tries to unmount/reorder — a well-known, usually benign
 * class of error (`NotFoundError: Failed to execute 'insertBefore' on
 * 'Node'`, see https://github.com/facebook/react/issues/17256). The
 * Config Tree page's freeform inputs opt out of the extensions we know
 * about (see lib/inputProtection.ts), but new extensions can always
 * appear, so this is the last line of defense: a blank white screen is
 * a much worse failure mode than a recoverable error message,
 * especially since none of this app's state is actually lost when it
 * triggers (pending changes live in sessionStorage, not component
 * state).
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled UI error:', error, info.componentStack)
  }

  componentDidUpdate(prevProps: Props, prevState: State) {
    if (prevState.error && prevProps.pageKey !== this.props.pageKey) this.handleReset()
  }

  handleReset = () => {
    this.setState({ error: null })
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    if (this.props.pageKey !== undefined) {
      if (!(error instanceof PageLoadError)) throw error
      return (
        <div role="alert" className="mx-auto max-w-page px-6 py-8">
          <Text size="lg" fw={600} mb={4}>
            This page couldn&apos;t be loaded
          </Text>
          <Text size="sm" c="dimmed" mb="md">
            The router may be restarting, or this app was updated in the meantime. Queued changes
            are kept when you reload, except those that contain secrets.
          </Text>
          <Button onClick={() => window.location.reload()}>Reload</Button>
        </div>
      )
    }

    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-surface-950 px-4 text-center">
        <Text size="lg" fw={600}>
          Something went wrong
        </Text>
        <Text size="sm" c="dimmed" className="max-w-md">
          {error.message}
        </Text>
        <Text size="xs" c="dimmed" className="max-w-md">
          This is sometimes caused by a browser extension (a password manager, Grammarly, or a
          translator) interfering with the page. Your queued changes are kept in this tab. If you
          reload, those that contain secrets are lost.
        </Text>
        <Group gap="xs">
          <Button variant="default" onClick={() => window.location.reload()}>
            Reload page
          </Button>
          <Button onClick={this.handleReset}>Try again</Button>
        </Group>
      </div>
    )
  }
}
