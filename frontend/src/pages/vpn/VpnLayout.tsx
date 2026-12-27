import AreaLayout from '../../components/AreaLayout'

const tabs = [
  { to: '/vpn/ipsec-crypto', label: 'IPsec Crypto Groups' },
  { to: '/vpn/ipsec-site-to-site', label: 'IPsec Site-to-Site' },
  { to: '/vpn/ipsec-remote-access', label: 'IPsec Remote Access' },
  { to: '/vpn/ipsec-settings', label: 'IPsec Settings' },
  { to: '/vpn/l2tp', label: 'L2TP' },
  { to: '/vpn/pptp', label: 'PPTP' },
  { to: '/vpn/sstp', label: 'SSTP' },
  { to: '/vpn/openconnect', label: 'OpenConnect' },
]

export default function VpnLayout() {
  return <AreaLayout title="VPN" tabs={tabs} />
}
