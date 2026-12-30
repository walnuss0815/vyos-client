import { appendFileSync, readFileSync } from 'node:fs'
import { expect, test as base, type Response } from '@playwright/test'
import { matchPath } from '../../parity/options.mjs'

export { expect } from '@playwright/test'

type ConfigOp = { op: string; path: string[]; value?: string }

/** Appends the options that a commit of the app sets to a file, without the
 * names and values in them. Returns where it sets one that this version lacks. */
function recordCommit(response: Response, options: object, committedFile: string): string[] {
  const request = response.request()
  if (request.method() !== 'POST') return []
  if (new URL(request.url()).pathname !== '/api/config/commit') return []

  const { ops } = request.postDataJSON() as { ops: ConfigOp[] }
  return ops.flatMap(({ op, path, value }) => {
    if (op !== 'set') return []
    const found: string[] | null = matchPath(options, value ? [...path, value] : path)
    // The rest of the path can hold names and secrets.
    if (!found) return [path[0]]
    if (response.status() === 200) appendFileSync(committedFile, found.map((option) => `${option}\n`).join(''))
    return []
  })
}

/** `test` of Playwright, which also records the options that the app commits
 * if run.sh asks for it, and fails if this version of VyOS lacks one of them: the
 * app should have hidden its field. Turn `recordOptions` off in specs that use the
 * Config Tree: it can set every option, so that says nothing about the pages.
 *
 * Moving a firewall rule writes all its options again. A spec that moves a rule
 * has to create it on the page and not with `setConfig`: otherwise options count
 * that no field has set. */
export const test = base.extend<{ recordOptions: boolean; optionRecorder: void }>({
  recordOptions: [true, { option: true }],
  optionRecorder: [
    async ({ context, recordOptions }, use) => {
      const lacking: string[] = []
      const { E2E_OPTIONS_FILE: optionsFile, E2E_COMMITTED_FILE: committedFile } = process.env
      if (recordOptions && optionsFile && committedFile) {
        const { options } = JSON.parse(readFileSync(optionsFile, 'utf8'))
        context.on('response', (response) => {
          lacking.push(...recordCommit(response, options, committedFile))
        })
      }
      await use()
      expect(lacking, 'The app set options that this version lacks, below').toEqual([])
    },
    { auto: true, box: true },
  ],
})
