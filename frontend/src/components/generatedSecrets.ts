import { createContext } from 'react'

/** The secrets that were created in an open form, see GeneratedSecretField. The
 * form has them, because a field can go and come back with its value. */
export const GeneratedSecrets = createContext(new Set<string>())
