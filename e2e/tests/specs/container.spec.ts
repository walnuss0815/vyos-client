import { expect, test } from './fixtures'
import {
  addEntry,
  addToList,
  choiceField,
  commitPendingChanges,
  enterPassword,
  login,
  openDrawer,
  queueDrawer,
  queueSettings,
  resetConfig,
  setConfig,
  settingsForm,
  tableRow,
  textField,
  vyosHas,
} from './helpers'

// VyOS allows 11 characters for a network.
const NETWORK = 'E2ENET'
const CONTAINER = 'e2e-web'
const LOG_CONTAINER = 'e2e-log'
// Nothing can have pulled this, so VyOS warns and doesn't start the container.
const IMAGE = 'localhost/e2e/none:1.0'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(() =>
  resetConfig([
    ['container', 'name', CONTAINER],
    ['container', 'name', LOG_CONTAINER],
    ['container', 'network', NETWORK],
    ['container', 'network', `${NETWORK}2`],
  ]),
)

/**
 * Creates networks and a container in one commit, changes them in a second
 * one, and reads them back from the VM after each.
 *
 * Safety: Podman creates the networks, so their prefixes must not overlap
 * with QEMU's 10.0.2.0/24, over which the VM is reached. The container never
 * starts: its image doesn't exist, and the VM needs no internet access.
 */
test('creates, changes and deletes a container and its network through real VyOS commits', async ({ page }) => {
  const hasHealthCheck = await vyosHas('container', 'name', CONTAINER, 'health-check')
  const hasNewOptions = await vyosHas('container', 'name', CONTAINER, 'stop-timeout')
  await login(page)
  await page.goto('/container/networks')
  let drawer = await openDrawer(page, 'Add network')
  await textField(drawer, 'Name').fill(NETWORK)
  await textField(drawer, 'Description').fill('e2e')
  await addToList(drawer, 'Prefixes', '172.20.100.0/24', 'fd00:e2e::/64')
  await addToList(drawer, 'Gateways', '172.20.100.254')
  await choiceField(drawer, 'Type').selectOption('bridge')
  await queueDrawer(drawer)
  drawer = await openDrawer(page, 'Add network')
  await textField(drawer, 'Name').fill(`${NETWORK}2`)
  await addToList(drawer, 'Prefixes', '172.20.101.0/24')
  await drawer.getByRole('checkbox', { name: 'Disable the DNS plugin' }).check()
  await queueDrawer(drawer)

  // The network is only queued yet.
  await page.getByRole('link', { name: 'Containers' }).click()
  drawer = await openDrawer(page, 'Add container')
  await textField(drawer, 'Name').fill(CONTAINER)
  await choiceField(drawer, 'Image').fill(IMAGE)
  await choiceField(drawer, 'Network').selectOption(NETWORK)
  await addToList(drawer, 'Fixed addresses', '172.20.100.5')
  const port = await addEntry(drawer, 'port')
  await textField(port, 'Name').fill('http')
  await textField(port, 'Port on the router').fill('18081')
  await textField(port, 'Port in the container').fill('80')
  const volume = await addEntry(drawer, 'volume')
  await textField(volume, 'Name').fill('data')
  // Has to exist on the router.
  await textField(volume, 'Path on the router').fill('/config')
  await choiceField(volume, 'Access').selectOption('ro')
  await textField(volume, 'Path in the container').fill('/data')
  const variable = await addEntry(drawer, 'variable')
  await textField(variable, 'Name').fill('DB_PASSWORD')
  await variable.locator('input[type=password]').fill('e2e-secret')
  await queueDrawer(drawer)

  // Its other settings, before the first commit.
  await page.getByRole('link', { name: CONTAINER }).click()
  let form = settingsForm(page, `container ${CONTAINER}`)
  if (hasHealthCheck) {
    await form.getByRole('button', { name: 'Health check' }).click()
    await textField(form, 'Check command').fill('curl -f http://localhost')
    await textField(form, 'Interval in seconds').fill('30')
  } else await expect(form.getByText('Health check')).toHaveCount(0)
  await form.getByRole('button', { name: 'Program' }).click()
  await textField(form, 'Command').fill('sleep 60')
  await textField(form, 'Host name').fill('e2e-host')
  await textField(form, 'User ID').fill('1000')
  const directory = await addEntry(form, 'directory')
  await textField(directory, 'Name').fill('run')
  await textField(directory, 'Path in the container').fill('/run')
  await textField(directory, 'Size in MB').fill('16')
  if (hasNewOptions) {
    await directory.getByRole('checkbox', { name: 'Belongs to the user of the container' }).check()
    await form.getByRole('button', { name: 'Limits and log' }).click()
    await textField(form, 'Time to stop in seconds').fill('20')
    await form.getByRole('checkbox', { name: "Share the router's control groups" }).check()
  } else await expect(form.getByRole('checkbox', { name: /control groups|Belongs to the user/ })).toHaveCount(0)
  const label = await addEntry(form, 'label')
  await textField(label, 'Name').fill('com.example.team')
  await textField(label, 'Value').fill('network')
  const parameter = await addEntry(form, 'parameter')
  await textField(parameter, 'Name').fill('net.core.somaxconn')
  await textField(parameter, 'Value').fill('1024')
  const device = await addEntry(form, 'device')
  await textField(device, 'Name').fill('null')
  await textField(device, 'Device on the router').fill('/dev/null')
  await textField(device, 'Device in the container').fill('/dev/null')
  await form.getByRole('checkbox', { name: 'net-raw' }).check()
  await queueSettings(form)
  const state = page.getByRole('main').getByText('Not running')
  await expect(state).toHaveCount(0)
  await commitPendingChanges(page)
  await expect(state).toBeVisible()

  await page.goto('/container/networks')
  await expect(tableRow(page, '172.20.100.0/24')).toHaveText(
    /E2ENET\s*172\.20\.100\.0\/24, fd00:e2e::\/64\s*172\.20\.100\.254\s*bridge\s*e2e/,
  )
  await page.goto('/container/containers')
  await expect(tableRow(page, CONTAINER)).toHaveText(
    /e2e-web\s*Not running\s*localhost\/e2e\/none:1\.0\s*E2ENET\s*18081→80\/tcp/,
  )
  await page.goto(`/container/containers/${CONTAINER}`)
  form = settingsForm(page, `container ${CONTAINER}`)
  if (hasHealthCheck) await expect(textField(form, 'Check command')).toHaveValue('curl -f http://localhost')
  await expect(textField(form, 'Command')).toHaveValue('sleep 60')
  await expect(textField(form.getByRole('group', { name: 'parameter 1' }), 'Value')).toHaveValue('1024')
  if (hasNewOptions) {
    await expect(form.getByRole('checkbox', { name: 'Belongs to the user of the container' })).toBeChecked()
    await expect(textField(form, 'Time to stop in seconds')).toHaveValue('20')
    await textField(form, 'Time to stop in seconds').fill('')
    await form.getByRole('checkbox', { name: "Share the router's control groups" }).uncheck()
  }
  const secret = form.getByRole('group', { name: 'variable 1' })
  await expect(secret.locator('input[type=password]')).toHaveValue('')
  await secret.getByRole('button', { name: 'Reveal Value' }).click()
  await enterPassword(page)
  await expect(secret.getByText('e2e-secret')).toBeVisible()

  // Another network with DNS servers, no health check, and one entry less.
  await choiceField(form, 'Network').selectOption(`${NETWORK}2`)
  await form.getByRole('button', { name: 'Remove 172.20.100.5' }).click()
  await addToList(form, 'DNS servers', '192.0.2.53')
  await textField(form, 'MAC address').fill('02:00:00:00:e2:e1')
  if (hasHealthCheck) {
    await textField(form, 'Check command').fill('')
    await textField(form, 'Interval in seconds').fill('')
  }
  await form.getByRole('button', { name: 'Remove volume 1' }).click()
  await textField(form.getByRole('group', { name: 'port 1' }), 'Port on the router').fill('18082')
  await form.getByRole('checkbox', { name: 'Disable this container' }).check()
  await queueSettings(form)
  // Nothing uses this one any more.
  await page.goto('/container/networks')
  await page.getByRole('button', { name: `Delete network ${NETWORK}`, exact: true }).click()
  await commitPendingChanges(page)

  await page.goto('/container/containers')
  await expect(tableRow(page, CONTAINER)).toHaveText(/Disabled\s*localhost\/e2e\/none:1\.0\s*E2ENET2\s*18082→80\/tcp/)
  await page.getByRole('link', { name: CONTAINER }).click()
  await expect(textField(form, 'MAC address')).toHaveValue('02:00:00:00:e2:e1')
  await expect(form.getByRole('button', { name: 'Remove 192.0.2.53' })).toBeVisible()
  if (hasHealthCheck) {
    await expect(form.getByRole('button', { name: 'Health check' })).toHaveAttribute('aria-expanded', 'false')
  }
  await expect(form.getByRole('group', { name: 'volume 1' })).toHaveCount(0)

  await page.getByRole('button', { name: `Delete container ${CONTAINER}` }).click()
  // The app doesn't know its own container here, so it asks for each.
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await commitPendingChanges(page)
  await page.goto('/container/containers')
  await expect(page.getByText('No containers yet.')).toBeVisible()
})

// The router has a log (at least that it is empty) once the container is
// committed, whether or not it runs.
test('shows the log of a container that is not running', async ({ page }) => {
  await setConfig([
    ['container', 'name', LOG_CONTAINER, 'image', IMAGE],
    ['container', 'name', LOG_CONTAINER, 'allow-host-networks'],
  ])
  await login(page)
  await page.goto(`/container/containers/${LOG_CONTAINER}`)
  const form = settingsForm(page, `container ${LOG_CONTAINER}`)
  await textField(form, 'Description').fill('typed before the log')
  const log = page.getByRole('region', { name: 'Log', exact: true })
  await expect(log).toHaveCount(0)

  await page.getByRole('button', { name: 'Show log' }).click()
  await expect(log).toBeVisible()
  await expect(page.getByText('Failed to load this log.')).toHaveCount(0)
  await page.getByRole('textbox', { name: 'Filter' }).fill('no line has this text')
  await expect(log).toHaveText('No line contains this text.')
  await expect(textField(form, 'Description')).toHaveValue('typed before the log')

  // Not committed yet: nothing to read.
  await page.goto('/container/containers')
  const drawer = await openDrawer(page, 'Add container')
  await textField(drawer, 'Name').fill(`${LOG_CONTAINER}-new`)
  await choiceField(drawer, 'Image').fill(IMAGE)
  await drawer.getByRole('checkbox', { name: "Share the router's network" }).check()
  await queueDrawer(drawer)
  await page.getByRole('link', { name: `${LOG_CONTAINER}-new` }).click()
  await expect(page.getByRole('heading', { name: `${LOG_CONTAINER}-new` })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Show log' })).toHaveCount(0)
})

// VyOS reports a failed pull as a success, with the error in the output.
test('shows that an image could not be pulled', async ({ page }) => {
  await login(page)
  await page.goto('/container/images')
  await expect(page.getByText('No images yet.')).toBeVisible()
  await page.getByRole('button', { name: 'Pull image' }).first().click()
  const dialog = page.getByRole('dialog')
  await textField(dialog, 'Image').fill('localhost:1/e2e/none:1.0')
  await dialog.getByRole('button', { name: 'Pull', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('Error: ', { timeout: 60_000 })
})
