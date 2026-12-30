import { expect, test } from './fixtures'
import {
  addEntry,
  choiceField,
  configValue,
  commitPendingChanges,
  login,
  openDrawer,
  queueDrawer,
  queueSettings,
  resetConfig,
  settingsForm,
  tableRow,
  textField,
  vyosHas,
} from './helpers'

const SERVER = '192.0.2.123'
const NTP = ['service', 'ntp']
const REST = ['service', 'https', 'api', 'rest']

/** Each change restarts the API. It answers for some seconds, and is then away
 * for up to a minute. */
async function waitForApi() {
  let answers = 0
  await expect(async () => {
    answers = (await configValue(...REST).then(() => true, () => false)) ? answers + 1 : 0
    expect(answers).toBeGreaterThanOrEqual(6)
  }).toPass({ timeout: 120_000, intervals: [2_000] })
}

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  await waitForApi()
  await resetConfig([
    [...NTP, 'server', SERVER],
    [...NTP, 'timestamp'],
    [...NTP, 'ptp'],
    [...REST, 'authentication'],
    [...REST, 'debug'],
  ])
  await waitForApi()
})

/**
 * Sets the rarer options of NTP and the HTTPS API in one commit and removes
 * them with a second one.
 *
 * Safety: the options of the API only add tokens as another way in, so the
 * API key of the test and the app keeps working. Certificates of clients are
 * left out: they cut off both.
 */
test('sets options of NTP and tokens of the API through real VyOS commits', async ({ page }) => {
  test.setTimeout(300_000)
  const hasPolls = await vyosHas(...NTP, 'server', SERVER, 'minpoll')
  const hasPtp = await vyosHas(...NTP, 'ptp', 'port')
  const hasTimestamps = await vyosHas(...NTP, 'timestamp')
  const hasTokens = await vyosHas(...REST, 'authentication', 'oidc', 'issuer')
  await login(page)

  await page.goto('/service/ntp')
  let drawer = await openDrawer(page, 'Add server')
  await textField(drawer, 'Server').fill(SERVER)
  if (hasPolls) {
    await drawer.getByRole('checkbox', { name: 'Finer time values' }).check()
    await drawer.getByRole('button', { name: 'Time between requests' }).click()
    await textField(drawer, 'Shortest').fill('8')
    await textField(drawer, 'Longest').fill('12')
    await textField(drawer, 'Wake up from').fill('9')
  } else await expect(drawer.getByRole('button', { name: 'Time between requests' })).toHaveCount(0)
  await queueDrawer(drawer)
  const ntp = settingsForm(page, 'NTP')
  if (hasPtp) {
    await ntp.getByRole('checkbox', { name: 'Allow PTP packets' }).check()
    await textField(ntp, 'PTP port').fill('320')
  }
  if (hasTimestamps) {
    await ntp.getByRole('button', { name: 'Time measured by the network card' }).click()
    await choiceField(await addEntry(ntp, 'interface'), 'Interface').fill('all')
  } else await expect(ntp.getByRole('button', { name: 'Time measured by the network card' })).toHaveCount(0)
  if (hasPtp || hasTimestamps) await queueSettings(ntp)

  const https = settingsForm(page, 'HTTPS API')
  await page.goto('/service/https')
  await expect(textField(https, 'Port')).toBeVisible()
  const tokens = https.getByRole('button', { name: 'Tokens instead of API keys' })
  if (hasTokens) {
    await tokens.click()
    await textField(https, 'OpenID Connect issuer').fill('https://login.example.com/realms/e2e')
    await textField(https, 'Audience').fill('vyos-api')
    await textField(https, 'Address of its keys').fill('https://login.example.com/keys')
    await textField(https, 'Own tokens valid for (seconds)').fill('600')
    await textField(https, 'Secret of own tokens (bytes)').fill('64')
    await https.getByRole('checkbox', { name: 'Log failed commits in detail' }).check()
    await queueSettings(https)
  } else await expect(tokens).toHaveCount(0)
  await commitPendingChanges(page)

  // The API key still works.
  await waitForApi()
  if (hasTokens) {
    await page.goto('/service/https')
    await expect(textField(https, 'Audience')).toHaveValue('vyos-api')
    await textField(https, 'OpenID Connect issuer').fill('')
    await textField(https, 'Audience').fill('')
    await textField(https, 'Address of its keys').fill('')
    await textField(https, 'Own tokens valid for (seconds)').fill('')
    await textField(https, 'Secret of own tokens (bytes)').fill('')
    await https.getByRole('checkbox', { name: 'Log failed commits in detail' }).uncheck()
    await queueSettings(https)
  }
  await page.goto('/service/ntp')
  await expect(tableRow(page, SERVER)).toBeVisible()
  if (hasPolls) {
    drawer = await openDrawer(page, `Edit NTP server ${SERVER}`)
    await expect(textField(drawer, 'Shortest')).toHaveValue('8')
    await textField(drawer, 'Shortest').fill('')
    await queueDrawer(drawer)
  }
  if (hasPtp) {
    await expect(textField(ntp, 'PTP port')).toHaveValue('320')
    await ntp.getByRole('checkbox', { name: 'Allow PTP packets' }).uncheck()
  }
  if (hasTimestamps) await ntp.getByRole('button', { name: 'Remove interface 1' }).click()
  if (hasPtp || hasTimestamps) await queueSettings(ntp)
  if (hasPolls || hasPtp) await commitPendingChanges(page)
  await waitForApi()

  await page.goto('/service/ntp')
  const ptp = ntp.getByRole('checkbox', { name: 'Allow PTP packets' })
  await expect(choiceField(ntp, 'Allowed clients')).toBeVisible()
  if (hasPtp) await expect(ptp).not.toBeChecked()
  else await expect(ptp).toHaveCount(0)
  await page.getByRole('button', { name: `Delete NTP server ${SERVER}` }).click()
  await commitPendingChanges(page)
  await expect(tableRow(page, SERVER)).toHaveCount(0)
})
