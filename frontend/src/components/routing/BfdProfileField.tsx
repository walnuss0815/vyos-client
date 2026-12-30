import { Anchor, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import { useBfdProfiles } from '../../hooks/useBfdProfiles'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import SuggestField from '../SuggestField'

interface BfdProfileFieldProps {
  value: string
  onChange: (profile: string) => void
  placeholder?: string
}

/** The BFD profile that a route or a neighbor uses. */
export default function BfdProfileField({ value, onChange, placeholder = 'default settings' }: BfdProfileFieldProps) {
  const { loaded } = useQueuedConfig('protocols')
  const profiles = useBfdProfiles()
  const name = value.trim()

  return (
    <Stack gap={4}>
      <SuggestField
        label="BFD profile"
        placeholder={placeholder}
        suggestions={profiles}
        value={value}
        onChange={onChange}
        hint="How fast BFD notices a loss. Without a profile, after about a second."
      />
      <Text size="xs" c="dimmed">
        {loaded && name && !profiles.includes(name)
          ? `There is no profile ${name}: the default settings apply until you add it under `
          : 'Profiles are under '}
        <Anchor component={Link} to="/protocols/more/bfd" inherit>
          Protocols › More › BFD
        </Anchor>
        .
      </Text>
    </Stack>
  )
}
