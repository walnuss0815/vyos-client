import { Fieldset, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { useOps } from '../../hooks/useOps'
import type { AccelInterface } from '../../lib/accelInterfaceForm'
import {
  accelPppPath,
  accelPppStartToOps,
  blankAccelPppStart,
  type AccelPppKind,
  type AccelPppSettings,
} from '../../lib/vpnAccelPppForm'
import { USERS_NODE } from '../../lib/vpnAuthForm'
import { macError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import { clientRangeError } from '../../lib/vpnFields'
import { queueChanges } from '../../store/pendingChanges'
import FormDrawer from '../FormDrawer'
import InterfaceField from '../InterfaceField'
import ListField from '../ListField'
import SelectField from '../SelectField'
import TextField from '../TextField'
import { NetworkField } from './AccelInterfaceList'
import {
  AnyLoginField,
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
  onClose: () => void
}

/** What a server needs to be switched on. */
export default function AccelPppStartForm({ kind, name, onClose }: AccelPppStartFormProps) {
  const [initial] = useState(() => blankAccelPppStart(kind))
  const [values, setValues] = useState(initial)
  const { settings, iface, device, user, radiusServer, pool } = values
  const isIpoe = kind === 'ipoe'
  const isService = isIpoe || kind === 'pppoe'
  const path = accelPppPath(kind, 'authentication')
  const needsPool = settings.authMode !== 'radius'
  const { ops, hasField } = useOps(
    () => accelPppStartToOps(kind, values),
    (clean) => setValues((v) => clean(v)),
  )

  const update = <K extends keyof AccelPppSettings>(key: K, value: AccelPppSettings[K]) =>
    setValues((v) => ({ ...v, settings: { ...v.settings, [key]: value } }))

  return (
    <FormDrawer
      title={`Switch on ${name}`}
      dirty={JSON.stringify(values) !== JSON.stringify(initial)}
      onSubmit={() => queueChanges(ops, { kind: 'new', text: name })}
      onClose={onClose}
    >
      {(submitted) => {
        const form = { values: settings, update, submitted, hasField }
        const field = fieldOf(form)
        const interfaceForm = {
          values: iface,
          update: (key: keyof AccelInterface, value: AccelInterface[keyof AccelInterface]) =>
            setValues((v) => ({ ...v, iface: { ...v.iface, [key]: value } })),
          submitted,
          hasField,
        }
        return (
          <Stack gap="sm">
            {isService && (
              <InterfaceField
                label="Interface"
                required
                data-autofocus
                placeholder="eth1"
                value={iface.name}
                onChange={(name) => interfaceForm.update('name', name)}
                error={
                  (submitted && !iface.name.trim() && 'Enter an interface.') ||
                  (/\s/.test(iface.name.trim()) && "Can't contain spaces.")
                }
                hint="Where the clients are connected."
              />
            )}
            <Fieldset legend="Authentication">
              <Stack gap="xs">
                <SelectField
                  label="Method"
                  data-autofocus={isService ? undefined : true}
                  options={['radius', 'noauth']}
                  empty={isIpoe ? 'Devices listed on this router' : 'Users on this router'}
                  {...field('authMode')}
                />
                <NoAuthWarning authMode={settings.authMode} isIpoe={isIpoe} />
                {settings.authMode === '' && isIpoe && (
                  <TextField
                    label="MAC address of the first device"
                    required
                    placeholder="02:00:00:12:34:56"
                    value={device.mac}
                    onChange={(mac) => setValues((v) => ({ ...v, device: { ...v.device, mac } }))}
                    error={(submitted && !device.mac.trim() && 'Enter a MAC address.') || macError(device.mac)}
                  />
                )}
                {settings.authMode === '' && kind === 'pppoe' && <AnyLoginField {...form} />}
                {settings.authMode === '' && !isIpoe && !settings.anyLogin && (
                  <FirstUserFields
                    user={user}
                    onChange={(user) => setValues((v) => ({ ...v, user }))}
                    path={[...path, ...USERS_NODE]}
                    submitted={submitted}
                    hasField={hasField}
                  />
                )}
                {settings.authMode === 'radius' && (
                  <FirstRadiusServerFields
                    server={radiusServer}
                    onChange={(radiusServer) => setValues((v) => ({ ...v, radiusServer }))}
                    path={[...path, 'radius', 'server']}
                    submitted={submitted}
                    hasField={hasField}
                  />
                )}
              </Stack>
            </Fieldset>
            {kind === 'l2tp' && (
              <L2tpIpsecFields {...field('ipsec')} submitted={submitted} />
            )}
            {kind === 'sstp' && (
              <Fieldset legend="TLS">
                <SstpCertificateFields {...form} />
              </Fieldset>
            )}
            <Fieldset legend="Addresses">
              {isIpoe ? (
                <NetworkField {...interfaceForm} required={needsPool} />
              ) : (
                <Stack gap="xs">
                  {(kind === 'l2tp' || kind === 'pptp') && <OutsideAddressField {...form} />}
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
              )}
            </Fieldset>
            <Text size="xs" c="dimmed">
              You find all other settings, more {isIpoe ? 'devices' : 'users'} and pools on the page afterwards, also
              before you commit.
            </Text>
          </Stack>
        )
      }}
    </FormDrawer>
  )
}
