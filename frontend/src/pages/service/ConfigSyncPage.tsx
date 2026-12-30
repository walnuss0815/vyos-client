import { Alert, Anchor, Button, Fieldset, Input, List, Radio, SimpleGrid, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import CheckGroupField from '../../components/CheckGroupField'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import SecretField from '../../components/SecretField'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { useIsSince } from '../../hooks/useIsSince'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { numberError, quotesError, targetError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import type { QueuedNode } from '../../lib/queuedRows'
import {
  APP_TIMEOUT,
  configSyncPath,
  configSyncToOps,
  DEFAULT_TIMEOUT,
  SECTION_GROUPS,
  sectionWarnings,
  VRRP_PAIR_SECTIONS,
  withoutCoveredAreas,
  type ConfigSyncValues,
} from '../../lib/serviceConfigSyncForm'

const NAME = 'Config sync'

export default function ConfigSyncPage() {
  const { configSync, loaded, isError } = useServiceConfig()

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <Text size="sm" mb="md">
        Copies parts of this configuration to a second router, such as the partner in{' '}
        <Anchor component={Link} to="/high-availability/vrrp" inherit>
          High Availability
        </Anchor>
        . VRRP itself is never copied: set it up on both routers.
      </Text>
      <ServiceSwitch
        name={NAME}
        path={configSyncPath()}
        service={configSync}
        start={(onClose) => <ConfigSyncForm config={configSync} onClose={onClose} />}
      >
        <ConfigSyncForm config={configSync} />
      </ServiceSwitch>
    </LoadState>
  )
}

/** "protocols bgp" is "bgp" in the group "Routing". */
const partOf = (section: string) => section.split(' ').slice(1).join(' ') || section
const LABELS = {
  ...Object.fromEntries(
    SECTION_GROUPS.flatMap(({ sections }) => sections).map((section) => [section, partOf(section)]),
  ),
  'qos policy': 'qos policy',
  'qos interface': 'qos interface',
}

const KNOWN = SECTION_GROUPS.flatMap(({ sections }) => sections)

function ConfigSyncForm({ config, onClose }: { config: QueuedNode<ConfigSyncValues>; onClose?: () => void }) {
  const leavesOutAddresses = useIsSince(2026, 11)

  return (
    <SettingsForm<ConfigSyncValues>
      target={NAME}
      saved={config}
      committed={config.committed}
      toOps={configSyncToOps}
      onClose={onClose}
      long
    >
      {(form) => {
        const { values, update, submitted } = form
        const field = fieldOf(form)
        const { address, mode, port, sections, timeout, excludedPaths } = values
        const choose = (next: string[]) => update('sections', withoutCoveredAreas(next))
        // Areas as a whole, and what newer versions of VyOS may add.
        const others = sections.filter((section) => !KNOWN.includes(section))
        const warnings = sectionWarnings(sections, leavesOutAddresses)
        const missingKey = values.key === undefined ? !values.hasKey : !values.key?.trim()

        return (
          <Stack gap="sm">
            <Fieldset legend="Second router">
              <Stack gap="xs">
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <TextField
                    label="Address"
                    required
                    placeholder="192.0.2.2"
                    {...field('address')}
                    error={targetError(address) ?? (submitted && !address.trim() && 'Enter an address.')}
                  />
                  <SecretField
                    label="API key"
                    required
                    {...field('key')}
                    isSet={values.hasKey}
                    path={[...configSyncPath(), 'secondary', 'key']}
                    error={quotesError(values.key ?? '') ?? (submitted && missingKey && 'Enter the key.')}
                    hint="Of the second router. Create one there, on the page of its HTTPS API."
                  />
                  <TextField
                    label="Port"
                    inputMode="numeric"
                    placeholder="443"
                    {...field('port')}
                    error={numberError(port, 1, 65535)}
                  />
                  <TextField
                    label="Give up after (seconds)"
                    inputMode="numeric"
                    placeholder={String(DEFAULT_TIMEOUT)}
                    {...field('timeout')}
                    error={numberError(timeout, 1, 3600)}
                    hint={`If the second router is down, every commit that changes a copied part waits this long. After ${APP_TIMEOUT} seconds, this app reports an error although VyOS applies the commit. 10 is enough for most.`}
                  />
                </SimpleGrid>
                <Alert color="yellow" py="xs">
                  VyOS doesn&apos;t check the certificate of the second router. Someone on the way between the two could
                  read the API key and everything that is copied. Use a direct cable, a separate network or a VPN.
                </Alert>
              </Stack>
            </Fieldset>

            <Radio.Group
              size="xs"
              label="What happens on the second router"
              required
              value={mode}
              onChange={(value) => update('mode', value)}
              error={submitted && !mode && 'Choose one.'}
            >
              <Stack gap="xs" mt={4}>
                <Radio
                  size="xs"
                  value="load"
                  label="The chosen parts become the same as here (load)"
                  description="What only exists on the second router in these parts is deleted there."
                  aria-invalid={(submitted && !mode) || undefined}
                />
                <Radio
                  size="xs"
                  value="set"
                  label="Only add and change (set)"
                  description="What exists there stays. What you delete here is not deleted there, so the two drift apart over time."
                />
              </Stack>
            </Radio.Group>

            <Fieldset legend="What is copied">
              <Stack gap="xs">
                <Button
                  variant="default"
                  size="compact-xs"
                  className="self-start"
                  onClick={() => choose(VRRP_PAIR_SECTIONS)}
                  aria-invalid={(submitted && sections.length === 0) || undefined}
                >
                  Choose what is safe for most VRRP pairs
                </Button>
                <Text size="xs" c="dimmed">
                  Rules name interfaces, so both routers need interfaces with the same names. Rules with an address of
                  only one router don&apos;t fit the other one: use groups with the addresses of both, or the shared
                  address.
                </Text>
                {submitted && sections.length === 0 && <Input.Error size="xs">Choose at least one part.</Input.Error>}
                {warnings.length > 0 && (
                  <Alert color="red" py="xs" title="These parts can cut off the second router or your network">
                    <List size="sm" spacing={4} listStyleType="disc">
                      {warnings.map((warning) => (
                        <List.Item key={warning}>{warning}</List.Item>
                      ))}
                    </List>
                  </Alert>
                )}
                {others.length > 0 && (
                  <CheckGroupField
                    label="Everything in"
                    options={others}
                    value={others}
                    onChange={(value) => choose([...sections.filter((section) => KNOWN.includes(section)), ...value])}
                    hint="VyOS copies the whole area, because none of its parts is chosen. Choose a part below to copy only that."
                  />
                )}
                {SECTION_GROUPS.map(({ title, sections: options, rare }) => {
                  const chosen = sections.filter((section) => options.includes(section))
                  const group = (
                    <CheckGroupField
                      key={title}
                      label={rare ? 'Copy' : title}
                      options={options}
                      labels={LABELS}
                      value={chosen}
                      onChange={(value) =>
                        choose([...sections.filter((section) => !options.includes(section)), ...value])
                      }
                    />
                  )
                  return rare ? (
                    <OptionalFieldset key={title} legend={title} empty={chosen.length === 0} folded="Not copied">
                      {group}
                    </OptionalFieldset>
                  ) : (
                    group
                  )
                })}
                <OptionalFieldset legend="Leave out" empty={excludedPaths.length === 0} folded="Nothing">
                  <ListField
                    label="Paths that are not copied"
                    placeholder="interfaces ethernet vif address"
                    {...field('excludedPaths')}
                    check={quotesError}
                    hint="Paths of the configuration without the names of entries: interfaces ethernet vif address stands for the addresses of all VLANs."
                  />
                </OptionalFieldset>
              </Stack>
            </Fieldset>

            <Alert color="yellow" py="xs" title="Look at the second router after the first commit">
              VyOS copies all chosen parts when a commit changes something in one of them, not right away. The commit
              here succeeds even if the second router can&apos;t be reached or refuses the changes, and this app
              can&apos;t show it. The second router doesn&apos;t save what it gets: save its configuration there, or it
              is gone after a reboot.
            </Alert>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}
