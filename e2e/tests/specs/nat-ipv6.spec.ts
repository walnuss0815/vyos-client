import { expect, test } from './fixtures'
import {
  addEntry,
  choiceField as choice,
  commitPendingChanges,
  configValue,
  login,
  openDrawer,
  queueDrawer as queue,
  queueSettings,
  resetConfig,
  settingsForm,
  setConfig,
  tableRow,
  textField as text,
  vyosHas,
} from './helpers'

const FORWARDING = ['service', 'dns', 'forwarding']

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() => resetConfig([['nat66'], ['nat64'], ['firewall', 'group'], FORWARDING]))

/**
 * Creates, changes and deletes source and destination rules of NAT66 and a
 * NAT64 rule with pools, with one commit for each step, and reads them back
 * from the VM.
 *
 * Safety: the NAT66 rules are for eth1 and documentation addresses, and the
 * pools have addresses that the router doesn't use.
 */
test('creates, changes and deletes NAT66 and NAT64 rules through real VyOS commits', async ({ page }) => {
  test.slow()
  const hasSourceGroups = await vyosHas('nat66', 'source', 'rule', '10', 'source', 'group', 'address-group')
  await setConfig([
    ['firewall', 'group', 'ipv6-address-group', 'E2E-HOSTS', 'address', '2001:db8:1::5'],
    ['firewall', 'group', 'ipv6-network-group', 'E2E-NETS', 'network', '2001:db8:1::/64'],
    ['firewall', 'group', 'domain-group', 'E2E-NAMES', 'address', 'example.com'],
    ['firewall', 'group', 'mac-group', 'E2E-MACS', 'mac-address', '02:00:00:12:34:56'],
    ['firewall', 'group', 'port-group', 'E2E-PORTS', 'port', '8080'],
    [...FORWARDING, 'listen-address', '127.0.0.1'],
    [...FORWARDING, 'allow-from', '127.0.0.0/8'],
    [...FORWARDING, 'dns64-prefix', '2001:db8:64::/96'],
  ])
  await login(page)

  await page.goto('/nat/nat66')
  let form = await openDrawer(page, 'Add source rule')
  await text(form, 'Description').fill('E2E prefix')
  await choice(form, 'Outbound interface').fill('eth1')
  await form.getByRole('button', { name: 'Source' }).click()
  await text(form.getByRole('group', { name: 'Source' }), 'Prefix').fill('fd00:1::/64')
  await form.getByRole('button', { name: 'Destination' }).click()
  await text(form.getByRole('group', { name: 'Destination' }), 'Prefix').fill('!fd00::/8')
  await choice(form, 'Translation address').fill('2001:db8:1::/64')
  await form.getByRole('checkbox', { name: 'Log matches' }).check()
  await queue(form)

  form = await openDrawer(page, 'Add source rule')
  await text(form, 'Description').fill('E2E masquerade')
  await choice(form, 'Outbound interface').fill('eth1')
  await choice(form, 'Protocol').fill('tcp')
  await form.getByRole('button', { name: 'Destination' }).click()
  const destination = form.getByRole('group', { name: 'Destination' })
  await choice(destination, 'Network group').fill('E2E-NETS')
  await choice(destination, 'MAC group').fill('!E2E-MACS')
  await choice(destination, 'Port group').fill('E2E-PORTS')
  await form.getByRole('button', { name: 'Source' }).click()
  const sourceGroup = choice(form.getByRole('group', { name: 'Source' }), 'Domain group')
  if (hasSourceGroups) await sourceGroup.fill('E2E-NAMES')
  else await expect(sourceGroup).toHaveCount(0)
  await choice(form, 'Translation address').fill('masquerade')
  await text(form, 'Translation port').fill('40000-40010')
  await queue(form)

  form = await openDrawer(page, 'Add destination rule')
  await text(form, 'Description').fill('E2E forward')
  await choice(form, 'Inbound interface').fill('eth1')
  await choice(form, 'Protocol').fill('tcp_udp')
  await form.getByRole('button', { name: 'Destination' }).click()
  await text(form, 'Address').fill('2001:db8:1::80')
  await text(form, 'Port').fill('8080')
  await choice(form, 'Translation address').fill('fd00:1::80')
  await text(form, 'Translation port').fill('80')
  await queue(form)

  await page.goto('/nat/nat64')
  form = await openDrawer(page, 'Add rule')
  await text(form, 'Description').fill('E2E nat64')
  let pool = await addEntry(form, 'pool')
  await text(pool, 'Address').fill('203.0.113.10')
  await text(pool, 'Ports').fill('1024-32767')
  await text(pool, 'Description').fill('E2E pool')
  await pool.getByRole('checkbox', { name: 'tcp' }).check()
  pool = await addEntry(form, 'pool')
  await text(pool, 'Address').fill('203.0.113.16/28')
  await pool.getByRole('checkbox', { name: 'Disable this pool' }).check()
  await form.getByRole('button', { name: 'Only marked traffic' }).click()
  await text(form, 'Mark').fill('5')
  await queue(form)
  await expect(page.getByText("The prefixes don't match")).toBeVisible()
  await page.getByRole('link', { name: 'DNS forwarding' }).click()
  const dns = settingsForm(page, 'DNS forwarding')
  await expect(dns.getByText('No active NAT64 rule has this prefix')).toBeVisible()
  await text(dns, 'Prefix').fill('64:ff9b::/96')
  await expect(dns.getByText('The rule for the same prefix is under')).toBeVisible()
  await queueSettings(dns)
  await commitPendingChanges(page)

  await page.goto('/nat/nat64')
  await expect(tableRow(page, 'E2E nat64')).toHaveText(
    /64:ff9b::\/96\s*203\.0\.113\.10 :1024-32767 for tcp, 203\.0\.113\.16\/28 :61001-65535 \(disabled\)\s*5/,
  )
  await expect(page.getByText("The prefixes don't match")).toHaveCount(0)
  await page.goto('/nat/nat66')
  await expect(tableRow(page, 'E2E prefix')).toHaveText(/eth1\s*all\s*fd00:1::\/64\s*!fd00::\/8\s*2001:db8:1::\/64/)
  await expect(tableRow(page, 'E2E masquerade')).toHaveText(
    /grp:E2E-NETS grp:E2E-PORTS grp:!E2E-MACS\s*masquerade :40000-40010/,
  )
  await expect(tableRow(page, 'E2E forward')).toHaveText(/2001:db8:1::80 :8080\s*fd00:1::80 :80/)
  const forwards = page.getByRole('region', { name: 'Destination rules' })
  await forwards.getByRole('button', { name: 'Show hits' }).click()
  await expect(tableRow(forwards, 'E2E forward').getByRole('cell').nth(7)).toHaveText(/^0 \(0\sB\)$/)

  // Clears nodes that VyOS doesn't accept, or misunderstands, when empty.
  form = await openDrawer(page, 'Edit source NAT66 rule 20')
  await choice(form, 'Outbound interface').fill('')
  await choice(form.getByRole('group', { name: 'Destination' }), 'MAC group').fill('')
  await queue(form)
  form = await openDrawer(page, 'Edit destination NAT66 rule 10')
  await choice(form, 'Translation address').fill('')
  await text(form, 'Translation port').fill('')
  await form.getByRole('checkbox', { name: 'Exclude from NAT' }).check()
  await queue(form)
  await page.goto('/nat/nat64')
  form = await openDrawer(page, 'Edit NAT64 rule 10')
  await form.getByRole('button', { name: 'Remove pool 2' }).click()
  await form.getByRole('checkbox', { name: 'tcp' }).uncheck()
  await text(form, 'Mark').fill('')
  await choice(form, 'Prefix').fill('2001:db8:64::/96')
  await queue(form)
  await commitPendingChanges(page)

  expect(await configValue('nat64', 'source', 'rule', '10', 'source', 'prefix')).toBe('2001:db8:64::/96')
  await expect(tableRow(page, 'E2E nat64')).toHaveText(/203\.0\.113\.10 :1024-32767\s*any/)
  await page.goto('/nat/nat66')
  await expect(tableRow(page, 'E2E masquerade')).toHaveText(/any/)
  await expect(tableRow(page, 'E2E forward')).toContainText('not translated')

  for (const target of ['source NAT66 rule 10', 'source NAT66 rule 20', 'destination NAT66 rule 10']) {
    await page.getByRole('button', { name: `Delete ${target}`, exact: true }).click()
  }
  await page.goto('/nat/nat64')
  await page.getByRole('button', { name: 'Delete NAT64 rule 10' }).click()
  await commitPendingChanges(page)
  await expect(page.getByText('No NAT64 rule yet.')).toBeVisible()
  await page.goto('/nat/nat66')
  await expect(page.getByText('No source NAT66 rules yet.')).toBeVisible()
  await expect(page.getByText('No destination NAT66 rules yet.')).toBeVisible()
})
