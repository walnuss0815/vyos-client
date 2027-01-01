import { createHmac } from 'node:crypto'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  addEntry,
  addToList,
  choiceField,
  commitPendingChanges,
  configValue,
  login,
  openDrawer,
  queueDrawer,
  queueSettings,
  removeService,
  resetConfig,
  serviceSwitch,
  settingsForm,
  tableRow,
  textField,
  vyosHas,
} from './helpers'

const USER = 'e2e-otp'
const TASK = 'e2e-task'
const ARCHIVE = ['system', 'config-management', 'commit-archive']
const SECRETS = ['e2e-archive-pw', 'e2e-radius-key', 'e2e-proxy-pw']

// Leave nothing behind on the shared VM (see resetConfig). The archive goes
// first, because each commit waits for it.
test.afterEach(async () => {
  await resetConfig([ARCHIVE])
  await resetConfig([
    ['system', 'task-scheduler'],
    ['system', 'login', 'banner'],
    ['system', 'login', 'max-login-session'],
    ['system', 'login', 'timeout'],
    ['system', 'login', 'radius'],
    ['system', 'login', 'user', USER],
    ['system', 'login', 'operator-group', 'e2e-group'],
    ['system', 'option', 'keyboard-layout'],
    ['system', 'option', 'kernel'],
    ['system', 'watchdog'],
    ['system', 'proxy'],
    ['system', 'sysctl'],
    ['system', 'syslog', 'console'],
    ['system', 'syslog', 'marker'],
    ['system', 'syslog', 'preserve-fqdn'],
    ['system', 'syslog', 'remote'],
  ])
})

/** The code that an authenticator app shows for `secret` now, or `offset` codes
 * later. */
function otpCode(secret: string, offset = 0): string {
  const bits = [...secret].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('')
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + offset))
  const hash = createHmac('sha1', Buffer.from(bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2))))
    .update(counter)
    .digest()
  return String((hash.readUInt32BE(hash[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

/** Opens a tab of System with a click, because a reload drops queued secrets. */
const openTab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'System' }).getByRole('link', { name, exact: true }).click()

const openMore = async (page: Page, name: string) => {
  await openTab(page, 'More')
  await page.getByRole('link', { name, exact: true }).click()
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
}

/**
 * Creates, changes and deletes on the pages below System > More, and the rare
 * options of users and syslog, with one commit for each step. The commit
 * archive points to a closed port of the router, so that each upload fails at
 * once: VyOS applies the commit anyway.
 */
test('sets up tasks, archive, logins and options through real VyOS commits', async ({ page }) => {
  test.setTimeout(300_000)
  // Each of these came with another version.
  const isNewer = await vyosHas(...ARCHIVE, 'location', 'e2e-none', 'scp')
  const hasOperators = await vyosHas('system', 'login', 'operator-group', 'e2e-none', 'command-policy', 'allow')
  const hasWatchdog = await vyosHas('system', 'watchdog')
  const hasTls = await vyosHas('system', 'syslog', 'remote', '192.0.2.20', 'tls')
  await login(page)
  await page.goto('/system/more')

  await openMore(page, 'Scheduled tasks')
  let drawer = await openDrawer(page, 'Add task')
  await textField(drawer, 'Name').fill(TASK)
  await textField(drawer, 'Program').fill('/bin/true')
  await textField(drawer, 'Arguments').fill('--e2e')
  await textField(drawer, 'Every').fill('12')
  await choiceField(drawer, 'Unit').selectOption('hours')
  await queueDrawer(drawer)

  await openMore(page, 'Commit archive')
  const urls = settingsForm(page, 'Destinations')
  const location = isNewer ? await openDrawer(page, 'Add destination') : await addEntry(urls, 'destination')
  if (isNewer) await textField(location, 'Name').fill('e2e-nas')
  await choiceField(location, 'Protocol').selectOption('http')
  await textField(location, 'Server').fill('127.0.0.1')
  await textField(location, 'Port').fill('81')
  await textField(location, 'Directory').fill('/e2e')
  await textField(location, 'User name').fill('bob')
  await location.getByLabel('Password', { exact: true }).fill(SECRETS[0])
  if (isNewer) await queueDrawer(location)
  else await queueSettings(urls)

  await openMore(page, 'Login options')
  const loginForm = settingsForm(page, 'Login')
  await textField(loginForm, 'Sign out after (seconds)').fill('3600')
  await textField(loginForm, 'Sessions at the same time').fill('50')
  await textField(loginForm, 'Before the login').fill('E2E\nKeep out')
  await queueSettings(loginForm)
  if (hasOperators) {
    drawer = await openDrawer(page, 'Add operator group')
    await textField(drawer, 'Name').fill('e2e-group')
    await addToList(drawer, 'Allowed commands', 'show interfaces', '* vpn')
    await queueDrawer(drawer)
  } else {
    await expect(page.getByRole('region', { name: 'Operator groups' })).toHaveCount(0)
  }

  await openMore(page, 'RADIUS and TACACS+')
  await serviceSwitch(page, 'RADIUS').getByRole('button', { name: 'Switch on RADIUS' }).click()
  const radius = settingsForm(page, 'RADIUS')
  const server = await addEntry(radius, 'RADIUS server')
  await textField(server, 'Address').fill('192.0.2.9')
  await server.getByLabel(/^Key/).fill(SECRETS[1])
  await radius.getByRole('button', { name: 'Queue changes' }).click()

  await openMore(page, 'System options')
  const options = settingsForm(page, 'System options')
  const group = async (name: string) => {
    const button = options.getByRole('button', { name, exact: true })
    if ((await button.count()) > 0 && (await button.getAttribute('aria-expanded')) === 'false') await button.click()
  }
  await group('Keyboard, time and start')
  await choiceField(options, 'Keyboard layout').selectOption('de')
  await group('Connections of the router itself')
  await textField(options, 'Proxy').fill('http://proxy.example.com')
  await textField(options, 'Proxy port').fill('3128')
  await textField(options, 'Proxy user name').fill('e2e')
  await options.getByLabel('Proxy password').fill(SECRETS[2])
  await group('Kernel')
  await options.getByRole('checkbox', { name: 'Fewer messages while starting' }).check()
  await group('Kernel parameters (sysctl)')
  const parameter = await addEntry(options, 'parameter')
  await textField(parameter, 'Name').fill('net.ipv4.tcp_mtu_probing')
  await textField(parameter, 'Value').fill('1')
  if (hasWatchdog) {
    await group('After a failure')
    await options.getByRole('checkbox', { name: /^Restart when the system hangs/ }).check()
    await choiceField(options, 'Driver').fill('softdog')
    await textField(options, 'Restart after (seconds)').fill('60')
  } else {
    await group('After a failure')
    await expect(options.getByRole('checkbox', { name: /^Restart when the system hangs/ })).toHaveCount(0)
  }
  await queueSettings(options)

  await openTab(page, 'Users')
  drawer = await openDrawer(page, 'Add user')
  await textField(drawer, 'Name').fill(USER)
  await drawer.getByLabel('Password', { exact: true }).fill(process.env.E2E_UI_ADMIN_PASSWORD ?? 'admin')
  await drawer.getByRole('button', { name: 'One-time code', exact: true }).click()
  await drawer.getByRole('button', { name: 'Set up one-time code' }).click()
  const secret = (await drawer.getByText(/^[A-Z2-7]{32}$/).textContent())!
  await textField(drawer, 'Code from the app').fill(otpCode(secret))
  await expect(drawer.getByText('The code is right.')).toBeVisible()
  await queueDrawer(drawer)

  await openTab(page, 'Syslog')
  await page.getByRole('region', { name: 'Console logging' }).getByRole('button', { name: 'Add rule' }).first().click()
  drawer = page.getByRole('dialog')
  await choiceField(drawer, 'Facility').selectOption('kern')
  await choiceField(drawer, 'Level').selectOption('emerg')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add server')
  await textField(drawer, 'Address').fill('192.0.2.20')
  await choiceField(drawer, 'Protocol').selectOption('tcp')
  await addEntry(drawer, 'rule')
  if (hasTls) {
    await drawer.getByRole('button', { name: 'Encryption (TLS)' }).click()
    await drawer.getByRole('checkbox', { name: 'Encrypt the messages' }).check()
  } else {
    await expect(drawer.getByText('Encryption (TLS)')).toHaveCount(0)
  }
  await drawer.getByRole('button', { name: 'Other options' }).click()
  await drawer.getByRole('checkbox', { name: 'Send the time with year and time zone' }).check()
  await queueDrawer(drawer)
  const syslog = settingsForm(page, 'Syslog')
  await syslog.getByRole('checkbox', { name: 'Send the full host name' }).check()
  await textField(syslog, 'A mark every (seconds)').fill('600')
  await queueSettings(syslog)
  await commitPendingChanges(page)

  // Everything is there, and no secret is shown.
  await page.goto('/system/more')
  await expect(tableRow(page, 'Scheduled tasks')).toContainText('1 task')
  await expect(tableRow(page, 'Commit archive')).toContainText('1 destination')
  await expect(tableRow(page, 'RADIUS and TACACS+')).toContainText('In use')
  expect(await configValue('system', 'login', 'banner', 'pre-login')).toBe('E2E\\nKeep out')
  expect(await configValue('system', 'login', 'user', USER, 'authentication', 'otp', 'key')).toBe(secret)
  await page.goto('/config-tree/set-commands')
  const commands = page.locator('pre')
  await expect(commands).toContainText(`system task-scheduler task ${TASK} interval '12h'`)
  await expect(commands).toContainText(
    isNewer
      ? "commit-archive location e2e-nas http authentication password '••••••••'"
      : "commit-archive location 'http://••••••••@127.0.0.1:81/e2e'",
  )
  for (const value of [...SECRETS, secret]) await expect(commands).not.toContainText(value)
  await page.goto('/system/history')
  await page.getByRole('button', { name: /^Show changes of/ }).first().click()
  const changes = page.getByRole('dialog')
  await expect(changes).toContainText(TASK)
  for (const value of [...SECRETS, secret]) await expect(changes).not.toContainText(value)

  // Change something on each page.
  await page.goto('/system/more')
  await openMore(page, 'Scheduled tasks')
  await expect(tableRow(page, TASK)).toContainText('every 12 hours')
  drawer = await openDrawer(page, `Edit task ${TASK}`)
  await drawer.getByRole('radio', { name: 'At certain times' }).check()
  await textField(drawer, 'Times').fill('30 3 * * 1-5')
  await textField(drawer, 'Arguments').fill('')
  await queueDrawer(drawer)

  await openMore(page, 'Commit archive')
  if (isNewer) {
    drawer = await openDrawer(page, 'Edit destination e2e-nas')
    await textField(drawer, 'Directory').fill('/e2e/2')
    await queueDrawer(drawer)
  } else {
    await expect(textField(urls, 'Address')).toHaveValue('http://••••••••@127.0.0.1:81/e2e')
    await urls.getByRole('button', { name: 'Remove destination 1' }).click()
    const added = await addEntry(urls, 'destination')
    await choiceField(added, 'Protocol').selectOption('http')
    await textField(added, 'Server').fill('127.0.0.1')
    await textField(added, 'Port').fill('82')
    await queueSettings(urls)
  }

  await openMore(page, 'RADIUS and TACACS+')
  await choiceField(radius, 'If the server refuses a login').selectOption('mandatory')
  await expect(radius.getByText(/Use Safe apply, and try to sign in/)).toBeVisible()
  await choiceField(radius, 'If the server refuses a login').selectOption('')
  await textField(radius, 'Priority').fill('10')
  await queueSettings(radius)

  await openMore(page, 'System options')
  await expect(choiceField(options, 'Keyboard layout')).toHaveValue('de')
  await choiceField(options, 'Keyboard layout').selectOption('')
  await textField(options, 'Proxy').fill('')
  await textField(options, 'Proxy port').fill('')
  await textField(options, 'Proxy user name').fill('')
  await options.getByRole('button', { name: 'Remove Proxy password' }).click()
  await options.getByRole('checkbox', { name: 'Fewer messages while starting' }).uncheck()
  await textField(options.getByRole('group', { name: 'parameter 1' }), 'Value').fill('2')
  if (hasWatchdog) await options.getByRole('checkbox', { name: /^Restart when the system hangs/ }).uncheck()
  await queueSettings(options)

  if (hasOperators) {
    await openTab(page, 'Users')
    drawer = await openDrawer(page, `Edit user ${USER}`)
    await drawer.getByRole('button', { name: 'Remove one-time code' }).click()
    await drawer.getByRole('button', { name: 'Operator', exact: true }).click()
    await addToList(drawer, 'Operator groups', 'e2e-group')
    await expect(drawer.getByText(/leaves this user its administrator rights/)).toBeVisible()
    await queueDrawer(drawer)
  }
  await commitPendingChanges(page)

  await openMore(page, 'Scheduled tasks')
  await expect(tableRow(page, TASK)).toContainText('30 3 * * 1-5')
  await openMore(page, 'Commit archive')
  if (isNewer) await expect(tableRow(page, 'e2e-nas')).toContainText('http://127.0.0.1:81/e2e/2')
  else await expect(textField(urls, 'Address')).toHaveValue('http://127.0.0.1:82')
  expect(await configValue('system', 'login', 'radius', 'server', '192.0.2.9', 'priority')).toBe('10')
  expect(await configValue('system', 'proxy', 'url')).toBeUndefined()
  expect(await configValue('system', 'sysctl', 'parameter', 'net.ipv4.tcp_mtu_probing', 'value')).toBe('2')
  await page.goto('/system/users')
  await expect(tableRow(page, USER)).toContainText(hasOperators ? 'Operator' : 'One-time code')

  // Delete it all.
  if (isNewer) {
    await openMore(page, 'Commit archive')
    await page.getByRole('button', { name: 'Delete destination e2e-nas' }).click()
  } else {
    await openMore(page, 'Commit archive')
    await urls.getByRole('button', { name: 'Remove destination 1' }).click()
    await queueSettings(urls)
  }
  await openMore(page, 'Login options')
  if (hasOperators) {
    await page.getByRole('button', { name: 'Delete operator group e2e-group' }).click()
    await expect(page.getByText(`User ${USER} belongs to the operator group e2e-group`)).toBeVisible()
  }
  await textField(loginForm, 'Sign out after (seconds)').fill('')
  await textField(loginForm, 'Sessions at the same time').fill('')
  await textField(loginForm, 'Before the login').fill('')
  await queueSettings(loginForm)
  await openTab(page, 'Users')
  await page.getByRole('button', { name: `Delete user ${USER}` }).click()
  await openMore(page, 'Scheduled tasks')
  await page.getByRole('button', { name: `Delete task ${TASK}` }).click()
  await openMore(page, 'RADIUS and TACACS+')
  await removeService(page, 'RADIUS')
  await openTab(page, 'Syslog')
  await page.getByRole('button', { name: 'Delete console logging rule kern' }).click()
  await page.getByRole('button', { name: 'Delete syslog server 192.0.2.20' }).click()
  await syslog.getByRole('checkbox', { name: 'Send the full host name' }).uncheck()
  await textField(syslog, 'A mark every (seconds)').fill('')
  await queueSettings(syslog)
  await commitPendingChanges(page)

  await page.goto('/system/more')
  for (const name of ['Scheduled tasks', 'Commit archive', 'Login options', 'RADIUS and TACACS+']) {
    await expect(tableRow(page, name)).toContainText('Not used')
  }
})

test('asks a user with a one-time code for it, and takes each code once', async ({ page }) => {
  await login(page)
  await page.goto('/system/users')
  const drawer = await openDrawer(page, 'Add user')
  await textField(drawer, 'Name').fill(USER)
  await drawer.getByLabel('Password', { exact: true }).fill(process.env.E2E_UI_ADMIN_PASSWORD ?? 'admin')
  await drawer.getByRole('button', { name: 'One-time code', exact: true }).click()
  await drawer.getByRole('button', { name: 'Set up one-time code' }).click()
  await expect(drawer.getByText(/This app asks for it after the password/)).toBeVisible()
  const secret = (await drawer.getByText(/^[A-Z2-7]{32}$/).textContent())!
  await textField(drawer, 'Code from the app').fill(otpCode(secret))
  await expect(drawer.getByText('The code is right.')).toBeVisible()
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  const code = page.getByLabel('One-time code')
  const signIn = page.getByRole('button', { name: 'Sign in' })
  const openSecondStep = async () => {
    await page.context().clearCookies()
    await page.goto('/login')
    await page.getByLabel('Username').fill(USER)
    await page.getByLabel('Password').fill(process.env.E2E_UI_ADMIN_PASSWORD ?? 'admin')
    await signIn.click()
    await expect(code).toBeFocused()
  }

  await openSecondStep()
  await code.fill(otpCode(secret, 100))
  await signIn.click()
  await expect(page.getByRole('alert')).toContainText('This one-time code is wrong')
  const right = otpCode(secret)
  await code.fill(`${right.slice(0, 3)} ${right.slice(3)}`)
  await code.press('Enter')
  await page.waitForURL('/')
  await expect(page.getByRole('complementary').getByText(USER, { exact: true })).toBeVisible()

  await openSecondStep()
  await code.fill(right)
  await signIn.click()
  await expect(page.getByRole('alert')).toContainText('already used')
  // The next one is already valid.
  await code.fill(otpCode(secret, 1))
  await signIn.click()
  await page.waitForURL('/')
})
