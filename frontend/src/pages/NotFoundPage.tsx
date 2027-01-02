import { Button, Text, Title } from '@mantine/core'
import { Link } from 'react-router-dom'

export default function NotFoundPage() {
  return (
    <div className="mx-auto max-w-page px-4 py-8 sm:px-6">
      <Title order={1} size="h3" mb="xs">
        Page not found
      </Title>
      <Text size="sm" c="dimmed" mb="md">
        There is no page at this address.
      </Text>
      <Button component={Link} to="/">
        Go to the dashboard
      </Button>
    </div>
  )
}
