import TextField from './TextField'

interface EntryNameFieldProps {
  /** Such as "Address", if it isn't "Name". */
  label?: string
  /** The names of all entries. */
  names: string[]
  value: string
  onChange: (name: string) => void
  isNew: boolean
  submitted: boolean
  placeholder: string
  /** What is wrong with a name that isn't empty. */
  check?: (name: string) => string | false | undefined
  hint?: string
  /** For an option that the router lacks, see fieldOf. */
  hidden?: boolean
}

/** The name of an entry of an EntriesField. */
export default function EntryNameField({ names, value, isNew, submitted, check, ...props }: EntryNameFieldProps) {
  const name = value.trim()
  const isTwice = names.filter((other) => other.trim() === name).length > 1
  return (
    <TextField
      label="Name"
      required={isNew}
      locked={!isNew}
      value={value}
      error={name ? (isTwice ? 'Already in the list. Enter another one.' : isNew && check?.(name)) : submitted && 'Enter a name.'}
      {...props}
    />
  )
}
