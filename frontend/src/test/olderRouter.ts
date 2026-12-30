import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect } from 'vitest'
import { server } from './mocks/server'
import { routerHas } from './testUtils'

/** A router with this version of VyOS, which has only these options below `base`. */
export function olderRouter(version: string, base: string, options: string[]) {
  routerHas(options.map((option) => `${base} ${option}`.trim()))
  server.use(http.get('/api/system/info', () => HttpResponse.json({ hostname: 'router', version, loginBanner: '' })))
}

/** Opens all folded groups of fields, also those inside of others. */
export async function openGroups() {
  for (;;) {
    const folded = screen.queryAllByRole('button', { expanded: false }).filter((button) => button.closest('legend'))
    if (folded.length === 0) return
    for (const button of folded) await userEvent.click(button)
  }
}

/** Looks for labels and titles of groups. Required fields have a star behind the label. */
export function expectFields({ present, absent }: { present: string[]; absent: string[] }, area?: HTMLElement) {
  const { queryAllByText } = area ? within(area) : screen
  const count = (label: string) =>
    queryAllByText((_, element) => {
      const isLabel = element?.matches('label, legend, [class*="-label"], h2, h3')
      return !!isLabel && element!.textContent!.replace(/ \*$/, '').trim() === label
    }).length
  expect(present.filter((label) => count(label) === 0)).toEqual([])
  expect(absent.filter((label) => count(label) > 0)).toEqual([])
}
