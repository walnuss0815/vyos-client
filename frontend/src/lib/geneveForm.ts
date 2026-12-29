import { formatWith } from './interfaceConfigForm'
import type { InterfaceOptions } from './interfaceOptions'
import { ipAddressError } from './fieldChecks'
import { blankOverlay, overlayErrors, OVERLAY_PATHS, type OverlayFields } from './overlayForm'

interface OwnFields extends OverlayFields {
  remote: string
  /** Carries IP packets without Ethernet. */
  onlyIp: boolean
}

export type GeneveValues = InterfaceOptions & OwnFields

export const geneveFormat = formatWith<OwnFields>(
  { ...blankOverlay, remote: '', onlyIp: false },
  { ...OVERLAY_PATHS, remote: ['remote'], onlyIp: ['parameters', 'ip', 'innerproto'] },
)

type Errors = Partial<Record<keyof GeneveValues, string>>

export const geneveMissing = ({ vni, remote }: GeneveValues): Errors => ({
  vni: vni.trim() ? undefined : 'Enter a number.',
  remote: remote.trim() ? undefined : 'Enter the address of the other side.',
})

/** What is wrong with the values. `others` are the other GENEVE interfaces. */
export function geneveErrors(values: GeneveValues, others: (GeneveValues & { name: string })[]): Errors {
  const errors = overlayErrors(values, [values.remote])
  const keyOf = ({ vni, remote, port }: GeneveValues) => `${Number(vni)} ${remote.trim()} ${port.trim() || '6081'}`
  const same = values.vni.trim() && others.find((other) => keyOf(other) === keyOf(values))
  return {
    ...errors,
    vni: errors.vni ?? (same ? `${same.name} already has this number and the same other side.` : undefined),
    remote: ipAddressError(values.remote),
  }
}
