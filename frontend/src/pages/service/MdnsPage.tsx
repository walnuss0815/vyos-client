import { Checkbox, Fieldset, Group, SimpleGrid, Stack } from '@mantine/core'
import InfoTooltip from '../../components/InfoTooltip'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import SelectField from '../../components/SelectField'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { numberError } from '../../lib/fieldChecks'
import type { QueuedNode } from '../../lib/queuedRows'
import { mdnsConfigToFormValues, mdnsRepeaterFormToOps } from '../../lib/serviceMdnsForm'
import { mdnsRepeaterPath } from '../../lib/serviceMdnsParse'
import { MDNS_IP_VERSIONS, type MdnsRepeaterConfig } from '../../lib/serviceMdnsTypes'

const NAME = 'mDNS repeater'

export default function MdnsPage() {
  const { mdnsRepeater, loaded, isError } = useServiceConfig()

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <ServiceSwitch
        name={NAME}
        path={mdnsRepeaterPath()}
        service={mdnsRepeater}
        start={(onClose) => <MdnsForm config={mdnsRepeater} onClose={onClose} />}
      >
        <MdnsForm config={mdnsRepeater} />
      </ServiceSwitch>
    </LoadState>
  )
}

function MdnsForm({ config, onClose }: { config: QueuedNode<MdnsRepeaterConfig>; onClose?: () => void }) {
  const interfaceNames = useInterfaceNames()

  function interfacesError(interfaces: string[]) {
    // While it is paused, VyOS accepts it without interfaces.
    if (interfaces.length < 2 && !config.disabled) return 'Enter at least two interfaces.'
  }

  return (
    <SettingsForm
      target={NAME}
      saved={mdnsConfigToFormValues(config)}
      committed={mdnsConfigToFormValues(config.committed)}
      toOps={mdnsRepeaterFormToOps}
      onClose={onClose}
    >
      {({ values, update, submitted }) => (
        <Stack gap="sm">
          <Fieldset legend="General">
            <Stack gap="xs">
              <ListField
                label="Interfaces"
                required
                placeholder="eth1, eth2"
                suggestions={interfaceNames}
                value={values.interfaces}
                onChange={(value) => update('interfaces', value)}
                error={submitted && interfacesError(values.interfaces)}
                hint="Devices in these networks find each other's services, such as printers. Every interface needs an address."
              />
              <SimpleGrid cols={2} spacing="xs">
                <SelectField
                  label="IP version"
                  options={MDNS_IP_VERSIONS}
                  empty="Default (both)"
                  value={values.ipVersion}
                  onChange={(value) => update('ipVersion', value)}
                  hint="With both, every interface needs an IPv4 and an IPv6 address."
                />
                <TextField
                  label="Cache entries"
                  inputMode="numeric"
                  placeholder="4096"
                  value={values.cacheEntries}
                  onChange={(value) => update('cacheEntries', value)}
                  error={numberError(values.cacheEntries, 0, 65535)}
                  hint="How many answers are remembered for each interface. 0 turns the cache off."
                />
              </SimpleGrid>
              <Group gap={4}>
                <Checkbox
                  label="Only on the active VRRP router"
                  checked={values.vrrpDisable}
                  onChange={(e) => update('vrrpDisable', e.target.checked)}
                />
                <InfoTooltip text="Skips interfaces where this router is the VRRP backup, so that two routers don't repeat the same traffic." />
              </Group>
            </Stack>
          </Fieldset>
          <Fieldset legend="Filters">
            <Stack gap="xs">
              <ListField
                label="Allowed services"
                placeholder="all"
                value={values.allowServices}
                onChange={(value) => update('allowServices', value)}
                check={(value) => (/^[-_.a-zA-Z0-9]+$/.test(value) ? undefined : 'Enter a service like _ipp._tcp.')}
                hint="Repeats only these services, for example _ipp._tcp for printers."
              />
              <ListField
                label="Additional domains"
                placeholder="none"
                value={values.browseDomains}
                onChange={(value) => update('browseDomains', value)}
                check={(value) =>
                  /^[A-Za-z0-9][-.A-Za-z0-9]*$/.test(value) ? undefined : 'Enter a domain like example.com.'
                }
                hint="Domains to search for services besides local."
              />
            </Stack>
          </Fieldset>
        </Stack>
      )}
    </SettingsForm>
  )
}
