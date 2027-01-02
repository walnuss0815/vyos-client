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
  resetConfig,
  settingsForm,
  tableRow,
  textField,
  vyosHas,
} from './helpers'

const FORWARDING = ['service', 'dns', 'forwarding']
const RECORDS = [...FORWARDING, 'authoritative-domain', 'e2e.example', 'records']

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  await resetConfig([FORWARDING])
})

/**
 * Creates own DNS records of every type and the rare options of DNS forwarding
 * in one commit, changes them, and deletes one with its domain.
 */
test('creates, changes and deletes own DNS records on real VyOS', async ({ page }) => {
  // Each of these came with another version.
  await resetConfig([FORWARDING])
  const has = (...option: string[]) => vyosHas(...FORWARDING, ...option)
  const hasZones = await has('zone-cache')

  await login(page)
  await page.goto('/service/dns-forwarding')
  await page.getByRole('button', { name: 'Switch on DNS forwarding' }).click()
  const settings = settingsForm(page, 'DNS forwarding')
  await addToList(settings, 'Listen addresses', '127.0.0.1')
  await addToList(settings, 'Allowed networks', '127.0.0.0/8')
  await settings.getByRole('button', { name: 'Age of answers' }).click()
  await textField(settings, 'Use expired answers (times 30 seconds)').fill('120')
  await settings.getByRole('button', { name: 'Contact with other servers' }).click()
  await textField(settings, 'Wait for an answer (milliseconds)').fill('2000')
  await addToList(settings, 'Always try again', '192.0.2.53', '198.51.100.0/24')
  await settings.getByRole('button', { name: 'Devices with only IPv6 (DNS64)' }).click()
  await textField(settings, 'Prefix').fill('64:ff9b::/96')
  await settings.getByRole('button', { name: 'Client subnet (EDNS)' }).click()
  await addToList(settings, 'Servers or domains', 'example.com')
  await addToList(settings, 'Devices in', '192.0.2.0/24', '!10.0.0.0/8')
  await textField(settings, 'Bits of IPv4 addresses').fill('20')
  if (await has('minimum-ttl-override')) await textField(settings, 'Remember at least (seconds)').fill('5')
  else await expect(textField(settings, 'Remember at least (seconds)')).toHaveCount(0)
  if (await has('ttl-percent')) await textField(settings, 'Renew early (percent)').fill('10')
  if (await has('nothing-below-nxdomain')) {
    await choiceField(settings, 'Names below a missing one').selectOption('yes')
  }
  if (await has('recursion-exclude-address')) {
    await addToList(settings, 'Never ask', '198.51.100.0/24', '!192.0.2.53')
  }
  if (await has('options', 'security-status-poll-domain')) {
    await textField(settings, 'Domain for security notices').fill('secpoll.example.com')
  }
  if (hasZones) {
    await settings.getByRole('button', { name: 'Zones to load completely' }).click()
    const zone = await addEntry(settings, 'zone')
    await textField(zone, 'Domain').fill('example.org')
    await textField(zone, 'From a web address').fill('http://127.0.0.1:1/zone')
    await choiceField(zone, 'Signatures').selectOption('ignore')
    await choiceField(zone, 'Checksum').selectOption('ignore')
    await textField(zone, 'Largest size in MB').fill('5')
    await textField(zone, 'Load again after (seconds)').fill('7200')
    await textField(zone, 'After an error (seconds)').fill('600')
    await textField(zone, 'Give up after (seconds)').fill('5')
  } else await expect(settings.getByRole('button', { name: 'Zones to load completely' })).toHaveCount(0)
  await settings.getByRole('button', { name: 'Queue changes' }).click()
  await expect(settings.getByText('Changes queued')).toBeVisible()

  await page.getByRole('link', { name: 'Own Records' }).click()
  let drawer = await openDrawer(page, 'Add record')
  await choiceField(drawer, 'Domain').fill('e2e.example')
  await textField(drawer, 'Name').fill('nas')
  await addToList(drawer, 'Addresses', '192.0.2.10', '192.0.2.11')
  await queueDrawer(drawer)
  // A single name of a domain, whose other names stay as they are.
  drawer = await openDrawer(page, 'Add record')
  await choiceField(drawer, 'Domain').fill('one.e2e.test')
  await choiceField(drawer, 'Record for').selectOption('The domain itself')
  await addToList(drawer, 'Addresses', '192.0.2.12')
  await queueDrawer(drawer)
  await page.getByRole('link', { name: 'e2e.example' }).click()

  /** Opens the drawer for a record of this type. Without a name, it is for the
   * domain itself. */
  const addRecord = async (type: string, name?: string) => {
    const drawer = await openDrawer(page, 'Add record')
    if (type !== 'A') await choiceField(drawer, 'Type').selectOption(type)
    if (name) await textField(drawer, 'Name').fill(name)
    else await choiceField(drawer, 'Record for').selectOption('The domain itself')
    return drawer
  }

  drawer = await openDrawer(page, 'Add record')
  await choiceField(drawer, 'Record for').selectOption('All other names')
  await addToList(drawer, 'Addresses', '192.0.2.99')
  await queueDrawer(drawer)
  drawer = await addRecord('AAAA', 'nas')
  await addToList(drawer, 'Addresses', '2001:db8::10')
  await textField(drawer, 'Remembered for (seconds)').fill('60')
  await queueDrawer(drawer)
  for (const [type, name] of [
    ['CNAME', 'www'],
    ['PTR', 'ptr'],
  ]) {
    drawer = await addRecord(type, name)
    await choiceField(drawer, 'Target').fill('nas.e2e.example')
    await queueDrawer(drawer)
  }
  drawer = await addRecord('NS', 'sub')
  await addToList(drawer, 'Name servers', 'ns1.e2e.example', 'ns2.e2e.example')
  await queueDrawer(drawer)
  drawer = await addRecord('TXT')
  await addToList(drawer, 'Texts', 'one, two; three', 'v=spf1 -all')
  await queueDrawer(drawer)
  drawer = await addRecord('TXT', 'e2e._domainkey')
  await addToList(drawer, 'Texts', 'v=DKIM1; p=before')
  await queueDrawer(drawer)
  drawer = await addRecord('SPF')
  await textField(drawer, 'Text').fill('v=spf1 -all')
  await queueDrawer(drawer)
  drawer = await addRecord('MX')
  const mailServer = await addEntry(drawer, 'mail server')
  await textField(mailServer, 'Name').fill('mail.e2e.example')
  await textField(mailServer, 'Priority').fill('5')
  await queueDrawer(drawer)
  drawer = await addRecord('SRV', '_sip._udp')
  const server = await addEntry(drawer, 'server')
  await choiceField(server, 'Name').fill('nas.e2e.example')
  await textField(server, 'Port').fill('5060')
  await queueDrawer(drawer)
  drawer = await addRecord('NAPTR')
  const rule = await addEntry(drawer, 'rule')
  await textField(rule, 'Service').fill('E2U+sip')
  await textField(rule, 'Replacement').fill('_sip._udp.e2e.example')
  await textField(rule, 'Pattern').fill('!^(.*)$!sip:\\\\1@e2e.example!')
  await rule.getByRole('checkbox', { name: 'The result of the pattern (U)' }).check()
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.reload()
  await expect(tableRow(page, '*.e2e.example')).toContainText('192.0.2.99')
  await expect(tableRow(page, '_sip._udp.e2e.example').first()).toContainText('nas.e2e.example port 5060')
  await expect(page.getByRole('row')).toHaveCount(13)
  expect(await configValue(...RECORDS, 'naptr', '@', 'rule', '10', 'regexp')).toBe('!^(.*)$!sip:\\\\1@e2e.example!')

  // Its name looks like a secret, but it is public.
  await expect(tableRow(page, 'e2e._domainkey.e2e.example')).toContainText('v=DKIM1; p=before')
  drawer = await openDrawer(page, 'Edit TXT record e2e._domainkey.e2e.example')
  await drawer.getByRole('button', { name: 'Remove v=DKIM1; p=before' }).click()
  await addToList(drawer, 'Texts', 'v=DKIM1; p=after')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Edit A record nas.e2e.example')
  await drawer.getByRole('button', { name: 'Remove 192.0.2.11' }).click()
  await drawer.getByRole('checkbox', { name: 'Disable this record' }).check()
  await queueDrawer(drawer)
  await page.getByRole('button', { name: 'Delete CNAME record www.e2e.example' }).click()
  // The last record takes its domain with it.
  await page.getByRole('link', { name: 'Own Records' }).last().click()
  await page.getByRole('link', { name: 'one.e2e.test' }).click()
  await page.getByRole('button', { name: 'Delete A record one.e2e.test' }).click()
  await expect(page.getByRole('button', { name: 'Restore own domain one.e2e.test' })).toBeVisible()
  await page.getByRole('link', { name: 'Settings', exact: true }).click()
  await textField(settings, 'Prefix').fill('')
  await textField(settings, 'Bits of IPv4 addresses').fill('')
  if (hasZones) await settings.getByRole('button', { name: 'Remove zone 1' }).click()
  await queueSettings(settings)
  await commitPendingChanges(page)

  expect(await configValue(...RECORDS, 'txt', 'e2e._domainkey', 'value')).toBe('v=DKIM1; p=after')
  expect(await configValue(...RECORDS, 'a', 'nas', 'address')).toBe('192.0.2.10')
  await page.goto('/service/dns-forwarding/records/e2e.example')
  await expect(tableRow(page, /^nas\.e2e\.example.*Disabled/)).toBeVisible()
  await expect(page.getByText('www.e2e.example')).toHaveCount(0)
  await page.goto('/service/dns-forwarding/records')
  await expect(page.getByRole('link', { name: 'e2e.example' })).toBeVisible()
  await expect(page.getByText('one.e2e.test')).toHaveCount(0)
})
