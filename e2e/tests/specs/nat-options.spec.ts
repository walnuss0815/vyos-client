import { expect, test } from './fixtures'
import {
  addEntry,
  choiceField as choice,
  commitPendingChanges,
  configValue,
  deleteRule,
  login,
  openDrawer,
  queueDrawer as queue,
  resetConfig,
  setConfig,
  tableRow,
  textField as text,
} from './helpers'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() => resetConfig([['nat'], ['firewall', 'group']]))

/**
 * Load balancing, mappings, domain names and the rarer conditions of NAT rules
 * for IPv4, created, changed and deleted with one commit for each step.
 *
 * Safety: the rules are for eth1 and documentation addresses, so the REST API
 * stays reachable over eth0.
 */
test('creates, changes and deletes NAT rules with rare options through real VyOS commits', async ({ page }) => {
  test.slow()
  await setConfig([
    ['firewall', 'group', 'interface-group', 'E2E-PORTS', 'interface', 'eth1'],
    ['firewall', 'group', 'domain-group', 'E2E-NAMES', 'address', 'example.com'],
    ['firewall', 'group', 'mac-group', 'E2E-MACS', 'mac-address', '02:00:00:12:34:56'],
  ])
  await login(page)

  await page.goto('/nat/destination')
  let form = await openDrawer(page, 'Add rule')
  await text(form, 'Description').fill('E2E balanced')
  await choice(form, 'Protocol').fill('udp')
  await form.getByRole('button', { name: 'Destination', exact: true }).click()
  await text(form.getByRole('group', { name: 'Destination' }), 'Address').fill('198.51.100.10')
  await text(form.getByRole('group', { name: 'Destination' }), 'Port').fill('5000')
  await form.getByRole('button', { name: 'Interface group and packet type' }).click()
  await choice(form, 'Inbound interface group').fill('E2E-PORTS')
  await choice(form, 'Packet type').selectOption('host')
  await form.getByRole('button', { name: 'Load balancing' }).click()
  for (const address of ['203.0.113.11', '203.0.113.12', '203.0.113.13']) {
    await text(await addEntry(form, 'server'), 'Address').fill(address)
  }
  await form.getByRole('button', { name: 'Same share for all' }).click()
  await form.getByRole('checkbox', { name: 'source-address' }).check()
  await form.getByRole('checkbox', { name: 'source-port' }).check()
  await queue(form)

  form = await openDrawer(page, 'Add rule')
  await text(form, 'Description').fill('E2E names')
  await choice(form, 'Inbound interface').fill('eth1')
  await form.getByRole('button', { name: 'Source', exact: true }).click()
  const source = form.getByRole('group', { name: 'Source' })
  await source.getByRole('button', { name: 'Domain names and MAC addresses' }).click()
  await choice(source, 'Domain group').fill('E2E-NAMES')
  await choice(source, 'MAC group').fill('!E2E-MACS')
  await choice(form, 'Translation address').fill('203.0.113.20-203.0.113.29')
  await queue(form)

  await page.goto('/nat/source')
  form = await openDrawer(page, 'Add rule')
  await text(form, 'Description').fill('E2E mapped')
  await choice(form, 'Outbound interface').fill('eth1')
  await form.getByRole('button', { name: 'Destination', exact: true }).click()
  const destination = form.getByRole('group', { name: 'Destination' })
  await destination.getByRole('button', { name: 'Domain names and MAC addresses' }).click()
  await text(destination, 'Domain name').fill('www.example.com')
  await choice(form, 'Translation address').fill('203.0.113.30-203.0.113.39')
  await form.getByRole('button', { name: 'Address and port mapping' }).click()
  await choice(form, 'Address mapping').selectOption('persistent')
  await choice(form, 'Port mapping').selectOption('random')
  await queue(form)
  await commitPendingChanges(page)

  await expect(tableRow(page, 'E2E mapped')).toHaveText(
    /eth1\s*all\s*any\s*www\.example\.com\s*203\.0\.113\.30-203\.0\.113\.39, random port, same address for each client/,
  )
  await page.goto('/nat/destination')
  await expect(tableRow(page, 'E2E balanced')).toHaveText(
    /grp:E2E-PORTS, packet type host\s*udp\s*any\s*198\.51\.100\.10 :5000\s*one of 203\.0\.113\.11 \(34\), 203\.0\.113\.12 \(33\), 203\.0\.113\.13 \(33\) by source-address and source-port/,
  )
  await expect(tableRow(page, 'E2E names')).toHaveText(
    /eth1\s*all\s*grp:!E2E-MACS grp:E2E-NAMES\s*any\s*203\.0\.113\.20-203\.0\.113\.29/,
  )
  await page.getByRole('button', { name: 'Show hits' }).click()
  await expect(tableRow(page, 'E2E balanced').getByRole('cell').nth(7)).toHaveText(/^0 \(0\sB\)$/)
  await expect(tableRow(page, 'E2E names').getByRole('cell').nth(7)).toHaveText(/^0 \(0\sB\)$/)

  // What VyOS doesn't accept, or misunderstands, when it is left empty.
  form = await openDrawer(page, 'Edit destination NAT rule 10')
  await choice(form, 'Inbound interface group').fill('')
  await choice(form, 'Inbound interface').fill('eth1')
  await choice(form, 'Packet type').selectOption('')
  await form.getByRole('button', { name: 'Remove server 3' }).click()
  await form.getByRole('button', { name: 'Same share for all' }).click()
  await form.getByRole('checkbox', { name: 'source-port' }).uncheck()
  await queue(form)
  form = await openDrawer(page, 'Edit destination NAT rule 20')
  await choice(form, 'Domain group').fill('')
  await choice(form, 'MAC group').fill('')
  await choice(form, 'Translation address').fill('')
  await form.getByRole('button', { name: 'Load balancing' }).click()
  await text(await addEntry(form, 'server'), 'Address').fill('203.0.113.14')
  await queue(form)
  await page.goto('/nat/source')
  form = await openDrawer(page, 'Edit source NAT rule 10')
  await text(form, 'Domain name').fill('')
  await choice(form, 'Address mapping').selectOption('')
  await choice(form, 'Port mapping').selectOption('')
  await queue(form)
  await commitPendingChanges(page)

  await expect(tableRow(page, 'E2E mapped')).toHaveText(/eth1\s*all\s*any\s*any\s*203\.0\.113\.30-203\.0\.113\.39\s*$/)
  await page.goto('/nat/destination')
  await expect(tableRow(page, 'E2E balanced')).toHaveText(
    /eth1\s*udp\s*any\s*198\.51\.100\.10 :5000\s*one of 203\.0\.113\.11 \(50\), 203\.0\.113\.12 \(50\) by source-address\s*$/,
  )
  await expect(tableRow(page, 'E2E names')).toHaveText(/eth1\s*all\s*any\s*any\s*one of 203\.0\.113\.14 \(100\)/)

  form = await openDrawer(page, 'Edit destination NAT rule 10')
  await form.getByRole('button', { name: 'Remove server 2' }).click()
  await form.getByRole('button', { name: 'Remove server 1' }).click()
  await choice(form, 'Translation address').fill('203.0.113.15')
  await queue(form)
  await deleteRule(page.getByRole('button', { name: 'Delete destination NAT rule 20' }))
  await page.goto('/nat/source')
  await deleteRule(page.getByRole('button', { name: 'Delete source NAT rule 10' }))
  await commitPendingChanges(page)

  await expect(page.getByText('No source NAT rules yet.')).toBeVisible()
  expect(await configValue('nat', 'destination', 'rule', '10', 'load-balance', 'hash')).toBeUndefined()
  await page.goto('/nat/destination')
  await expect(tableRow(page, 'E2E balanced')).toHaveText(/198\.51\.100\.10 :5000\s*203\.0\.113\.15\s*$/)
  await expect(tableRow(page, 'E2E names')).toHaveCount(0)
})
