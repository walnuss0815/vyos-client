import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test } from './fixtures'
import {
  addEntry,
  choiceField,
  commitPendingChanges,
  configValue,
  login,
  queueSettings,
  resetConfig,
  serviceSwitch,
  setConfig,
  settingsForm,
  textField,
  vyosHas,
} from './helpers'

const TELEGRAF = ['service', 'monitoring', 'telegraf']
const BLACKBOX = 'Prometheus Blackbox exporter'
const PASSWORD = 'e2e-loki-password'

// Stands in for Loki, to see that values really arrive.
let loki: Server
let logins: string[]
test.beforeEach(async () => {
  logins = []
  loki = createServer((request, response) => {
    if (request.url?.endsWith('/push')) logins.push(request.headers.authorization ?? '')
    request.resume()
    response.writeHead(204).end()
  })
  await new Promise<void>((resolve) => loki.listen(0, '127.0.0.1', resolve))
})

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  loki.close()
  await resetConfig([
    TELEGRAF,
    ['vrf', 'name', 'e2etelegraf'],
    ['service', 'monitoring', 'prometheus'],
    ['service', 'sla'],
  ])
})

/**
 * Sets up Telegraf with all targets, the Blackbox exporter and a server for
 * measurements, then lets the values reach the stand-in for Loki, in three
 * commits.
 *
 * Safety: at first, Telegraf runs in a VRF without any route, so that nothing
 * leaves the VM. The Azure target would ask Microsoft for a token.
 */
test('sends values with Telegraf through real VyOS commits', async ({ page }) => {
  test.setTimeout(180_000)
  const isNew = await vyosHas(...TELEGRAF, 'agent', 'debug')
  const hasInputs = await vyosHas(...TELEGRAF, 'prometheus', 'input', 'e2e-switch')
  await setConfig([['vrf', 'name', 'e2etelegraf', 'table', '178']])
  await login(page)
  await page.goto('/service/monitoring')

  await page.getByRole('button', { name: 'Switch on Telegraf' }).click()
  const telegraf = settingsForm(page, 'Telegraf')
  const target = (name: string) => telegraf.getByRole('group', { name, exact: true })
  for (const name of ['Prometheus', 'InfluxDB', 'Loki', 'Splunk', 'Azure Data Explorer']) {
    await telegraf.getByRole('checkbox', { name, exact: true }).check()
  }
  await textField(target('Prometheus'), 'Port').fill('9274')
  await textField(target('Prometheus'), 'User name').fill('prometheus')
  await target('Prometheus')
    .getByLabel(/^Password/)
    .fill('e2e-prometheus')
  await textField(target('InfluxDB'), 'Address').fill('https://192.0.2.10')
  await textField(target('InfluxDB'), 'Organization').fill('e2e-org')
  await target('InfluxDB')
    .getByLabel(/^Token/)
    .fill(`${'e'.repeat(86)}==`)
  await textField(target('Loki'), 'Address').fill('http://10.0.2.2')
  await textField(target('Loki'), 'Port').fill(String((loki.address() as AddressInfo).port))
  await textField(target('Loki'), 'User name').fill('e2e')
  await target('Loki')
    .getByLabel(/^Password/)
    .fill(PASSWORD)
  await textField(target('Splunk'), 'Address').fill('https://192.0.2.11:8088/services/collector')
  await target('Splunk')
    .getByLabel(/^Token/)
    .fill('e2e-splunk-token')
  await textField(target('Azure Data Explorer'), 'Address').fill('https://192.0.2.12')
  await textField(target('Azure Data Explorer'), 'Database').fill('e2e')
  await textField(target('Azure Data Explorer'), 'Tenant ID').fill('11111111-1111-1111-1111-111111111111')
  await textField(target('Azure Data Explorer'), 'Client ID').fill('22222222-2222-2222-2222-222222222222')
  await target('Azure Data Explorer')
    .getByLabel(/^Client secret/)
    .fill('e2e-azure-secret')
  await telegraf.getByRole('button', { name: isNew ? 'Times, tags and other options' : 'Other options' }).click()
  await choiceField(telegraf, 'VRF').fill('e2etelegraf')
  if (isNew) {
    await target('InfluxDB').getByRole('button', { name: 'Encryption' }).click()
    await target('InfluxDB').getByRole('checkbox', { name: "Don't check the certificate" }).check()
    if (hasInputs) {
      await telegraf.getByRole('button', { name: 'Also collect from other places' }).click()
      const input = await addEntry(telegraf, 'address')
      await textField(input, 'Name').fill('e2e-switch')
      await textField(input, 'Address').fill('http://127.0.0.1:9342/metrics')
      await input.getByLabel(/^Password/).fill('e2e-input-password')
    }
    await textField(telegraf, 'Collect values every').fill('5s')
    await textField(telegraf, 'Send values every').fill('5s')
    const tag = await addEntry(telegraf, 'tag')
    await textField(tag, 'Name').fill('site')
    await textField(tag, 'Value').fill('e2e office')
  } else await expect(textField(telegraf, 'Collect values every')).toHaveCount(0)
  await queueSettings(telegraf)

  await page.getByRole('button', { name: `Switch on ${BLACKBOX}` }).click()
  const blackbox = settingsForm(page, BLACKBOX)
  const ping = await addEntry(blackbox, 'ping check')
  await textField(ping, 'Name').fill('ping')
  const dns = await addEntry(blackbox, 'DNS check')
  await textField(dns, 'Name').fill('dns')
  await textField(dns, 'Ask for').fill('example.com')
  await queueSettings(blackbox)
  await page.getByRole('button', { name: 'Switch on TWAMP server' }).click()
  await commitPendingChanges(page)

  // None of the secrets is shown anywhere.
  await page.goto('/config-tree/set-commands')
  const commands = page.locator('pre')
  await expect(commands).toContainText('service monitoring telegraf loki authentication password')
  await expect(commands).not.toContainText(
    /e2e-(prometheus|loki-password|splunk-token|azure-secret|input-password)|e{86}/,
  )

  await page.goto('/service/monitoring')
  await expect(textField(target('InfluxDB'), 'Organization')).toHaveValue('e2e-org')
  await expect(serviceSwitch(page, 'TWAMP server')).toContainText('On')
  for (const name of ['InfluxDB', 'Splunk', 'Azure Data Explorer']) {
    await telegraf.getByRole('checkbox', { name, exact: true }).uncheck()
  }
  await choiceField(telegraf, 'VRF').fill('')
  if (isNew) {
    if (!hasInputs) {
      await telegraf.getByRole('button', { name: 'Also collect from other places' }).click()
      await expect(telegraf.getByRole('button', { name: 'Add address' })).toHaveCount(0)
    }
    await telegraf.getByRole('checkbox', { name: 'Also send the values of the FRR exporter' }).check()
  }
  await queueSettings(telegraf)
  if (isNew) {
    await expect(page.getByText('VyOS will reject the next commit')).toBeVisible()
    await page.getByRole('button', { name: 'Switch on Prometheus FRR exporter' }).click()
    await expect(page.getByText('VyOS will reject the next commit')).toHaveCount(0)
  }
  await choiceField(ping, 'Preferred protocol').selectOption('ipv4')
  await blackbox.getByRole('button', { name: 'Remove DNS check 1' }).click()
  await queueSettings(blackbox)
  await commitPendingChanges(page)
  await expect.poll(() => logins[0], { timeout: 90_000 }).toBe(`Basic ${btoa(`e2e:${PASSWORD}`)}`)

  await page.goto('/service/monitoring')
  await expect(choiceField(ping, 'Preferred protocol')).toHaveValue('ipv4')
  await expect(blackbox.getByRole('group', { name: 'DNS check 1' })).toHaveCount(0)
  await expect(target('InfluxDB')).toHaveCount(0)
  // VyOS rejects an empty node for the login.
  await textField(target('Loki'), 'User name').fill('')
  await target('Loki').getByRole('button', { name: 'Remove Password' }).click()
  if (isNew) {
    if (hasInputs) await telegraf.getByRole('button', { name: 'Remove address 1' }).click()
    await telegraf.getByRole('button', { name: 'Remove tag 1' }).click()
    await textField(telegraf, 'Collect values every').fill('')
  }
  await queueSettings(telegraf)
  await commitPendingChanges(page)

  await page.goto('/service/monitoring')
  await expect(textField(target('Loki'), 'Address')).toHaveValue('http://10.0.2.2')
  await expect(textField(target('Loki'), 'User name')).toHaveValue('')
  expect(await configValue(...TELEGRAF, 'prometheus-client', 'authentication', 'password')).toBe('e2e-prometheus')
})
