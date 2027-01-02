import { SimpleGrid, Stack, Text } from '@mantine/core'
import {
  capabilityError,
  type Capabilities,
  type CapabilityFlag,
  type CapabilityList,
  type CapabilityText,
  type WirelessValues,
} from '../../lib/wirelessForm'
import CheckField from '../CheckField'
import CheckGroupField from '../CheckGroupField'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import TextField from '../TextField'

interface WirelessCapabilitiesProps {
  values: Pick<WirelessValues, 'radio' | 'width' | 'capabilities'>
  onChange: (capabilities: Capabilities) => void
}

type Texts = { label: string; hint?: string }
type Choice = Texts & { labels: Record<string, string>; empty?: string }

/** The options of one generation of Wi-Fi. */
interface Group {
  flags: Partial<Record<CapabilityFlag, Texts>>
  choices: Partial<Record<CapabilityText, Choice>>
  numbers: Partial<Record<CapabilityText, Texts>>
  lists: Partial<Record<CapabilityList, Choice>>
}

const STREAMS = { '1': 'One stream', '12': 'Up to two streams', '123': 'Up to three streams' }

const HT: Group = {
  flags: {
    'require-ht': { label: 'Only devices with Wi-Fi 4 or newer', hint: 'Older ones slow down everyone else.' },
    'ht auto-powersave': { label: 'Let devices sleep between packets (U-APSD)', hint: 'Saves their battery, but some have problems with it.' },
    'ht ldpc': { label: 'Better error correction (LDPC)' },
    'ht stbc tx': { label: 'Send with two antennas at once (STBC)', hint: 'Reaches further.' },
    'ht 40mhz-incapable': { label: 'Ask neighbors not to use 40 MHz' },
    'ht greenfield': { label: 'Without support for older devices (greenfield)', hint: 'Hardly any card can do this.' },
    'ht delayed-block-ack': { label: 'Delayed confirmations (block ack)' },
    'ht dsss-cck-40': { label: 'Old speeds in channels with 40 MHz (DSSS/CCK)' },
    'ht lsig-protection': { label: 'Reserve the air for whole transmissions (L-SIG TXOP)' },
  },
  choices: {
    'ht max-amsdu': { label: 'Longest frame (A-MSDU)', labels: { '3839': '3839 bytes', '7935': '7935 bytes' } },
    'ht smps': {
      label: 'Turn off antennas to save power (SMPS)',
      labels: { static: 'Always', dynamic: 'While there is little traffic' },
    },
    'ht stbc rx': { label: 'Receive STBC', labels: STREAMS },
  },
  numbers: {},
  lists: {
    'ht short-gi': { label: 'Shorter pauses (short GI)', labels: { '20': 'With 20 MHz', '40': 'With 40 MHz' }, hint: 'About 10 % faster.' },
  },
}

const VHT: Group = {
  flags: {
    'require-vht': { label: 'Only devices with Wi-Fi 5 or newer' },
    'vht ldpc': { label: 'Better error correction (LDPC)' },
    'vht stbc tx': { label: 'Send with two antennas at once (STBC)', hint: 'Reaches further.' },
    'vht tx-powersave': { label: 'Let devices sleep during transmissions to others' },
    'vht antenna-pattern-fixed': { label: 'The antennas never change' },
    'vht vht-cf': { label: 'Understands control fields of Wi-Fi 5' },
  },
  choices: {
    'vht max-mpdu': {
      label: 'Longest frame (MPDU)',
      labels: { '7991': '7991 bytes', '11454': '11454 bytes' },
      empty: 'Default (3895 bytes)',
    },
    'vht link-adaptation': {
      label: 'Advice on the speed (link adaptation)',
      labels: { unsolicited: 'Gives it unasked', both: 'Gives it unasked and on request' },
    },
    'vht stbc rx': { label: 'Receive STBC', labels: { ...STREAMS, '1234': 'Up to four streams' } },
  },
  numbers: {
    'vht antenna-count': { label: 'Antennas of the card', hint: 'For beamforming.' },
    'vht max-mpdu-exp': { label: 'Longest group of frames (0 to 7)', hint: 'Each step doubles it, from 8 KB for 0 to 1 MB for 7.' },
  },
  lists: {
    'vht short-gi': { label: 'Shorter pauses (short GI)', labels: { '80': 'With 80 MHz', '160': 'With 160 MHz' }, hint: 'About 10 % faster.' },
    'vht beamform': {
      label: 'Aim at devices (beamforming)',
      labels: {
        'single-user-beamformer': 'Sends to one',
        'single-user-beamformee': 'Receives from one',
        'multi-user-beamformer': 'Sends to several (MU-MIMO)',
        'multi-user-beamformee': 'Receives as one of several',
      },
    },
  },
}

const HE: Group = {
  flags: {
    'require-he': { label: 'Only devices with Wi-Fi 6 or newer' },
    'he beamform single-user-beamformer': { label: 'Aim at one device (beamforming)' },
    'he beamform single-user-beamformee': { label: 'Help one device to aim at the router' },
    'he beamform multi-user-beamformer': { label: 'Aim at several devices at once (MU-MIMO)' },
    'he antenna-pattern-fixed': { label: 'The antennas never change' },
  },
  choices: {
    'he coding-scheme': {
      label: 'Speeds that every device has to know (MCS)',
      labels: { '0': 'MCS 0 to 7', '1': 'MCS 0 to 9', '2': 'MCS 0 to 11', '3': 'None with this number of streams' },
    },
  },
  numbers: {
    'he bss-color': { label: 'Color of the network (1 to 63)', hint: 'Helps if neighbors use the same channel: each access point needs another number.' },
  },
  lists: {},
}

const WIDTHS: Pick<Group, 'choices' | 'numbers' | 'lists'> = {
  lists: {
    'ht channel-set-width': {
      label: 'Wi-Fi 4 widths',
      labels: { ht20: '20 MHz', 'ht40+': '40 MHz, second half above', 'ht40-': '40 MHz, second half below' },
    },
  },
  choices: {
    'vht channel-set-width': {
      label: 'Wi-Fi 5 width',
      labels: { '0': '20 or 40 MHz', '1': '80 MHz', '2': '160 MHz', '3': 'Twice 80 MHz' },
    },
    'he channel-set-width': {
      label: 'Wi-Fi 6 band and width',
      labels: {
        '81': '2.4 GHz, 20 MHz',
        '83': '2.4 GHz, 40 MHz, second half above',
        '84': '2.4 GHz, 40 MHz, second half below',
        '131': '6 GHz, 20 MHz',
        '132': '6 GHz, 40 MHz',
        '133': '6 GHz, 80 MHz',
        '134': '6 GHz, 160 MHz',
        '135': '6 GHz, twice 80 MHz',
      },
    },
  },
  numbers: {
    'vht center-channel-freq freq-1': { label: 'Wi-Fi 5 middle channel', hint: 'From 80 MHz, the number of the channel in the middle, such as 42 for the channels 36 to 48.' },
    'vht center-channel-freq freq-2': { label: 'Wi-Fi 5 second middle channel', hint: 'For twice 80 MHz.' },
    'he center-channel-freq freq-1': { label: 'Wi-Fi 6 middle channel' },
    'he center-channel-freq freq-2': { label: 'Wi-Fi 6 second middle channel', hint: 'For twice 80 MHz.' },
  },
}

const entries = <K extends string, V>(record: Partial<Record<K, V>>) => Object.entries(record) as [K, V][]

/** What the card can do, in groups for each generation of Wi-Fi. Shows those
 * that fit the band, and those with a value. */
export default function WirelessCapabilities({ values, onChange }: WirelessCapabilitiesProps) {
  const { radio, width, capabilities } = values
  const change = <K extends keyof Capabilities>(key: K, value: Capabilities[K]) => onChange({ ...capabilities, [key]: value })

  const fields = ({ choices, numbers, lists }: Pick<Group, 'choices' | 'numbers' | 'lists'>) => (
    <>
      {entries(lists).map(([key, { label, labels, hint }]) => (
        <CheckGroupField
          key={key}
          label={label}
          options={Object.keys(labels)}
          labels={labels}
          value={capabilities[key]}
          onChange={(value) => change(key, value)}
          hint={hint}
        />
      ))}
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        {entries(choices).map(([key, { label, labels, hint, empty = 'Not set' }]) => (
          <SelectField
            key={key}
            label={label}
            options={Object.keys(labels)}
            labels={labels}
            empty={empty}
            value={capabilities[key]}
            onChange={(value) => change(key, value)}
            error={capabilityError(key, capabilities)}
            hint={hint}
          />
        ))}
        {entries(numbers).map(([key, texts]) => (
          <TextField
            key={key}
            {...texts}
            inputMode="numeric"
            value={capabilities[key]}
            onChange={(value) => change(key, value)}
            error={capabilityError(key, capabilities)}
          />
        ))}
      </SimpleGrid>
    </>
  )

  const group = (legend: string, options: Group, generation: 'ht' | 'vht' | 'he') => {
    const { flags, choices, numbers, lists } = options
    const isEmpty = [flags, choices, numbers, lists].every((part) =>
      Object.keys(part).every((key) => {
        const value = capabilities[key as keyof Capabilities]
        return Array.isArray(value) ? value.length === 0 : !value
      }),
    )
    const fits = {
      ht: !['', 'a', 'b', 'g', 'ax6'].includes(radio),
      vht: radio === 'ac',
      he: radio === 'ax2' || radio === 'ax6',
    }[generation]
    return (
      (fits || !isEmpty) && (
        <OptionalFieldset legend={legend} empty={isEmpty}>
          <Stack gap="xs">
            <Text size="xs" c="dimmed">
              Leave this alone unless you know what the card can do. With an option that it can't, the network doesn't
              start.
            </Text>
            {entries(flags).map(([key, texts]) => (
              <CheckField key={key} {...texts} value={capabilities[key]} onChange={(value) => change(key, value)} />
            ))}
            {fields(options)}
          </Stack>
        </OptionalFieldset>
      )
    )
  }

  return (
    <>
      {width === 'custom' && (
        <OptionalFieldset legend="Channel width by hand" empty={false}>
          <Stack gap="xs">{fields(WIDTHS)}</Stack>
        </OptionalFieldset>
      )}
      {group('Wi-Fi 4 in detail (HT)', HT, 'ht')}
      {group('Wi-Fi 5 in detail (VHT)', VHT, 'vht')}
      {group('Wi-Fi 6 in detail (HE)', HE, 'he')}
    </>
  )
}
