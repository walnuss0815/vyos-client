import { Badge, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { useParams } from 'react-router-dom'
import CheckField from '../../components/CheckField'
import EntriesField from '../../components/EntriesField'
import EntryNameField from '../../components/EntryNameField'
import EntryPage from '../../components/EntryPage'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import SelectField from '../../components/SelectField'
import {
  Dhcpv6Fields,
  NameServersField,
  PrefixesField,
  type RouterAdvertFieldsProps,
} from '../../components/service/RouterAdvertFields'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { child } from '../../lib/configTree'
import { ipAddressError, numberError, prefixError, quotesError } from '../../lib/fieldChecks'
import {
  BLANK_ROUTER_ADVERT,
  blankRouterAdvertNat64Prefix,
  blankRouterAdvertRoute,
  lifetimeError,
  nat64LifetimeError,
  nat64PrefixError,
  nameServerLifetimeError,
  parseRouterAdverts,
  RA_PREFERENCES,
  routerAdvertInterfacePath,
  routerAdvertToOps,
  type RouterAdvertValues,
} from '../../lib/serviceRouterAdvertForm'

const parse = (service: unknown) => parseRouterAdverts(child(service, 'router-advert'))

export default function RouterAdvertInterfacePage() {
  const { name = '' } = useParams()
  const { rows, node, loaded, isError } = useQueuedConfig('service')
  const path = routerAdvertInterfacePath(name)
  const row = rows(parse, (row) => routerAdvertInterfacePath(row.name)).find((row) => row.name === name)
  const { committed } = node((service) => parse(service).find((row) => row.name === name) ?? BLANK_ROUTER_ADVERT, path)

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <EntryPage
        back={{ to: '/service/router-advert', label: 'Router advertisements' }}
        kind="interface"
        name={name}
        row={row}
        path={path}
        badges={row?.noSendAdvert && <Badge color="yellow">Not sending</Badge>}
      >
        {(row) => (
          <SettingsForm<RouterAdvertValues>
            target={`router advertisements on ${name}`}
            long
            saved={row}
            committed={committed}
            toOps={(before, after) => routerAdvertToOps(name, before, after)}
          >
            {(form) => (
              <Stack gap="sm">
                <PrefixesField {...form} />
                {(form.values.ignoredPrefixes.length > 0 ||
                  form.values.prefixes.some(({ prefix }) => prefix.trim() === '::/64')) && (
                  <ListField
                    label="Leave out for ::/64"
                    placeholder="none"
                    value={form.values.ignoredPrefixes}
                    onChange={(value) => form.update('ignoredPrefixes', value)}
                    check={(value) => prefixError(value, true)}
                    hint="Prefixes of the interface that are not announced, although ::/64 stands for all of them. Older versions of VyOS don't have this option."
                  />
                )}
                <RoutesField {...form} />
                <DnsFields {...form} />
                <Fieldset legend="DHCPv6">
                  <Stack gap="xs">
                    <Dhcpv6Fields {...form} />
                  </Stack>
                </Fieldset>
                <RouterFields {...form} />
                <Nat64Field {...form} />
                <TimingFields {...form} />
                <ExitFields {...form} />
              </Stack>
            )}
          </SettingsForm>
        )}
      </EntryPage>
    </LoadState>
  )
}

function RoutesField({ values, update, submitted }: RouterAdvertFieldsProps) {
  return (
    <EntriesField
      legend="Routes"
      entryName="route"
      entries={values.routes}
      onChange={(routes) => update('routes', routes)}
      blank={blankRouterAdvertRoute}
    >
      {(entry, change, isNew) => (
        <Stack gap="xs">
          <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
            <EntryNameField
              label="Destination"
              names={values.routes.map(({ prefix }) => prefix)}
              value={entry.prefix}
              onChange={(prefix) => change({ prefix })}
              isNew={isNew}
              submitted={submitted}
              placeholder="2001:db8:1::/48"
              check={(value) => prefixError(value, true)}
              hint="A network that devices reach through this router, even if another one is their default router."
            />
            <TextField
              label="Valid for (seconds)"
              placeholder="1800"
              value={entry.validLifetime}
              onChange={(validLifetime) => change({ validLifetime })}
              error={lifetimeError(entry.validLifetime)}
              hint="Or infinity."
            />
            <SelectField
              label="Preference"
              options={RA_PREFERENCES}
              empty="Default (medium)"
              value={entry.preference}
              onChange={(preference) => change({ preference })}
              hint="Only matters if several routers offer the same route."
            />
          </SimpleGrid>
          <CheckField
            label="Keep when the router stops"
            value={entry.noRemove}
            onChange={(noRemove) => change({ noRemove })}
            hint="Otherwise, devices are told to forget the route when the service ends."
          />
        </Stack>
      )}
    </EntriesField>
  )
}

function DnsFields(props: RouterAdvertFieldsProps) {
  const { values, update } = props
  return (
    <Fieldset legend="DNS">
      <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
        <NameServersField {...props} />
        <TextField
          label="Use them for (seconds)"
          inputMode="numeric"
          placeholder="automatic"
          value={values.nameServerLifetime}
          onChange={(value) => update('nameServerLifetime', value)}
          error={nameServerLifetimeError(values)}
          hint="With 0, devices stop using them at once."
        />
        <ListField
          label="Search domains"
          placeholder="none"
          value={values.dnssl}
          onChange={(value) => update('dnssl', value)}
          hint="Devices try short names like nas in these domains."
        />
      </SimpleGrid>
    </Fieldset>
  )
}

function RouterFields({ values, update }: RouterAdvertFieldsProps) {
  const lifetime = values.defaultLifetime
  return (
    <Fieldset legend="Router">
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Default router for (seconds)"
            inputMode="numeric"
            placeholder="automatic"
            value={lifetime}
            onChange={(value) => update('defaultLifetime', value)}
            error={lifetime.trim() !== '0' && numberError(lifetime, 4, 9000) && 'Enter 0 or a number from 4 to 9000.'}
            hint="With 0, devices don't use this router for the internet."
          />
          <SelectField
            label="Preference"
            options={RA_PREFERENCES}
            empty="Default (medium)"
            value={values.defaultPreference}
            onChange={(value) => update('defaultPreference', value)}
            hint="Only matters if there are several routers in the network."
          />
          <ListField
            label="Source addresses"
            placeholder="automatic"
            value={values.sourceAddresses}
            onChange={(value) => update('sourceAddresses', value)}
            check={(value) => ipAddressError(value, 'IPv6')}
            hint="Addresses of this interface. With VRRP, enter the virtual one."
          />
          <TextField
            label="MTU"
            inputMode="numeric"
            placeholder="not announced"
            value={values.linkMtu}
            onChange={(value) => update('linkMtu', value)}
            error={numberError(values.linkMtu, 1280, 9000)}
            hint="The largest packet that devices send into this network."
          />
          <TextField
            label="Hop limit"
            inputMode="numeric"
            placeholder="64"
            value={values.hopLimit}
            onChange={(value) => update('hopLimit', value)}
            error={numberError(values.hopLimit, 0, 255)}
            hint="How many routers the packets of the devices may pass. 0 leaves it to the devices."
          />
          <TextField
            label="Captive portal"
            placeholder="none"
            value={values.captivePortal}
            onChange={(value) => update('captivePortal', value)}
            error={quotesError(values.captivePortal)}
            hint="The address of the API of a login page, such as https://portal.example.com/api. Devices then open the page on their own. Older versions of VyOS don't have this option."
          />
        </SimpleGrid>
        <CheckField
          label="Don't send advertisements"
          value={values.noSendAdvert}
          onChange={(value) => update('noSendAdvert', value)}
          hint="Pauses them and keeps all settings."
        />
      </Stack>
    </Fieldset>
  )
}

function Nat64Field({ values, update, submitted }: RouterAdvertFieldsProps) {
  return (
    <OptionalFieldset legend="IPv4 through NAT64" empty={values.nat64Prefixes.length === 0}>
      <EntriesField
        legend="NAT64 prefixes"
        entryName="NAT64 prefix"
        entries={values.nat64Prefixes}
        onChange={(nat64Prefixes) => update('nat64Prefixes', nat64Prefixes)}
        blank={blankRouterAdvertNat64Prefix}
      >
        {(entry, change, isNew) => (
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <EntryNameField
              label="Prefix"
              names={values.nat64Prefixes.map(({ prefix }) => prefix)}
              value={entry.prefix}
              onChange={(prefix) => change({ prefix })}
              isNew={isNew}
              submitted={submitted}
              placeholder="64:ff9b::/96"
              check={nat64PrefixError}
              hint="The prefix that a NAT64 gateway translates to IPv4. Devices without an IPv4 address then reach IPv4 servers through it."
            />
            <TextField
              label="Valid for (seconds)"
              inputMode="numeric"
              placeholder="65528"
              value={entry.validLifetime}
              onChange={(validLifetime) => change({ validLifetime })}
              error={nat64LifetimeError(entry.validLifetime, values.intervalMax)}
            />
          </SimpleGrid>
        )}
      </EntriesField>
    </OptionalFieldset>
  )
}

/** What devices hear from the router when the service ends. */
function ExitFields({ values, update }: RouterAdvertFieldsProps) {
  const { keepOnExit, keepNameServers, keepDnssl } = values
  return (
    <OptionalFieldset legend="When the router stops" empty={!keepOnExit && !keepNameServers && !keepDnssl}>
      <Stack gap="xs">
        <CheckField
          label="Stay the default router"
          value={keepOnExit}
          onChange={(value) => update('keepOnExit', value)}
          hint="Otherwise devices are told to stop using this router. With VRRP, keep it: the other router takes over its address. Older versions of VyOS don't have this option."
        />
        <CheckField
          label="Keep the name servers"
          value={keepNameServers}
          onChange={(value) => update('keepNameServers', value)}
          hint="Otherwise devices are told to forget them. Older versions of VyOS don't have this option."
        />
        <CheckField
          label="Keep the search domains"
          value={keepDnssl}
          onChange={(value) => update('keepDnssl', value)}
          hint="Otherwise devices are told to forget them. Older versions of VyOS don't have this option."
        />
      </Stack>
    </OptionalFieldset>
  )
}

function TimingFields({ values, update }: RouterAdvertFieldsProps) {
  const { intervalMax, intervalMin, reachableTime, retransTimer, noSendInterval } = values
  return (
    <OptionalFieldset
      legend="Timing"
      empty={!noSendInterval && [intervalMax, intervalMin, reachableTime, retransTimer].every((text) => !text)}
    >
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Longest interval (seconds)"
            inputMode="numeric"
            placeholder="600"
            value={intervalMax}
            onChange={(value) => update('intervalMax', value)}
            error={numberError(intervalMax, 4, 1800)}
          />
          <TextField
            label="Shortest interval (seconds)"
            inputMode="numeric"
            placeholder="automatic"
            value={intervalMin}
            onChange={(value) => update('intervalMin', value)}
            error={numberError(intervalMin, 3, 1350)}
          />
          <TextField
            label="Neighbors stay known for (ms)"
            inputMode="numeric"
            placeholder="0"
            value={reachableTime}
            onChange={(value) => update('reachableTime', value)}
            error={numberError(reachableTime, 0, 3600000)}
            hint="Afterwards, devices check whether the neighbor is still there. 0 leaves it to the devices."
          />
          <TextField
            label="Ask for neighbors again after (ms)"
            inputMode="numeric"
            placeholder="0"
            value={retransTimer}
            onChange={(value) => update('retransTimer', value)}
            error={numberError(retransTimer, 0, 4294967295)}
            hint="0 leaves it to the devices."
          />
        </SimpleGrid>
        <CheckField
          label="Don't announce the interval"
          value={noSendInterval}
          onChange={(value) => update('noSendInterval', value)}
          hint="For old devices that are confused by it."
        />
      </Stack>
    </OptionalFieldset>
  )
}
