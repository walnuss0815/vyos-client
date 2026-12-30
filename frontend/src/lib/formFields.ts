/** What the fields of a form get, in a drawer or a SettingsForm. */
export interface FormState<V> {
  values: V
  update: <K extends keyof V>(key: K, value: V[K]) => void
  submitted: boolean
}

/** What a component gets that shows some fields of any form that has them. */
export interface PartialForm<V> {
  values: V
  update: (key: keyof V, value: V[keyof V]) => void
  submitted: boolean
}

/** The value of one field and how to change it. */
export function fieldOf<V>({ values, update }: Pick<FormState<V>, 'values' | 'update'>) {
  return <K extends keyof V>(key: K) => ({ value: values[key], onChange: (value: V[K]) => update(key, value) })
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
