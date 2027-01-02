import { Combobox, Group, NativeSelect, type NativeSelectProps } from '@mantine/core'
import InfoTooltip from './InfoTooltip'
import TextField from './TextField'

interface SelectFieldProps extends Omit<NativeSelectProps, 'data' | 'onChange'> {
  value: string
  onChange: (value: string) => void
  /** See TextField. */
  locked?: boolean
  /** The only values VyOS accepts. If it accepts others, use SuggestField. */
  options: readonly string[]
  /** What to show instead of the values themselves. */
  labels?: Record<string, string>
  /** What no value means, such as "Default (8)". Left out if there always is one. */
  empty?: string
  /** A short explanation behind an "i" icon in the field. */
  hint?: string
  /** For an option that the router lacks, see fieldOf. */
  hidden?: boolean
}

/** A form field with a fixed set of values. */
export default function SelectField({ value, onChange, options, labels = {}, empty, hint, hidden, locked, ...props }: SelectFieldProps) {
  if (hidden) return null
  if (locked) {
    const { label, error } = props
    return <TextField {...{ label, error, hint, onChange }} value={labels[value] ?? (value || empty)} locked />
  }
  // Otherwise the field would show another value than the one that is set.
  const known = (value === '' && empty !== undefined) || options.includes(value)

  return (
    <NativeSelect
      value={value}
      onChange={(e) => onChange(e.target.value)}
      data={[
        ...(empty === undefined ? [] : [{ value: '', label: empty }]),
        ...[...options, ...(known ? [] : [value])].map((option) => ({ value: option, label: labels[option] ?? option })),
      ]}
      rightSectionWidth={hint ? 48 : undefined}
      rightSection={
        hint && (
          <Group gap={4} wrap="nowrap">
            {/* The section lets clicks through to the select below it. */}
            <span className="pointer-events-auto flex">
              <InfoTooltip text={hint} />
            </span>
            <Combobox.Chevron size="xs" />
          </Group>
        )
      }
      {...props}
    />
  )
}
