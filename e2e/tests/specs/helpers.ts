import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { expect, request, test, type Locator, type Page } from '@playwright/test'

/** The app allows 50 commits per user in 5 minutes. The specs share them
 * between the two users that the bootstrap creates. */
function specUser(): string {
  const user = process.env.E2E_UI_ADMIN_USER ?? 'e2elogin'
  const sum = [...path.basename(test.info().file)].reduce((acc, c) => acc + c.charCodeAt(0), 0)
  return sum % 2 === 0 ? user : `${user}2`
}

/** Logs in with the credentials run.sh configured
 * (E2E_UI_ADMIN_USER/E2E_UI_ADMIN_PASSWORD - a real `system login
 * user` account the bootstrap creates on the VM itself, with a
 * genuinely VyOS-hashed password, exercising AUTH_MODE=vyos-users
 * end to end), waiting for the redirect to the Dashboard that
 * confirms success. */
export async function login(page: Page, username = specUser()): Promise<void> {
  const password = process.env.E2E_UI_ADMIN_PASSWORD ?? 'admin'

  await page.goto('/login')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('/')
}

/** Answers the dialog that asks for the password before it shows secrets. */
export async function enterPassword(page: Page, password = process.env.E2E_UI_ADMIN_PASSWORD ?? 'admin'): Promise<void> {
  await page.getByLabel('Your login password').fill(password)
  await page.getByLabel('Your login password').press('Enter')
}

/**
 * Ensures "Safe apply" is off (so Commit applies immediately, no
 * commit-confirm "Keep changes" step to wait through) and commits the
 * currently queued pending changes. "Safe apply" defaults to
 * unchecked on every fresh page load already (PendingChangesBar.tsx's
 * `useState(false)` isn't persisted, but starts in the state this
 * helper wants) - the explicit `.uncheck()` below is a no-op in that
 * common case, kept only as a defensive guard against whatever state
 * it happens to be in (e.g. a spec that deliberately checked it
 * earlier in the same page, without navigating away, before calling
 * this helper).
 *
 * Previously duplicated as a near-identical local
 * `safeApplyCommit`/`commitPendingChanges` function (or inlined
 * outright) in essentially every spec in this suite.
 */
export async function commitPendingChanges(page: Page, timeout = 30_000): Promise<void> {
  await page.getByLabel('Safe apply').uncheck()
  // The app itself never queues an option that the router lacks.
  await expect(page.getByText(/: this router has no “/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Commit', exact: true }).click()
  await expect(page.getByText(/changes? queued/)).toHaveCount(0, { timeout })
}

/** The version of VyOS that the app shows, for a page that is signed in. Asks
 * through the browser: with `page.request`, the connection to the app sometimes
 * breaks off in the TLS handshake. */
export const vyosVersion = (page: Page): Promise<string> =>
  page.evaluate(async () => (await (await fetch('/api/system/info')).json()).version)

/** A text field of a drawer, a settings form or an entry of a list. */
export const textField = (scope: Page | Locator, label: string) =>
  scope.getByRole('textbox', { name: label, exact: true })

/** A field with suggestions, several values or a fixed set of values. For
 * the last kind, use `selectOption` on it. */
export const choiceField = (scope: Page | Locator, label: string) =>
  scope.getByRole('combobox', { name: label, exact: true })

/** Adds values to a ListField. */
export async function addToList(scope: Page | Locator, label: string, ...values: string[]): Promise<void> {
  for (const value of values) {
    await choiceField(scope, label).fill(value)
    await choiceField(scope, label).press('Enter')
  }
}

/** Adds an entry to an EntriesField and returns it, to fill in its fields. */
export async function addEntry(scope: Page | Locator, entryName: string): Promise<Locator> {
  await scope.getByRole('button', { name: `Add ${entryName}`, exact: true }).click()
  return scope.getByRole('group', { name: new RegExp(`^${entryName} \\d+$`) }).last()
}

/** Opens a tab of an area with a click, because loading the app again drops queued
 * secrets. Until the page is there, the one before stays open. */
export async function openTab(page: Page, area: string, name: string): Promise<void> {
  const tab = page.getByRole('navigation', { name: area, exact: true }).getByRole('link', { name, exact: true })
  await tab.click()
  await expect(tab).toHaveAttribute('aria-current', 'page')
}

/** Clicks the button that opens a drawer, such as "Add rule" or "Edit VRF
 * red", and returns the drawer. */
export async function openDrawer(page: Page, button: string): Promise<Locator> {
  // Without any rows, the empty table has a second "Add rule".
  await page.getByRole('button', { name: button, exact: true }).first().click()
  return page.getByRole('dialog')
}

/** Clicks the button that deletes a NAT rule, and answers the question if the app asks one: it does for a rule that
 * can carry the connection to the app. */
export async function deleteRule(button: Locator): Promise<void> {
  await button.click()
  await sleep(300)
  const dialog = button.page().getByRole('dialog')
  if ((await dialog.count()) > 0) await dialog.getByRole('button', { name: 'Delete', exact: true }).click()
}

/** Submits a drawer and waits until it is closed. */
export async function queueDrawer(drawer: Locator): Promise<void> {
  await drawer.getByRole('button', { name: 'Queue changes' }).click()
  await expect(drawer).toHaveCount(0)
}

/**
 * Clicks the button of a row of interfaces, VLANs, PPPoE connections, WireGuard peers,
 * OpenVPN clients, routes or DHCP networks, or the one that pauses the DHCP server, and
 * confirms the question if the app asks one.
 *
 * The app asks before such a row is deleted or disabled if it can't tell that the row
 * isn't the one that carries the connection of the browser. Here, the browser reaches it
 * at localhost, maybe through a tunnel, and the backend sees another address: whether
 * the app can tell depends on the route, and the spec should not. A spec that checks
 * the question clicks and confirms it itself.
 */
export async function clickAndConfirm(page: Page, name: string, action: 'Delete' | 'Disable' | 'Enable' | 'Pause' = 'Delete'): Promise<void> {
  await page.getByRole('button', { name, exact: true }).click()
  const dialog = page.getByRole('dialog')
  // The question is there at once, or not at all.
  if (await dialog.waitFor({ state: 'visible', timeout: 1_000 }).then(() => true, () => false)) {
    await dialog.getByRole('button', { name: action, exact: true }).click()
    await expect(dialog).toHaveCount(0)
  }
}

/** The SettingsForm of a page, by its `target`. */
export const settingsForm = (page: Page, target: string) => page.getByRole('form', { name: `${target} settings` })

/** Submits a settings form and waits until its input is queued. */
export async function queueSettings(form: Locator): Promise<void> {
  await form.getByRole('button', { name: 'Queue changes' }).click()
  await expect(form.getByText('Your input is not queued yet.')).toHaveCount(0)
  await expect(form.locator('[aria-invalid="true"]')).toHaveCount(0)
}

/** The row of a table with this text. */
export const tableRow = (scope: Page | Locator, text: string | RegExp) =>
  scope.getByRole('row').filter({ hasText: text })

/** The panel of a ServiceSwitch, with its state and buttons. */
export const serviceSwitch = (page: Page, name: string) => page.getByRole('group', { name, exact: true })

/** Queues the removal of a service and confirms it. */
export async function removeService(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: `Remove ${name}`, exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click()
}

/**
 * Deletes the given config paths (each an array of path words, e.g.
 * `['firewall', 'ipv4', 'name', 'E2ETEST']`) straight through VyOS's
 * REST API, skipping any that don't exist, in a single commit. Meant
 * for `test.afterEach`: specs share one live VM, so whatever a spec
 * leaves behind would otherwise collide with a retry (fixed names
 * already exist) or with later specs (shared addresses/ports). Runs
 * after failed attempts too, which is exactly when it matters.
 */
export async function resetConfig(paths: string[][]): Promise<void> {
  await withVyosApi(async (call) => {
    const ops: { op: 'delete'; path: string[] }[] = []
    for (const path of paths) {
      if ((await call('/retrieve', { op: 'exists', path })).data) {
        ops.push({ op: 'delete', path })
      }
    }
    if (ops.length > 0) {
      await call('/configure', ops)
    }
  })
}

/** Sets config paths, with the value as the last word, straight through VyOS's
 * REST API in a single commit. Only for what the app has no form for. */
export async function setConfig(paths: string[][]): Promise<void> {
  await withVyosApi((call) => call('/configure', paths.map((path) => ({ op: 'set', path }))))
}

/** The value of a config path on the router, unmasked, or undefined if it isn't
 * set. */
export async function configValue(...path: string[]): Promise<unknown> {
  return withVyosApi(async (call) => (await call('/retrieve', { op: 'returnValue', path }, true)).data ?? undefined)
}

/** Everything below a config path on the router, unmasked, or undefined if it
 * isn't set or empty. */
export async function configTree(...path: string[]): Promise<unknown> {
  return withVyosApi(async (call) => (await call('/retrieve', { op: 'showConfig', path }, true)).data ?? undefined)
}

/** The output of an operational command, such as `show ip access-list 10`. */
export async function showOutput(...path: string[]): Promise<string> {
  return withVyosApi(async (call) => String((await call('/show', { op: 'show', path })).data ?? ''))
}

/**
 * Whether this VyOS release has a config path, for the options that older
 * ones reject. The path must not be set: this deletes it, which only fails if
 * the release doesn't know it.
 */
export async function vyosHas(...path: string[]): Promise<boolean> {
  return withVyosApi(async (call) => {
    const { success, error } = await call('/configure', { op: 'delete', path }, true)
    if (!success && !error?.includes('is not valid')) throw new Error(`VyOS /configure failed: ${error}`)
    return success
  })
}

/** The output of a show command. */
export async function show(...path: string[]): Promise<string> {
  return withVyosApi(async (call) => String((await call('/show', { op: 'show', path })).data))
}

/** Stops the timer of a commit-confirm and returns whether one was running.
 * Undefined if that is unknown: the API crashed on the first try, which can have
 * stopped it before that. */
export async function stopTimer(): Promise<boolean | undefined> {
  let tries = 0
  return withVyosApi(async (call) => {
    tries++
    const { data } = await call('/config-file', { op: 'confirm' })
    if (!String(data).includes('No confirm pending')) return true
    return tries === 1 ? false : undefined
  })
}

type VyosAnswer = { success: boolean; data?: unknown; error?: string }
type VyosCall = (endpoint: string, payload: unknown, canFail?: boolean) => Promise<VyosAnswer>

class BadGateway extends Error {}

/**
 * Calls VyOS's REST API. The API of some versions crashes at times, and nginx
 * then answers with 502 until it is back. `run` starts again after that, for up
 * to a minute, and has to look again at what it depends on: VyOS can have done
 * what the failed call asked for.
 */
async function withVyosApi<T>(run: (call: VyosCall) => Promise<T>): Promise<T> {
  const baseUrl = process.env.VYOS_API_URL
  const key = process.env.E2E_VYOS_API_KEY
  if (!baseUrl || !key) {
    throw new Error('VYOS_API_URL and E2E_VYOS_API_KEY must be set (run.sh exports both)')
  }

  // VyOS takes half a minute to stop the web proxy.
  const api = await request.newContext({ baseURL: baseUrl, ignoreHTTPSErrors: true, timeout: 60_000 })
  const call: VyosCall = async (endpoint, payload, canFail) => {
    const response = await api.post(endpoint, { multipart: { data: JSON.stringify(payload), key } })
    if (response.status() === 502) {
      throw new BadGateway(`VyOS ${endpoint} still answers with 502 Bad Gateway after a minute`)
    }
    const body = (await response.json()) as VyosAnswer
    if (!body.success && !canFail) {
      throw new Error(`VyOS ${endpoint} failed: ${body.error ?? response.status()}`)
    }
    return body
  }

  let giveUpAt: number | undefined
  try {
    for (;;) {
      try {
        return await run(call)
      } catch (error) {
        giveUpAt ??= Date.now() + 60_000
        if (!(error instanceof BadGateway) || Date.now() >= giveUpAt) throw error
        await sleep(2_000)
      }
    }
  } finally {
    await api.dispose()
  }
}
