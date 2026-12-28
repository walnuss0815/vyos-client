import { expect, it } from 'vitest'
import { vtiUsers } from './vtiUses'

it('finds the peers and connections of a VTI', () => {
  const vpn = {
    ipsec: {
      'site-to-site': { peer: { '@dc': { vti: { bind: 'vti0' }, disable: {} }, other: { vti: { bind: 'vti1' } }, plain: {} } },
      'remote-access': { connection: { staff: { bind: 'vti0' } } },
    },
  }
  expect(vtiUsers(vpn, 'vti0')).toEqual([
    { name: '@dc', to: '/vpn/ipsec-site-to-site/%40dc', disabled: true },
    { name: 'staff', to: '/vpn/ipsec-remote-access', disabled: false },
  ])
  expect(vtiUsers(undefined, 'vti0')).toEqual([])
})
