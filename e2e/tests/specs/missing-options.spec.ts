import { expect, test } from './fixtures'
import { login, openDrawer, textField, vyosHas } from './helpers'

/** Pages for options that not every version of VyOS has, with the list or the tab
 * that leads to them. */
const PAGES = [
  { address: '/service/stunnel', title: 'Stunnel', list: '/service', link: 'Stunnel', other: 'SSH', option: ['service', 'stunnel'] },
  { address: '/service/suricata', title: 'Suricata', list: '/service', link: 'Suricata', other: 'SSH', option: ['service', 'suricata'] },
  {
    address: '/service/dhcp-server/classes',
    title: 'DHCP server',
    list: '/service/dhcp-server/networks',
    link: 'Client classes',
    other: 'Leases',
    option: ['service', 'dhcp-server', 'client-class', 'E2E', 'relay-agent-information'],
  },
  {
    address: '/protocols/more/traffic-engineering',
    title: 'Protocols',
    list: '/protocols/more',
    link: 'Traffic engineering',
    other: 'RIP',
    option: ['protocols', 'traffic-engineering', 'interface'],
  },
  {
    address: '/system/vpp/overview',
    title: 'VPP dataplane',
    list: '/system/more',
    link: 'VPP dataplane',
    other: 'Scheduled tasks',
    option: ['interfaces', 'vpp', 'loopback'],
  },
]

/** Changes nothing on the router. */
test('only has pages and fields for options of this version', async ({ page }) => {
  await login(page)
  for (const { address, title, list, link, other, option } of PAGES) {
    await test.step(address, async () => {
      const count = (await vyosHas(...option)) ? 1 : 0
      await page.goto(list)
      await expect(page.getByRole('main').getByRole('link', { name: other, exact: true })).toBeVisible()
      await expect(page.getByRole('main').getByRole('link', { name: link, exact: true })).toHaveCount(count)
      await page.goto(address)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(count ? title : 'Page not found')

      await page.keyboard.press('Control+k')
      const field = page.getByRole('combobox', { name: 'Search', exact: true })
      await field.fill(address.split('/').at(-1) === 'classes' ? 'client classes' : link)
      // Until the configuration is there, the search isn't over.
      await expect(page.getByRole('dialog').getByText('Loading the configuration…')).toHaveCount(0)
      const results = page.getByRole('dialog').getByRole('option')
      if (count) await expect(results.first()).toBeVisible()
      else await expect(results).toHaveCount(0)
      await page.keyboard.press('Escape')
    })
  }

  const hasInterrupts = await vyosHas('interfaces', 'ethernet', 'eth1', 'interrupt-coalescing')
  await page.goto('/interfaces/ethernet')
  const drawer = await openDrawer(page, 'Edit Ethernet port eth1')
  await expect(drawer.getByRole('button', { name: 'Ring buffers' })).toBeVisible()
  await expect(drawer.getByRole('button', { name: 'Interrupts (coalescing)' })).toHaveCount(hasInterrupts ? 1 : 0)
})

test('names a queued change that the router has no option for, and discards it', async ({ page }) => {
  await login(page)
  // As if it had been queued before VyOS was replaced by another version.
  await page.evaluate(() => {
    const op = { op: 'set', path: ['service', 'ssh', 'e2e-unknown'], value: 'x' }
    const change = { id: '1', group: '1', op, label: 'x', summary: { kind: 'changed', text: 'SSH' } }
    const state = { changes: [change], droppedSecretPaths: [] }
    sessionStorage.setItem('vyos-client-pending-changes', JSON.stringify({ state, version: 0 }))
  })
  await page.goto('/system/general')
  const alert = page.getByRole('alert').filter({ hasText: 'VyOS will reject the next commit' })
  await expect(alert).toContainText('SSH: this router has no “service ssh e2e-unknown”.')

  await textField(page, 'Domain name').fill('e2e-options.example')
  await page.getByRole('button', { name: 'Queue changes' }).first().click()
  await expect(page.getByText('2 changes queued')).toBeVisible()
  await alert.getByRole('button', { name: 'Discard this change' }).click()
  await expect(alert).toHaveCount(0)
  await expect(page.getByText('1 change queued')).toBeVisible()
  await page.getByRole('button', { name: 'Discard all' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Discard all' }).click()
  await expect(page.getByText(/changes? queued/)).toHaveCount(0)
})
