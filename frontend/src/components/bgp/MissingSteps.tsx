import { Alert, Anchor } from '@mantine/core'
import { Link } from 'react-router-dom'
import type { MissingStep } from '../../lib/bgpVrfRoutes'

/** What VyOS accepts without a word, although it has no effect yet. */
export default function MissingSteps({ title, steps }: { title: string; steps: MissingStep[] }) {
  const different = [...new Map(steps.map((step) => [step.text, step])).values()]
  if (different.length === 0) return null
  return (
    <Alert color="yellow" py="xs" title={title}>
      {different.map(({ text, to }) => (
        <div key={text}>
          {text}{' '}
          <Anchor component={Link} to={to} inherit>
            Open
          </Anchor>
        </div>
      ))}
    </Alert>
  )
}
