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
  removeService,
  resetConfig,
  setConfig,
  settingsForm,
  tableRow,
  textField,
  vyosHas,
} from './helpers'
import { createVpnKeys, pemBody } from './vpnKeys'

const HUB = 'tun97'
const SPOKE = 'tun98'
const CA = 'e2e-extras-ca'
const CERTIFICATE = 'e2e-extras-cert'
const SECRET = 'e2e-extras-secret'
const PASSWORD = 'e2e-nhrp'
const L2TP = ['vpn', 'l2tp', 'remote-access']
const IPSEC = ['vpn', 'ipsec']

// Leave nothing behind on the shared VM (see resetConfig). VyOS doesn't delete an
// interface that is still in use.
test.afterEach(async () => {
  await resetConfig([['protocols', 'nhrp'], L2TP.slice(0, 2), ['vpn', 'openconnect'], IPSEC])
  await resetConfig([
    ['interfaces', 'tunnel', HUB],
    ['interfaces', 'tunnel', SPOKE],
    ['interfaces', 'dummy', 'dum97'],
    ['interfaces', 'dummy', 'dum98'],
    ['interfaces', 'vti', 'vti97'],
    ['pki', 'ca', CA],
    ['pki', 'certificate', CERTIFICATE],
  ])
})

/**
 * Makes the router the hub and a spoke of the same DMVPN network, over two dummy
 * interfaces, so that the spoke really signs in. Then encrypts it, which VyOS
 * can't do between two ends on the same router, and removes everything.
 *
 * Safety: the addresses aren't used anywhere else on the VM.
 */
test('connects a DMVPN spoke to its hub, and removes both', async ({ page }) => {
  test.setTimeout(180_000)
  const gre = (name: string, source: string, address: string) =>
    [
      ['encapsulation', 'gre'],
      ['source-address', source],
      ['address', address],
      ['parameters', 'ip', 'key', '97'],
    ].map((option) => ['interfaces', 'tunnel', name, ...option])
  await setConfig([
    ['interfaces', 'dummy', 'dum97', 'address', '192.0.2.97/32'],
    ['interfaces', 'dummy', 'dum98', 'address', '192.0.2.98/32'],
    ...gre(HUB, '192.0.2.97', '10.97.0.1/32'),
    ...gre(SPOKE, '192.0.2.98', '10.97.0.2/32'),
  ])

  await login(page)
  await page.goto('/vpn/dmvpn')
  let drawer = await openDrawer(page, 'Add tunnel')
  await choiceField(drawer, 'Tunnel interface').fill(HUB)
  await drawer.getByRole('radio', { name: 'Hub' }).check()
  await drawer.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await drawer.getByRole('button', { name: 'Other options' }).click()
  await textField(drawer, 'Hold time (seconds)').fill('60')
  await textField(drawer, 'MTU to announce').fill('1400')
  const router = await addEntry(drawer, 'router')
  await textField(router, 'Address in the tunnel').fill('10.97.0.9')
  await choiceField(router, 'Public address').fill('192.0.2.99')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add tunnel')
  await choiceField(drawer, 'Tunnel interface').fill(SPOKE)
  const hub = drawer.getByRole('group', { name: 'hub 1' })
  await choiceField(hub, 'Address in the tunnel').fill('10.97.0.1')
  await addToList(hub, 'Public address', '192.0.2.97')
  await addToList(drawer, 'Send multicast to', '192.0.2.97')
  await drawer.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await drawer.getByRole('checkbox', { name: 'The public address of this router can change' }).check()
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  const tunnels = page.getByRole('region', { name: 'Tunnels' })
  await expect(async () => {
    await page.goto('/vpn/dmvpn')
    await expect(tableRow(tunnels, SPOKE)).toContainText('Connected', { timeout: 8_000 })
    await expect(tableRow(tunnels, HUB)).toContainText('1 spoke', { timeout: 8_000 })
  }).toPass({ timeout: 90_000 })
  await expect(tableRow(page, 'Spoke, signed in')).toContainText('10.97.0.2')
  await expect(tableRow(tunnels, SPOKE)).toContainText('Not encrypted')
  await page.goto('/config-tree/set-commands')
  await expect(page.getByText(new RegExp(`${SPOKE} authentication`))).toBeVisible()
  await expect(page.getByText(PASSWORD)).toHaveCount(0)

  await page.goto('/vpn/ipsec-crypto')
  for (const kind of ['IKE', 'ESP']) {
    drawer = await openDrawer(page, `Add ${kind} group`)
    await textField(drawer, 'Name').fill(`E2E-${kind}`)
    if (kind === 'ESP') await choiceField(drawer, 'Mode').selectOption('transport')
    await queueDrawer(drawer)
  }
  await page.getByRole('link', { name: 'DMVPN', exact: true }).click()
  drawer = await openDrawer(page, 'Add IPsec profile')
  await textField(drawer, 'Name').fill('e2e-dmvpn')
  await drawer.getByLabel(/^Pre-shared secret/).fill(SECRET)
  await choiceField(drawer, 'IKE group').selectOption('E2E-IKE')
  await choiceField(drawer, 'ESP group').selectOption('E2E-ESP')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, `Edit DMVPN tunnel ${HUB}`)
  await drawer.getByRole('button', { name: 'Remove router 1' }).click()
  await textField(drawer, 'Hold time (seconds)').fill('')
  await drawer.getByRole('button', { name: 'Remove Password' }).click()
  await queueDrawer(drawer)
  await commitPendingChanges(page)
  await page.goto('/vpn/dmvpn')
  await expect(tableRow(tunnels, HUB)).toContainText('e2e-dmvpn')
  await expect(tableRow(tunnels, SPOKE)).toContainText('e2e-dmvpn')
  expect(await configValue('protocols', 'nhrp', 'tunnel', HUB, 'authentication')).toBeUndefined()
  expect(await configValue(...IPSEC, 'profile', 'e2e-dmvpn', 'authentication', 'mode')).toBe('pre-shared-secret')

  await page.getByRole('button', { name: 'Delete DMVPN IPsec profile e2e-dmvpn' }).click()
  await expect(page.getByRole('dialog')).toContainText('without encryption')
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  for (const name of [HUB, SPOKE]) {
    await page.getByRole('button', { name: `Delete DMVPN tunnel ${name}` }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  }
  await commitPendingChanges(page)
  await page.goto('/vpn/dmvpn')
  await expect(page.getByText('No tunnels yet.')).toBeVisible()
  await expect(page.getByText('No IPsec profiles yet.')).toBeVisible()
})

/**
 * Sets the rare options of all VPN servers in one commit, and clears them again.
 *
 * Safety: no server uses the port of the API, IPsec keeps listening on eth0, and
 * nothing changes the addresses of the VM.
 */
test('sets and clears the rare options of the VPN servers', async ({ page }) => {
  test.setTimeout(180_000)
  const pem = createVpnKeys()
  await setConfig([
    ['pki', 'ca', CA, 'certificate', pemBody(pem.ca)],
    ['pki', 'certificate', CERTIFICATE, 'certificate', pemBody(pem.certificate)],
    ['pki', 'certificate', CERTIFICATE, 'private', 'key', pemBody(pem.key)],
    ['interfaces', 'vti', 'vti97'],
    [...IPSEC, 'ike-group', 'E2E-IKE', 'key-exchange', 'ikev2'],
    ...['encryption', 'hash'].flatMap((option, i) => [
      [...IPSEC, 'ike-group', 'E2E-IKE', 'proposal', '10', option, ['aes256', 'sha256'][i]],
      [...IPSEC, 'esp-group', 'E2E-ESP', 'proposal', '10', option, ['aes256', 'sha256'][i]],
    ]),
    [...IPSEC, 'ike-group', 'E2E-IKE', 'proposal', '10', 'dh-group', '14'],
  ])
  // Older versions don't have these.
  const hasFloodOptions = await vyosHas(...IPSEC, 'options', 'threads')
  const hasPpk = await vyosHas(...IPSEC, 'authentication', 'ppk', 'e2e')
  const hasAlwaysSend = await vyosHas(...IPSEC, 'remote-access', 'connection', 'e2e-staff', 'authentication', 'always-send-cert')
  const hasUnique = await vyosHas(...IPSEC, 'site-to-site', 'peer', 'e2e-dhcp', 'unique')
  const hasSignatures = await vyosHas(...L2TP, 'authentication', 'radius', 'message-authenticator', 'include-access-request')
  const tab = (name: string) =>
    page.getByRole('navigation', { name: 'VPN', exact: true }).getByRole('link', { name, exact: true }).click()
  const open = (group: string, scope = page.locator('main')) =>
    scope.getByRole('button', { name: group, exact: true }).click()

  await login(page)
  await page.goto('/vpn/l2tp')
  await page.getByRole('button', { name: 'Switch on L2TP' }).click()
  let drawer = page.getByRole('dialog')
  await textField(drawer, 'First user').fill('alice')
  await drawer.getByLabel(/^Password/).fill(SECRET)
  await choiceField(drawer, 'Protect with').selectOption('x509')
  await choiceField(drawer, 'Certificate').selectOption(CERTIFICATE)
  await addToList(drawer, 'CA certificates', CA)
  await choiceField(drawer, 'IKE group').selectOption('E2E-IKE')
  await choiceField(drawer, 'ESP group').selectOption('E2E-ESP')
  await textField(drawer, 'Outside address').fill('192.0.2.1')
  await textField(drawer, 'Gateway address').fill('198.51.100.65')
  await addToList(drawer, 'Addresses for clients', '198.51.100.70-198.51.100.79')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add IPv6 pool')
  await textField(drawer, 'Name').fill('six')
  await textField(await addEntry(drawer, 'prefix'), 'Prefix').fill('2001:db8:1::/48')
  const network = await addEntry(drawer, 'network')
  await textField(network, 'Hand out from').fill('2001:db8:100::/40')
  await textField(network, 'Length for each client').fill('56')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add RADIUS server')
  await textField(drawer, 'Address').fill('192.0.2.9')
  await drawer.locator('input[type=password]').fill(SECRET)
  await open('Several servers and accounting', drawer)
  await textField(drawer, 'Priority').fill('10')
  await textField(drawer, 'Pause after a failure (seconds)').fill('30')
  await textField(drawer, 'Accounting port').fill('1646')
  await drawer.getByRole('checkbox', { name: 'Only if no other server answers' }).check()
  await queueDrawer(drawer)

  const l2tp = settingsForm(page, 'L2TP')
  await open('RADIUS: other options', l2tp)
  await textField(l2tp, 'Tries').fill('5')
  await textField(l2tp, 'End without reports (seconds)').fill('10')
  await textField(l2tp, 'Spread reports (seconds)').fill('5')
  await textField(l2tp, 'NAS address').fill('192.0.2.1')
  await textField(l2tp, 'Send from address').fill('192.0.2.1')
  await l2tp.getByRole('checkbox', { name: 'Tell the server the interface of a client' }).check()
  if (hasSignatures) {
    await l2tp.getByRole('checkbox', { name: 'Sign the requests' }).check()
    await l2tp.getByRole('checkbox', { name: 'Only accept signed answers' }).check()
  } else await expect(l2tp.getByRole('checkbox', { name: 'Sign the requests' })).toHaveCount(0)
  await open('RADIUS: speed limits', l2tp)
  await l2tp.getByRole('checkbox', { name: 'Take the speed limit of each user from RADIUS' }).check()
  await textField(l2tp, 'Attribute').fill('Filter-Id')
  await textField(l2tp, 'Vendor').fill('Cisco')
  await textField(l2tp, 'Factor').fill('0.5')
  await open('RADIUS: changes during a session', l2tp)
  await textField(l2tp, 'Listen on address').fill('192.0.2.1')
  await textField(l2tp, 'Port').fill('3799')
  await l2tp.getByLabel('Key for changes', { exact: true }).fill(SECRET)
  await open('PPP and other options', l2tp)
  await choiceField(l2tp, 'IPv6').selectOption('allow')
  await textField(l2tp, 'Interfaces kept ready').fill('100')
  await open('IPv6 interface IDs', l2tp)
  await choiceField(l2tp, 'Of this router').fill('0:0:0:1')
  await choiceField(l2tp, 'Of a client').fill('calling-sid')
  if (hasSignatures) await l2tp.getByLabel('Secret for calling-sid', { exact: true }).fill(`${SECRET}-long`)
  await l2tp.getByRole('checkbox', { name: 'Let clients choose their own' }).check()
  await queueSettings(l2tp)

  await tab('IPsec Settings')
  const ipsec = settingsForm(page, 'IPsec')
  await addToList(ipsec, 'Only on interfaces', 'eth0')
  await open('Log', ipsec)
  await choiceField(ipsec, 'Level').selectOption('2')
  await addToList(ipsec, 'Parts', 'ike')
  if (hasFloodOptions) {
    await open('Protection against floods', ipsec)
    await textField(ipsec, 'Threads').fill('20')
    await textField(ipsec, 'Check senders from (unfinished attempts)').fill('20')
    await textField(ipsec, 'Check one address from').fill('8')
    await textField(ipsec, 'Block one address from').fill('10')
    await textField(ipsec, 'Give up an attempt after (seconds)').fill('20')
    await textField(ipsec, 'Ignore new attempts from').fill('200')
    await textField(ipsec, 'Ignore new attempts from (waiting tasks)').fill('300')
    await expect(ipsec.getByText(/VyOS restarts IPsec/)).toBeVisible()
  } else await expect(ipsec.getByRole('button', { name: 'Protection against floods' })).toHaveCount(0)
  await queueSettings(ipsec)

  await tab('IPsec Crypto Groups')
  drawer = await openDrawer(page, 'Add pre-shared key')
  await textField(drawer, 'Name').fill('e2e')
  await addToList(drawer, 'IDs', '203.0.113.1')
  await addToList(drawer, 'Addresses from DHCP on', 'eth0')
  await drawer.locator('input[type=password]').fill(SECRET)
  await queueDrawer(drawer)
  if (hasPpk) {
    drawer = await openDrawer(page, 'Add post-quantum key')
    await textField(drawer, 'Name').fill('e2e-ppk')
    await addToList(drawer, 'IDs', 'e2e-id')
    await drawer.locator('input[type=password]').fill(SECRET)
    await queueDrawer(drawer)
  }
  await tab('IPsec Site-to-Site')
  drawer = await openDrawer(page, 'Add peer')
  await textField(drawer, 'Name').fill('e2e-dhcp')
  await addToList(drawer, 'Remote addresses', '203.0.113.1')
  await choiceField(drawer, 'Or the address from DHCP on').fill('eth0')
  await choiceField(drawer, 'IKE group').selectOption('E2E-IKE')
  await choiceField(drawer, 'ESP group').selectOption('E2E-ESP')
  await choiceField(drawer, 'Method').selectOption('pre-shared-secret')
  await addToList(await addEntry(drawer, 'tunnel'), 'Remote networks', '203.0.113.128/25')
  await queueDrawer(drawer)

  await tab('IPsec Remote Access')
  const dhcp = settingsForm(page, 'IPsec DHCP')
  await textField(dhcp, 'DHCP server').fill('192.0.2.67')
  await choiceField(dhcp, 'Interface to it').fill('eth1')
  await queueSettings(dhcp)
  drawer = await openDrawer(page, 'Add address pool')
  await textField(drawer, 'Name').fill('e2e-pool')
  await textField(drawer, 'Network').fill('198.51.100.0/26')
  await open('Other options', drawer)
  await addToList(drawer, 'Not through the VPN', '192.0.2.0/24')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add connection')
  await textField(drawer, 'Name').fill('e2e-staff')
  await choiceField(drawer, 'Or the address from DHCP on').fill('eth0')
  await choiceField(drawer, 'IKE group').selectOption('E2E-IKE')
  await choiceField(drawer, 'ESP group').selectOption('E2E-ESP')
  await textField(drawer, 'Name of this router').fill('vpn.example.com')
  await choiceField(drawer, 'Certificate').selectOption(CERTIFICATE)
  await addToList(drawer, 'CA certificates', CA)
  await addToList(drawer, 'Address pools', 'dhcp')
  await addToList(drawer, 'Networks for the clients', '192.0.2.0/24')
  await open('Other options', drawer)
  await choiceField(drawer, 'VTI interface').fill('vti97')
  // 2025.11 and 2026.02 crash with it.
  if (hasPpk) await textField(drawer, 'Only to port').fill('443')
  await textField(drawer, 'Replay window (packets)').fill('64')
  const alwaysSend = drawer.getByRole('checkbox', { name: 'Always send the certificate' })
  if (hasAlwaysSend) await alwaysSend.check()
  else await expect(alwaysSend).toHaveCount(0)
  if (hasPpk) {
    await choiceField(drawer, 'Childless IKE').selectOption('allow')
    await open('Post-quantum key', drawer)
    await choiceField(drawer, 'Key ID').fill('e2e-id')
  }
  await queueDrawer(drawer)

  await tab('OpenConnect')
  await page.getByRole('button', { name: 'Switch on OpenConnect' }).click()
  drawer = page.getByRole('dialog')
  await choiceField(drawer, 'Clients sign in with').selectOption('radius')
  await textField(drawer, 'RADIUS server').fill('192.0.2.9')
  await drawer.getByLabel(/^Key/).fill(SECRET)
  await choiceField(drawer, 'Certificate').selectOption(CERTIFICATE)
  await textField(drawer, 'IPv4 network for clients').fill('198.51.100.128/26')
  await queueDrawer(drawer)
  const openconnect = settingsForm(page, 'OpenConnect')
  await textField(openconnect, 'TCP port').fill('4443')
  await textField(openconnect, 'UDP port').fill('4443')
  await textField(openconnect, 'Send to RADIUS from address').fill('192.0.2.1')
  await queueSettings(openconnect)
  await commitPendingChanges(page)

  await page.goto('/config-tree/set-commands')
  for (const secret of [/dynamic-author key/, ...(hasSignatures ? [/ipv6-peer-interface-id-secret/] : [])]) {
    await expect(page.getByText(secret)).toBeVisible()
  }
  await expect(page.getByText(new RegExp(SECRET))).toHaveCount(0)

  // Everything is still in its group, and goes away again.
  await page.goto('/vpn/l2tp')
  await expect(choiceField(l2tp, 'IKE group')).toHaveValue('E2E-IKE')
  await expect(page.getByText('2001:db8:100::/40 (/56 each)')).toBeVisible()
  for (const label of ['Tries', 'NAS address', 'Send from address', 'Factor', 'Vendor', 'Attribute', 'Listen on address', 'Port']) {
    await textField(l2tp, label).fill('')
  }
  await l2tp.getByRole('checkbox', { name: 'Take the speed limit of each user from RADIUS' }).uncheck()
  await l2tp.getByRole('button', { name: 'Remove Key for changes' }).click()
  await choiceField(l2tp, 'Of a client').fill('')
  await choiceField(l2tp, 'Protect with').selectOption('pre-shared-secret')
  await l2tp.getByLabel(/^Pre-shared secret/).fill(SECRET)
  await queueSettings(l2tp)
  await tab('IPsec Settings')
  for (const label of hasFloodOptions ? ['Threads', 'Block one address from', 'Check one address from'] : []) {
    await textField(ipsec, label).fill('')
  }
  await ipsec.getByRole('button', { name: 'Remove eth0' }).click()
  await choiceField(ipsec, 'Level').selectOption('')
  await ipsec.getByRole('button', { name: 'Remove ike' }).click()
  await queueSettings(ipsec)
  await tab('IPsec Site-to-Site')
  await page.getByRole('link', { name: 'e2e-dhcp', exact: true }).click()
  const peer = settingsForm(page, 'IPsec peer e2e-dhcp')
  await choiceField(peer, 'Local address').fill('192.0.2.1')
  await choiceField(peer, 'Or the address from DHCP on').fill('')
  if (hasUnique) await choiceField(peer, 'Second session').selectOption('replace')
  else await expect(choiceField(peer, 'Second session')).toHaveCount(0)
  await queueSettings(peer)
  await tab('IPsec Remote Access')
  drawer = await openDrawer(page, 'Edit IPsec connection e2e-staff')
  await expect(textField(drawer, 'Replay window (packets)')).toHaveValue('64')
  await drawer.getByRole('button', { name: 'Remove dhcp' }).click()
  await addToList(drawer, 'Address pools', 'e2e-pool')
  await choiceField(drawer, 'VTI interface').fill('')
  if (hasPpk) await choiceField(drawer, 'Key ID').fill('')
  await queueDrawer(drawer)
  await textField(dhcp, 'DHCP server').fill('')
  await queueSettings(dhcp)
  await commitPendingChanges(page)

  expect(await configValue(...IPSEC, 'interface')).toBeUndefined()
  expect(await configValue(...IPSEC, 'site-to-site', 'peer', 'e2e-dhcp', 'local-address')).toBe('192.0.2.1')
  expect(await configValue(...L2TP, 'authentication', 'radius', 'dynamic-author', 'key')).toBeUndefined()
  await page.goto('/vpn/ipsec-remote-access')
  await expect(tableRow(page, 'e2e-staff')).toContainText('from DHCP on eth0')

  for (const [name, title] of [['L2TP', 'L2TP'], ['OpenConnect', 'OpenConnect'], ['IPsec Settings', 'IPsec']]) {
    await tab(name)
    await removeService(page, title)
  }
  await commitPendingChanges(page)
  await page.goto('/vpn/ipsec-settings')
  await expect(page.getByRole('button', { name: 'Switch on IPsec' })).toBeVisible()
})
