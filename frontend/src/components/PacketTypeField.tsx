import SelectField from './SelectField'

interface PacketTypeFieldProps {
  value: string
  onChange: (value: string) => void
  /** For an option that the router lacks, see fieldOf. */
  hidden?: boolean
}

/** Whom the frame of a packet was sent to, as a condition of a rule. */
export default function PacketTypeField(props: PacketTypeFieldProps) {
  return (
    <SelectField
      label="Packet type"
      options={['host', 'broadcast', 'multicast', 'other']}
      empty="any"
      hint="Whom the frame was sent to in the local network: this router (host), everyone, a group or another device."
      {...props}
    />
  )
}
