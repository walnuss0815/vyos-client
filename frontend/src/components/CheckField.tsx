import { Checkbox, Group } from '@mantine/core'
import InfoTooltip from './InfoTooltip'

interface CheckFieldProps {
  label: string
  value: boolean
  onChange: (value: boolean) => void
  /** A short explanation behind an "i" icon next to the field. */
  hint?: string
}

/** A form field that is on or off. */
export default function CheckField({ label, value, onChange, hint }: CheckFieldProps) {
  return (
    <Group gap={4} wrap="nowrap">
      <Checkbox label={label} checked={value} onChange={(e) => onChange(e.target.checked)} />
      {hint && <InfoTooltip text={hint} />}
    </Group>
  )
}
