import { useState } from 'react'
import { hasCredentials, ROLLING_URL, STREAM_URL, updateCheckPath, updateSourceOf } from '../../lib/systemUpdateForm'
import SecretField from '../SecretField'
import SelectField from '../SelectField'
import TextField from '../TextField'

const LABELS = { rolling: 'Rolling', stream: 'Stream', own: 'Own address' }
const ADDRESSES: Record<string, string> = { rolling: ROLLING_URL, stream: STREAM_URL }

interface UpdateSourceFieldProps {
  /** The address as it is on the router, which may contain a password. */
  saved: string
  value: string
  onChange: (value: string) => void
  error?: string
}

/** Where VyOS looks for a new version: the file for rolling releases, the one
 * of this project for Stream, or any address. It only sets the address. */
export default function UpdateSourceField({ saved, value, onChange, error }: UpdateSourceFieldProps) {
  // Stays on "Own address" while the address is still one of the others, or
  // empty, and for a password, which must stay in view to be removed.
  const [own, setOwn] = useState(() => hasCredentials(saved))
  const preset = updateSourceOf(value)
  const choice = own || (value && !preset) ? 'own' : (preset ?? '')

  function choose(next: string) {
    setOwn(next === 'own')
    if (next !== 'own') onChange(ADDRESSES[next] ?? '')
    else if (hasCredentials(saved)) onChange(saved)
  }

  return (
    <>
      <SelectField
        label="Update source"
        hint="Rolling and Stream are files that list the newest versions: VyOS keeps the first, this project the second. With your own address, you trust whoever keeps the file."
        empty="Not set"
        options={['rolling', 'stream', 'own']}
        labels={LABELS}
        value={choice}
        onChange={choose}
        error={choice === 'own' ? undefined : error}
      />
      {choice === 'own' && <AddressField saved={saved} value={value} onChange={onChange} error={error} />}
    </>
  )
}

/** Doesn't show an address that contains a password. */
function AddressField({ saved, value, onChange, error }: UpdateSourceFieldProps) {
  const props = {
    label: 'Update address',
    hint: 'A file that names the current version. The router also asks it when you commit a change here.',
    error,
  }
  if (!hasCredentials(saved)) {
    return (
      <TextField
        {...props}
        type="url"
        placeholder="https://example.com/version.json"
        value={value}
        onChange={onChange}
      />
    )
  }
  return (
    <SecretField
      {...props}
      path={[...updateCheckPath(), 'url']}
      isSet
      value={value === saved ? undefined : value || null}
      onChange={(secret) => onChange(secret === undefined ? saved : (secret ?? ''))}
    />
  )
}
