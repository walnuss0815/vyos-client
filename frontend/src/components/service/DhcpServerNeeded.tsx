import { Alert, Anchor } from '@mantine/core'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useDhcpServer } from '../../hooks/useDhcpServer'
import DhcpServerProblems from './DhcpServerProblems'

/** For the pages of the DHCP server that only make sense while it is on. */
export default function DhcpServerNeeded({ children }: { children: ReactNode }) {
  const { dhcpServer, vrf, pageOf } = useDhcpServer()
  if (!dhcpServer.enabled) {
    return (
      <Alert color="yellow" py="xs">
        The DHCP server{vrf && ` of VRF ${vrf}`} is off.{' '}
        <Anchor component={Link} to={pageOf('networks')} inherit>
          Switch it on
        </Anchor>{' '}
        with a network first.
      </Alert>
    )
  }
  return (
    <>
      <DhcpServerProblems />
      {children}
    </>
  )
}
