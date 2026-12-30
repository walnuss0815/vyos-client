import SelectField from './SelectField'

type Flags<K extends string> = Record<K, boolean>

interface FlagSelectFieldProps<K extends string> {
  label: string
  /** The flags that each choice sets. */
  choices: Record<string, K[]>
  values: Flags<K>
  onChange: (flags: Flags<K>) => void
  /** What no choice means. */
  empty: string
  hint?: string
  error?: string
  /** For an option that the router lacks, see fieldOf. */
  hidden?: boolean
}

/** A form field for flags that exclude each other. */
export default function FlagSelectField<K extends string>({
  choices,
  values,
  onChange,
  ...props
}: FlagSelectFieldProps<K>) {
  const flags = [...new Set(Object.values(choices).flat())]
  const isChosen = (choice: string) => flags.every((flag) => values[flag] === choices[choice].includes(flag))

  return (
    <SelectField
      options={Object.keys(choices)}
      value={Object.keys(choices).find(isChosen) ?? ''}
      onChange={(choice) =>
        onChange(Object.fromEntries(flags.map((flag) => [flag, choices[choice]?.includes(flag) ?? false])) as Flags<K>)
      }
      {...props}
    />
  )
}
