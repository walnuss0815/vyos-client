import { Button, Group, Text } from '@mantine/core'
import { useState } from 'react'
import { useContainerImages, usePullContainerImage } from '../../hooks/useContainerImages'
import { isImageOf } from '../../lib/containerImageMatch'
import SuggestField from '../SuggestField'

interface ContainerImageFieldProps {
  value: string
  onChange: (value: string) => void
  submitted: boolean
}

/** The image of a container. Offers to download one that isn't on the
 * router yet: VyOS accepts it, but doesn't start the container. */
export default function ContainerImageField({ value, onChange, submitted }: ContainerImageFieldProps) {
  const { data: images, isError } = useContainerImages()
  const pullImage = usePullContainerImage()
  const [pulling, setPulling] = useState<string>()
  const [error, setError] = useState<{ image: string; message: string }>()

  const name = value.trim()
  const isMissing = name !== '' && !!images && !isError && !images.some((image) => isImageOf(name, image))

  async function pull() {
    setPulling(name)
    setError(undefined)
    try {
      await pullImage(name)
    } catch (err) {
      setError({ image: name, message: err instanceof Error ? err.message : 'Failed to pull the image.' })
    } finally {
      setPulling(undefined)
    }
  }

  return (
    <div>
      <SuggestField
        label="Image"
        required
        placeholder="docker.io/library/nginx:1.27"
        suggestions={[...new Set(images?.flatMap((image) => image.tags).filter((tag) => tag !== '<none>'))]}
        value={value}
        onChange={onChange}
        error={submitted && !name && 'Enter an image.'}
      />
      {(isMissing || pulling) && (
        <Group gap={4} mt={2}>
          <Text size="xs" c="dimmed">
            {pulling
              ? `Pulling ${pulling}. This can take several minutes, without showing any progress.`
              : 'Not on the router yet. The container only starts once it is.'}
          </Text>
          <Button variant="default" size="compact-xs" loading={!!pulling} onClick={() => void pull()}>
            Pull now
          </Button>
        </Group>
      )}
      {error?.image === name && (
        <Text size="xs" role="alert" c="var(--mantine-color-error)" style={{ overflowWrap: 'anywhere' }}>
          {error.message}
        </Text>
      )}
    </div>
  )
}
