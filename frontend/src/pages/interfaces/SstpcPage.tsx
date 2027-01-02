import { Alert, SimpleGrid, Stack, Text } from '@mantine/core'
import { AreaHelp } from '../../components/AreaLayout'
import CheckField from '../../components/CheckField'
import type { TypeFieldsProps } from '../../components/interfaces/InterfaceForm'
import LoginFields from '../../components/interfaces/LoginFields'
import { typeFields } from '../../components/interfaces/typeFields'
import VirtualInterfaces, { type VirtualInterfaceType } from '../../components/interfaces/VirtualInterfaces'
import OptionalFieldset from '../../components/OptionalFieldset'
import SelectField from '../../components/SelectField'
import TextField from '../../components/TextField'
import VrfField from '../../components/VrfField'
import { usePkiNames } from '../../hooks/usePkiNames'
import { numberError, targetError } from '../../lib/fieldChecks'
import { missingError } from '../../lib/formFields'
import { interfacePath } from '../../lib/interfaceParse'
import { sstpcFormat, type SstpcValues } from '../../lib/sstpcForm'

type Props = TypeFieldsProps<SstpcValues>

const SSTPC: VirtualInterfaceType<SstpcValues> = {
  node: 'sstpc',
  kind: 'SSTP connection',
  prefix: 'sstpc',
  format: sstpcFormat,
  Fields: SstpcFields,
  Options: SstpcOptions,
  isDialUp: true,
}

export default function SstpcPage() {
  return (
    <>
      <AreaHelp text="Connects this router to a VPN server that speaks SSTP, such as one of Windows. Add a static route with this interface for each network behind it." />
      <VirtualInterfaces
        type={SSTPC}
        columns={[
          {
            label: 'Server',
            render: ({ server, port, username }) => (
              <>
                {server + (port && `:${port}`)}
                {username && (
                  <Text span inherit c="dimmed" className="block">
                    User name {username}
                  </Text>
                )}
              </>
            ),
            mono: true,
          },
        ]}
        // The interface only exists while there is a connection.
        describeState={(_, __, { addresses }) =>
          addresses.length > 0 ? { label: 'Connected', color: 'green' } : { label: 'Connecting', color: 'yellow' }
        }
        missingState={{ label: 'Not connected', color: 'red' }}
      />
    </>
  )
}

function SstpcFields(props: Props) {
  const { name, values, update, submitted } = props
  const { server, port, ca } = values
  const { cas } = usePkiNames()
  const field = typeFields(
    props,
    {
      server: targetError(server),
      port: numberError(port, 1, 65535),
      ca: cas.length > 0 ? missingError(ca, cas, 'CA') : undefined,
    },
    {
      server: server.trim() ? undefined : 'Enter the server.',
      ca: ca ? undefined : cas.length > 0 ? 'Choose a CA.' : 'Add the CA under PKI first.',
    },
  )
  return (
    <>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="Server"
          required
          placeholder="vpn.example.com"
          {...field('server')}
          hint="Has to be the name in its certificate."
        />
        <TextField label="Port" inputMode="numeric" placeholder="443" {...field('port')} />
        <SelectField
          label="CA certificate"
          required
          options={cas}
          empty="Choose a CA"
          {...field('ca')}
          hint="The one that has signed the certificate of the server. Add it under PKI."
        />
      </SimpleGrid>
      <LoginFields
        values={values}
        update={update}
        submitted={submitted}
        path={interfacePath('sstpc', name)}
        usernameHint="From the operator of the server."
      />
    </>
  )
}

const UNUSED = 'VyOS stores this, but the current versions do nothing with it.'

function SstpcOptions(props: Props) {
  const { mtu, vrf, noPeerDns, noDefaultRoute, routeDistance } = props.values
  const field = typeFields(props, {
    mtu: numberError(mtu, 68, 1500),
    routeDistance: numberError(routeDistance, 1, 255),
  })
  return (
    <>
      <OptionalFieldset legend="MTU and VRF" empty={!mtu && !vrf}>
        <Stack gap="xs">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="MTU"
              inputMode="numeric"
              placeholder="1452"
              {...field('mtu')}
              hint="The size of the largest packet in bytes."
            />
            <VrfField {...field('vrf')} />
          </SimpleGrid>
          {vrf.trim() && (
            <Alert color="yellow" py="xs">
              Don't rely on the VRF to keep traffic apart: after each new connection, VyOS leaves the interface outside of
              it until the next commit that changes this connection.
            </Alert>
          )}
        </Stack>
      </OptionalFieldset>
      <OptionalFieldset legend="DNS and default route" empty={!noPeerDns && !noDefaultRoute && !routeDistance}>
        <Stack gap="xs">
          <CheckField label="Don't use the DNS servers of the other side" {...field('noPeerDns')} />
          <CheckField label="No default route" {...field('noDefaultRoute')} hint={UNUSED} />
          <TextField
            label="Distance of the default route"
            inputMode="numeric"
            placeholder="210"
            {...field('routeDistance')}
            hint={UNUSED}
          />
        </Stack>
      </OptionalFieldset>
    </>
  )
}
