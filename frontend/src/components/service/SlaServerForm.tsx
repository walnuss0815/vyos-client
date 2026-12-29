import { SimpleGrid, Stack, Text } from '@mantine/core'
import { numberError } from '../../lib/fieldChecks'
import type { QueuedNode } from '../../lib/queuedRows'
import { slaServerToOps, type SlaServer, type SlaServerValues } from '../../lib/serviceSlaForm'
import SettingsForm from '../SettingsForm'
import TextField from '../TextField'
import OpenPortNote from './OpenPortNote'

const SERVERS = {
  'owamp-server': {
    about:
      'Another device measures delay and lost packets to this router with it, for each direction on its own. Both need an exact clock, for example with NTP.',
    port: '861',
  },
  'twamp-server': {
    about: 'Another device measures delay and lost packets to this router and back with it.',
    port: '862',
  },
}

interface SlaServerFormProps {
  name: string
  server: SlaServer
  config: QueuedNode<SlaServerValues>
}

export default function SlaServerForm({ name, server, config }: SlaServerFormProps) {
  const { about, port } = SERVERS[server]
  return (
    <SettingsForm<SlaServerValues>
      target={name}
      saved={config}
      committed={config.committed}
      toOps={slaServerToOps(server)}
    >
      {({ values, update }) => (
        <Stack gap="sm">
          <Text size="sm">{about}</Text>
          <OpenPortNote everywhere>There is no login: whoever reaches it can start measurements.</OpenPortNote>
          <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
            <TextField
              label="Port"
              inputMode="numeric"
              placeholder={port}
              value={values.port}
              onChange={(value) => update('port', value)}
              error={numberError(values.port, 1, 65535)}
              hint={`The tested versions of VyOS save another port, but the server still uses ${port}.`}
            />
          </SimpleGrid>
        </Stack>
      )}
    </SettingsForm>
  )
}
