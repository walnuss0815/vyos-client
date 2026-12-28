import { Alert, Anchor } from '@mantine/core'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import DhcpServerProblems from './DhcpServerProblems'

/** For the pages of the DHCP server that only make sense while it is on. */
export default function DhcpServerNeeded({ children }: { children: ReactNode }) {
  const { dhcpServer } = useServiceConfig()
  if (!dhcpServer.enabled) {
    return (
      <Alert color="yellow" py="xs">
        The DHCP server is off.{' '}
        <Anchor component={Link} to="/service/dhcp-server/networks" inherit>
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
