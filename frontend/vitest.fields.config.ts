import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { defineConfig, mergeConfig } from 'vitest/config'
import type { Reporter, Vitest } from 'vitest/node'
import { formFieldsHook } from './src/test/formFields/hook.ts'
import viteConfig from './vite.config.ts'

const OUTPUT = path.resolve(import.meta.dirname, '../e2e/.cache/form-fields.jsonl')
const CALLS = 'src/test/formFields/calls.tsx'

// Before anything can fail, so that the paths of an older run never stay.
rmSync(OUTPUT, { force: true })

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
      // Tests fieldOps itself, with made-up tables.
      exclude: ['src/lib/configOps.test.ts'],
      setupFiles: ['./src/test/formFields/setup.ts'],
      reporters: ['default', new FormFieldsReporter()],
    },
  }),
)
