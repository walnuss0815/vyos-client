import { Alert, Anchor } from '@mantine/core'
import { Link } from 'react-router-dom'

interface OpenPortNoteProps {
  /** What everybody can do who reaches the port, as a sentence. */
  children: string
  /** Whether it listens on all addresses of the router. */
  everywhere: boolean
}

/** Warns about a service that anyone can use who reaches it. */
export default function OpenPortNote({ children, everywhere }: OpenPortNoteProps) {
  return (
    <Alert color="yellow" py="xs">
      {children} {everywhere && 'It is open on all addresses of the router, also towards the internet. '}
      Limit who reaches it with the{' '}
      <Anchor component={Link} to="/firewall/rulesets" inherit>
        firewall
      </Anchor>
      .
    </Alert>
  )
}
