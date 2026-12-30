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

/** The values of a new entry without those that the router lacks. */
export function withoutHidden<V extends object>(values: V, hasField: HasField): V {
  const hidden = (Object.keys(values) as (keyof V)[]).filter((key) => !hasField(values, key))
  if (hidden.length === 0) return values
  const emptied = hidden.map((key) => {
    const value = values[key]
    return [key, Array.isArray(value) ? [] : typeof value === 'string' ? '' : typeof value === 'boolean' ? false : undefined]
  })
  return { ...values, ...Object.fromEntries(emptied) }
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
