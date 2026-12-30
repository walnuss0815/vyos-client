import type { ComparedValues } from './configOps'

/** Whether the router has the option of a field. `values` are those of the form,
 * or an object or entry inside of them. */
export type HasField = <V extends object>(values: V, key: keyof V) => boolean

/** What the fields of a form get, in a drawer or a SettingsForm. */
export interface FormState<V> {
  values: V
  update: <K extends keyof V>(key: K, value: V[K]) => void
  submitted: boolean
  hasField: HasField
}

/** What a component gets that shows some fields of any form that has them. */
export interface PartialForm<V> {
  values: V
  update: (key: keyof V, value: V[keyof V]) => void
  submitted: boolean
  hasField: HasField
}

/** The value of one field and how to change it, and `hidden` if the router lacks
 * its option. Without `hasField`, all fields show. */
export function fieldOf<V extends object>({
  values,
  update,
  hasField,
}: Pick<FormState<V>, 'values' | 'update'> & { hasField?: HasField }) {
  return <K extends keyof V>(key: K) => ({
    value: values[key],
    onChange: (value: V[K]) => update(key, value),
    ...(hasField?.(values, key) === false && { hidden: true }),
  })
}

/** Looks for each field where toOps writes it. What isn't found there, such as a
 * field without an entry in a table of paths, counts as an option that exists. */
export function hasFieldIn(compared: ComparedValues[], has: (path: string[]) => boolean): HasField {
  return (values, key) => {
    const list = compared.find((other) => !other.paths && other.values === values[key])
    if (list) return has(list.base)

    const pathsIn = (candidates: ComparedValues[]) =>
      candidates.flatMap(({ base, paths }) =>
        paths && Object.hasOwn(paths, key) ? [[...base, ...paths[key as string]]] : [],
      )
    let paths = pathsIn(compared.filter((other) => other.values === values))
    if (paths.length === 0) {
      // toOps often compares a copy. It has the same keys, but objects and entries
      // inside of the form can have some of them too.
      const inside = new Set<unknown>(Object.values(values).flat())
      paths = pathsIn(
        compared.filter(
          (other) => !inside.has(other.values) && Object.keys(other.paths ?? {}).every((name) => name in values),
        ),
      )
    }
    return paths.length === 0 || paths.some(has)
  }
}

const emptyLike = (value: unknown) =>
  Array.isArray(value) ? [] : typeof value === 'string' ? '' : typeof value === 'boolean' ? false : undefined
const isEmpty = (value: unknown) => !value || (Array.isArray(value) && value.length === 0)
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Replaces what is in fields that the router lacks, also in objects and entries
 * inside of the form: with the value of the existing `entry`, so that nothing is
 * queued for it, or with an empty one. Returns the same object if there are none. */
export function withoutHidden<V extends object>(values: V, hasField: HasField, entry?: object): V {
  const former = entry as Record<string, unknown> | undefined
  return replaceHidden(values, hasField, (key, value) => (former ? former[key] : emptyLike(value)), former)
}

function replaceHidden<V extends object>(
  values: V,
  hasField: HasField,
  replacement: (key: string, value: unknown) => unknown,
  former?: Record<string, unknown>,
): V {
  const changed = Object.entries(values).flatMap(([key, value]) => {
    const next = hasField(values, key as keyof V) ? inside(value, former?.[key]) : replacement(key, value)
    return next === value ? [] : [[key, next] as const]
  })
  return changed.length > 0 ? { ...values, ...Object.fromEntries(changed) } : values

  function inside(value: unknown, before: unknown): unknown {
    if (isObject(value)) return withoutHidden(value, hasField, isObject(before) ? before : undefined)
    if (!Array.isArray(value)) return value
    // Which entry was which isn't known here. So a value only goes if no entry had one.
    const old = Array.isArray(before) ? before.filter(isObject) : []
    const entries = value.map((item) =>
      isObject(item)
        ? replaceHidden(item, hasField, (key, own) => (old.every((other) => isEmpty(other[key])) ? emptyLike(own) : own))
        : item,
    )
    return entries.some((item, i) => item !== value[i]) ? entries : value
  }
}

/** The entries that will exist after the commit. */
export function keptEntries<T extends { queued?: string }>(entries: T[]): T[] {
  return entries.filter((entry) => entry.queued !== 'deleted')
}

/** What is wrong with the name of something that has to exist. Nothing as long
 * as the `names` aren't known. */
export function missingError(value: string, names: string[] | undefined, noun: string): string | undefined {
  return value && names && !names.includes(value) ? `There is no ${noun} ${value}.` : undefined
}

/** Changes several fields of a SettingsForm at once. */
export function updateAll<V>(update: FormState<V>['update']) {
  return (changed: Partial<V>) => {
    for (const key of Object.keys(changed) as (keyof V)[]) update(key, changed[key]!)
  }
}
