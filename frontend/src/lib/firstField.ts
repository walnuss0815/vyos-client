const FIELDS = ':is(input:not([type="hidden"], [readonly]), select, textarea, button):not(:disabled, [tabindex="-1"])'

/** The first field of a form that can be changed, or the button that adds an
 * entry to a list. */
export const firstField = (form: HTMLElement | null) => form?.querySelector<HTMLElement>(FIELDS)
