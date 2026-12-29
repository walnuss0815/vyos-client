import { entryOps, fieldOps, readEntries, readFields, type FieldPaths, type Secret } from './configOps'
import { child } from './configTree'
import { numberError } from './fieldChecks'
import { withNode, type InterfaceFormat } from './interfaceConfigForm'
import { blankInterfaceOptions, interfaceOptionOps, parseInterfaceOptions, type InterfaceOptions } from './interfaceOptions'
import { lowerMtuError } from './overlayForm'
import type { ConfigOp } from './vyosApi'

/** Another device, with a fixed key. */
export interface MacsecPeer {
  name: string
  mac: string
  key: Secret
  disabled: boolean
  isSet: { key: boolean }
}

/** The digits of the keys for each cipher. */
export const KEY_DIGITS: Record<string, number> = { 'gcm-aes-256': 64, 'gcm-aes-128': 32 }

export interface MacsecValues extends InterfaceOptions {
  sourceInterface: string
  cipher: string
  encrypt: boolean
  replayWindow: string
  /** Whether the devices agree on their keys (MKA), or have fixed ones. */
  keys: 'mka' | 'static'
  keyName: string
  mkaKey: Secret
  priority: string
  staticKey: Secret
  peers: MacsecPeer[]
  isSet: { mka: boolean; mkaKey: boolean; static: boolean; staticKey: boolean }
}

type CommonFields = Pick<MacsecValues, 'sourceInterface' | 'cipher' | 'encrypt' | 'replayWindow'>
type MkaFields = Pick<MacsecValues, 'keyName' | 'mkaKey' | 'priority'>

const COMMON_PATHS: FieldPaths<CommonFields> = {
  sourceInterface: ['source-interface'],
  cipher: ['security', 'cipher'],
  encrypt: ['security', 'encrypt'],
  replayWindow: ['security', 'replay-window'],
}
const MKA_PATHS: FieldPaths<MkaFields> = { keyName: ['ckn'], mkaKey: ['cak'], priority: ['priority'] }
const PEER = {
  id: 'name' as const,
  blank: { mac: '', key: undefined, disabled: false, isSet: { key: false } },
  fields: { mac: ['mac'], key: ['key'], disabled: ['disable'] },
}

const noCommon: CommonFields = { sourceInterface: '', cipher: '', encrypt: false, replayWindow: '' }
const noMka: MkaFields = { keyName: '', mkaKey: undefined, priority: '' }
const nothing: MacsecValues = {
  ...blankInterfaceOptions,
  ...noCommon,
  ...noMka,
  keys: 'mka',
  staticKey: undefined,
  peers: [],
  isSet: { mka: false, mkaKey: false, static: false, staticKey: false },
}

export const macsecFormat: InterfaceFormat<MacsecValues> = {
  blank: { ...nothing, cipher: 'gcm-aes-256', encrypt: true },
  parse(node) {
    const security = child(node, 'security')
    const [mka, fixed] = [child(security, 'mka'), child(security, 'static')]
    return {
      ...parseInterfaceOptions(node),
      ...readFields(node, noCommon, COMMON_PATHS),
      ...readFields(mka, noMka, MKA_PATHS),
      staticKey: undefined,
      keys: fixed === undefined ? 'mka' : 'static',
      peers: readEntries<MacsecPeer, 'name'>(child(fixed, 'peer'), PEER).map((peer) => ({
        ...peer,
        isSet: { key: child(child(child(fixed, 'peer'), peer.name), 'key') !== undefined },
      })),
      isSet: {
        mka: mka !== undefined,
        mkaKey: child(mka, 'cak') !== undefined,
        static: fixed !== undefined,
        staticKey: child(fixed, 'key') !== undefined,
      },
    }
  },
  toOps(path, before, after) {
    const old = before ?? nothing
    const [mka, fixed] = [
      [...path, 'security', 'mka'],
      [...path, 'security', 'static'],
    ]
    const other = after.keys === 'mka' ? 'static' : 'mka'
    // VyOS only rejects both together with encryption. Without, it accepts them.
    const isDropped = old.isSet[other] && (after.encrypt || after.keys !== old.keys)
    const drop: ConfigOp[] = isDropped ? [{ op: 'delete', path: other === 'mka' ? mka : fixed }] : []
    const keys =
      after.keys === 'mka'
        ? fieldOps<MkaFields>(mka, old, after, MKA_PATHS)
        : [
            ...fieldOps(fixed, { key: old.staticKey }, { key: after.staticKey }, { key: ['key'] }),
            ...entryOps<MacsecPeer, 'name'>({ path: [...fixed, 'peer'], before: old.peers, after: after.peers, ...PEER }),
          ]
    return withNode(path, before, [
      ...fieldOps<CommonFields>(path, old, after, COMMON_PATHS),
      ...drop,
      ...keys,
      ...interfaceOptionOps(path, old, after),
    ])
  },
}

// --- checks ----------------------------------------------------------------------

/** What is wrong with a new key. `wasCipher` is the cipher that the key on the
 * router is for. */
export function macsecKeyError(key: Secret, isSet: boolean, cipher: string, wasCipher: string): string | undefined {
  const digits = KEY_DIGITS[cipher]
  if (!digits) return
  if (key) return /^[\da-f]+$/i.test(key.trim()) && key.trim().length === digits ? undefined : `Enter ${digits} hexadecimal digits.`
  if (key === undefined && isSet && cipher !== wasCipher) return `Enter a new key. This cipher needs ${digits} digits.`
}

export function keyNameError(input: string): string | undefined {
  const name = input.trim()
  // VyOS also accepts an odd number, but then its service doesn't start.
  if (name && (!/^[\da-f]{2,64}$/i.test(name) || name.length % 2 === 1)) {
    return 'Enter 2 to 64 hexadecimal digits, and an even number of them.'
  }
}

export const willHaveKey = (key: Secret, isSet: boolean) => (key === undefined ? isSet : !!key)

export const replayWindowError = (input: string) => numberError(input, 0, 4294967295)

/** VyOS wants 40 bytes for the encryption and two VLAN tags. */
export const macsecMtuError = ({ mtu, sourceInterface }: MacsecValues, mtuOf: (name: string) => number | undefined) =>
  lowerMtuError(Number(mtu.trim() || '1460'), 40, sourceInterface, mtuOf(sourceInterface.trim()))
