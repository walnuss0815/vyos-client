import {
  createTheme,
  type CSSVariablesResolver,
  type MantineColorSchemeManager,
} from '@mantine/core'
import { useThemeStore } from '../store/theme'

/** Mantine's look with index.css's palette: `dark` holds the surfaces
 * (0-3 text, 4 border, 5 hover, 6 input, 7 panel, 8 page). */
export const theme = createTheme({
  primaryColor: 'blue',
  primaryShade: 6,
  black: '#0f172a',
  fontFamily: 'var(--font-sans)',
  fontFamilyMonospace: 'var(--font-mono)',
  headings: { fontFamily: 'var(--font-sans)', fontWeight: '600' },
  defaultRadius: 'md',
  colors: {
    dark: ['#e2e8f0', '#cad5e2', '#90a1b9', '#7c8ba1', '#364055', '#1f2430', '#161a23', '#10131a', '#0b0d12', '#07090d'],
    gray: ['#f8fafc', '#f1f5f9', '#e9eef5', '#e2e8f0', '#cbd5e1', '#64748b', '#475569', '#334155', '#1e293b', '#0f172a'],
    blue: ['#eff6ff', '#dbeafe', '#bfdbfe', '#93c5fd', '#60a5fa', '#3b82f6', '#2563eb', '#1d4ed8', '#1e40af', '#1e3a8a'],
    green: ['#f0fdf4', '#dcfce7', '#bbf7d0', '#86efac', '#4ade80', '#22c55e', '#15803d', '#166534', '#14532d', '#052e16'],
    yellow: ['#fffbeb', '#fef3c7', '#fde68a', '#fcd34d', '#fbbf24', '#f59e0b', '#b45309', '#92400e', '#78350f', '#451a03'],
    red: ['#fef2f2', '#fee2e2', '#fecaca', '#fca5a5', '#f87171', '#ef4444', '#dc2626', '#b91c1c', '#991b1b', '#7f1d1d'],
  },
  components: {
    ActionIcon: { defaultProps: { variant: 'subtle', color: 'gray' } },
    Autocomplete: { defaultProps: { size: 'xs' } },
    Badge: { defaultProps: { variant: 'light', size: 'sm', tt: 'none', ff: 'text' } },
    Button: { defaultProps: { size: 'xs' } },
    Checkbox: { defaultProps: { size: 'xs' } },
    // Tailwind's reset removes the padding that keeps the legend off the border.
    Fieldset: { styles: { legend: { fontWeight: 600, paddingInline: 6, marginInline: -6 } } },
    // With an error, the placeholder would be red like a value.
    Input: { vars: () => ({ wrapper: { '--input-placeholder-color': 'var(--mantine-color-placeholder)' } }) },
    InputWrapper: { styles: { label: { color: 'var(--mantine-color-dimmed)' } } },
    MultiSelect: { defaultProps: { size: 'xs' } },
    NativeSelect: { defaultProps: { size: 'xs' } },
    // Their fields can all be hidden. An empty row would still have a gap.
    SimpleGrid: { classNames: { root: 'empty:hidden' } },
    Stack: { classNames: { root: 'empty:hidden' } },
    TagsInput: { defaultProps: { size: 'xs' } },
    TextInput: { defaultProps: { size: 'xs' } },
    Tooltip: {
      defaultProps: {
        withArrow: true,
        multiline: true,
        maw: 260,
        fz: 'xs',
        events: { hover: true, focus: true, touch: false },
      },
    },
  },
})

// Mantine's dark error text (shade 8) and light-variant fills (shade 9,
// halved) are nearly black on our surfaces.
export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {},
  // The border of fields, checkboxes and selects: 3:1 against the field and the
  // page (index.css). Mantine's is 1.5:1.
  light: { '--field-border': '#7c8ba1', '--mantine-color-gray-light-color': 'var(--mantine-color-dimmed)' },
  dark: {
    '--field-border': '#5a6a80',
    '--mantine-color-error': 'var(--mantine-color-red-4)',
    '--mantine-color-gray-light-color': 'var(--mantine-color-dimmed)',
    ...Object.fromEntries(
      ['green', 'yellow', 'red'].flatMap((color) => [
        [`--mantine-color-${color}-light`, `color-mix(in srgb, var(--mantine-color-${color}-5) 18%, transparent)`],
        [`--mantine-color-${color}-light-color`, `var(--mantine-color-${color}-3)`],
      ]),
    ),
  },
})

let unsubscribe = () => {}

/** Makes store/theme.ts the only source of the colour scheme. */
export const colorSchemeManager: MantineColorSchemeManager = {
  get: () => useThemeStore.getState().mode,
  set: (mode) => useThemeStore.getState().setMode(mode),
  subscribe: (onUpdate) => {
    unsubscribe = useThemeStore.subscribe((state) => onUpdate(state.mode))
  },
  unsubscribe: () => unsubscribe(),
  clear: () => useThemeStore.getState().setMode('auto'),
}
