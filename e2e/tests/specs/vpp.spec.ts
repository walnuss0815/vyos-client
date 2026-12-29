import type { Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  addEntry,
  addToList,
  choiceField,
  login,
  openDrawer,
  queueDrawer,
  queueSettings,
  removeService,
  resetConfig,
  serviceSwitch,
  setConfig,
  settingsForm,
  tableRow,
  textField,
} from './helpers'

const VPP = 'VPP dataplane'
const canRunVpp = !!process.env.E2E_VPP

const openTab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: VPP }).getByRole('link', { name, exact: true }).click()

/** Fills in a field with suggestions, and closes them: they can cover the next
 * button. */
async function choose(scope: Page | Locator, label: string, value: string) {
  await choiceField(scope, label).fill(value)
  await choiceField(scope, label).blur()
}

/** The usual VM is too small for VPP, so this changes nothing on it: VyOS
 * rejects the commit before it touches the network card. */
test('says why the router has no VPP', async ({ page }) => {
  test.skip(canRunVpp, 'This VM can run VPP.')
  await login(page)
  await page.goto('/system/more')
  await expect(tableRow(page, VPP)).toContainText('Not used')
  await page.getByRole('link', { name: VPP }).click()

  const { version } = await (await page.request.get('/api/system/info')).json()
  if (version < '2026.03') {
    await expect(page.getByText(`This router runs VyOS ${version}, which only has an early version of VPP`)).toBeVisible()
    await expect(page.getByRole('button', { name: `Switch on ${VPP}` })).toHaveCount(0)
    return
  }

  await expect(page.getByText('VPP is not set up on the router.')).toBeVisible()
  await page.getByRole('button', { name: `Switch on ${VPP}` }).click()
  const form = settingsForm(page, VPP)
  await expect(form.getByText('Reserved CPUs: at least 1, now 0.')).toBeVisible()
  const card = await addEntry(form, 'card')
  await choose(card, 'Card', 'eth1')
  await queueSettings(form)
  await page.getByRole('button', { name: 'Commit', exact: true }).click()
  await expect(page.getByText(/does not meet minimal requirements for VPP/)).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Discard all' }).click()
})

test.describe('with VPP', () => {
  test.use({ actionTimeout: 15_000 })
  test.skip(!canRunVpp, 'Needs a VM with reserved memory and processor cores, see the README.')

  test.afterEach(async () => {
    await resetConfig([
      ['interfaces', 'vpp'],
      ['vpp'],
      ['service', 'monitoring'],
      ['system', 'sflow'],
    ])
    await resetConfig([
      ['interfaces', 'ethernet', 'eth1', 'address'],
      ['interfaces', 'ethernet', 'eth1', 'vif'],
    ])
  })

  /** VPP restarts with a commit, which takes longer than others. */
  async function commit(page: Page) {
    await page.getByRole('button', { name: 'Commit', exact: true }).click()
    await expect(page.getByText(/changes? queued/)).toHaveCount(0, { timeout: 60_000 })
  }

  async function addInterface(page: Page, type: string, button: string, fill: (drawer: Locator) => Promise<void>) {
    await openTab(page, 'Interfaces')
    await page.getByRole('link', { name: type, exact: true }).click()
    const drawer = await openDrawer(page, button)
    await fill(drawer)
    await queueDrawer(drawer)
  }

  test('creates, changes and removes everything in VPP through real VyOS commits', async ({ page }) => {
    test.setTimeout(600_000)
    await setConfig([
      ['interfaces', 'ethernet', 'eth1', 'address', '192.0.2.1/24'],
      ['interfaces', 'ethernet', 'eth1', 'vif', '10', 'address', '192.0.3.1/24'],
      ['system', 'sflow', 'server', '192.0.2.9'],
      ['system', 'sflow', 'interface', 'eth0'],
    ])
    await login(page)

    await page.goto('/system/vpp/overview')
    await page.getByRole('button', { name: `Switch on ${VPP}` }).click()
    const settings = settingsForm(page, VPP)
    for (const name of ['eth1', 'eth2']) await choose(await addEntry(settings, 'card'), 'Card', name)
    await settings.getByRole('button', { name: 'Load and special functions' }).click()
    await textField(settings, 'Pause between rounds (µs)').fill('100')
    await queueSettings(settings)

    await addInterface(page, 'Bonding', 'Add bond', async (drawer) => {
      await addToList(drawer, 'Members', 'eth2')
      await choiceField(drawer, 'Mode').selectOption('active-backup')
      const vlan = await addEntry(drawer, 'VLAN')
      await textField(vlan, 'VLAN ID').fill('5')
      await addToList(vlan, 'Addresses', '192.0.5.1/24')
    })
    const tunnel = async (drawer: Locator, remote: string) => {
      await choose(drawer, 'Local address', '192.0.2.1')
      await textField(drawer, 'Remote address').fill(remote)
    }
    await addInterface(page, 'GRE', 'Add GRE tunnel', async (drawer) => {
      await tunnel(drawer, '192.0.2.2')
      await choiceField(drawer, 'What it carries').selectOption('teb')
      await textField(drawer, 'Key').fill('42')
    })
    await addInterface(page, 'IPIP', 'Add IPIP tunnel', (drawer) => tunnel(drawer, '192.0.2.3'))
    await addInterface(page, 'VXLAN', 'Add VXLAN interface', async (drawer) => {
      await tunnel(drawer, '192.0.2.4')
      await textField(drawer, 'Network number (VNI)').fill('100')
    })
    await addInterface(page, 'Loopback', 'Add loopback interface', (drawer) =>
      addToList(drawer, 'Addresses', '192.0.4.1/24'),
    )
    await addInterface(page, 'Bridge', 'Add bridge', async (drawer) => {
      await choose(await addEntry(drawer, 'member'), 'Interface', 'vppgre0')
      const router = await addEntry(drawer, 'member')
      await choose(router, 'Interface', 'vpplo0')
      await router.getByRole('checkbox', { name: /own interface in the bridge/ }).check()
    })
    await addInterface(page, 'Cross-connect', 'Add cross-connect', (drawer) =>
      addToList(drawer, 'The two interfaces', 'vppvxlan0', 'vppipip0'),
    )

    await openTab(page, 'NAT44')
    await page.getByRole('button', { name: 'Switch on NAT44' }).click()
    const nat44 = settingsForm(page, 'NAT44')
    await addToList(nat44, 'Inside interfaces', 'eth1.10')
    await addToList(nat44, 'Outside interfaces', 'eth1')
    await addToList(nat44, 'Translate to the address of', 'eth1')
    await queueSettings(nat44)
    let drawer = await openDrawer(page, 'Add static rule')
    await choiceField(drawer, 'Protocol').selectOption('tcp')
    await textField(drawer, 'Outside address').fill('192.0.2.7')
    await textField(drawer, 'Outside port').fill('443')
    await textField(drawer, 'Inside address').fill('192.0.3.7')
    await textField(drawer, 'Inside port').fill('8443')
    await queueDrawer(drawer)
    drawer = await openDrawer(page, 'Add exclusion')
    await choose(drawer, 'Or the address of interface', 'eth1')
    await choiceField(drawer, 'Protocol').selectOption('tcp')
    await textField(drawer, 'Port').fill('443')
    await queueDrawer(drawer)

    await openTab(page, 'ACLs')
    for (const type of ['IP', 'MAC']) {
      drawer = await openDrawer(page, `Add ${type} ACL`)
      await textField(drawer, 'Name').fill(`e2e-${type}`)
      await queueDrawer(drawer)
      drawer = await openDrawer(page, `Add rule to e2e-${type}`)
      await choiceField(drawer, 'Action').selectOption('permit')
      if (type === 'IP') {
        await choose(drawer, 'Protocol', 'tcp')
        await textField(drawer, 'Destination').fill('192.0.3.0/24')
        await textField(drawer, 'Destination port').fill('80-90')
        await drawer.getByRole('button', { name: 'TCP flags' }).click()
        await drawer.getByRole('checkbox', { name: 'syn' }).first().check()
      } else {
        await textField(drawer, 'Source MAC address').fill('52:54:00:00:00:01')
      }
      await queueDrawer(drawer)
      const section = page.getByRole('region', { name: type === 'IP' ? 'Interfaces with IP ACLs' : 'Interfaces with a MAC ACL' })
      await section.getByRole('button', { name: 'Add interface' }).click()
      drawer = page.getByRole('dialog')
      await choose(drawer, 'Interface', type === 'IP' ? 'eth1.10' : 'eth1')
      if (type === 'IP') await addToList(drawer, 'ACLs for incoming traffic', 'e2e-IP')
      else await choose(drawer, 'ACL for incoming traffic', 'e2e-MAC')
      await queueDrawer(drawer)
    }

    await openTab(page, 'Traffic export')
    await page.getByRole('button', { name: 'Switch on IPFIX' }).click()
    const ipfix = settingsForm(page, 'IPFIX')
    await choose(await addEntry(ipfix, 'interface'), 'Interface', 'eth1')
    const collector = await addEntry(ipfix, 'IPFIX collector')
    await textField(collector, 'Address').fill('192.0.2.9')
    await textField(collector, 'Source address').fill('192.0.2.1')
    await queueSettings(ipfix)
    await page.getByRole('button', { name: 'Switch on sFlow of VPP' }).click()
    const sflow = settingsForm(page, 'sFlow of VPP')
    await addToList(sflow, 'Network cards', 'eth1')
    await queueSettings(sflow)

    await page.goto('/service/monitoring')
    await page.getByRole('button', { name: 'Switch on Prometheus VPP exporter' }).click()
    const exporter = settingsForm(page, 'Prometheus VPP exporter')
    await textField(exporter, 'Port').fill('9483')
    await exporter.getByRole('checkbox', { name: 'ACLs' }).check()
    await queueSettings(exporter)
    await commit(page)

    await page.goto('/system/vpp/overview')
    const live = page.getByRole('region', { name: 'Live status' })
    for (const name of ['eth1', 'eth2', 'vppbond0', 'vppbond0.5', 'vppgre0', 'vppipip0', 'vppvxlan0', 'vpplo0']) {
      await expect(live.getByRole('cell', { name, exact: true })).toBeVisible({ timeout: 20_000 })
    }
    await expect(tableRow(live, /^eth1Up/)).toBeVisible()
    await page.goto('/system/vpp/interfaces/gre')
    await expect(tableRow(page, 'vppgre0')).toContainText('192.0.2.1 → 192.0.2.2')

    // The interfaces of NAT44 are free for CGNAT once it is gone.
    await page.goto('/system/vpp/nat44')
    await expect(tableRow(page, '192.0.2.7:443')).toContainText('192.0.3.7:8443')
    await removeService(page, 'NAT44')
    await openTab(page, 'CGNAT')
    await page.getByRole('button', { name: 'Switch on CGNAT' }).click()
    const cgnat = settingsForm(page, 'CGNAT')
    await addToList(cgnat, 'Inside interfaces', 'eth1.10')
    await addToList(cgnat, 'Outside interfaces', 'eth1')
    await queueSettings(cgnat)
    drawer = await openDrawer(page, 'Add rule')
    await textField(drawer, 'Inside addresses').fill('192.0.3.0/24')
    await textField(drawer, 'Outside addresses').fill('192.0.2.128/30')
    await queueDrawer(drawer)

    await openTab(page, 'ACLs')
    await page.getByRole('button', { name: 'Delete MAC ACL e2e-MAC', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
    drawer = await openDrawer(page, 'Edit IP ACL e2e-IP rule 10')
    await choose(drawer, 'Protocol', '')
    await textField(drawer, 'Destination port').fill('')
    await drawer.getByRole('checkbox', { name: 'syn' }).first().uncheck()
    await queueDrawer(drawer)
    drawer = await openDrawer(page, 'Edit IP ACLs of interface eth1.10')
    await drawer.getByRole('button', { name: 'Remove e2e-IP' }).click()
    await addToList(drawer, 'ACLs for outgoing traffic', 'e2e-IP')
    await queueDrawer(drawer)
    await openTab(page, 'Overview')
    await textField(settings, 'Processor cores').fill('2')
    await textField(settings, 'Pause between rounds (µs)').fill('')
    await queueSettings(settings)
    await commit(page)

    await page.goto('/system/vpp/acls')
    await expect(page.getByText('No MAC ACLs yet.')).toBeVisible()
    await expect(tableRow(page, 'eth1.10')).toHaveText(/everythinge2e-IP/)
    await openTab(page, 'CGNAT')
    await expect(tableRow(page, '192.0.2.128/30')).toBeVisible()
    await openTab(page, 'Overview')
    await expect(textField(settings, 'Processor cores')).toHaveValue('2')

    await removeService(page, VPP)
    await page.getByRole('button', { name: 'Remove what belongs to VPP too' }).click()
    await commit(page)
    await page.goto('/system/vpp/overview')
    await expect(serviceSwitch(page, VPP)).toContainText('Off')
    await expect(page.getByText('VPP is not set up on the router.')).toBeVisible()
  })
})
