import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:https'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from './fixtures'
import {
  addToList,
  commitPendingChanges,
  login,
  queueSettings,
  resetConfig,
  setConfig,
  settingsForm,
  textField,
  vyosHas,
} from './helpers'

const SYNC = ['service', 'config-sync']
const KEY = 'e2e-second-router-key'

interface SyncRequest {
  op: string
  key: string
  mask: { inclusive?: string }
  config: Record<string, unknown>
}

// Stands in for the second router.
let second: Server
let requests: SyncRequest[]
test.beforeEach(async () => {
  requests = []
  const dir = mkdtempSync(join(tmpdir(), 'e2e-sync-'))
  try {
    // prettier-ignore
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'key', '-out', 'cert', '-days', '2', '-subj', '/CN=second'],
      { cwd: dir, stdio: 'ignore' })
    second = createServer(
      { key: readFileSync(join(dir, 'key')), cert: readFileSync(join(dir, 'cert')) },
      (request, response) => {
        let body = ''
        request.on('data', (chunk) => (body += chunk))
        request.on('end', () => {
          requests.push(JSON.parse(body) as SyncRequest)
          response.writeHead(200, { 'Content-Type': 'application/json' })
          response.end(JSON.stringify({ success: true, data: null, error: null }))
        })
      },
    )
  } finally {
    rmSync(dir, { recursive: true })
  }
  await new Promise<void>((resolve) => second.listen(0, '127.0.0.1', resolve))
})

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  await resetConfig([SYNC])
  await resetConfig([['policy', 'prefix-list', 'E2ESYNC']])
  second.close()
})

/**
 * Copies parts of the configuration to a server of the test, with three commits,
 * and checks what VyOS sends. That it changes a real second router is not tested.
 */
test('copies parts to a second router through real VyOS commits', async ({ page }) => {
  const canExclude = await vyosHas(...SYNC, 'exclude-path')
  await login(page)
  await page.goto('/service/config-sync')
  await page.getByRole('button', { name: 'Switch on Config sync' }).click()
  const settings = settingsForm(page, 'Config sync')
  await textField(settings, 'Address').fill('10.0.2.2')
  await settings.getByLabel('API key').fill(KEY)
  await textField(settings, 'Port').fill(String((second.address() as AddressInfo).port))
  await textField(settings, 'Give up after (seconds)').fill('5')
  await settings.getByRole('radio', { name: /\(load\)/ }).check()
  await settings.getByRole('button', { name: 'Choose for a VRRP pair' }).click()
  await settings.getByRole('button', { name: 'Interfaces', exact: true }).click()
  await settings.getByRole('checkbox', { name: 'dummy' }).check()
  await expect(settings.getByText(/the second router gets the same addresses/)).toBeVisible()
  if (canExclude) {
    await settings.getByRole('button', { name: 'Leave out' }).click()
    await addToList(settings, 'Paths that are not copied', 'interfaces dummy address')
  } else await expect(settings.getByRole('button', { name: 'Leave out' })).toHaveCount(0)
  await queueSettings(settings)
  await commitPendingChanges(page)

  const prefixList = ['policy', 'prefix-list', 'E2ESYNC', 'rule', '10']
  await setConfig([
    [...prefixList, 'action', 'permit'],
    [...prefixList, 'prefix', '192.0.2.0/24'],
  ])
  await expect
    .poll(() => requests.at(-1))
    .toMatchObject({
      op: 'load',
      key: KEY,
      config: { policy: { 'prefix-list': { E2ESYNC: {} } } },
    })
  expect(Object.keys(requests.at(-1)!.config)).not.toContain('service')

  await page.goto('/config-tree/set-commands')
  await expect(page.locator('pre')).toContainText('service config-sync secondary key')
  await expect(page.locator('pre')).not.toContainText(KEY)

  // Without its last part, VyOS would copy all interfaces.
  await page.goto('/service/config-sync')
  await settings.getByRole('checkbox', { name: 'dummy' }).uncheck()
  await settings.getByRole('radio', { name: /\(set\)/ }).check()
  if (canExclude) await settings.getByRole('button', { name: 'Remove interfaces dummy address' }).click()
  await queueSettings(settings)
  await commitPendingChanges(page)
  await setConfig([[...prefixList, 'le', '32']])
  await expect.poll(() => requests.at(-1)?.op).toBe('set')
  // Newer versions also send what they leave out.
  const { mask } = requests.at(-1)!
  expect(JSON.stringify(mask.inclusive ?? mask)).not.toContain('interfaces')

  await page.goto('/service/config-sync')
  await expect(settings.getByRole('checkbox', { name: 'firewall' })).toBeChecked()
  await expect(settings.getByRole('button', { name: 'Interfaces', exact: true })).toBeVisible()
})
