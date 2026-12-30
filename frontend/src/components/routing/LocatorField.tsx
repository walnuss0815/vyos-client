import { Anchor, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useSrv6Locators } from '../../hooks/useSrv6Locators'
import { missingError } from '../../lib/formFields'
import SuggestField from '../SuggestField'

interface LocatorFieldProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  hint?: string
}

const HINT = 'The IPv6 prefix that this router makes its segments from (SRv6).'

/** The SRv6 locator that a routing protocol uses. All VRFs share those of the
 * router. */
export default function LocatorField({ value, placeholder = 'none', hint = HINT, ...props }: LocatorFieldProps) {
  const { loaded } = useQueuedConfig('protocols')
  const locators = useSrv6Locators()
  const name = value.trim()
  const missing = loaded && missingError(name, locators, 'locator')

  return (
    <SuggestField
      label="Locator"
      placeholder={placeholder}
      suggestions={locators}
      value={value}
      error={name && !/^[-\w]+$/.test(name) && 'Use only letters, digits, - and _.'}
      description={missing && `${missing} VyOS accepts that, but until there is one, there are no segments.`}
      inputWrapperOrder={['label', 'input', 'description', 'error']}
      hint={hint}
      {...props}
    />
  )
}

/** Where locators come from. */
export function LocatorNote() {
  return (
    <Text size="xs" c="dimmed">
      Add locators under{' '}
      <Anchor component={Link} to="/protocols/more/segment-routing" inherit>
        Protocols › More › Segment routing
      </Anchor>
      . The router and all VRFs share them.
    </Text>
  )
}
