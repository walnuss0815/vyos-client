type KeysOf<V, T> = { [K in keyof V]: V[K] extends T ? K : never }[keyof V]

/** The props of the fields of a neighbor, which show what its peer group has
 * set. `group` is undefined for the group itself. `has` tells whether the
 * router has the option of a field. */
export function inheritingFields<V>(
  values: V,
  update: (changed: Partial<V>) => void,
  group: V | undefined,
  has: (key: keyof V) => boolean,
) {
  return {
    text: <K extends KeysOf<V, string>>(key: K, placeholder?: string) => ({
      value: values[key] as string,
      onChange: (value: string) => update({ [key]: value } as unknown as Partial<V>),
      placeholder: group?.[key] ? `${group[key] as string} (from the group)` : placeholder,
      hidden: !has(key),
    }),
    /** For a SelectField. `empty` is what no value means. */
    choice: <K extends KeysOf<V, string>>(key: K, empty: string, labels: Record<string, string> = {}) => {
      const inherited = group?.[key] as string | undefined
      return {
        value: values[key] as string,
        onChange: (value: string) => update({ [key]: value } as unknown as Partial<V>),
        labels,
        empty: inherited ? `${labels[inherited] ?? inherited} (from the group)` : empty,
        hidden: !has(key),
      }
    },
    check: <K extends KeysOf<V, boolean>>(key: K, label: string) => ({
      label: group?.[key] ? `${label} (on in the group)` : label,
      value: values[key] as boolean,
      onChange: (value: boolean) => update({ [key]: value } as unknown as Partial<V>),
      hidden: !has(key),
    }),
  }
}
