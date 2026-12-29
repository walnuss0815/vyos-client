import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { defineConfig, mergeConfig } from 'vitest/config'
import type { Reporter, Vitest } from 'vitest/node'
import { formFieldsHook, LEFT_OUT, LEFT_OUT_FUNCTIONS } from './src/test/formFields/hook.ts'
import viteConfig from './vite.config.ts'

const OUTPUT = path.resolve(import.meta.dirname, '../e2e/.cache/form-fields.jsonl')
const CALLS = 'src/test/formFields/calls.tsx'

// The script in package.json does this too, in case this file can't be loaded.
rmSync(OUTPUT, { force: true })

for (const { file } of [...LEFT_OUT, ...LEFT_OUT_FUNCTIONS]) {
  if (!existsSync(path.resolve(import.meta.dirname, file))) throw new Error(`${file} in hook.ts doesn't exist anymore`)
}

/** Writes the paths of all tests. The last line is only there if all of them ran
 * and passed, not after a run of single files. */
class FormFieldsReporter implements Reporter {
  private vitest!: Vitest

  onInit(vitest: Vitest) {
    this.vitest = vitest
  }

  async onTestRunEnd(...[modules, errors, reason]: Parameters<NonNullable<Reporter['onTestRunEnd']>>) {
    const all = await this.vitest.globTestSpecifications()
    const ranAll = modules.length === all.length && !this.vitest.config.testNamePattern
    const isComplete = reason === 'passed' && errors.length === 0 && ranAll
    const lines = new Set(modules.flatMap((module) => (module.meta() as { formFields?: string[] }).formFields ?? []))
    mkdirSync(path.dirname(OUTPUT), { recursive: true })
    writeFileSync(OUTPUT, [...[...lines].sort(), ...(isComplete ? ['{"complete":true}'] : []), ''].join('\n'))
  }
}

/** Runs the unit tests to collect which options the forms can set. */
export default mergeConfig(
  viteConfig,
  defineConfig({
    plugins: [formFieldsHook()],
    test: {
      include: ['src/**/*.test.{ts,tsx}', CALLS],
      // They call fieldOps with made-up tables.
      exclude: ['src/lib/configOps.test.ts', 'src/components/SettingsForm.test.tsx'],
      setupFiles: ['./src/test/formFields/setup.ts'],
      reporters: ['default', new FormFieldsReporter()],
    },
  }),
)
