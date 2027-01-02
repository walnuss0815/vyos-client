import { SimpleGrid } from '@mantine/core'
import { ipAddressError } from '../../lib/fieldChecks'
import type { HasField } from '../../lib/formFields'
import type { RadiusServer, VpnUser } from '../../lib/vpnAuthForm'
import TextField from '../TextField'
import { RadiusKeyField } from './RadiusServerList'
import { UserPasswordField } from './VpnUserList'

interface FirstUserFieldsProps {
  user: VpnUser
  onChange: (user: VpnUser) => void
  /** The full config path of the list. */
  path: string[]
  submitted: boolean
  hasField: HasField
  needsPassword?: boolean
}

/** The user that a VPN server needs before it can be switched on. */
export function FirstUserFields({ user, onChange, path, submitted, hasField, needsPassword = true }: FirstUserFieldsProps) {
  const name = user.name.trim()
  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
      <TextField
        label="First user"
        required
        value={user.name}
        onChange={(name) => onChange({ ...user, name })}
        error={(submitted && !name && 'Enter a name.') || (/\s/.test(name) && 'Leave out the spaces.')}
      />
      <UserPasswordField
        values={user}
        update={(key, value) => onChange({ ...user, [key]: value })}
        submitted={submitted}
        hasField={hasField}
        path={[...path, name]}
        required={needsPassword}
      />
    </SimpleGrid>
  )
}

interface FirstRadiusServerFieldsProps {
  server: RadiusServer
  onChange: (server: RadiusServer) => void
  /** The full config path of the list. */
  path: string[]
  submitted: boolean
  hasField: HasField
}

export function FirstRadiusServerFields({ server, onChange, path, submitted, hasField }: FirstRadiusServerFieldsProps) {
  const address = server.name.trim()
  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
      <TextField
        label="RADIUS server"
        required
        placeholder="192.0.2.9"
        value={server.name}
        onChange={(name) => onChange({ ...server, name })}
        error={(submitted && !address && 'Enter an address.') || ipAddressError(address, 'IPv4')}
      />
      <RadiusKeyField
        values={server}
        update={(key, value) => onChange({ ...server, [key]: value })}
        submitted={submitted}
        hasField={hasField}
        path={[...path, address]}
      />
    </SimpleGrid>
  )
}
