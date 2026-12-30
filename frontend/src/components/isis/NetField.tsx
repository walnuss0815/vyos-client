import { Button, Stack, Text } from '@mantine/core'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { identifyingAddress, netError, netFrom } from '../../lib/isisForm'
import TextField from '../TextField'

interface NetFieldProps {
  value: string
  onChange: (net: string) => void
  submitted: boolean
  /** Where the routing protocols are, see VrfScope. */
  base?: string[]
  vrf?: string
}

/** The network entity title of IS-IS and OpenFabric. Offers one made from an
 * address of the router. */
export default function NetField({ value, onChange, submitted, base = ['protocols'], vrf = '' }: NetFieldProps) {
  const { protocols } = useQueuedConfig(base.join(' ')).node((protocols) => ({ protocols }), base)
  const { interfaces } = useQueuedConfig('interfaces').node((interfaces) => ({ interfaces }), ['interfaces'])
  const address = identifyingAddress(protocols, interfaces, vrf)
  const suggestion = address && netFrom(address)

  return (
    <Stack gap={4} align="stretch">
      <TextField
        label="Address of this router (NET)"
        required
        placeholder="49.0001.1920.0000.2001.00"
        value={value}
        onChange={onChange}
        error={netError(value) ?? (submitted && !value.trim() && 'Enter a NET.')}
      />
      <Text size="xs" c="dimmed">
        It identifies this router, but is no IP address. In 49.0001.1920.0000.2001.00, 49.0001 is the area, and the next
        three groups are the ID of the router, which no other one in the network may have. 00 is always the end.
      </Text>
      {suggestion && !value.trim() && (
        <Button variant="default" size="compact-xs" className="self-start" onClick={() => onChange(suggestion)}>
          Use {suggestion}, made from {address}
        </Button>
      )}
    </Stack>
  )
}
