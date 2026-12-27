import IconDeviceDesktop from '@tabler/icons-react/icons/IconDeviceDesktop'
import IconMoon from '@tabler/icons-react/icons/IconMoon'
import IconSun from '@tabler/icons-react/icons/IconSun'
import { THEME_MODES, type ThemeMode, useThemeStore } from '../store/theme'

const ICONS = { light: IconSun, dark: IconMoon, auto: IconDeviceDesktop }

const LABELS: Record<ThemeMode, string> = {
  light: 'Light theme',
  dark: 'Dark theme',
  auto: 'Follow system theme',
}

/** Compact 3-way light/dark/auto theme switcher, shown in the menu
 * next to the user name. Preference is persisted - see
 * store/theme.ts. */
export default function ThemeToggle() {
  const mode = useThemeStore((s) => s.mode)
  const setMode = useThemeStore((s) => s.setMode)

  return (
    <div
      role="group"
      aria-label="Theme"
      className="flex shrink-0 items-center gap-0.5 rounded-lg border border-surface-border bg-surface-800 p-0.5"
    >
      {THEME_MODES.map((m) => {
        const Icon = ICONS[m]
        return (
          <button
            key={m}
            type="button"
            aria-label={LABELS[m]}
            aria-pressed={mode === m}
            title={LABELS[m]}
            onClick={() => setMode(m)}
            className={`flex h-6 w-6 items-center justify-center rounded-md transition ${
              mode === m
                ? 'bg-accent-600/20 text-accent-500'
                : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            <Icon aria-hidden size={16} stroke={1.75} />
          </button>
        )
      })}
    </div>
  )
}
