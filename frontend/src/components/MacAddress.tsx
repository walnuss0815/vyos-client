import { Text } from '@mantine/core'

/** A MAC address with the vendor of the device in small text below, if the router knows it. */
export default function MacAddress({ mac, vendor }: { mac: string; vendor?: string }) {
  return (
    // One element: DataTable puts the first column into a flex row.
    <span>
      {mac}
      {vendor && (
        <Text span display="block" size="xs" c="dimmed" ff="text" style={{ overflowWrap: 'anywhere' }}>
          {vendor}
        </Text>
      )}
    </span>
  )
}
