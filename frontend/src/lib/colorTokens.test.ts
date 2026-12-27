import { describe, expect, it } from 'vitest'
import css from '../index.css?raw'

const sources = import.meta.glob<string>(['../**/*.{ts,tsx}', '!../**/*.test.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

describe('color tokens', () => {
  // Tailwind silently generates nothing for a color class without a token.
  it('defines a token for every semantic color class used in the app', () => {
    const used = new Set(
      Object.values(sources).flatMap((source) =>
        [...source.matchAll(/-((?:accent|danger|warning|success|surface)-(?:\d+|border))\b/g)].map((m) => m[1]),
      ),
    )
    expect(used).toContain('accent-600')

    const missing = [...used].filter((name) => !css.includes(`--color-${name}:`)).sort()
    expect(missing).toEqual([])
  })

  it.each([':root', '.dark'])('keeps secondary text in %s readable on every surface', (theme) => {
    const block = css.slice(css.indexOf(`\n${theme} {`)).split('}')[0]
    const luminance = (token: string) => {
      const hex = block.match(new RegExp(`--color-${token}: #(\\w{6});`))![1]
      const [r, g, b] = [0, 2, 4].map((i) => {
        const v = parseInt(hex.slice(i, i + 2), 16) / 255
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }

    for (const text of ['slate-500', 'slate-600']) {
      for (const surface of ['surface-950', 'surface-900', 'surface-800']) {
        const [dark, light] = [luminance(text), luminance(surface)].sort((a, b) => a - b)
        expect((light + 0.05) / (dark + 0.05), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })
})
