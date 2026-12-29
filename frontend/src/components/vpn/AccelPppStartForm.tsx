import { Fieldset, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import {
  accelPppPath,
  accelPppStartToOps,
  blankAccelPppStart,
  type AccelPppKind,
  type AccelPppSettings,
} from '../../lib/vpnAccelPppForm'
import { USERS_NODE } from '../../lib/vpnAuthForm'
import type { EspGroup, IkeGroup } from '../../lib/vpnCryptoForm'
import { fieldOf } from '../../lib/formFields'
import { clientRangeError } from '../../lib/vpnFields'
import { queueChanges } from '../../store/pendingChanges'
import FormDrawer from '../FormDrawer'
import ListField from '../ListField'
import SelectField from '../SelectField'
import {
  GatewayField,
  L2tpIpsecFields,
  NoAuthWarning,
  OutsideAddressField,
  SstpCertificateFields,
} from './AccelPppSettingsForm'
import { FirstRadiusServerFields, FirstUserFields } from './FirstLoginFields'

interface AccelPppStartFormProps {
  kind: AccelPppKind
  name: string
  ipsecIsOn: boolean
  ikeGroups: IkeGroup[]
  espGroups: EspGroup[]
  onClose: () => void
}

/** What an L2TP, PPTP or SSTP server needs to be switched on. */
export default function AccelPppStartForm({ kind, name, ipsecIsOn, onClose, ...groups }: AccelPppStartFormProps) {
  const [initial] = useState(() => blankAccelPppStart(kind))
  const [values, setValues] = useState(initial)
  const { settings, user, radiusServer, pool } = values
  const path = accelPppPath(kind, 'authentication')
  const needsPool = settings.authMode !== 'radius'

  const update = <K extends keyof AccelPppSettings>(key: K, value: AccelPppSettings[K]) =>
    setValues((v) => ({ ...v, settings: { ...v.settings, [key]: value } }))

  return (
    <FormDrawer
      title={`Switch on ${name}`}
      dirty={JSON.stringify(values) !== JSON.stringify(initial)}
      onSubmit={() => queueChanges(accelPppStartToOps(kind, values), { kind: 'new', text: name })}
      onClose={onClose}
    >
      {(submitted) => {
        const form = { values: settings, update, submitted }
        const field = fieldOf(form)
        return (
          <Stack gap="sm">
            <Fieldset legend="Authentication">
              <Stack gap="xs">
                <SelectField
                  label="Method"
                  data-autofocus
                  options={['radius', 'noauth']}
                  empty="Users on this router"
                  {...field('authMode')}
                />
                <NoAuthWarning authMode={settings.authMode} />
                {settings.authMode === '' && (
                  <FirstUserFields
                    user={user}
                    onChange={(user) => setValues((v) => ({ ...v, user }))}
                    path={[...path, ...USERS_NODE]}
                    submitted={submitted}
                  />
                )}
                {settings.authMode === 'radius' && (
                  <FirstRadiusServerFields
                    server={radiusServer}
                    onChange={(radiusServer) => setValues((v) => ({ ...v, radiusServer }))}
                    path={[...path, 'radius', 'server']}
                    submitted={submitted}
                  />
                )}
              </Stack>
            </Fieldset>
            {kind === 'l2tp' && (
              <L2tpIpsecFields {...field('ipsec')} submitted={submitted} ipsecIsOn={ipsecIsOn} {...groups} />
            )}
            {kind === 'sstp' && (
              <Fieldset legend="TLS">
                <SstpCertificateFields {...form} />
              </Fieldset>
            )}
            <Fieldset legend="Addresses">
              <Stack gap="xs">
                {kind !== 'sstp' && <OutsideAddressField {...form} />}
                <GatewayField {...form} />
                <ListField
                  label="Addresses for clients"
                  required={needsPool}
                  placeholder="192.168.50.10-192.168.50.99"
                  value={pool.ranges}
                  onChange={(ranges) => setValues((v) => ({ ...v, pool: { ...v.pool, ranges } }))}
                  check={clientRangeError}
                  error={submitted && needsPool && pool.ranges.length === 0 && 'Enter at least one network or range.'}
                  hint={`They become the default pool, called ${pool.name}.`}
                />
              </Stack>
            </Fieldset>
            <Text size="xs" c="dimmed">
              You find all other settings, more users and pools on the page afterwards, also before you commit.
            </Text>
          </Stack>
        )
      }}
    </FormDrawer>
  )
}
