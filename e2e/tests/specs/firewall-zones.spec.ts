import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  addEntry,
  addToList,
  choiceField as choice,
  commitPendingChanges,
  login,
  openDrawer,
  queueDrawer as queue,
  resetConfig,
  setConfig,
  tableRow,
  textField as text,
  vyosHas,
} from './helpers'

const IN = 'E2EIN'
const OUT = 'E2EOUT'
const RULESET = 'E2EZONES'
const VRF = 'e2ezone'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() =>
  resetConfig([
    ['firewall', 'zone', IN],
    ['firewall', 'zone', OUT],
    ['firewall', 'ipv4', 'name', RULESET],
    ['firewall', 'ipv6', 'name', RULESET],
    ['vrf', 'name', VRF],
    ['interfaces', 'dummy', 'dum7'],
  ]),
)

const zones = (page: Page) => page.getByRole('table').first()
const matrix = (page: Page) => page.getByRole('region', { name: 'Traffic between zones' })

/**
 * Creates two zones with rulesets for both families between them, changes
 * them and deletes them, reading everything back from the VM.
 *
 * VyOS returns one member as a string and several as a list, so a zone
 * temporarily has two. eth2 and eth3 don't exist on the VM; VyOS accepts
 * them as zone members anyway.
 *
 * Safety: neither eth0 nor a local zone is involved, so the REST API
 * stays reachable over eth0.
 */
test('creates zones with rulesets between them, changes and deletes them through real VyOS commits', async ({
  page,
}) => {
  const hasDefaults = await vyosHas('firewall', 'zone', IN, 'default-firewall')
  const hasVrfs = await vyosHas('firewall', 'zone', IN, 'member', 'vrf')
  await setConfig([
    ['vrf', 'name', VRF, 'table', '177'],
    ['interfaces', 'dummy', 'dum7', 'vrf', VRF],
  ])
  await login(page)

  await page.goto('/firewall/rulesets')
  for (const family of ['IPv4', 'IPv6']) {
    const form = await openDrawer(page, 'Add ruleset')
    await text(form, 'Name').fill(RULESET)
    await choice(form, 'Family').selectOption(family)
    await queue(form)
  }

  await page.goto('/firewall/zones')
  let form = await openDrawer(page, 'Add zone')
  await text(form, 'Name').fill(OUT)
  await addToList(form, 'Interfaces', 'eth3')
  await queue(form)
  form = await openDrawer(page, 'Add zone')
  await text(form, 'Name').fill(IN)
  await text(form, 'Description').fill('E2E zone')
  await addToList(form, 'Interfaces', 'eth1', 'eth2')
  const source = await addEntry(form, 'source zone')
  await choice(source, 'From zone').fill(OUT)
  await choice(source, 'IPv4 ruleset').fill(RULESET)
  await choice(source, 'IPv6 ruleset').fill(RULESET)
  if (hasDefaults) await choice(form, 'Default IPv6 ruleset').fill(RULESET)
  else await expect(choice(form, 'Default IPv6 ruleset')).toHaveCount(0)
  if (hasVrfs) await addToList(form, 'VRFs', VRF)
  else await expect(choice(form, 'VRFs')).toHaveCount(0)
  await form.getByRole('button', { name: 'Traffic within this zone' }).click()
  await choice(form, 'Between its members').selectOption('ruleset')
  await choice(form, 'Within IPv4 ruleset').fill(RULESET)
  await queue(form)
  await commitPendingChanges(page)

  await page.goto('/firewall/zones')
  await expect(tableRow(zones(page), 'E2E zone')).toHaveText(
    new RegExp(
      `E2EIN\\s*eth1, eth2${hasVrfs ? `, VRF ${VRF}` : ''}\\s*${hasDefaults ? `IPv4: drop, IPv6: ${RULESET}` : 'drop'}\\s*E2E zone`,
    ),
  )
  await expect(matrix(page).getByRole('link', { name: RULESET })).toHaveCount(3)

  form = await openDrawer(page, `Edit zone ${IN}`)
  await text(form, 'Description').fill('')
  await form.getByRole('button', { name: 'Remove eth1', exact: true }).click()
  await choice(form, 'Default action').selectOption('reject')
  await form.getByRole('checkbox', { name: 'Log this traffic' }).check()
  await choice(form, 'IPv4 ruleset').fill('')
  if (hasDefaults) await choice(form, 'Default IPv6 ruleset').fill('')
  if (hasVrfs) await form.getByRole('button', { name: `Remove ${VRF}`, exact: true }).click()
  await choice(form, 'Between its members').selectOption('drop')
  await queue(form)
  form = await openDrawer(page, `Edit traffic from ${IN} to ${OUT}`)
  await choice(form, 'IPv6 ruleset').fill(RULESET)
  await queue(form)
  await commitPendingChanges(page)

  // The IPv6 ruleset stays without the IPv4 one.
  await page.goto('/firewall/zones')
  await expect(tableRow(zones(page), IN)).toHaveText(/E2EIN\s*eth2\s*reject, logged/)
  await expect(tableRow(matrix(page), new RegExp(`^${IN}`))).toContainText('same zoneIPv4: dropIPv6: drop')
  const links = matrix(page).getByRole('link', { name: RULESET })
  await expect(links).toHaveCount(2)
  for (const link of await links.all()) {
    await expect(link).toHaveAttribute('href', `/firewall/rulesets/ipv6/custom/${RULESET}`)
  }

  for (const [zone, other] of [
    [IN, OUT],
    [OUT, undefined],
  ]) {
    await page.getByRole('button', { name: `Delete zone ${zone}` }).click()
    if (!other) continue
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText(`traffic from ${zone}: ${other}`)
    await dialog.getByRole('button', { name: 'Delete' }).click()
  }
  await page.goto('/firewall/rulesets')
  for (const family of ['IPv4', 'IPv6']) {
    await page.getByRole('button', { name: `Delete ${family} ruleset ${RULESET}` }).click()
    await expect(page.getByRole('dialog')).toContainText('Nothing uses this ruleset.')
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  }
  await commitPendingChanges(page)

  await page.goto('/firewall/zones')
  await expect(page.getByText('No zones yet.')).toBeVisible()
})
