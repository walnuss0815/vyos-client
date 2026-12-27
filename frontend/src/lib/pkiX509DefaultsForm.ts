import { fieldOps } from './configOps'
import { pkiX509DefaultsPath } from './pkiParse'
import type { PKIX509Defaults } from './pkiTypes'
import type { ConfigOp } from './vyosApi'

export interface PKIX509DefaultsFormValues {
  country: string
  state: string
  locality: string
  organization: string
}

export function x509DefaultsToFormValues(defaults: PKIX509Defaults): PKIX509DefaultsFormValues {
  return {
    country: defaults.country ?? '',
    state: defaults.state ?? '',
    locality: defaults.locality ?? '',
    organization: defaults.organization ?? '',
  }
}

export function x509DefaultsFormToOps(
  before: PKIX509DefaultsFormValues,
  after: PKIX509DefaultsFormValues,
): ConfigOp[] {
  return fieldOps(pkiX509DefaultsPath(), before, after, {
    country: ['country'],
    state: ['state'],
    locality: ['locality'],
    organization: ['organization'],
  })
}
