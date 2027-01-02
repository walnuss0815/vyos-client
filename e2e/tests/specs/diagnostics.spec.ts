import { expect, test } from './fixtures'
import { login, resetConfig, setConfig, tableRow, textField, vyosVersion } from './helpers'

// QEMU's gateway, which answers.
const GATEWAY = '10.0.2.2'
const ROUTER = '10.0.2.15'
const UNREACHABLE = '192.0.2.1'
const TRANSLATED = '10.0.2.77'
const NAT_RULE = ['nat', 'source', 'rule', '10']

// Leave nothing behind on the shared VM (see resetConfig).
// An empty "nat" would still count as NAT, and stop tunnels in a VRF.
test.afterEach(() => resetConfig([['nat']]))

test('pings the gateway, or says that this version of VyOS has no ping', async ({ page }) => {
  await login(page)
  const version = await vyosVersion(page)
  await page.goto('/diagnostics/ping')
  await textField(page, 'Target').fill(GATEWAY)
  await page.getByRole('button', { name: 'Ping', exact: true }).click()

  if (version < '2026.11') {
    await expect(page.getByText('This router has no ping for the app.')).toBeVisible()
    return
  }
  await expect(page.getByRole('region', { name: 'Result' })).toContainText('3 packets transmitted, 3 received, 0% packet loss', { timeout: 40_000 })

  await textField(page, 'Target').fill('no-such-name.invalid')
  await page.getByRole('button', { name: 'Ping', exact: true }).click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText("The router can't find this name.")

  await textField(page, 'Target').fill(UNREACHABLE)
  await textField(page, 'Packets').fill('1')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText(`Pinging ${UNREACHABLE}.`)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ping', exact: true })).toBeDisabled()
  await expect(page.getByRole('region', { name: 'Result' })).toContainText('1 packets transmitted, 0 received', { timeout: 40_000 })
})

/** Safety: the NAT rule only applies to an address that nothing uses. */
test('traces routes, and finds connections by their address after NAT', async ({ page }) => {
  // It also makes VyOS track connections.
  await setConfig([
    [...NAT_RULE, 'outbound-interface', 'name', 'eth0'],
    [...NAT_RULE, 'destination', 'address', UNREACHABLE],
    [...NAT_RULE, 'translation', 'address', TRANSLATED],
  ])
  await login(page)
  const showConnections = async (address: string) => {
    await page.goto('/diagnostics/connections')
    await textField(page, 'Address').fill(address)
    await page.getByRole('button', { name: 'Show connections' }).click()
  }
  const trace = async (target: string) => {
    await textField(page, 'Target').fill(target)
    // After a failed try, the button offers to try again.
    await page.getByRole('button', { name: /^(Trace route|Try again)$/ }).click()
  }

  await page.goto('/diagnostics/traceroute')
  await trace(GATEWAY)
  await expect(tableRow(page, GATEWAY)).toContainText(/^1.*[\d.]+ ms$/, { timeout: 40_000 })
  await trace('no-such-name.invalid')
  await expect(page.getByRole('main').getByRole('alert')).toContainText("The router can't find this name.", { timeout: 40_000 })
  await trace(UNREACHABLE)
  await expect(page.getByText(/^No answer from the target/)).toBeVisible({ timeout: 40_000 })

  await showConnections(TRANSLATED)
  const translated = tableRow(page, UNREACHABLE).first()
  await expect(translated).toContainText('icmp', { timeout: 40_000 })
  await expect(translated.getByRole('cell')).toHaveText([ROUTER, UNREACHABLE, TRANSLATED, '', 'icmp', ''])

  // The connections of this app to the API come from the gateway.
  await showConnections(GATEWAY)
  await expect(tableRow(page, `${ROUTER}:443`).first()).toContainText('tcp', { timeout: 40_000 })
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0)
})

test('shows the processes with the most memory', async ({ page }) => {
  await login(page)
  await page.goto('/diagnostics/processes')
  await page.getByRole('button', { name: 'Show processes' }).click()
  await expect(page.getByText(/^The 20 processes with the most memory at /)).toBeVisible()
  await expect(tableRow(page, 'python3').first()).toContainText(/MB[\d.]+%root\d+$/)
  await expect(tableRow(page, 'vyos-ht+')).not.toHaveCount(0)
})
