import { Anchor, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import AccelPppServer from '../../components/vpn/AccelPppServer'

export default function IpoeServerPage() {
  return (
    <Stack gap="md">
      <Text size="sm">
        For providers and dormitories, whose customers get a connection of their own as soon as they plug in a device,
        known by its MAC address or by RADIUS. For the devices at home, the{' '}
        <Anchor component={Link} to="/service/dhcp-server" inherit>
          DHCP server
        </Anchor>{' '}
        is enough, and for this router&apos;s own way to the internet{' '}
        <Anchor component={Link} to="/interfaces/pppoe" inherit>
          Interfaces &gt; PPPoE
        </Anchor>
        .
      </Text>
      <AccelPppServer kind="ipoe" />
    </Stack>
  )
}
