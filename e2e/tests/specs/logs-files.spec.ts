import { expect, test } from '@playwright/test'
import { choiceField, login, tableRow, textField } from './helpers'

test('shows, searches and switches the logs of the router', async ({ page }) => {
  await login(page)
  await page.goto('/logs')
  const log = page.getByRole('region', { name: 'Log' })
  await expect(log).toContainText('systemd', { timeout: 60_000 })
  // It starts at the end.
  await expect.poll(() => log.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThan(5)

  await textField(page, 'Search').fill('no log has this text')
  await expect(log).toHaveText('No line contains this text.')
  await textField(page, 'Search').fill('')

  await choiceField(page, 'Source').selectOption('facility')
  await choiceField(page, 'Facility').selectOption('daemon')
  // Only newer versions can filter by facility.
  await expect(log.filter({ hasText: 'systemd' }).or(page.getByText("This version of VyOS doesn't have this log."))).toBeVisible({
    timeout: 60_000,
  })
  await choiceField(page, 'Source').selectOption('container')
  await expect(page.getByText('No containers yet.')).toBeVisible()
})

test('browses the files of the router, with an address for each of them', async ({ page }) => {
  await login(page)
  await page.goto('/files')
  await expect(page).toHaveURL(/\/files\/config$/)
  await page.getByRole('link', { name: 'scripts/' }).click()
  await expect(page).toHaveURL(/\/files\/config\/scripts$/)
  await page.getByRole('link', { name: 'vyos-postconfig-bootup.script' }).click()
  await expect(page.getByRole('region', { name: /^Content of/ })).toContainText('#!/bin/sh')

  await page.goBack()
  await expect(tableRow(page, 'vyos-postconfig-bootup.script')).toBeVisible()
  await page.goto('/files/config/config.boot')
  await expect(page.getByText("This app doesn't show /config/config.boot, because it contains passwords")).toBeVisible()
  await page.goto('/files/etc/shadow')
  await expect(page.getByText("This app doesn't show /etc/shadow.")).toBeVisible()
  await page.getByRole('link', { name: '/var/log' }).click()
  await expect(page.getByRole('table')).toBeVisible()
})
