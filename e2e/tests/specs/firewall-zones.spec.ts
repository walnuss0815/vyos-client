import { expect, test } from '@playwright/test'
import { cardWithText, commitPendingChanges, login, resetConfig } from './helpers'

const ZONE_NAME = 'E2EZONE'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() => resetConfig([['firewall', 'zone', ZONE_NAME]]))

/**
 * Creates a zone, adds and removes member interfaces, then deletes the
 * zone, reloading after every commit to read the members back from the
 * real VM.
 *
 * VyOS returns one member as a string and several as a list, so the
 * zone temporarily has two. eth2 does not exist on the VM; VyOS accepts
 * it as a zone member anyway.
 *
 * Safety: neither eth0 nor a local zone is involved, so the REST API
 * stays reachable over eth0.
 */
test('creates a zone, changes its member interfaces and deletes it through real VyOS commits', async ({
  page,
}) => {
  await login(page)

  await page.goto('/firewall/zones')
  await page.getByRole('button', { name: '+ New zone' }).click()
  await page.getByPlaceholder('LAN', { exact: true }).fill(ZONE_NAME)
  await page.getByPlaceholder('eth1, eth2').fill('eth1')
  await page.getByRole('button', { name: 'Queue zone creation' }).click()
  await commitPendingChanges(page)

  const zoneCard = cardWithText(page, ZONE_NAME)
  const removeEth1 = zoneCard.getByLabel(`Remove interface eth1 from zone ${ZONE_NAME}`)
  const removeEth2 = zoneCard.getByLabel(`Remove interface eth2 from zone ${ZONE_NAME}`)

  await page.goto('/firewall/zones')
  await expect(removeEth1).toBeVisible()

  await zoneCard.getByPlaceholder('eth3').fill('eth2')
  await zoneCard.getByRole('button', { name: 'Add interface' }).click()
  await commitPendingChanges(page)

  await page.goto('/firewall/zones')
  await expect(removeEth1).toBeVisible()
  await expect(removeEth2).toBeVisible()

  await removeEth1.click()
  await commitPendingChanges(page)

  await page.goto('/firewall/zones')
  await expect(removeEth2).toBeVisible()
  await expect(removeEth1).toHaveCount(0)

  await zoneCard.getByRole('button', { name: 'Delete zone' }).click()
  await commitPendingChanges(page)

  await page.goto('/firewall/zones')
  await expect(page.getByText('No zones configured yet.')).toBeVisible()
})
