import { useContext } from 'react'
import GenerateButton from './GenerateButton'
import { GeneratedSecrets } from './generatedSecrets'
import SecretField, { type SecretFieldProps } from './SecretField'
import ShownOnce from './ShownOnce'

interface GeneratedSecretFieldProps extends SecretFieldProps {
  /** Creates a random value in the browser. */
  generate: () => string
}

/** A SecretField in a FormDrawer, for what both sides need. It can create a random value, and
 * shows that until the form is closed. */
export default function GeneratedSecretField({ generate, ...props }: GeneratedSecretFieldProps) {
  const { label, value, onChange, isSet, disabled, hidden } = props
  const generated = useContext(GeneratedSecrets)
  if (hidden) return null

  function create() {
    const secret = generate()
    generated.add(secret)
    onChange(secret)
  }

  return (
    <div>
      <SecretField {...props} />
      <GenerateButton target={label} exists={isSet || !!value} disabled={disabled} onGenerate={create} />
      {value && generated.has(value) && <ShownOnce target={label} text={value} />}
    </div>
  )
}
