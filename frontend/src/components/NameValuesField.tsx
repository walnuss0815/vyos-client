import { SimpleGrid } from '@mantine/core'
import { blankNameValue, isSecretName, type NameValueFormValues } from '../lib/containerForm'
import EntriesField from './EntriesField'
import EntryNameField from './EntryNameField'
import SecretField from './SecretField'
import TextField from './TextField'

interface NameValuesFieldProps {
  legend: string
  /** What one entry is, such as "variable". */
  entryName: string
  entries: NameValueFormValues[]
  onChange: (entries: NameValueFormValues[]) => void
  submitted: boolean
  /** The full config path of the list. */
  path: string[]
  /** An example of an entry. */
  example: { name: string; value: string }
  /** What is wrong with a name that isn't empty. */
  checkName?: (name: string) => string | false
  /** For an option that the router lacks, see fieldOf. */
  hidden?: boolean
}

/** Names with a value each, such as environment variables. Values of names
 * that look like a secret are write-only. */
export default function NameValuesField({
  legend,
  entryName,
  entries,
  onChange,
  submitted,
  path,
  example,
  checkName,
  hidden,
}: NameValuesFieldProps) {
  function valueError(value: string, isKept: boolean) {
    if (value.includes("'")) return "Leave out the single quote (')."
    return submitted && !value.trim() && !isKept && 'Enter a value.'
  }

  return (
    <EntriesField legend={legend} entryName={entryName} entries={entries} onChange={onChange} blank={blankNameValue} hidden={hidden}>
      {({ name, value }, updateEntry, isNew) => {
        const isSecret = isSecretName(name)
        return (
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <EntryNameField
              names={entries.map((entry) => entry.name)}
              value={name}
              onChange={(next) => updateEntry({ name: next })}
              isNew={isNew}
              submitted={submitted}
              placeholder={example.name}
              check={checkName}
            />
            {isSecret ? (
              <SecretField
                label="Value"
                required
                value={value}
                onChange={(next) => updateEntry({ value: next })}
                isSet={!isNew}
                path={[...path, name.trim(), 'value']}
                revealable
                error={valueError(value ?? '', !isNew)}
              />
            ) : (
              <TextField
                label="Value"
                required
                placeholder={example.value}
                value={value ?? ''}
                onChange={(next) => updateEntry({ value: next })}
                error={valueError(value ?? '', false)}
              />
            )}
          </SimpleGrid>
        )
      }}
    </EntriesField>
  )
}
