import { expect, test } from './fixtures'
import {
  choiceField,
  commitPendingChanges,
  login,
  openDrawer,
  queueDrawer,
  resetConfig,
  tableRow,
  textField,
} from './helpers'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() => resetConfig([['service', 'console-server']]))

/**
 * Creates, changes and deletes console devices, with two commits, and reads
 * the list back from the VM.
 *
 * Safety: ttyS0 is the VM's own console, so only other ports are used.
 */
test('creates, changes and deletes console devices through real VyOS commits', async ({ page }) => {
  await login(page)
  await page.goto('/service/console-server')

  let drawer = await openDrawer(page, 'Add console device')
  await textField(drawer, 'Device').fill('ttyS1')
  await textField(drawer, 'Description').fill('E2E switch')
  await choiceField(drawer, 'Speed').selectOption('9600')
  await choiceField(drawer, 'Parity').selectOption('even')
  await choiceField(drawer, 'Data bits').selectOption('7')
  await textField(drawer, 'Alias').fill('e2e-switch')
  await textField(drawer, 'SSH port').fill('2201')
  await queueDrawer(drawer)

  drawer = await openDrawer(page, 'Add console device')
  await textField(drawer, 'Device').fill('usb0b1.2p1.0')
  await choiceField(drawer, 'Speed').selectOption('115200')
  await queueDrawer(drawer)
  await commitPendingChanges(page)

  await page.goto('/service/console-server')
  await expect(tableRow(page, 'ttyS1')).toHaveText(/ttyS1\s*E2E switch\s*e2e-switch\s*9600 7E1\s*2201/)
  await expect(tableRow(page, 'usb0b1.2p1.0')).toHaveText(/115200 8N1/)

  // VyOS rejects an `ssh` node without a port.
  drawer = await openDrawer(page, 'Edit console device ttyS1')
  await textField(drawer, 'SSH port').fill('')
  await choiceField(drawer, 'Parity').selectOption('')
  await queueDrawer(drawer)
  await page.getByRole('button', { name: 'Delete console device usb0b1.2p1.0' }).click()
  await commitPendingChanges(page)

  await page.goto('/service/console-server')
  await expect(tableRow(page, 'ttyS1')).toHaveText(/ttyS1\s*E2E switch\s*e2e-switch\s*9600 7N1\s*$/)
  await expect(tableRow(page, 'usb0b1.2p1.0')).toHaveCount(0)
})
