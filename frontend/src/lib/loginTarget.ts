/** The address to open after signing in: the one ProtectedRoute left in
 * the location's state, or the dashboard. An address like //example.com
 * is a path to the router, but another site to the browser. */
export function loginTarget(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from
  if (typeof from !== 'string' || !from.startsWith('/')) return '/'
  const { origin } = window.location
  return URL.canParse(from, origin) && new URL(from, origin).origin === origin ? from : '/'
}
