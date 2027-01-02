import { TextInput } from '@mantine/core'
import { useState, type ReactNode } from 'react'

export interface ConfigFile {
  name: string
  content: string
}

interface ConfigFileInputProps {
  file?: ConfigFile
  /** Also called without a file as soon as another one is chosen, so that
   * nothing of the previous one is left. */
  onChange: (file?: ConfigFile) => void
  error?: ReactNode
  /** While something is done with the file. */
  disabled?: boolean
}

/** Reads a configuration file. Give it another `key` to empty it. */
export default function ConfigFileInput({ file, onChange, error, disabled }: ConfigFileInputProps) {
  const [readError, setReadError] = useState<string>()

  function choose(e: React.ChangeEvent<HTMLInputElement>) {
    const chosen = e.target.files?.[0]
    onChange(undefined)
    setReadError(undefined)
    if (!chosen) return
    const reader = new FileReader()
    reader.onload = () => onChange({ name: chosen.name, content: String(reader.result) })
    reader.onerror = () => setReadError('Failed to read the file.')
    reader.readAsText(chosen)
  }

  return (
    <TextInput
      type="file"
      label="Configuration file"
      accept=".txt,.boot,.conf"
      disabled={disabled}
      onChange={choose}
      description={file && !error ? `${file.name}: ${file.content.length.toLocaleString()} characters` : undefined}
      inputWrapperOrder={['label', 'input', 'description', 'error']}
      error={readError ?? error}
    />
  )
}
