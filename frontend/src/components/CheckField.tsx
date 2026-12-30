import { Checkbox, Group } from '@mantine/core'
import InfoTooltip from './InfoTooltip'

interface CheckFieldProps {
  label: string
  value: boolean
  onChange: (value: boolean) => void
  /** A short explanation behind an "i" icon next to the field. */
  hint?: string
  error?: string
  /** For an option that the router lacks, see fieldOf. */
  hidden?: boolean
}

/** A form field that is on or off. */
export default function CheckField({ label, value, onChange, hint, error, hidden }: CheckFieldProps) {
  if (hidden) return null
  return (
    <Group gap={4} wrap="nowrap">
      <Checkbox
        label={label}
        checked={value}
        onChange={(e) => onChange(e.target.checked)}
        error={error}
        aria-invalid={!!error || undefined}
      />
      {hint && <InfoTooltip text={hint} />}
    </Group>
  )
}
