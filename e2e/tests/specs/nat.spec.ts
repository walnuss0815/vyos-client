import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  choiceField as choice,
  commitPendingChanges,
  login,
  openDrawer,
  queueDrawer as queue,
  resetConfig,
  tableRow,
  textField as text,
} from './helpers'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() => resetConfig([['nat']]))

/**
 * Creates, changes and deletes a source, a destination and a static rule,
 * with one commit for each step, and reads the lists back from the VM.
 *
 * Safety: the rules only match documentation addresses (RFC 5737), so the
 * REST API stays reachable over eth0.
 */
test('creates, changes and deletes NAT rules through real VyOS commits', async ({ page }) => {
  await login(page)

  let form = await openForm(page, 'source', 'Add rule')
  await text(form, 'Description').fill('E2E source')
  await choice(form, 'Outbound interface').click()
  await page.getByRole('option', { name: 'eth0', exact: true }).click()
  await form.getByRole('button', { name: 'Source' }).click()
  await text(form.getByRole('group', { name: 'Source' }), 'Address').fill('!198.51.100.0/24')
  await form.getByRole('button', { name: 'Destination' }).click()
  await text(form.getByRole('group', { name: 'Destination' }), 'Address').fill('203.0.113.1-203.0.113.9')
  await choice(form, 'Translation address').fill('masquerade')
  await queue(form)

  // Edited before the commit: takes back some of what is already queued.
  form = await openForm(page, 'source', 'Add rule')
  await text(form, 'Description').fill('E2E queued')
  await choice(form, 'Outbound interface').fill('eth0')
  await choice(form, 'Translation address').fill('masquerade')
  await form.getByRole('checkbox', { name: 'Disable this rule' }).check()
  await queue(form)
  form = await openForm(page, 'source', 'Edit source NAT rule 20')
  await choice(form, 'Outbound interface').fill('')
  await form.getByRole('button', { name: 'Source' }).click()
  await text(form.getByRole('group', { name: 'Source' }), 'Address').fill('198.51.100.20')
  await choice(form, 'Translation address').fill('203.0.113.20')
  await form.getByRole('checkbox', { name: 'Disable this rule' }).uncheck()
  await queue(form)

  form = await openForm(page, 'destination', 'Add rule')
  await text(form, 'Description').fill('E2E destination')
  await choice(form, 'Inbound interface').fill('eth*')
  await choice(form, 'Protocol').fill('tcp_udp')
  await form.getByRole('button', { name: 'Destination' }).click()
  await text(form, 'Address').fill('198.51.100.10')
  await text(form, 'Port').fill('80,8000-8010')
  await text(form, 'Redirect to router port').fill('8080')
  await queue(form)

  form = await openForm(page, 'static', 'Add rule')
  await text(form, 'Description').fill('E2E static')
  await choice(form, 'Inbound interface').fill('eth0')
  await text(form, 'Destination address').fill('198.51.100.30')
  await text(form, 'Translation address').fill('203.0.113.30')
  await queue(form)
  await commitPendingChanges(page)

  await expect(await row(page, 'source')).toHaveText(
    /E2E source\s*eth0\s*all\s*!198\.51\.100\.0\/24\s*203\.0\.113\.1-203\.0\.113\.9\s*masquerade/,
  )
  await expect(tableRow(page, 'E2E queued')).toHaveText(
    /E2E queued\s*any\s*all\s*198\.51\.100\.20\s*any\s*203\.0\.113\.20/,
  )
  await expect(await row(page, 'destination')).toHaveText(
    /E2E destination\s*eth\*\s*tcp_udp\s*any\s*198\.51\.100\.10 :80,8000-8010\s*redirect :8080/,
  )
  await expect(await row(page, 'static')).toHaveText(/E2E static\s*eth0\s*198\.51\.100\.30\s*203\.0\.113\.30/)

  // Clears the interface, and an address replaces the redirect: both leave
  // an empty node behind if only the field itself is deleted.
  form = await openForm(page, 'source', 'Edit source NAT rule 10')
  await choice(form, 'Outbound interface').fill('')
  await form.getByRole('checkbox', { name: 'Disable this rule' }).check()
  await queue(form)
  form = await openForm(page, 'destination', 'Edit destination NAT rule 10')
  await text(form, 'Redirect to router port').fill('')
  await choice(form, 'Translation address').fill('203.0.113.10')
  await queue(form)
  form = await openForm(page, 'static', 'Edit static NAT rule 10')
  await text(form, 'Translation address').fill('203.0.113.31')
  await queue(form)
  await commitPendingChanges(page)

  await expect(await row(page, 'source')).toHaveText(/E2E source\s*Disabled\s*any/)
  await expect(await row(page, 'destination')).toHaveText(/:80,8000-8010\s*203\.0\.113\.10/)
  await expect(await row(page, 'static')).toContainText('203.0.113.31')

  for (const kind of ['source', 'destination', 'static']) {
    await (await row(page, kind)).getByRole('button', { name: `Delete ${kind} NAT rule 10` }).click()
  }
  await page.goto('/nat/source')
  await page.getByRole('button', { name: 'Delete source NAT rule 20' }).click()
  await commitPendingChanges(page)

  for (const kind of ['source', 'destination', 'static']) {
    await page.goto(`/nat/${kind}`)
    await expect(page.getByText(`No ${kind} NAT rules yet.`)).toBeVisible()
  }
})

async function openForm(page: Page, kind: string, button: string): Promise<Locator> {
  await page.goto(`/nat/${kind}`)
  return openDrawer(page, button)
}

async function row(page: Page, kind: string): Promise<Locator> {
  await page.goto(`/nat/${kind}`)
  return tableRow(page, `E2E ${kind}`)
}

/** Safety: the rule for the REST API excludes it from NAT, the other one only
 * matches a documentation address. */
test('shows how often a destination rule was hit', async ({ page }) => {
  await login(page)
  let form = await openForm(page, 'destination', 'Add rule')
  await text(form, 'Description').fill('E2E destination')
  await choice(form, 'Protocol').fill('tcp')
  await form.getByRole('button', { name: 'Destination' }).click()
  await text(form, 'Port').fill('443')
  await form.getByRole('checkbox', { name: 'Exclude from NAT' }).check()
  await queue(form)
  // Without a rule that translates, VyOS counts nothing for an excluded one.
  form = await openDrawer(page, 'Add rule')
  await text(form, 'Description').fill('E2E other')
  await form.getByRole('button', { name: 'Destination' }).click()
  await text(form.getByRole('group', { name: 'Destination' }), 'Address').fill('198.51.100.10')
  await choice(form, 'Translation address').fill('203.0.113.10')
  await queue(form)
  await commitPendingChanges(page)

  // Only new connections count, so make one: this looks for the rule.
  await resetConfig([['nat', 'destination', 'rule', '999']])
  await page.getByRole('button', { name: 'Show hits' }).click()
  await expect(page.getByText(/^Counted since the last firewall or NAT change/)).toBeVisible()
  await expect(tableRow(page, 'E2E destination').getByRole('cell').nth(7)).toHaveText(/^[1-9]\d* \([\d.]+\sK?B\)$/)
  await expect(tableRow(page, 'E2E other').getByRole('cell').nth(7)).toHaveText(/^0 \(0\sB\)$/)
})
