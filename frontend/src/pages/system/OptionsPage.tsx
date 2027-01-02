import { Alert, SimpleGrid, Stack } from '@mantine/core'
import CheckField from '../../components/CheckField'
import EntriesField from '../../components/EntriesField'
import EntryNameField from '../../components/EntryNameField'
import InterfaceField from '../../components/InterfaceField'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import NameValuesField from '../../components/NameValuesField'
import SecretField from '../../components/SecretField'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import SettingsForm from '../../components/SettingsForm'
import SuggestField from '../../components/SuggestField'
import { Columns, OptionGroup, Risk } from '../../components/system/OptionGroup'
import TextField from '../../components/TextField'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { ipAddressError, numberError, quotesError } from '../../lib/fieldChecks'
import { fieldOf, type FormState } from '../../lib/formFields'
import type { QueuedNode } from '../../lib/queuedRows'
import {
  autoNumberError,
  CONSOLE_SPEEDS,
  cpuListError,
  KEYBOARD_LAYOUTS,
  LCD_MODELS,
  parseSystemOptions,
  PERFORMANCE_PROFILES,
  proxyErrors,
  systemOptionsToOps,
  type SystemOptions,
} from '../../lib/systemOptionsForm'

const RESTART = 'Only works after a restart. Save the configuration before.'
const KERNEL_RESTART = 'Only works after a restart, except the WireGuard messages. Save the configuration before.'

export default function OptionsPage() {
  const { node, loaded, isError } = useQueuedConfig('system')

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load system configuration.">
      <Section title="Settings" help="Most routers don't need any of these.">
        <Options options={node(parseSystemOptions, ['system'])} />
      </Section>
    </LoadState>
  )
}

function Options({ options }: { options: QueuedNode<SystemOptions> }) {
  return (
    <SettingsForm<SystemOptions>
      target="System options"
      long
      saved={options}
      committed={options.committed}
      toOps={systemOptionsToOps}
    >
      {(form) => (
        <Stack gap="sm">
          <GeneralFields {...form} />
          <FailureFields {...form} />
          <ConnectionFields {...form} saved={options} />
          <ConsoleFields {...form} committedConsoles={options.committed.consoleDevices.map(({ name }) => name)} />
          <LogFields {...form} />
          <PerformanceFields {...form} />
          <KernelFields {...form} saved={options} />
          <CpuFields {...form} saved={options} />
          <SysctlFields {...form} />
        </Stack>
      )}
    </SettingsForm>
  )
}

type Form = FormState<SystemOptions>

function GeneralFields({ values, update, hasField }: Form) {
  const field = fieldOf({ values, update, hasField })
  const { keyboardLayout, timeFormat, ctrlAltDelete, startupBeep, noUsbSuspend, resizeRoot } = values
  return (
    <OptionGroup
      legend="Keyboard, time and start"
      values={[keyboardLayout, timeFormat, ctrlAltDelete, startupBeep, noUsbSuspend, resizeRoot]}
    >
      <Columns>
        <SelectField
          label="Keyboard layout"
          options={KEYBOARD_LAYOUTS}
          empty="Default (us)"
          {...field('keyboardLayout')}
          hint="Of a keyboard at the router itself."
        />
        <SelectField
          label="Time on the command line"
          options={['12-hour', '24-hour']}
          empty="Default (12-hour)"
          {...field('timeFormat')}
        />
        <SelectField
          label="Ctrl+Alt+Del"
          options={['ignore', 'reboot', 'poweroff']}
          empty="Default (ignore)"
          {...field('ctrlAltDelete')}
          hint="Everybody at the keyboard can press this, also without signing in."
        />
      </Columns>
      <CheckField label="Beep when the router is ready" {...field('startupBeep')} />
      <CheckField
        label="Never suspend USB devices"
        {...field('noUsbSuspend')}
        hint="For devices such as modems that stop working after a while."
      />
      <CheckField
        label="Use the whole disk after it was enlarged"
        {...field('resizeRoot')}
        hint="For virtual machines. VyOS checks it each time it starts."
      />
      {resizeRoot && (
        <Risk danger>
          At each start, VyOS can change the partitions of the disk: if that is interrupted, the router may not start
          any more. Have a backup of the configuration.
        </Risk>
      )}
    </OptionGroup>
  )
}

function FailureFields({ values, update, hasField }: Form) {
  const field = fieldOf({ values, update, hasField })
  const { rebootOnPanic, rebootOnUpgradeFailure, watchdog, kdump, kdumpMemory, kdumpPath } = values
  return (
    <OptionGroup legend="After a failure" values={[rebootOnPanic, rebootOnUpgradeFailure, watchdog, kdump]}>
      <CheckField
        label="Restart after a kernel panic"
        {...field('rebootOnPanic')}
        hint="After 60 seconds. Otherwise, the router stands still until somebody restarts it."
      />
      <Columns>
        <TextField
          label="Back to the old version after (minutes)"
          inputMode="numeric"
          placeholder="never"
          {...field('rebootOnUpgradeFailure')}
          error={numberError(rebootOnUpgradeFailure, 5, 30)}
          hint="If the configuration can't be loaded after an update, the router starts the version from before."
        />
      </Columns>
      <CheckField
        label="Restart when the system hangs (watchdog)"
        {...field('watchdog')}
        hint="A timer in the hardware restarts the router when VyOS stops answering."
      />
      {watchdog && (
        <>
          <Risk>With a time that is too short, a router that is only busy restarts, again and again.</Risk>
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <SuggestField
              label="Driver"
              placeholder="automatic"
              suggestions={['softdog', 'iTCO_wdt', 'sp5100_tco', 'ipmi_watchdog', 'i6300esb']}
              {...field('watchdogModule')}
              error={
                !/^[-\w]*$/.test(values.watchdogModule.trim()) && 'Use only letters, digits, - and _.'
              }
              hint="Needed if the router has found no watchdog itself. softdog works without hardware, but not if the kernel hangs."
            />
            <TextField
              label="Restart after (seconds)"
              inputMode="numeric"
              placeholder="10"
              {...field('watchdogTimeout')}
              error={numberError(values.watchdogTimeout, 1, 65535)}
            />
            <TextField
              label="When shutting down, after (seconds)"
              inputMode="numeric"
              placeholder="120"
              {...field('watchdogShutdown')}
              error={numberError(values.watchdogShutdown, 60, 65535)}
            />
            <TextField
              label="When restarting, after (seconds)"
              inputMode="numeric"
              placeholder="120"
              {...field('watchdogReboot')}
              error={numberError(values.watchdogReboot, 60, 65535)}
            />
          </SimpleGrid>
        </>
      )}
      <CheckField
        label="Save the memory after a kernel panic (kdump)"
        {...field('kdump')}
        hint="For the search for bugs in the kernel. Reserves memory, and works after a restart."
      />
      {kdump && (
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Reserved memory (MB)"
            placeholder="auto"
            {...field('kdumpMemory')}
            error={autoNumberError(kdumpMemory, 128n, 1048576n)}
          />
          <TextField
            label="Directory"
            placeholder="/var/crash"
            {...field('kdumpPath')}
            error={
              quotesError(kdumpPath) ??
              (kdumpPath.trim() && !kdumpPath.trim().startsWith('/') && 'Enter the whole path, such as /var/crash.')
            }
            hint="Has to exist on the router."
          />
        </SimpleGrid>
      )}
    </OptionGroup>
  )
}

function ConnectionFields({ values, update, hasField, saved }: Form & { saved: SystemOptions }) {
  const field = fieldOf({ values, update, hasField })
  const { proxyUrl, proxyPort, proxyUsername, proxyPassword, httpAddress, httpInterface, sshAddress, sshInterface, isSet } =
    values
  const errors = proxyErrors(values, saved.proxyUrl)
  return (
    <OptionGroup
      legend="Connections of the router itself"
      values={[
        proxyUrl,
        proxyPort,
        proxyUsername,
        proxyPassword !== undefined || isSet.proxyPassword,
        httpAddress,
        httpInterface,
        sshAddress,
        sshInterface,
      ]}
    >
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="Proxy"
          placeholder="none"
          {...field('proxyUrl')}
          error={errors.url}
          hint="For downloads that are started on the command line, such as updates."
        />
        <TextField
          label="Proxy port"
          inputMode="numeric"
          placeholder="3128"
          {...field('proxyPort')}
          error={numberError(proxyPort, 1, 65535) ?? errors.port}
        />
        <TextField
          label="Proxy user name"
          placeholder="none"
          {...field('proxyUsername')}
          error={quotesError(proxyUsername) ?? errors.username}
        />
        <SecretField
          label="Proxy password"
          placeholder="none"
          {...field('proxyPassword')}
          isSet={isSet.proxyPassword}
          path={['system', 'proxy', 'password']}
          error={(proxyPassword && quotesError(proxyPassword)) || errors.password}
          hint="All users of the command line can read it."
        />
        <TextField
          label="Source address for HTTP"
          placeholder="automatic"
          {...field('httpAddress')}
          error={
            ipAddressError(httpAddress) ??
            (httpAddress.trim() && httpInterface.trim() && 'Enter either an address or an interface.')
          }
          hint="The address of the router that downloads with HTTP use. Has to be set on an interface."
        />
        <InterfaceField label="Interface for HTTP" placeholder="automatic" {...field('httpInterface')} />
        <TextField
          label="Source address for SSH"
          placeholder="automatic"
          {...field('sshAddress')}
          error={ipAddressError(sshAddress)}
          hint="For connections from the router to others. With an interface, the address has to be set on it."
        />
        <InterfaceField label="Interface for SSH" placeholder="automatic" {...field('sshInterface')} />
      </SimpleGrid>
    </OptionGroup>
  )
}

function ConsoleFields({ values, update, submitted, hasField, committedConsoles }: Form & { committedConsoles: string[] }) {
  const field = fieldOf({ values, update, hasField })
  const { consoleDevices, consolePowersave, lcdModel, lcdDevice } = values
  const kernelDevices = consoleDevices.filter((device) => device.kernel).length
  return (
    <OptionGroup legend="Console and display" values={[consoleDevices, consolePowersave, lcdModel, lcdDevice]}>
      <EntriesField
        legend="Serial consoles"
        entryName="serial console"
        entries={consoleDevices}
        onChange={field('consoleDevices').onChange}
        blank={() => ({ name: '', speed: '', kernel: false })}
      >
        {(device, change, isNew) => (
          <Stack gap="xs">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <EntryNameField
                label="Port"
                names={consoleDevices.map((other) => other.name)}
                value={device.name}
                onChange={(name) => change({ name })}
                isNew={isNew}
                submitted={submitted}
                placeholder="ttyS0"
                hint="You can sign in here without a network. A change ends the sessions."
                check={(name) =>
                  !/^(ttyS\d+|ttyAMA\d+|hvc\d+|usb\d+b.*)$/.test(name) && 'Enter a port like ttyS0, hvc0 or usb0b1.2p1.0.'
                }
              />
              <SelectField
                label="Speed (baud)"
                options={CONSOLE_SPEEDS}
                empty={device.name.startsWith('hvc') ? 'Default (38400)' : 'Default (115200)'}
                value={device.speed}
                onChange={(speed) => change({ speed })}
              />
            </SimpleGrid>
            <CheckField
              label="Show the messages of the kernel"
              value={device.kernel}
              onChange={(kernel) => change({ kernel })}
              hidden={!hasField(device, 'kernel')}
              hint="Also while the router starts. Only one ttyS or ttyAMA port can have this."
            />
            {device.kernel && (kernelDevices > 1 || !/^tty(S|AMA)/.test(device.name.trim() || 'ttyS')) && (
              <Risk>VyOS will reject this: only one port can have it, and only a ttyS or ttyAMA port.</Risk>
            )}
          </Stack>
        )}
      </EntriesField>
      {committedConsoles.some((name) => !consoleDevices.some((device) => device.name === name)) && (
        <Alert color="red" py="xs">
          You removed a serial console. Keep the one that you would need if the network fails.
        </Alert>
      )}
      <CheckField label="Switch the screen off after 15 minutes" {...field('consolePowersave')} />
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SelectField
          label="Display"
          options={LCD_MODELS}
          empty="None"
          {...field('lcdModel')}
          error={lcdDevice.trim() && !lcdModel && 'Choose the model.'}
          hint="A small LCD at the front of some devices."
        />
        <TextField
          label="Port of the display"
          placeholder="ttyS1"
          {...field('lcdDevice')}
          error={
            /^(ttyS\d+|usb\d+b.*)?$/.test(lcdDevice.trim())
              ? lcdModel && lcdModel !== 'sdec' && !lcdDevice.trim() && 'Needed for this model.'
              : 'Enter a port like ttyS1 or usb0b1.2p1.0.'
          }
        />
      </SimpleGrid>
    </OptionGroup>
  )
}

function LogFields({ values, update, hasField }: Form) {
  const field = fieldOf({ values, update, hasField })
  const { messagesSize, messagesCount, atopSize, atopCount } = values
  const size = (label: string, key: 'messagesSize' | 'atopSize', placeholder: string) => (
    <TextField
      label={label}
      inputMode="numeric"
      placeholder={placeholder}
      {...field(key)}
      error={numberError(values[key], 1, 1024)}
      hint="When a file is this big, a new one is started."
    />
  )
  const count = (label: string, key: 'messagesCount' | 'atopCount') => (
    <TextField
      label={label}
      inputMode="numeric"
      placeholder="10"
      {...field(key)}
      error={numberError(values[key], 1, 100)}
      hint="The oldest one is deleted when there are more."
    />
  )
  return (
    <OptionGroup legend="Size of the log files" values={[messagesSize, messagesCount, atopSize, atopCount]}>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        {size('System log (MB)', 'messagesSize', '1')}
        {count('Old system logs', 'messagesCount')}
        {size('Process log atop (MB)', 'atopSize', '10')}
        {count('Old process logs', 'atopCount')}
      </SimpleGrid>
    </OptionGroup>
  )
}

function PerformanceFields({ values, update, hasField }: Form) {
  const field = fieldOf({ values, update, hasField })
  const { performance, noPowerSaving, amdPstate, qat, shmmax, maxMapCount } = values
  return (
    <OptionGroup legend="Performance" values={[performance, noPowerSaving, amdPstate, qat, shmmax, maxMapCount]}>
      <ListField
        label="Tune for"
        placeholder="nothing special"
        suggestions={PERFORMANCE_PROFILES}
        {...field('performance')}
        check={(value) => (PERFORMANCE_PROFILES.includes(value) ? undefined : 'Choose one from the list.')}
        hint="Profiles that change many settings of the system at once. If two of them differ, the last one counts."
      />
      <CheckField
        label="Keep the CPU awake"
        {...field('noPowerSaving')}
        hint="Answers faster, but needs more power and gets warmer. Works after a restart."
      />
      <CheckField
        label="Encrypt with Intel QuickAssist"
        {...field('qat')}
        hint="Only for routers with this hardware: VyOS rejects it on others. IPsec tunnels are interrupted for a moment."
      />
      <Columns>
        <SelectField
          label="Clock of AMD CPUs"
          options={['active', 'passive', 'guided']}
          empty="Default"
          {...field('amdPstate')}
          hint="Who decides about it: the CPU (active), the system (passive) or both. Only for Ryzen and Epyc, after a restart."
        />
        <TextField
          label="Shared memory (bytes)"
          placeholder="auto"
          {...field('shmmax')}
          error={autoNumberError(shmmax, 8589934592n, 18446744073709551615n)}
          hint="The biggest block that programs can share."
        />
        <TextField
          label="Memory areas"
          placeholder="auto"
          {...field('maxMapCount')}
          error={autoNumberError(maxMapCount, 65530n, 2147483647n)}
          hint="How many a program can have."
        />
      </Columns>
    </OptionGroup>
  )
}

function KernelFields({ values, update, hasField, saved }: Form & { saved: SystemOptions }) {
  const field = fieldOf({ values, update, hasField })
  const { noMitigations, fips, noMce, noSoftlockup, noNmiWatchdog, noHpet, quiet, debugWireguard } = values
  return (
    <OptionGroup
      legend="Kernel"
      help={KERNEL_RESTART}
      values={[noMitigations, fips, noMce, noSoftlockup, noNmiWatchdog, noHpet, quiet, debugWireguard]}
      restart={{
        text: KERNEL_RESTART,
        saved: [
          saved.noMitigations,
          saved.fips,
          saved.noMce,
          saved.noSoftlockup,
          saved.noNmiWatchdog,
          saved.noHpet,
          saved.quiet,
          saved.debugWireguard,
        ],
      }}
    >
      <CheckField
        label="No protection against flaws of the CPU"
        {...field('noMitigations')}
        hint="Switches off the measures against Spectre, Meltdown and similar flaws. Makes some CPUs faster."
      />
      {noMitigations && (
        <Risk>
          Programs on the router, such as containers, can then read passwords and keys from the memory of others.
        </Risk>
      )}
      <CheckField
        label="Only encryption that is approved by FIPS 140-3"
        {...field('fips')}
        hint="For authorities that need it."
      />
      {fips && (
        <Risk danger>
          VyOS calls this incomplete: VPNs, SSH or this app can stop working if they need another encryption.
        </Risk>
      )}
      <CheckField
        label="Don't report errors of the hardware (MCE)"
        {...field('noMce')}
        hint="You then don't learn about broken memory or CPUs."
      />
      <CheckField
        label="Don't look for blocked programs (soft lockup)"
        {...field('noSoftlockup')}
        hint="Avoids false alarms on CPUs that are reserved for one program."
      />
      <CheckField label="Don't look for blocked CPUs (NMI watchdog)" {...field('noNmiWatchdog')} />
      <CheckField
        label="Don't use the HPET timer"
        {...field('noHpet')}
        hint="For boards on which it is slow or broken."
      />
      <CheckField label="Fewer messages while starting" {...field('quiet')} />
      <CheckField
        label="Log what WireGuard does"
        {...field('debugWireguard')}
        hint="Writes a lot into the log of the kernel. Only for the search for errors."
      />
    </OptionGroup>
  )
}

function CpuFields({ values, update, hasField, saved }: Form & { saved: SystemOptions }) {
  const field = fieldOf({ values, update, hasField })
  const { isolateCpus, nohzFull, rcuNoCbs, noNumaBalancing, pageSize, pages2M, pages1G } = values
  const cpus = (label: string, key: 'isolateCpus' | 'nohzFull' | 'rcuNoCbs', hint: string) => (
    <TextField label={label} placeholder="none" {...field(key)} error={cpuListError(values[key])} hint={hint} />
  )
  const pages = (label: string, key: 'pages2M' | 'pages1G') => (
    <TextField
      label={label}
      inputMode="numeric"
      placeholder="none"
      {...field(key)}
      error={numberError(values[key], 1, 100000)}
      hint="Reserved for programs that ask for them. VyOS always leaves at least 4 GB for itself."
    />
  )
  return (
    <OptionGroup
      legend="Reserved CPUs and memory"
      help={RESTART}
      values={[isolateCpus, nohzFull, rcuNoCbs, noNumaBalancing, pageSize, pages2M, pages1G]}
      restart={{
        text: RESTART,
        saved: [
          saved.isolateCpus,
          saved.nohzFull,
          saved.rcuNoCbs,
          saved.noNumaBalancing,
          saved.pageSize,
          saved.pages2M,
          saved.pages1G,
        ],
      }}
    >
      <Columns>
        {cpus('Reserved CPUs', 'isolateCpus', 'Such as 2-3. Only programs that ask for them run there. At least two have to be left for the system.')}
        {cpus('CPUs without a tick', 'nohzFull', 'Not interrupted by the clock while only one program runs there.')}
        {cpus('CPUs without cleaning up', 'rcuNoCbs', 'Other CPUs do this work of the kernel (RCU) for them.')}
        {pages('Memory pages of 2 MB', 'pages2M')}
        {pages('Memory pages of 1 GB', 'pages1G')}
        <SelectField
          label="Usual size of big pages"
          options={['2M', '1G']}
          empty="Default"
          {...field('pageSize')}
        />
      </Columns>
      <CheckField
        label="Don't move memory between CPUs (NUMA)"
        {...field('noNumaBalancing')}
        hint="For routers with several CPUs whose programs have a fixed place."
      />
    </OptionGroup>
  )
}

function SysctlFields({ values, update, submitted }: Form) {
  return (
    <OptionGroup legend="Kernel parameters (sysctl)" values={[values.sysctl]}>
      <Risk danger>
        They win over the settings of VyOS, and a wrong value can cut the network. A removed parameter keeps its value
        until the next restart.
      </Risk>
      <NameValuesField
        legend="Parameters"
        entryName="parameter"
        entries={values.sysctl}
        onChange={(entries) => update('sysctl', entries)}
        submitted={submitted}
        path={['system', 'sysctl', 'parameter']}
        example={{ name: 'net.ipv4.tcp_mtu_probing', value: '1' }}
        checkName={(name) => /\s/.test(name) && 'Leave out the spaces.'}
      />
    </OptionGroup>
  )
}
