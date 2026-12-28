import { Checkbox, Group } from '@mantine/core'
import InfoTooltip from './InfoTooltip'

interface CheckFieldProps {
  label: string
  value: boolean
  onChange: (value: boolean) => void
  /** A short explanation behind an "i" icon next to the field. */
  hint?: string
  error?: string
}

/** A form field that is on or off. */
export default function CheckField({ label, value, onChange, hint, error }: CheckFieldProps) {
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
