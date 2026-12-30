import { Alert, Anchor, Fieldset, SimpleGrid, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import CheckField from '../../components/CheckField'
import EntriesField from '../../components/EntriesField'
import EntryNameField from '../../components/EntryNameField'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import SecretField from '../../components/SecretField'
import SelectField from '../../components/SelectField'
import OpenPortNote from '../../components/service/OpenPortNote'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import SuggestField from '../../components/SuggestField'
import TextField from '../../components/TextField'
import { useIsSince } from '../../hooks/useIsSince'
import { useOwnAddresses } from '../../hooks/useOwnAddresses'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { ipAddressError, numberError, quotesError, targetError } from '../../lib/fieldChecks'
import { fileAddress } from '../../lib/filePaths'
import { fieldOf, type FormState } from '../../lib/formFields'
import type { QueuedNode } from '../../lib/queuedRows'
import {
  appendDomainError,
  DEFAULT_PROXY_PORT,
  hasNoParent,
  isOpenToInternet,
  isTransparent,
  mimeTypeError,
  newListen,
  newPeer,
  peerAddressTwice,
  safePortError,
  sslPortError,
  WEBPROXY_MIME_TYPES,
  webproxyPath,
  webproxyToOps,
  type CachePeer,
  type WebproxyValues,
} from '../../lib/serviceWebproxyForm'
import { MASK_PLACEHOLDER } from '../../lib/masking'

const NAME = 'Web proxy'
const ACCESS_LOG = '/var/log/squid/access.log'

export default function WebproxyPage() {
  const { webproxy, loaded, isError } = useServiceConfig()

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <Text size="sm" mb="md">
        Devices fetch websites through the router, which can block, limit and log them. Nearly all websites are encrypted
        today: of those, the proxy only sees the name, and only on devices that are set to use it. To block domains for
        all devices, better use an{' '}
        <Anchor component={Link} to="/service/dns-forwarding/records" inherit>
          own domain in DNS forwarding
        </Anchor>{' '}
        or a{' '}
        <Anchor component={Link} to="/firewall/groups" inherit>
          domain group in the firewall
        </Anchor>
        .
      </Text>
      <ServiceSwitch
        name={NAME}
        path={webproxyPath()}
        service={webproxy}
        start={(onClose) => <ProxyForm config={webproxy} onClose={onClose} />}
      >
        {webproxy.committed.enabled && !webproxy.committed.noAccessLog && (
          <Text size="sm">
            Who opened what is in{' '}
            <Anchor component={Link} to={fileAddress(ACCESS_LOG)} inherit>
              {ACCESS_LOG}
            </Anchor>
            .
          </Text>
        )}
        <ProxyForm config={webproxy} />
      </ServiceSwitch>
      {webproxy.queued === 'deleted' && (
        <Text size="sm" mt="md">
          The commit will take about half a minute: the proxy waits that long before it stops.
        </Text>
      )}
    </LoadState>
  )
}

type Form = FormState<WebproxyValues>

function ProxyForm({ config, onClose }: { config: QueuedNode<WebproxyValues>; onClose?: () => void }) {
  return (
    <SettingsForm<WebproxyValues>
      target={NAME}
      saved={config}
      committed={config.committed}
      toOps={webproxyToOps}
      onClose={onClose}
      long
    >
      {(form) => (
        <Stack gap="sm">
          <ListenFields {...form} />
          <LoginFields {...form} />
          <BlockFields {...form} />
          <CacheFields {...form} />
          <PeerFields {...form} saved={config.peers} />
          <OtherFields {...form} />
        </Stack>
      )}
    </SettingsForm>
  )
}

function ListenFields({ values, update, submitted }: Form) {
  const ownAddresses = useOwnAddresses()
  const { listen, defaultPort, method } = values
  const port = defaultPort.trim() || DEFAULT_PROXY_PORT
  const who = method ? 'Everyone with a login' : 'There is no login: everyone who reaches the proxy'
  const redirectPort = listen.find(({ disableTransparent }) => !disableTransparent)?.port.trim() || port

  return (
    <>
      <EntriesField
        legend="Where devices reach the proxy"
        entryName="address"
        entries={listen}
        onChange={(value) => update('listen', value)}
        blank={newListen}
        error={submitted && listen.length === 0 && 'Add at least one address.'}
      >
        {(entry, change, isNew) => {
          const address = entry.address.trim()
          const isTwice = listen.filter((other) => other.address.trim() === address).length > 1
          return (
            <Stack gap="xs">
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <SuggestField
                  label="Address"
                  required={isNew}
                  disabled={!isNew}
                  placeholder="192.168.1.1"
                  suggestions={ownAddresses}
                  value={entry.address}
                  onChange={(address) => change({ address })}
                  error={
                    address
                      ? isTwice
                        ? 'Already in the list.'
                        : isNew && ipAddressError(address)
                      : submitted && 'Enter an address.'
                  }
                  hint="An address of the router in your own network. VyOS doesn't check it: with a wrong one, the proxy just can't be reached."
                />
                <TextField
                  label="Port"
                  inputMode="numeric"
                  placeholder={port}
                  value={entry.port}
                  onChange={(port) => change({ port })}
                  error={numberError(entry.port, 1025, 65535)}
                />
              </SimpleGrid>
              <CheckField
                label="Transparent"
                value={!entry.disableTransparent}
                onChange={(transparent) => change({ disableTransparent: !transparent })}
                hint="For traffic that a NAT rule sends here without the devices knowing. Devices that are set to use the proxy can't use a transparent address."
              />
            </Stack>
          )
        }}
      </EntriesField>
      {isTransparent(values) && (
        <Alert color="yellow" py="xs">
          Nothing arrives at a transparent address on its own. Add a rule under{' '}
          <Anchor component={Link} to="/nat/destination" inherit>
            NAT &gt; Destination
          </Anchor>{' '}
          for TCP port 80 from your network with a redirect to port {redirectPort}. Leave out port 443: the proxy can&apos;t
          read encrypted websites, so they would stop working.
        </Alert>
      )}
      {isOpenToInternet(values) && (
        <Alert color="red" py="xs">
          The proxy also listens on an address that the internet may reach. Strangers look for open proxies and use them
          for attacks in your name. Only use addresses in your own network, or block the port in the firewall.
        </Alert>
      )}
      <OpenPortNote everywhere={false}>
        {`${who} can get through it to whatever the router reaches, also to services of the router itself, such as its HTTPS API. Firewall rules for forwarded traffic don't apply.`}
      </OpenPortNote>
    </>
  )
}

function LoginFields({ values, update, submitted }: Form) {
  const field = fieldOf({ values, update })
  const { method, bindDn, isSet, password } = values
  const isPasswordHidden = useIsSince(2026, 11)
  const hasPassword = password === undefined ? isSet.password : !!password
  const missing = (value: string, error: string) => submitted && !value.trim() && error

  return (
    <OptionalFieldset legend="Login" empty={!method} folded="Everyone can use the proxy">
      <Stack gap="xs">
        <SelectField
          label="Check user names with"
          options={['ldap']}
          labels={{ ldap: 'an LDAP server, such as Active Directory' }}
          empty="Nothing: no login"
          {...field('method')}
          error={
            method && isTransparent(values) && 'Only works without transparent addresses: devices have to know the proxy.'
          }
        />
        {method && (
          <>
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="LDAP server"
                required
                placeholder="ldap.example.com"
                {...field('server')}
                error={targetError(values.server) ?? missing(values.server, 'Enter a server.')}
              />
              <TextField
                label="LDAP port"
                inputMode="numeric"
                placeholder="389"
                {...field('ldapPort')}
                error={numberError(values.ldapPort, 1, 65535)}
              />
              <TextField
                label="Base DN"
                required
                placeholder="ou=people,dc=example,dc=com"
                {...field('baseDn')}
                error={quotesError(values.baseDn) ?? missing(values.baseDn, 'Enter the base DN.')}
                hint="Where the users are in the directory."
              />
              <TextField
                label="User attribute"
                placeholder="uid"
                {...field('userAttribute')}
                error={quotesError(values.userAttribute)}
                hint="The part in front of the base DN that has the user name, unless there is a filter."
              />
              <TextField
                label="Search filter"
                placeholder="none"
                {...field('filter')}
                error={quotesError(values.filter)}
                hint="Finds users anywhere below the base DN. %s stands for the user name: (sAMAccountName=%s) for Active Directory."
              />
              <TextField
                label="Realm"
                placeholder="none"
                {...field('realm')}
                error={quotesError(values.realm)}
                hint="A name that browsers show when they ask for the login."
              />
              <TextField
                label="Search as (bind DN)"
                placeholder="anonymous"
                {...field('bindDn')}
                error={
                  quotesError(bindDn) ??
                  (submitted && hasPassword && !bindDn.trim() && 'Enter the name that belongs to the password.')
                }
                hint="An account that may search the directory, if the server doesn't allow it without a login."
              />
              <SecretField
                label="Password"
                placeholder="none"
                {...field('password')}
                isSet={isSet.password}
                path={webproxyPath('authentication', 'ldap', 'password')}
                error={
                  quotesError(password ?? '') ??
                  (submitted && bindDn.trim() !== '' && !hasPassword && 'Enter the password of this account.')
                }
                hint={`Of the account that searches.${isPasswordHidden ? '' : ' In this version of VyOS, everyone who can log in to the router can see it in the list of processes.'}`}
              />
            </SimpleGrid>
            <CheckField
              label="Encrypt the connection to the LDAP server"
              {...field('startTls')}
              hint="With StartTLS on the port above. LDAPS on port 636 is not possible."
            />
            <Alert color="yellow" py="xs">
              Browsers send the user name and password to the proxy without encryption. Others in the same network could
              read them{values.startTls ? '' : ', and the ones the router sends to the LDAP server, too'}.
            </Alert>
            <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
              <TextField
                label="Remember for (minutes)"
                inputMode="numeric"
                placeholder="60"
                {...field('loginMinutes')}
                error={numberError(values.loginMinutes, 1, 600)}
                hint="How long the proxy doesn't ask the LDAP server again."
              />
              <TextField
                label="Checks at once"
                inputMode="numeric"
                placeholder="5"
                {...field('helpers')}
                error={numberError(values.helpers, 1, 500)}
              />
              <SelectField label="LDAP version" options={['2', '3']} empty="Default (3)" {...field('ldapVersion')} />
            </SimpleGrid>
            <CheckField
              label="Keep the connection to the LDAP server open"
              {...field('persistent')}
              hint="VyOS stores this, but doesn't use it."
            />
          </>
        )}
      </Stack>
    </OptionalFieldset>
  )
}

function BlockFields({ values, update }: Form) {
  const field = fieldOf({ values, update })
  const { blockedDomains, blockedTypes, maxReply, safePorts, sslPorts } = values
  return (
    <OptionalFieldset
      legend="Block and allow"
      empty={[blockedDomains, blockedTypes, safePorts, sslPorts].every((list) => list.length === 0) && !maxReply}
      folded="Everything on the usual ports is allowed"
    >
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <ListField
            label="Blocked domains"
            placeholder=".example.com"
            {...field('blockedDomains')}
            check={(domain) => (/\s/.test(domain) ? "Can't contain spaces." : quotesError(domain))}
            hint="With a dot in front, everything below the domain too. Also works for encrypted websites. The URL filter has more options."
          />
          <ListField
            label="Blocked kinds of files"
            placeholder="application/zip"
            suggestions={WEBPROXY_MIME_TYPES}
            {...field('blockedTypes')}
            check={mimeTypeError}
            hint="Only works for unencrypted websites."
          />
          <TextField
            label="Largest download (kB)"
            inputMode="numeric"
            placeholder="unlimited"
            {...field('maxReply')}
            error={numberError(maxReply, 1, 100000)}
            hint="Only works for unencrypted websites."
          />
        </SimpleGrid>
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <ListField
            label="More ports for encrypted websites"
            placeholder="8443"
            {...field('sslPorts')}
            check={sslPortError}
            hint="Without them, only 443 works. A browser that uses the proxy needs the port of this app here, if it is another one."
          />
          <ListField
            label="More ports for other websites"
            placeholder="81"
            {...field('safePorts')}
            check={safePortError}
            hint="All above 1024 and a few usual ones such as 80 are always allowed."
          />
        </SimpleGrid>
        {values.method && (
          <Text size="xs" c="dimmed">
            Users with a login can use all ports, whatever is entered here.
          </Text>
        )}
      </Stack>
    </OptionalFieldset>
  )
}

function CacheFields({ values, update }: Form) {
  const field = fieldOf({ values, update })
  const { cacheSize, memorySize, minObject, maxObject, uncachedDomains } = values
  return (
    <OptionalFieldset
      legend="Cache"
      empty={[cacheSize, memorySize, minObject, maxObject].every((text) => !text) && uncachedDomains.length === 0}
      folded="100 MB on the disk and 20 MB in memory"
    >
      <Stack gap="xs">
        <Text size="xs" c="dimmed">
          Keeps pages and files for the next device that asks. It only works for unencrypted websites, so it rarely helps
          today.
        </Text>
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="On the disk (MB)"
            inputMode="numeric"
            placeholder="100"
            {...field('cacheSize')}
            error={numberError(cacheSize, 0, 4294967295)}
            hint="0 switches it off."
          />
          <TextField
            label="In memory (MB)"
            inputMode="numeric"
            placeholder="20"
            {...field('memorySize')}
            error={numberError(memorySize, 1, 100000)}
          />
          <TextField
            label="Smallest file (kB)"
            inputMode="numeric"
            placeholder="none"
            {...field('minObject')}
            error={numberError(minObject, 1, 100000)}
          />
          <TextField
            label="Largest file (kB)"
            inputMode="numeric"
            placeholder="4096"
            {...field('maxObject')}
            error={numberError(maxObject, 1, 1000000)}
          />
          <ListField
            label="Never keep pages of"
            placeholder=".example.com"
            {...field('uncachedDomains')}
            check={(domain) => (/\s/.test(domain) ? "Can't contain spaces." : quotesError(domain))}
            hint="With a dot in front, everything below the domain too."
          />
        </SimpleGrid>
      </Stack>
    </OptionalFieldset>
  )
}

function PeerFields({ values, update, submitted, saved }: Form & { saved: CachePeer[] }) {
  const { peers } = values
  return (
    <OptionalFieldset legend="Other proxies" empty={peers.length === 0} folded="The proxy asks the websites itself">
      <Stack gap="xs">
        {hasNoParent(values) && (
          <Alert color="yellow" py="xs">
            With other proxies, VyOS doesn&apos;t ask websites directly anymore. Without a parent, no website works.
          </Alert>
        )}
        <EntriesField
          legend="Get websites from"
          entryName="proxy"
          entries={peers}
          onChange={(value) => update('peers', value)}
          blank={newPeer}
        >
          {(peer, change, isNew) => (
            <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
              <EntryNameField
                names={peers.map(({ name }) => name)}
                value={peer.name}
                onChange={(name) => change({ name })}
                isNew={isNew}
                submitted={submitted}
                placeholder="head-office"
                check={(name) => /[\s'"]/.test(name) && "Can't contain spaces or quotes."}
              />
              <TextField
                label="Address"
                required
                placeholder="proxy.example.com"
                value={peer.address}
                onChange={(address) => change({ address })}
                error={
                  targetError(peer.address) ??
                  (peerAddressTwice(peer, peers)
                    ? 'Already in the list. The proxy would not start.'
                    : submitted && !peer.address.trim() && 'Enter an address.')
                }
              />
              <TextField
                label="Port"
                inputMode="numeric"
                placeholder="3128"
                value={peer.httpPort}
                onChange={(httpPort) => change({ httpPort })}
                error={numberError(peer.httpPort, 1025, 65535)}
              />
              <SelectField
                label="Role"
                options={['parent', 'sibling', 'multicast']}
                labels={{
                  parent: 'parent: gets what it does not have',
                  sibling: 'sibling: only gives what it has',
                  multicast: 'multicast: a group of proxies',
                }}
                empty="Default (parent)"
                value={peer.type}
                onChange={(type) => change({ type })}
              />
              <TextField
                label="ICP port"
                inputMode="numeric"
                placeholder="off"
                value={peer.icpPort}
                onChange={(icpPort) => change({ icpPort })}
                error={numberError(peer.icpPort, 1, 65535)}
                hint="To ask the other proxy first whether it has a page. Usually 3130."
              />
              <TextField
                label="Options"
                placeholder="no-query default"
                value={peer.options}
                onChange={(options) => change({ options })}
                error={
                  quotesError(peer.options) ??
                  (peer.options.includes(MASK_PLACEHOLDER) &&
                    peer.options !== saved.find(({ name }) => name === peer.name)?.options &&
                    'Enter the login again, or remove it.')
                }
                hint="Options of cache_peer in Squid, separated by spaces. They replace the usual ones. The password in login=user:password is hidden afterwards."
              />
            </SimpleGrid>
          )}
        </EntriesField>
      </Stack>
    </OptionalFieldset>
  )
}

function OtherFields({ values, update }: Form) {
  const ownAddresses = useOwnAddresses()
  const field = fieldOf({ values, update })
  const { defaultPort, outgoingAddress, appendDomain, noAccessLog } = values
  return (
    <Fieldset legend="Other">
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
          <TextField
            label="Default port"
            inputMode="numeric"
            placeholder={DEFAULT_PROXY_PORT}
            {...field('defaultPort')}
            error={numberError(defaultPort, 1025, 65535)}
            hint="For addresses above without a port."
          />
          <SuggestField
            label="Outgoing address"
            placeholder="automatic"
            suggestions={ownAddresses}
            {...field('outgoingAddress')}
            error={ipAddressError(outgoingAddress)}
            hint="The address of the router that websites see. It has to be on an interface already."
          />
          <TextField
            label="Domain for short names"
            placeholder=".example.com"
            {...field('appendDomain')}
            error={appendDomainError(appendDomain)}
            hint="Goes behind names without a dot, so that http://nas opens nas.example.com."
          />
        </SimpleGrid>
        <CheckField
          label="Don't log who opens what"
          value={noAccessLog}
          onChange={field('noAccessLog').onChange}
          hint={`Otherwise ${ACCESS_LOG} has every request with the address of the device.`}
        />
      </Stack>
    </Fieldset>
  )
}
