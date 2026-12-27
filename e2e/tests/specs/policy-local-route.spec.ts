import { expect, test } from '@playwright/test'
import {
  addToList,
  choiceField,
  commitPendingChanges,
  login,
  openDrawer,
  queueDrawer,
  resetConfig,
  tableRow,
  textField,
} from './helpers'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() =>
  resetConfig([
    ['policy', 'local-route'],
    ['policy', 'local-route6'],
  ]),
)

/**
 * Creates, changes and deletes IPv4 and IPv6 local route rules, with one
 * commit for each step, and reads the lists back from the VM.
 *
 * Safety: the rules only match documentation addresses (RFC 5737, RFC 3849),
 * so the REST API stays reachable over eth0.
 */
test('creates, changes and deletes local route rules through real VyOS commits', async ({ page }) => {
  await login(page)
  await page.goto('/policy/local-route')
  const ipv4 = page.getByRole('region', { name: 'IPv4 rules' })
  const ipv6 = page.getByRole('region', { name: 'IPv6 rules' })

  let drawer = await openDrawer(page, 'Add IPv4 rule')
  await addToList(drawer, 'Source addresses', '198.51.100.0/24')
  // Typed, but not added with Enter.
  await choiceField(drawer, 'Source addresses').fill('203.0.113.5')
  await textField(drawer, 'Source port').fill('80')
  await choiceField(drawer, 'Protocol').fill('tcp')
  await choiceField(drawer, 'Routing table').fill('100')
  await queueDrawer(drawer)

  drawer = await openDrawer(page, 'Add IPv6 rule')
  await addToList(drawer, 'Destination addresses', '2001:db8::/32', '2001:db8:1::1')
  await choiceField(drawer, 'Inbound interface').fill('eth1')
  await choiceField(drawer, 'VRF').fill('default')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/policy/local-route')
  await expect(tableRow(ipv4, 'table 100')).toHaveText(/10\s*198\.51\.100\.0\/24, 203\.0\.113\.5 :80\s*any\s*tcp\s*table 100/)
  await expect(tableRow(ipv6, 'VRF default')).toHaveText(
    /10\s*any\s*2001:db8::\/32, 2001:db8:1::1\s*from eth1\s*VRF default/,
  )

  // The last field of the source goes, which deletes its node, and the
  // target changes from a table to a VRF.
  drawer = await openDrawer(page, 'Edit IPv4 local route rule 10')
  await drawer.getByRole('button', { name: 'Remove 198.51.100.0/24' }).click()
  await drawer.getByRole('button', { name: 'Remove 203.0.113.5' }).click()
  await textField(drawer, 'Source port').fill('')
  await addToList(drawer, 'Destination addresses', '203.0.113.9')
  await choiceField(drawer, 'Routing table').fill('')
  await choiceField(drawer, 'VRF').fill('default')
  await queueDrawer(drawer)
  await page.getByRole('button', { name: 'Delete IPv6 local route rule 10' }).click()
  await commitPendingChanges(page)

  await page.goto('/policy/local-route')
  await expect(tableRow(ipv4, 'VRF default')).toHaveText(/10\s*any\s*203\.0\.113\.9\s*tcp\s*VRF default/)
  await expect(ipv6.getByText('No IPv6 rules yet.')).toBeVisible()
})
