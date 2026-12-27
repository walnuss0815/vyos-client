import { Button, Group } from '@mantine/core'
import { useClipboard } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { AreaAction } from '../../components/AreaLayout'
import LoadState from '../../components/LoadState'
import TextView from '../../components/TextView'
import { downloadTextFile, exportTimestamp } from '../../lib/downloadFile'
import { getSetCommands } from '../../lib/vyosApi'

/** The configuration on the router as commands, without the queue. */
export default function SetCommandsPage() {
  const { data, isError } = useQuery({ queryKey: ['set-commands'], queryFn: getSetCommands })
  const clipboard = useClipboard()
  const text = data?.text ?? ''

  return (
    <>
      <AreaAction>
        <Group gap="xs" wrap="nowrap">
          <Button variant="default" disabled={!data} onClick={() => clipboard.copy(text)}>
            {clipboard.error ? 'Copying failed' : clipboard.copied ? 'Copied' : 'Copy'}
          </Button>
          <Button
            variant="default"
            disabled={!data}
            onClick={() => downloadTextFile(`vyos-config-${exportTimestamp()}.txt`, text)}
          >
            Download
          </Button>
        </Group>
      </AreaAction>

      <LoadState loaded={data !== undefined} isError={isError} error="Failed to load the set commands.">
        <TextView label="Set commands" mah="70vh" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {text}
        </TextView>
      </LoadState>
    </>
  )
}
