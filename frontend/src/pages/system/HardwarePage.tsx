import { Badge, Paper, SimpleGrid, Text } from '@mantine/core'
import DataTable, { type Column } from '../../components/DataTable'
import Fact from '../../components/Fact'
import LoadButton from '../../components/LoadButton'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import Section from '../../components/Section'
import { useDiskCheck, useHardware, useSensors } from '../../hooks/useHardware'
import { isRefusedByVyOS } from '../../lib/api'
import { isWornOut } from '../../lib/diskState'
import { compareNames } from '../../lib/sortable'
import type { Disk, Sensor } from '../../lib/vyosApi'

export default function HardwarePage() {
  return (
    <>
      <Device />
      <Sensors />
      <Disks />
    </>
  )
}

/** VyOS's words, and what they mean. Others are shown as they are. */
const WORDS: Record<string, string> = {
  'bare metal': 'Real hardware',
  container: 'Container',
  livecd: 'Live image, not installed',
  'installed image': 'Installed image',
  enabled: 'On',
  disabled: 'Off',
  'n/a (BIOS)': 'Not available (BIOS)',
}

const describe = (text: string) =>
  text ? (WORDS[text] ?? text.replace(/^(.+) guest$/, 'Virtual machine ($1)')) : 'Not reported'

function Device() {
  const hardware = useHardware()
  const { systemType = '', vendor = '', model = '', serial = '', bootVia = '', secureBoot = '' } = hardware.data ?? {}

  return (
    <Section title="Device">
      {hardware.isError && <LoadError>Failed to load the model and serial number.</LoadError>}
      <Paper withBorder px="md" py="sm">
        <SimpleGrid component="dl" cols={{ base: 2, sm: 3, lg: 5 }} spacing="md" verticalSpacing="xs">
          <Fact label="Type" query={hardware} value={describe(systemType)} />
          <Fact label="Model" query={hardware} value={describe(model)} detail={vendor} />
          <Fact label="Serial number" query={hardware} value={describe(serial)} />
          <Fact label="Started from" query={hardware} value={describe(bootVia)} />
          {secureBoot && <Fact label="Secure Boot" query={hardware} value={describe(secureBoot)} />}
        </SimpleGrid>
      </Paper>
    </Section>
  )
}

type SensorRow = Sensor & { index: number }

const sensorColumns: Column<SensorRow>[] = [
  { label: 'Sensor', render: ({ name }) => name },
  { label: 'Value', render: ({ value }) => value, mono: true },
  { label: 'Chip', render: ({ chip }) => chip, mono: true },
]

/** Only shown while VyOS refuses the values, see docs/architecture.md. It changes the router outside of its
 * configuration. */
const MISSING_VALUES =
  'On Stream releases, VyOS only gives them after sudo usermod -aG sudo root on the router, which changes it outside of its configuration.'

function Sensors() {
  const { data, isError, error } = useSensors()

  return (
    <Section
      title="Temperatures and fans"
      help={
        'Too hot means that the value is above a limit of the sensor itself. A fan with 0 RPM is often just not connected.' +
        (isRefusedByVyOS(error) ? ` ${MISSING_VALUES}` : '')
      }
    >
      {isRefusedByVyOS(error) ? (
        <Text size="sm" c="dimmed">
          This version of VyOS doesn't give the app these values.
        </Text>
      ) : (
        <LoadState loaded={data !== undefined} isError={isError} error="Failed to load the temperatures and fans.">
          {data?.length === 0 ? (
            <Text size="sm" c="dimmed">
              No temperatures or fans found.
            </Text>
          ) : (
            <DataTable
              rows={data?.map((sensor, index) => ({ ...sensor, index })) ?? []}
              rowKey={({ index }) => String(index)}
              columns={sensorColumns}
              badges={({ tooHot }) => tooHot && <Badge color="red">Too hot</Badge>}
              empty=""
            />
          )}
        </LoadState>
      )}
    </Section>
  )
}

const HEALTH: Record<Disk['health'], { label: string; color: string }> = {
  passed: { label: 'Passed', color: 'green' },
  failed: { label: 'Failing', color: 'red' },
  '': { label: 'Unknown', color: 'gray' },
}

function DiskHealth({ checkFailed, health, percentageUsed, temperatureCelsius, powerOnHours }: Disk) {
  if (checkFailed) return 'The check of this disk failed.'
  if (!health && [percentageUsed, temperatureCelsius, powerOnHours].every((value) => value === undefined)) {
    return 'VyOS reports no health data for this disk.'
  }
  return <Badge color={HEALTH[health].color}>{HEALTH[health].label}</Badge>
}

const diskColumns: Column<Disk>[] = [
  { label: 'Disk', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
  { label: 'Health', render: (disk) => <DiskHealth {...disk} /> },
  {
    label: 'Life used',
    render: (disk) => {
      if (disk.percentageUsed === undefined) return
      return isWornOut(disk) ? <Badge color="yellow">{disk.percentageUsed}%</Badge> : `${disk.percentageUsed}%`
    },
  },
  {
    label: 'Temperature',
    render: ({ temperatureCelsius }) => temperatureCelsius !== undefined && `${temperatureCelsius} °C`,
  },
  {
    label: 'Switched on for',
    render: ({ powerOnHours }) => powerOnHours !== undefined && `${powerOnHours.toLocaleString('en')} hours`,
  },
]

function Disks() {
  const disks = useDiskCheck()

  return (
    <Section
      title="Disks"
      help="The disks judge themselves (SMART) and can also fail without a warning. The check can wake up disks that are asleep."
      action={<LoadButton query={disks} label="Check disks" error="Failed to check the disks." />}
    >
      {disks.data ? (
        <>
          <DataTable
            rows={disks.data.disks}
            rowKey={({ name }) => name}
            columns={diskColumns}
            empty="No disks found."
          />
          <Text size="xs" c="dimmed" mt="xs">
            Checked at {new Date(disks.dataUpdatedAt).toLocaleTimeString()}.
          </Text>
        </>
      ) : null}
    </Section>
  )
}
