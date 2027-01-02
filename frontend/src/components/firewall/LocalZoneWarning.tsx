import { Alert } from '@mantine/core'

/** For everything that decides which zones reach the router. */
export default function LocalZoneWarning() {
  return (
    <Alert color="red" py="xs">
      A local zone blocks all traffic to and from the router by default, including this app. Before the commit, set
      rulesets in both directions for the zone that you manage the router from, and use Safe apply.
    </Alert>
  )
}
