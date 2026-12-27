import { Alert } from '@mantine/core'

/** For everything that decides which zones reach the router. */
export default function LocalZoneWarning() {
  return (
    <Alert color="yellow" py="xs">
      A local zone blocks all traffic to and from the router by default, including this app. Each zone that you manage
      the router from needs rulesets in both directions: in the local zone for traffic from that zone, and in that zone
      for traffic from the local zone. Otherwise you can lose access. Use Safe apply for the commit.
    </Alert>
  )
}
