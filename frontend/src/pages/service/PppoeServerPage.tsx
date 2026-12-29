import { Anchor, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import AccelPppServer from '../../components/vpn/AccelPppServer'

export default function PppoeServerPage() {
  return (
    <Stack gap="md">
      <Text size="sm">
        For providers and dormitories, whose customers sign in to this router with a user name and password. To connect
        this router to the internet, use{' '}
        <Anchor component={Link} to="/interfaces/pppoe" inherit>
          Interfaces &gt; PPPoE
        </Anchor>
        .
      </Text>
      <AccelPppServer kind="pppoe" />
    </Stack>
  )
}
