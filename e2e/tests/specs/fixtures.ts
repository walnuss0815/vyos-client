import { appendFileSync, readFileSync } from 'node:fs'
import { test as base, type Response } from '@playwright/test'
import { matchPath } from '../../parity/options.mjs'

export { expect } from '@playwright/test'

type ConfigOp = { op: string; path: string[]; value?: string }

/** Appends the options that a commit of the app sets to a file, without the
 * names and values in them. */
function recordCommit(response: Response, options: object, committedFile: string) {
  const request = response.request()
  if (request.method() !== 'POST' || response.status() !== 200) return
  if (new URL(request.url()).pathname !== '/api/config/commit') return

  const { ops } = request.postDataJSON() as { ops: ConfigOp[] }
  for (const { op, path, value } of ops) {
    if (op !== 'set') continue
    const found: string[] | null = matchPath(options, value ? [...path, value] : path)
    // The rest of the path can hold names and secrets.
    if (!found) console.log(`unknown option below ${path[0]}`)
    else appendFileSync(committedFile, found.map((option) => `${option}\n`).join(''))
  }
}

/** `test` of Playwright, which also records the options that the app commits
 * if run.sh asks for it. Turn `recordOptions` off in specs that use the Config
 * Tree: it can set every option, so that says nothing about the pages.
 *
 * Moving a firewall rule writes all its options again. A spec that moves a rule
 * has to create it on the page and not with `setConfig`: otherwise options count
 * that no field has set. */
export const test = base.extend<{ recordOptions: boolean; optionRecorder: void }>({
  recordOptions: [true, { option: true }],
  optionRecorder: [
    async ({ context, recordOptions }, use) => {
      const { E2E_OPTIONS_FILE: optionsFile, E2E_COMMITTED_FILE: committedFile } = process.env
      if (recordOptions && optionsFile && committedFile) {
        const { options } = JSON.parse(readFileSync(optionsFile, 'utf8'))
        context.on('response', (response) => recordCommit(response, options, committedFile))
      }
      await use()
    },
    { auto: true, box: true },
  ],
})
