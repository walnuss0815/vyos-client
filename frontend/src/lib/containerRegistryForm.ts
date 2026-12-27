import { fieldOps, type Secret } from './configOps'
import { containerRegistryPath } from './containerParse'
import type { ContainerRegistry } from './containerTypes'
import type { ConfigOp } from './vyosApi'

export interface ContainerRegistryFormValues {
  username: string
  password: Secret
  disabled: boolean
  insecure: boolean
  mirrorAddress: string
  mirrorHostName: string
  mirrorPort: string
  mirrorPath: string
}

export function blankContainerRegistryFormValues(): ContainerRegistryFormValues {
  return {
    username: '',
    password: undefined,
    disabled: false,
    insecure: false,
    mirrorAddress: '',
    mirrorHostName: '',
    mirrorPort: '',
    mirrorPath: '',
  }
}

export function containerRegistryToFormValues(registry: ContainerRegistry): ContainerRegistryFormValues {
  return {
    username: registry.username ?? '',
    password: undefined,
    disabled: registry.disabled,
    insecure: registry.insecure,
    mirrorAddress: registry.mirror?.address ?? '',
    mirrorHostName: registry.mirror?.hostName ?? '',
    mirrorPort: registry.mirror?.port ?? '',
    mirrorPath: registry.mirror?.path ?? '',
  }
}

/** VyOS rejects `authentication` without a user name and password, and an
 * empty `mirror` would replace the registry's address with nothing. */
export function containerRegistryFormToOps(
  name: string,
  before: ContainerRegistry | undefined,
  values: ContainerRegistryFormValues,
): ConfigOp[] {
  const base = containerRegistryPath(name)
  const ops = fieldOps(
    base,
    before ? containerRegistryToFormValues(before) : blankContainerRegistryFormValues(),
    values,
    {
      username: ['authentication', 'username'],
      password: ['authentication', 'password'],
      disabled: ['disable'],
      insecure: ['insecure'],
      mirrorAddress: ['mirror', 'address'],
      mirrorHostName: ['mirror', 'host-name'],
      mirrorPort: ['mirror', 'port'],
      mirrorPath: ['mirror', 'path'],
    },
    [['authentication'], ['mirror']],
  )
  // A registry without any options is valid too.
  return !before && ops.length === 0 ? [{ op: 'set', path: base }] : ops
}
