import { expect, test } from '@playwright/test'
import { choiceField, login, resetConfig, setConfig, tableRow } from './helpers'

const VRF = 'E2ELIVE'
const GROUP = 'E2ESEEN'
const RULE = ['firewall', 'ipv4', 'input', 'filter', 'rule', '10']

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() =>
  resetConfig([
    ['firewall', 'ipv4', 'input'],
    ['firewall', 'group', 'dynamic-group'],
    ['service', 'ssh'],
    ['vrf', 'name', VRF],
  ]),
)

test('shows the hardware of the VM', async ({ page }) => {
  await login(page)
  await page.goto('/system/hardware')

  const device = page.getByRole('region', { name: 'Device' })
  await expect(device).toContainText(/TypeVirtual machine \(.+\)/)
  await expect(device).toContainText(/ModelStandard PC/)
  await expect(device).toContainText('Started fromLive image, not installed')
  await expect(page.getByText(/^VyOS reports no temperatures or fans\./)).toBeVisible()

  await page.getByRole('button', { name: 'Check disks' }).click()
  const disks = page.getByRole('region', { name: 'Disks' })
  // Which disks QEMU has depends on the machine, but none of them is failing.
  await expect(disks.getByText(/^Checked at /)).toBeVisible()
  await expect(disks.getByText('Failing')).toHaveCount(0)
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0)
})

/**
 * Shows the state of what has no form of its own, set up in one commit.
 *
 * Safety: the firewall rule accepts what is accepted anyway, and no interface
 * is in the VRF.
 */
test('shows host keys, blocked addresses, dynamic groups and routes of a VRF on real VyOS', async ({ page }) => {
  await setConfig([
    ['service', 'ssh', 'dynamic-protection'],
    ['firewall', 'group', 'dynamic-group', 'address-group', GROUP],
    [...RULE, 'action', 'accept'],
    [...RULE, 'protocol', 'tcp'],
    [...RULE, 'add-address-to-group', 'source-address', 'address-group', GROUP],
    [...RULE, 'add-address-to-group', 'source-address', 'timeout', '1h'],
    ['vrf', 'name', VRF, 'table', '1100'],
    ['vrf', 'name', VRF, 'protocols', 'static', 'route', '198.51.100.0/24', 'blackhole'],
  ])
  await login(page)

  await page.goto('/service/ssh')
  await expect(tableRow(page.getByRole('region', { name: 'Host keys' }), /^ED25519 \(256 bits\)/)).toContainText(/SHA256:\S{43}/)
  await page.getByRole('button', { name: 'Show blocked addresses' }).click()
  await expect(page.getByText('No address is blocked now.')).toBeVisible({ timeout: 30_000 })

  // The connections of this app to the API come from QEMU's address.
  await page.goto('/firewall/groups')
  await page.getByRole('button', { name: 'Show members' }).click()
  const groups = page.getByRole('region', { name: 'Dynamic groups' })
  await expect(tableRow(groups, '10.0.2.2')).toContainText(new RegExp(`${GROUP}.*(1h|\\d+m)`), { timeout: 30_000 })

  await page.goto('/protocols/live')
  const routes = page.getByRole('region', { name: 'IPv4 routes' })
  await expect(tableRow(routes, '10.0.2.0/24').first()).toBeVisible()
  await expect(tableRow(routes, '198.51.100.0/24')).toHaveCount(0)
  await choiceField(page, 'VRF').selectOption(VRF)
  await expect(tableRow(routes, '198.51.100.0/24')).toContainText('static')
  await expect(tableRow(routes, '10.0.2.0/24')).toHaveCount(0)
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0)
})
