import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  addToList,
  choiceField,
  commitPendingChanges,
  configValue,
  login,
  openDrawer,
  queueDrawer,
  resetConfig,
  setConfig,
  tableRow,
  textField,
} from './helpers'

const VETH = ['interfaces', 'virtual-ethernet']
const POLICY = ['qos', 'policy', 'cake', 'E2E-IN']

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  await resetConfig([
    ['qos', 'interface', 'ifb7'],
    POLICY,
    ['interfaces', 'ethernet', 'eth1', 'vif', '70'],
    ['interfaces', 'ethernet', 'eth1', 'vif-s'],
  ])
  await resetConfig([
    ['interfaces', 'input', 'ifb7'],
    ['interfaces', 'vxlan', 'vxlan7'],
    ['interfaces', 'geneve', 'gnv7'],
    ['interfaces', 'l2tpv3', 'l2tpeth7'],
    ['interfaces', 'macsec', 'macsec7'],
    ['interfaces', 'macsec', 'macsec8'],
    ['interfaces', 'pseudo-ethernet', 'peth7'],
  ])
  await resetConfig([
    [...VETH, 'veth70'],
    [...VETH, 'veth71'],
    ['netns', 'name', 'e2e-ns'],
  ])
  await resetConfig([['vrf', 'name', 'e2e-rare']])
})

/** Not with goto: queued keys don't survive when the page loads again. */
async function openType(page: Page, name: string) {
  await page.getByRole('navigation', { name: 'Interfaces' }).getByRole('link', { name: 'More' }).click()
  await page.getByRole('link', { name, exact: true }).click()
}

async function openInterfaces(page: Page) {
  await page.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name: 'Interfaces' }).click()
  await page.waitForURL('**/interfaces/live')
}

async function traceTo(page: Page, address: string) {
  await page.goto('/diagnostics/traceroute')
  await textField(page, 'Target').fill(address)
  await page.getByRole('button', { name: 'Trace route' }).click()
  await expect(tableRow(page, address)).toContainText(/^1.*[\d.]+ ms$/, { timeout: 40_000 })
}

/**
 * A virtual cable leads to a VRF, which is the other device for the VLANs and
 * MACsec. The tunnels have no other end, because VyOS can't have both on one
 * router.
 *
 * Safety: nothing of this is on eth0, which the REST API is reached through.
 */
test('creates, changes and deletes the rare types of interfaces, and VLANs in VLANs', async ({ page }) => {
  test.setTimeout(300_000)
  await setConfig([
    ['vrf', 'name', 'e2e-rare', 'table', '1811'],
    [...POLICY, 'bandwidth', '20mbit'],
  ])
  await login(page)

  await page.goto('/interfaces/more/virtual-ethernet')
  let drawer = await openDrawer(page, 'Add virtual Ethernet interface')
  await textField(drawer, 'Name').fill('veth70')
  await choiceField(drawer, 'Other end').fill('veth71')
  await addToList(drawer, 'Addresses', '198.18.7.1/30')
  await queueDrawer(drawer)
  for (const end of ['1', '2']) {
    drawer = await openDrawer(page, `Add VLAN to veth7${Number(end) - 1}`)
    await textField(drawer, 'VLAN ID').fill('200')
    await addToList(drawer, 'Addresses', `10.96.0.${end}/30`)
    if (end === '2') await choiceField(drawer, 'VRF').fill('e2e-rare')
    await drawer.getByRole('button', { name: 'VLAN in a VLAN (QinQ)' }).click()
    await choiceField(drawer, 'Kind').selectOption('Inner VLAN')
    await choiceField(drawer, 'Outer VLAN').fill('100')
    await queueDrawer(drawer)
  }
  await expect(tableRow(page, '100.200')).toHaveCount(2)
  drawer = await openDrawer(page, 'Add network namespace')
  await textField(drawer, 'Name').fill('e2e-ns')
  await queueDrawer(drawer)

  const generated = { name: '', key: '' }
  await openType(page, 'MACsec')
  for (const end of ['1', '2']) {
    drawer = await openDrawer(page, 'Add MACsec interface')
    await textField(drawer, 'Name').fill(`macsec${Number(end) + 6}`)
    await choiceField(drawer, 'Interface').fill(`veth7${Number(end) - 1}`)
    const [name, key] = [textField(drawer, 'Key name (CKN)'), drawer.getByLabel(/^Key \(CAK\)/)]
    if (end === '1') {
      await drawer.getByRole('button', { name: 'Generate Key name (CKN)' }).click()
      await drawer.getByRole('button', { name: 'Generate Key (CAK)' }).click()
      Object.assign(generated, { name: await name.inputValue(), key: await key.inputValue() })
      await expect(drawer.getByText(generated.key, { exact: true })).toBeVisible()
    } else {
      await name.fill(generated.name)
      await key.fill(generated.key)
    }
    await addToList(drawer, 'Addresses', `10.96.1.${end}/30`)
    if (end === '2') await choiceField(drawer, 'VRF').fill('e2e-rare')
    await queueDrawer(drawer)
  }

  await openType(page, 'VXLAN')
  drawer = await openDrawer(page, 'Add VXLAN interface')
  await textField(drawer, 'Name').fill('vxlan7')
  await textField(drawer, 'Network number (VNI)').fill('700')
  await addToList(drawer, 'Remote addresses', '198.18.7.2', '198.18.7.6')
  await choiceField(drawer, 'Local address').fill('198.18.7.1')
  await addToList(drawer, 'Addresses', '10.96.2.1/30')
  await queueDrawer(drawer)

  await openType(page, 'GENEVE')
  drawer = await openDrawer(page, 'Add GENEVE interface')
  await textField(drawer, 'Name').fill('gnv7')
  await textField(drawer, 'Network number (VNI)').fill('700')
  await textField(drawer, 'Remote address').fill('198.18.7.2')
  await queueDrawer(drawer)

  await openType(page, 'L2TPv3')
  drawer = await openDrawer(page, 'Add L2TPv3 interface')
  await textField(drawer, 'Name').fill('l2tpeth7')
  await choiceField(drawer, 'Local address').fill('198.18.7.1')
  await textField(drawer, 'Remote address').fill('198.18.7.2')
  await textField(drawer, 'Own tunnel ID').fill('7')
  await textField(drawer, 'Tunnel ID of the other side').fill('8')
  await textField(drawer, 'Own session ID').fill('70')
  await textField(drawer, 'Session ID of the other side').fill('80')
  await queueDrawer(drawer)

  await openType(page, 'Pseudo-Ethernet')
  drawer = await openDrawer(page, 'Add pseudo-Ethernet interface')
  await textField(drawer, 'Name').fill('peth7')
  await choiceField(drawer, 'Interface').fill('eth1')
  await addToList(drawer, 'Addresses', '10.96.3.1/24')
  await queueDrawer(drawer)

  await openType(page, 'Input')
  drawer = await openDrawer(page, 'Add input interface')
  await textField(drawer, 'Name').fill('ifb7')
  await queueDrawer(drawer)
  await page.getByRole('navigation', { name: 'Interfaces' }).getByRole('link', { name: 'Ethernet' }).click()
  drawer = await openDrawer(page, 'Add VLAN to eth1')
  await textField(drawer, 'VLAN ID').fill('70')
  await drawer.getByRole('button', { name: 'Copy or redirect traffic' }).click()
  await choiceField(drawer, 'Redirect incoming traffic to').fill('ifb7')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add VLAN to eth1')
  await textField(drawer, 'VLAN ID').fill('701')
  await drawer.getByRole('button', { name: 'VLAN in a VLAN (QinQ)' }).click()
  await choiceField(drawer, 'Kind').selectOption('Inner VLAN')
  await choiceField(drawer, 'Outer VLAN').fill('700')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await openType(page, 'Input')
  await expect(tableRow(page, 'ifb7')).toContainText('eth1.70')
  await page.getByRole('main').getByRole('link', { name: 'QoS' }).click()
  drawer = await openDrawer(page, 'Add QoS interface')
  await choiceField(drawer, 'Interface').fill('ifb7')
  await choiceField(drawer, 'Outgoing traffic').selectOption('E2E-IN')
  await queueDrawer(drawer)

  await openInterfaces(page)
  await openType(page, 'MACsec')
  await expect(tableRow(page, 'macsec7')).toContainText(/Up.*veth70.*Encrypted, MKA/, { timeout: 30_000 })
  await openType(page, 'VXLAN')
  await expect(tableRow(page, 'vxlan7')).toContainText(/Up\s*700.*198\.18\.7\.2, 198\.18\.7\.6/)
  drawer = await openDrawer(page, 'Edit VXLAN interface vxlan7')
  await textField(drawer, 'MTU').fill('1450')
  await drawer.getByRole('button', { name: 'Packets on the way' }).click()
  await textField(drawer, 'Time to live (TTL)').fill('32')
  await queueDrawer(drawer)
  await openType(page, 'GENEVE')
  drawer = await openDrawer(page, 'Edit GENEVE interface gnv7')
  await textField(drawer, 'Description').fill('e2e hypervisor')
  await queueDrawer(drawer)
  await openType(page, 'L2TPv3')
  drawer = await openDrawer(page, 'Edit L2TPv3 interface l2tpeth7')
  await textField(drawer, 'Own UDP port').fill('5007')
  await queueDrawer(drawer)
  await openType(page, 'Pseudo-Ethernet')
  drawer = await openDrawer(page, 'Edit pseudo-Ethernet interface peth7')
  await choiceField(drawer, 'Others on the same card').selectOption('bridge')
  await queueDrawer(drawer)
  await page.getByRole('navigation', { name: 'Interfaces' }).getByRole('link', { name: 'Ethernet' }).click()
  drawer = await openDrawer(page, 'Edit VLAN 700 of eth1')
  await choiceField(drawer, 'Tag of the outer VLAN').selectOption('802.1q')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  expect(await configValue('interfaces', 'vxlan', 'vxlan7', 'parameters', 'ip', 'ttl')).toBe('32')
  expect(await configValue('interfaces', 'pseudo-ethernet', 'peth7', 'mode')).toBe('bridge')
  expect(await configValue('interfaces', 'ethernet', 'eth1', 'vif-s', '700', 'protocol')).toBe('802.1q')
  await page.goto('/config-tree/set-commands')
  await expect(page.locator('pre')).toContainText(`macsec7 security mka ckn '${generated.name}'`)
  await expect(page.locator('pre')).not.toContainText(generated.key)
  await page.goto('/qos/policies')
  await expect(page.getByRole('region', { name: 'Live status' })).toContainText('ifb7')
  await traceTo(page, '10.96.0.2')
  await traceTo(page, '10.96.1.2')

  await page.goto('/qos/interfaces')
  await page.getByRole('button', { name: 'Delete QoS interface ifb7' }).click()
  await openInterfaces(page)
  await page.getByRole('navigation', { name: 'Interfaces' }).getByRole('link', { name: 'Ethernet' }).click()
  await page.getByRole('button', { name: 'Delete VLAN 70 of eth1' }).click()
  await page.getByRole('button', { name: 'Delete VLAN 700 of eth1' }).click()
  await expect(page.getByRole('dialog')).toContainText('Also deletes what is inside: VLAN 700.701.')
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  for (const [type, ...targets] of [
    ['Input', 'input interface ifb7'],
    ['VXLAN', 'VXLAN interface vxlan7'],
    ['GENEVE', 'GENEVE interface gnv7'],
    ['L2TPv3', 'L2TPv3 interface l2tpeth7'],
    ['MACsec', 'MACsec interface macsec7', 'MACsec interface macsec8'],
    ['Pseudo-Ethernet', 'pseudo-Ethernet interface peth7'],
  ]) {
    await openType(page, type)
    for (const target of targets) await page.getByRole('button', { name: `Delete ${target}` }).click()
  }
  await openType(page, 'Virtual Ethernet')
  await page.getByRole('button', { name: 'Delete network namespace e2e-ns' }).click()
  await page.getByRole('button', { name: 'Delete virtual Ethernet interface veth70' }).click()
  await expect(page.getByRole('dialog')).toContainText('Still used by Interfaces: Virtual Ethernet interface veth71.')
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText(/veth71 is still connected to veth70/)).toBeVisible()
  await page.getByRole('button', { name: 'Delete virtual Ethernet interface veth71' }).click()
  await commitPendingChanges(page)

  await expect(page.getByText('No virtual Ethernet interfaces yet.')).toBeVisible()
  await expect(page.getByText('No network namespaces yet.')).toBeVisible()
  await openType(page, 'MACsec')
  await expect(page.getByText('No MACsec interfaces yet.')).toBeVisible()
})
