import { Checkbox, Group } from '@mantine/core'
import InfoTooltip from './InfoTooltip'

interface CheckGroupFieldProps {
  label: string
  /** The only values VyOS accepts. If there are many, use ListField. */
  options: readonly string[]
  /** What to show instead of the values themselves. */
  labels?: Record<string, string>
  value: string[]
  onChange: (value: string[]) => void
  error?: string | false
  /** A short explanation behind an "i" icon after the options. */
  hint?: string
  /** For an option that the router lacks, see fieldOf. */
  hidden?: boolean
}

/** A form field for any number of a few fixed values. */
export default function CheckGroupField({
  label,
  options,
  labels = {},
  value,
  onChange,
  error,
  hint,
  hidden,
}: CheckGroupFieldProps) {
  if (hidden) return null
  // Otherwise a value that is set would not show, and be lost with the next click.
  const all = [...options, ...value.filter((other) => !options.includes(other))]

  return (
    <Checkbox.Group size="xs" label={label} value={value} onChange={onChange} error={error}>
      <Group gap="sm" my={6}>
        {all.map((option, index) => (
          <Checkbox
            key={option}
            value={option}
            label={labels[option] ?? option}
            // The first one gets the focus after a failed submit.
            aria-invalid={error && index === 0 ? true : undefined}
          />
        ))}
        {hint && <InfoTooltip text={hint} />}
      </Group>
    </Checkbox.Group>
  )
}
