import { Button, Title } from '@mantine/core'
import { Link } from 'react-router-dom'

export default function NotFoundPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Title order={1} size="h3" mb="xs">
        Page not found
      </Title>
      <p className="mb-4 text-sm text-slate-400">There is no page at this address.</p>
      <Button component={Link} to="/">
        Go to the dashboard
      </Button>
    </div>
  )
}
