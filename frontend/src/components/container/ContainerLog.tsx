import { Button, Text } from '@mantine/core'
import { useState } from 'react'
import LogViewer from '../LogViewer'
import Section from '../Section'

/** The log of a container, also of a stopped one. It is only requested on
 * demand, because the router has to read it from its journal. */
export default function ContainerLog({ name }: { name: string }) {
  const [shown, setShown] = useState(false)

  return (
    <Section title="Container log">
      <LogViewer
        height="16rem"
        log={{ source: 'container', container: name }}
        instead={
          shown ? undefined : (
            <Text size="sm" c="dimmed">
              The router reads the log when you ask for it.
            </Text>
          )
        }
      >
        {/* Not `disabled` once pressed: the button would lose the focus. */}
        <Button variant="default" aria-disabled={shown} data-disabled={shown || undefined} onClick={() => setShown(true)}>
          Show log
        </Button>
      </LogViewer>
    </Section>
  )
}
