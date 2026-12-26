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
})
