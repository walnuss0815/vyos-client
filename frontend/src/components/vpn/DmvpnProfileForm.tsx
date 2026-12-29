import { Alert, SimpleGrid } from '@mantine/core'
import { useState } from 'react'
import { newProfile, noEncryption, profilePath, profileToOps, type IpsecProfile } from '../../lib/dmvpnForm'
import { fieldOf, keptEntries } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import type { EspGroup, IkeGroup } from '../../lib/vpnCryptoForm'
import CheckField from '../CheckField'
import EntryDrawer from '../EntryDrawer'
import ListField from '../ListField'
import SecretField from '../SecretField'
import { EspGroupField, IkeGroupField } from './CryptoGroupFields'

interface DmvpnProfileFormProps {
  /** undefined = adding a new one. */
  profile?: IpsecProfile
  profiles: Queued<IpsecProfile>[]
  /** The names of the DMVPN tunnels that will exist after the commit. */
  tunnels: string[]
  ikeGroups: IkeGroup[]
  espGroups: EspGroup[]
  onClose: () => void
}

export default function DmvpnProfileForm(props: DmvpnProfileFormProps) {
  const { profile, profiles, tunnels, ikeGroups, espGroups, onClose } = props
  const [others] = useState(() => keptEntries(profiles).filter((other) => other.name !== profile?.name))
  const userOf = (tunnel: string) => others.find((other) => other.tunnels.includes(tunnel))

  function tunnelError(tunnel: string) {
    const other = userOf(tunnel)
    if (other) return `Already in profile ${other.name}.`
    if (!tunnels.includes(tunnel)) return 'There is no such DMVPN tunnel.'
  }

  return (
    <EntryDrawer
      noun="IPsec profile"
      area="DMVPN"
      namePlaceholder="offices"
      checkName={(name) =>
        /^[a-zA-Z][0-9a-zA-Z_-]+$/.test(name)
          ? undefined
          : 'Use at least two letters, digits, - or _, and start with a letter.'
      }
      entry={profile}
      blank={newProfile(tunnels.filter((tunnel) => !userOf(tunnel)))}
      rows={profiles}
      toOps={profileToOps}
      onClose={onClose}
    >
      {(form) => {
        const { values, submitted } = form
        const field = fieldOf(form)
        return (
          <>
            <ListField
              label="Tunnels"
              placeholder="none"
              suggestions={tunnels.filter((tunnel) => !userOf(tunnel))}
              {...field('tunnels')}
              check={tunnelError}
              hint="The DMVPN tunnels that this profile encrypts."
            />
            <SecretField
              label="Pre-shared secret"
              required
              {...field('secret')}
              isSet={values.isSet.secret}
              path={profilePath(values.name.trim(), 'authentication', 'pre-shared-secret')}
              error={submitted && !values.isSet.secret && !values.secret?.trim() && 'Enter the secret.'}
              hint="The same on all routers of the network. Use a long one of letters and digits: VyOS can misread quotes, braces and #."
            />
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <IkeGroupField
                groups={ikeGroups}
                {...field('ikeGroup')}
                error={submitted && !values.ikeGroup && 'Choose a group.'}
              />
              <EspGroupField
                required
                groups={espGroups}
                {...field('espGroup')}
                error={submitted && !values.espGroup && 'Choose a group.'}
              />
            </SimpleGrid>
            {espGroups.some((group) => group.name === values.espGroup && group.mode !== 'transport') && (
              <Alert color="gray" py="xs">
                The usual choice for DMVPN is an ESP group with the mode transport, which makes the packets smaller. All
                routers need the same mode.
              </Alert>
            )}
            <CheckField label="Disabled" {...field('disabled')} />
            {values.disabled && values.tunnels.length > 0 && (
              <Alert color="red" py="xs">
                {noEncryption(values.tunnels)}
              </Alert>
            )}
          </>
        )
      }}
    </EntryDrawer>
  )
}
