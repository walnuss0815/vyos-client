import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { get } from '../../lib/queuedRows'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import BondingPage from './BondingPage'
import EthernetPage from './EthernetPage'
import SstpcPage from './SstpcPage'
import WirelessPage from './WirelessPage'
import WwanPage from './WwanPage'

const MASK = '••••••••'
const wpa = { mode: 'wpa2', password: MASK }
const CONFIG = {
  interfaces: {
    ethernet: { eth1: {} },
    bonding: { bond0: { eapol: { certificate: 'router', passphrase: MASK } } },
    bridge: { br0: { member: { interface: { wlan0: {} } } } },
    wireless: {
      wlan0: { type: 'access-point', ssid: 'Home', mode: 'n', channel: '6', security: { wpa } },
      wlan1: { type: 'access-point', ssid: 'Guests', mode: 'n', channel: '11', security: { wpa }, address: '10.0.0.1/24' },
      wlan2: { type: 'station', 'physical-device': 'phy1', ssid: 'Other', security: { wpa } },
      wlan3: {},
      wlan4: { type: 'access-point', 'physical-device': 'phy2', ssid: 'Old', security: { wep: { key: [MASK, MASK] } } },
    },
    wwan: { wwan0: { apn: 'internet', address: 'dhcp', description: 'Backup' }, wwan1: { apn: 'other' } },
    sstpc: {
      sstpc0: { server: 'vpn.example.com', ssl: { 'ca-certificate': 'office' }, authentication: { username: 'me', password: MASK } },
      sstpc1: { server: '192.0.2.1', port: '8443', ssl: { 'ca-certificate': 'office' } },
    },
  },
  system: { wireless: { 'country-code': 'de' } },
  pki: {
    ca: { office: { certificate: 'x' } },
    certificate: {
      router: { certificate: 'x', private: { key: MASK } },
      locked: { certificate: 'x', private: { key: MASK, 'password-protected': {} } },
    },
  },
}

let config: unknown
const live = (name: string, operState: string, address?: string) => ({
  name,
  mtu: 1500,
  operState,
  adminState: 'up',
  addresses: address ? [{ family: 'inet', address, prefixLen: 24, scope: 'global' }] : [],
})
let interfaces: ReturnType<typeof live>[]

const queuedOps = () =>
  usePendingChangesStore.getState().changes.map(({ op: { op, path, value } }) => [op, ...path, value].filter(Boolean).join(' '))
const click = (name: string) => userEvent.click(screen.getAllByRole('button', { name })[0])
/** In the drawer, if one is open. The country has such a button too. */
const queue = () =>
  userEvent.click(within(screen.queryByRole('dialog') ?? document.body).getAllByRole('button', { name: 'Queue changes' }).at(-1)!)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const choose = (name: string, option: string) => userEvent.selectOptions(choice(name), option)
const card = (name: string) => screen.findByRole('group', { name: `Wi-Fi network ${name}` })
const row = async (name: string) => (await screen.findByRole('cell', { name: new RegExp(`^${name}`) })).closest('tr')!

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [], droppedSecretPaths: [] })
  sessionStorage.clear()
  config = CONFIG
  interfaces = [
    live('eth1', 'up'),
    live('wlan0', 'up'),
    live('wlan1', 'down'),
    live('wlan2', 'dormant'),
    live('wwan0', 'unknown', '10.1.2.3'),
    live('sstpc0', 'unknown', '10.98.0.10'),
  ]
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      return HttpResponse.json({ data: path ? (get(config, path.split('/')) ?? {}) : config })
    }),
    http.get('/api/interfaces', () => HttpResponse.json({ interfaces })),
    http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r', version: '2026.12.24-0014-rolling', loginBanner: '' })),
    http.get('/api/interfaces/wireless', () =>
      HttpResponse.json({
        interfaces: [{ name: 'wlan0', devices: [{ mac: '02:00:00:00:00:09', signal: -48, received: 1024, sent: 2048 }] }],
      }),
    ),
    http.get('/api/interfaces/wwan', () =>
      HttpResponse.json({ modems: [{ interface: 'wwan0', technology: 'lte', signal: '67%', operator: 'Example' }] }),
    ),
  )
})

describe('WirelessPage', () => {
  it('shows the networks with their state, devices and problems', async () => {
    renderWithProviders(<WirelessPage />)
    await waitFor(async () => expect(await card('wlan0')).toHaveTextContent('On the air, 1 device'))
    expect(await card('wlan0')).toHaveTextContent(/in bridge br0 · network “Home” · WPA2 · 2.4 GHz · channel 6/)
    expect(await card('wlan0')).toHaveTextContent(/wlan1 uses the same card with another channel/)
    expect(await screen.findByRole('cell', { name: '-48 dBm, good' })).toBeInTheDocument()
    expect(await card('wlan1')).toHaveTextContent('Not on the air')
    expect(await card('wlan2')).toHaveTextContent('Not connected')
    expect(await card('wlan2')).toHaveTextContent('client of “Other”')
    expect(await card('wlan3')).toHaveTextContent('only listens')
    expect(screen.queryByText(/shows no Wi-Fi interface/)).not.toBeInTheDocument()
  })

  it('shows the vendor below the address of a device', async () => {
    server.use(
      http.get('/api/interfaces/wireless', () =>
        HttpResponse.json({
          interfaces: [
            { name: 'wlan0', devices: [{ mac: 'b8:27:eb:00:00:01', vendor: 'Raspberry Pi Foundation', received: 1, sent: 2 }] },
          ],
        }),
      ),
    )
    renderWithProviders(<WirelessPage />)
    expect(await screen.findByRole('cell', { name: 'b8:27:eb:00:00:01 Raspberry Pi Foundation' })).toBeInTheDocument()
  })

  it('claims nothing if the live state fails to load', async () => {
    server.use(http.get('/api/interfaces', () => HttpResponse.json({ error: 'x' }, { status: 502 })))
    renderWithProviders(<WirelessPage />)
    expect(await card('wlan1')).not.toHaveTextContent(/on the air/i)
    expect(screen.queryByText(/shows no Wi-Fi interface/)).not.toBeInTheDocument()
  })

  it('says that a router has no card, and needs a country', async () => {
    config = { interfaces: { ethernet: { eth1: {} } } }
    interfaces = [live('eth1', 'up')]
    renderWithProviders(<WirelessPage />)
    expect(await screen.findByText(/shows no Wi-Fi interface/)).toBeInTheDocument()
    expect(screen.queryByText(/Choose the country/)).not.toBeInTheDocument()

    await click('Add Wi-Fi network')
    await queue()
    expect(screen.getByText('Enter the name of the network.')).toBeInTheDocument()
    expect(screen.getByText('Enter a password.')).toBeInTheDocument()
    await fill(field('Network name (SSID)'), 'Garden')
    await fill(screen.getByLabelText(/^Wi-Fi password/), 'short')
    expect(screen.getByText('Enter 8 to 63 characters.')).toBeInTheDocument()
    await fill(screen.getByLabelText(/^Wi-Fi password/), 'long enough')
    await choose('Band', '5 GHz, Wi-Fi 5 (ac)')
    await fill(choice('Channel'), '6')
    expect(screen.getByText('The band with 5 GHz has the channels 34 to 177.')).toBeInTheDocument()
    await fill(choice('Channel'), '36')
    await choose('Channel width', '80 MHz')
    await queue()
    expect(queuedOps()).toEqual([
      'set interfaces wireless wlan0 type access-point',
      'set interfaces wireless wlan0 ssid Garden',
      'set interfaces wireless wlan0 channel 36',
      'set interfaces wireless wlan0 mode ac',
      'set interfaces wireless wlan0 capabilities vht center-channel-freq freq-1 42',
      'set interfaces wireless wlan0 capabilities vht channel-set-width 1',
      'set interfaces wireless wlan0 capabilities ht channel-set-width ht40+',
      'set interfaces wireless wlan0 security wpa mode wpa2',
      'set interfaces wireless wlan0 security wpa password long enough',
    ])
    expect(document.body.textContent).not.toContain('long enough')

    expect(await screen.findByText(/Choose the country below/)).toBeInTheDocument()
    await choose('Country', 'Germany')
    await queue()
    expect(queuedOps().at(-1)).toBe('set system wireless country-code de')
    await waitFor(() => expect(screen.queryByText(/Choose the country below/)).not.toBeInTheDocument())
  })

  it('uses the name that older versions have for the password', async () => {
    config = { interfaces: {} }
    server.use(http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r', version: '2025.11', loginBanner: '' })))
    renderWithProviders(<WirelessPage />)
    await screen.findByText('No Wi-Fi networks yet.')
    await click('Add Wi-Fi network')
    await fill(field('Network name (SSID)'), 'Garden')
    await fill(screen.getByLabelText(/^Wi-Fi password/), 'long enough')
    await queue()
    expect(queuedOps().at(-1)).toBe('set interfaces wireless wlan0 security wpa passphrase long enough')
  })

  it('takes the name for the password from the options of the router', async () => {
    config = { interfaces: {} }
    routerHas(['type', 'ssid', 'mode', 'security wpa mode', 'security wpa passphrase'].map((o) => `interfaces wireless * ${o}`))
    renderWithProviders(<WirelessPage />)
    await screen.findByText('No Wi-Fi networks yet.')
    await click('Add Wi-Fi network')
    await fill(field('Network name (SSID)'), 'Garden')
    await fill(screen.getByLabelText(/^Wi-Fi password/), 'long enough')
    await queue()
    expect(queuedOps().at(-1)).toBe('set interfaces wireless wlan0 security wpa passphrase long enough')
  })

  it('changes a network without touching its password', async () => {
    renderWithProviders(<WirelessPage />)
    await card('wlan0')
    await click('Edit Wi-Fi network wlan0')
    await choose('Protection', 'WPA3')
    await click('Who can connect')
    await choose('Devices', 'Only the allowed ones')
    await fill(choice('Allowed devices'), '02:00:00:00:00:09')
    await userEvent.keyboard('{Enter}')
    await click('Wi-Fi 4 in detail (HT)')
    await userEvent.click(screen.getByRole('checkbox', { name: 'With 20 MHz' }))
    await queue()
    const path = 'interfaces wireless wlan0'
    expect(queuedOps().sort()).toEqual([
      `set ${path} capabilities ht short-gi 20`,
      `set ${path} mgmt-frame-protection required`,
      `set ${path} security station-address accept mac 02:00:00:00:00:09`,
      `set ${path} security station-address mode deny`,
      `set ${path} security wpa mode wpa3`,
    ])
  })

  it('warns about RADIUS and WEP, and keeps both editable', async () => {
    renderWithProviders(<WirelessPage />)
    await card('wlan4')
    await click('Edit Wi-Fi network wlan0')
    expect(within(choice('Protection')).queryByText(/WEP/)).not.toBeInTheDocument()
    await click('Users from a RADIUS server (WPA Enterprise)')
    expect(screen.getByText(/can't sign in devices with RADIUS/)).toBeInTheDocument()
    await click('Add server')
    await fill(field('Address'), '192.0.2.9')
    await fill(screen.getByLabelText(/^Key/), 'radius-secret')
    await queue()
    expect(queuedOps()).toEqual(['set interfaces wireless wlan0 security wpa radius server 192.0.2.9 key radius-secret'])

    await click('Edit Wi-Fi network wlan4')
    expect(screen.getByText(/WEP is broken/)).toBeInTheDocument()
    await fill(screen.getByLabelText(/^WEP key/), '0123456789')
    await queue()
    expect(queuedOps().slice(1)).toEqual([
      'delete interfaces wireless wlan4 security wep key',
      'set interfaces wireless wlan4 security wep key 0123456789',
    ])
    expect(document.body.textContent).not.toMatch(/radius-secret|0123456789/)
  })

  it('has the fields of a client', async () => {
    renderWithProviders(<WirelessPage />)
    await card('wlan2')
    await click('Edit Wi-Fi network wlan2')
    expect(screen.queryByRole('combobox', { name: 'Band' })).not.toBeInTheDocument()
    await click('Company network or certain access point')
    await fill(field('User name'), 'bob')
    await queue()
    expect(queuedOps()).toEqual(['set interfaces wireless wlan2 security wpa username bob'])
  })
})

describe('WwanPage', () => {
  it('shows the state and adds a connection', async () => {
    renderWithProviders(<WwanPage />)
    await waitFor(async () => expect(await row('wwan0')).toHaveTextContent(/Connected.*internet.*LTE, 67%, Example/))
    expect(await row('wwan1')).toHaveTextContent('No modem')
    await click('Add mobile connection')
    expect(screen.getByText(/has no modem wwan2 at the moment/)).toBeInTheDocument()
    await queue()
    expect(screen.getByText('Enter the APN.')).toBeInTheDocument()
    await fill(field('Access point (APN)'), 'web')
    await fill(field('User name'), 'me')
    await queue()
    await fill(screen.getByLabelText(/^Password/), 'secret')
    await queue()
    expect(queuedOps()).toEqual([
      'set interfaces wwan wwan2 address dhcp',
      'set interfaces wwan wwan2 apn web',
      'set interfaces wwan wwan2 authentication username me',
      'set interfaces wwan wwan2 authentication password secret',
    ])
  })
})

describe('SstpcPage', () => {
  it('shows the state and adds a connection', async () => {
    renderWithProviders(<SstpcPage />)
    await waitFor(async () => expect(await row('sstpc0')).toHaveTextContent(/Connected.*vpn\.example\.com.*me.*10\.98\.0\.10/))
    expect(await row('sstpc1')).toHaveTextContent(/Not connected.*192\.0\.2\.1:8443/)
    await click('Add SSTP connection')
    await queue()
    expect(screen.getByText('Enter the server.')).toBeInTheDocument()
    await fill(field('Server'), 'sstp.example.org')
    await choose('CA certificate', 'office')
    await click('MTU and VRF')
    await fill(choice('VRF'), 'red')
    expect(screen.getByText(/Don't rely on the VRF/)).toBeInTheDocument()
    await fill(choice('VRF'), '')
    await queue()
    expect(queuedOps()).toEqual([
      'set interfaces sstpc sstpc2 server sstp.example.org',
      'set interfaces sstpc sstpc2 ssl ca-certificate office',
    ])
  })
})

describe('802.1X', () => {
  it('signs in a port with a certificate', async () => {
    renderWithProviders(<EthernetPage />)
    await screen.findByRole('group', { name: 'Ethernet port eth1' })
    await click('Edit Ethernet port eth1')
    await click('Sign-in with a certificate (802.1X)')
    expect(within(choice('Certificate')).queryByText('locked')).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/^Passphrase/)).not.toBeInTheDocument()
    await choose('Certificate', 'router')
    await fill(choice('CA certificates'), 'office')
    await userEvent.keyboard('{Enter}')
    await queue()
    expect(queuedOps()).toEqual([
      'set interfaces ethernet eth1 eapol certificate router',
      'set interfaces ethernet eth1 eapol ca-certificate office',
    ])
  })

  it('removes it from a bond', async () => {
    renderWithProviders(<BondingPage />)
    await screen.findByRole('group', { name: 'bond bond0' })
    await click('Edit bond bond0')
    await choose('Certificate', 'No sign-in')
    expect(screen.getByText(/Choose a certificate, or remove/)).toBeInTheDocument()
    await click('Remove Passphrase of the private key')
    await queue()
    expect(queuedOps()).toEqual(['delete interfaces bonding bond0 eapol'])
  })
})
