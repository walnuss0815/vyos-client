import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import {
  addEntry,
  addToList,
  choiceField,
  commitPendingChanges,
  configValue,
  login,
  queueSettings,
  resetConfig,
  setConfig,
  settingsForm,
  tableRow,
} from './helpers'

const VETH = ['interfaces', 'virtual-ethernet']
const TASK = ['system', 'task-scheduler', 'task', 'veth101']
const RELAY = ['service', 'dhcpv6-relay']
const SERVER_VRF = 'e2e-relay-srv'
const CLIENT_VRF = 'e2e-relay-cli'
const SERVER = ['vrf', 'name', SERVER_VRF, 'service', 'dhcpv6-server']
const NAME = 'DHCPv6 relay'
const CLIENT_NET = '2001:db8:79::'
const SERVER_NET = '2001:db8:7a::'
const LINK_LOCAL = 'fe80::7a:2'

// Leave nothing behind on the shared VM (see resetConfig).
test.afterEach(async () => {
  await resetConfig([TASK, RELAY, SERVER])
  await resetConfig(['veth100', 'veth101', 'veth102', 'veth103'].map((name) => [...VETH, name]))
  await resetConfig([SERVER_VRF, CLIENT_VRF].map((name) => ['vrf', 'name', name]))
})

/** Waits for a lease of the server in its VRF. */
async function expectLease(page: Page, text: string | RegExp) {
  const lease = tableRow(page, text)
  await expect(async () => {
    await page.goto(`/service/dhcpv6-server/leases?vrf=${SERVER_VRF}`)
    await expect(lease.first()).toBeVisible({ timeout: 8_000 })
  }).toPass({ timeout: 150_000 })
}

/**
 * A real client asks for an address through the relay of VyOS, which sends the
 * request to a DHCPv6 server of the same router, in a VRF. The server doesn't
 * answer requests to its address 2001:db8:7a::2, but those to its link-local
 * address. The client of VyOS doesn't start without a hardware UUID, so a
 * scheduled task runs another one.
 */
test('relays requests of a client to the link-local address of a DHCPv6 server, but not to its other one', async ({
  page,
}) => {
  test.setTimeout(420_000)
  const cable = (near: string, far: string, farVrf: string, address: string, farAddresses: string[]) => [
    [...VETH, near, 'peer-name', far],
    [...VETH, near, 'address', `${address}1/64`],
    [...VETH, far, 'peer-name', near],
    [...VETH, far, 'vrf', farVrf],
    ...farAddresses.map((farAddress) => [...VETH, far, 'address', farAddress]),
  ]
  const subnet = (net: string, id: string) => [
    [...SERVER, 'shared-network-name', 'E2E', 'subnet', `${net}/64`, 'subnet-id', id],
    [...SERVER, 'shared-network-name', 'E2E', 'subnet', `${net}/64`, 'range', '1', 'start', `${net}100`],
    [...SERVER, 'shared-network-name', 'E2E', 'subnet', `${net}/64`, 'range', '1', 'stop', `${net}1ff`],
  ]
  await setConfig([
    ['vrf', 'name', SERVER_VRF, 'table', '1741'],
    ['vrf', 'name', CLIENT_VRF, 'table', '1742'],
    ...cable('veth100', 'veth101', CLIENT_VRF, CLIENT_NET, []),
    ...cable('veth102', 'veth103', SERVER_VRF, SERVER_NET, [`${SERVER_NET}2/64`, `${LINK_LOCAL}/64`]),
    [...SERVER, 'listen-interface', 'veth103'],
    // The subnet of the devices is the one of the relay's address, and the other one is connected to the server.
    ...subnet(CLIENT_NET, '31'),
    ...subnet(SERVER_NET, '32'),
  ])

  await login(page)
  await page.goto('/service/dhcp-relay')
  await page.getByRole('button', { name: `Switch on ${NAME}` }).click()
  const relay = settingsForm(page, NAME)
  const listen = await addEntry(relay, 'listen interface')
  await choiceField(listen, 'Interface').fill('veth100')
  const upstream = await addEntry(relay, 'upstream interface')
  await choiceField(upstream, 'Interface').fill('veth102')
  // The field says what VyOS answers to.
  const hint = upstream.getByRole('button', { name: /^If the server runs VyOS, enter its link-local address/ })
  await hint.hover()
  await expect(page.getByRole('tooltip')).toContainText('ff02::1:2')
  await addToList(upstream, 'DHCPv6 servers', `${SERVER_NET}2`)
  await queueSettings(relay)
  await commitPendingChanges(page)
  expect(await configValue(...RELAY, 'upstream-interface', 'veth102', 'address')).toBe(`${SERVER_NET}2`)

  const files = '-sf /bin/true -pf /run/e2e-relay.pid -lf /run/e2e-relay.lease'
  await setConfig([
    [...TASK, 'interval', '1m'],
    [...TASK, 'executable', 'path', '/usr/bin/timeout'],
    [...TASK, 'executable', 'arguments', `40 /sbin/ip vrf exec ${CLIENT_VRF} /sbin/dhclient -6 -d -N ${files} veth101`],
  ])

  // VyOS sends the request to the address of the server, which has no socket there. There is
  // no sign of it on the router, so the test waits for a whole run of the client.
  await page.waitForTimeout(100_000)
  await page.goto(`/service/dhcpv6-server/leases?vrf=${SERVER_VRF}`)
  await expect(page.getByText('No leases found.')).toBeVisible()

  await page.goto('/service/dhcp-relay')
  const form = settingsForm(page, NAME)
  await form.getByRole('button', { name: `Remove ${SERVER_NET}2` }).click()
  await addToList(form, 'DHCPv6 servers', LINK_LOCAL)
  await queueSettings(form)
  await commitPendingChanges(page)
  expect(await configValue(...RELAY, 'upstream-interface', 'veth102', 'address')).toBe(LINK_LOCAL)
  await expectLease(page, new RegExp(`${CLIENT_NET}1`))
})
