import { fieldOps, readFields, type FieldPaths, type Secret } from './configOps'
import { child } from './configTree'

/** How a port signs in to the network that it is connected to (802.1X). */
export interface EapolValues {
  certificate: string
  /** To check the other side. */
  cas: string[]
  passphrase: Secret
  isSet: { passphrase: boolean }
}

type EapolFields = Omit<EapolValues, 'isSet'>

const PATHS: FieldPaths<EapolFields> = {
  certificate: ['eapol', 'certificate'],
  cas: ['eapol', 'ca-certificate'],
  passphrase: ['eapol', 'passphrase'],
}

export const blankEapol: EapolValues = { certificate: '', cas: [], passphrase: undefined, isSet: { passphrase: false } }

/** `node` is that of the interface. */
export const parseEapol = (node: unknown): EapolValues => ({
  ...readFields<EapolFields>(node, blankEapol, PATHS),
  isSet: { passphrase: child(child(node, 'eapol'), 'passphrase') !== undefined },
})

export function eapolOps(path: string[], before: EapolValues, after: EapolValues) {
  // A passphrase that isn't there must not keep the node.
  const known = ({ certificate, cas, passphrase }: EapolValues) => ({
    certificate,
    cas,
    passphrase: before.isSet.passphrase ? passphrase : (passphrase ?? null),
  })
  // VyOS rejects an empty `eapol`.
  return fieldOps<EapolFields>(path, known(before), known(after), PATHS, [['eapol']])
}

export const isEapolEmpty = ({ certificate, cas, passphrase, isSet }: EapolValues) =>
  !certificate && cas.length === 0 && !passphrase && !isSet.passphrase

/** VyOS needs a certificate for any of the other options. */
export function eapolCertificateError({ certificate, cas, passphrase, isSet }: EapolValues): string | undefined {
  const hasPassphrase = !!passphrase || (isSet.passphrase && passphrase !== null)
  if (!certificate && (cas.length > 0 || hasPassphrase)) return 'Choose a certificate, or remove the other two.'
}
