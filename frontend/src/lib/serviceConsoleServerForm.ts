import { fieldOps } from './configOps'
import { consoleServerDevicePath } from './serviceConsoleServerParse'
import type { ConsoleServerDevice } from './serviceConsoleServerTypes'
import type { ConfigOp } from './vyosApi'

const FIELDS = {
  description: ['description'],
  alias: ['alias'],
  speed: ['speed'],
  dataBits: ['data-bits'],
  stopBits: ['stop-bits'],
  parity: ['parity'],
  sshPort: ['ssh', 'port'],
}

export type ConsoleServerDeviceFormValues = Record<keyof typeof FIELDS, string>

export function blankConsoleServerDeviceFormValues(): ConsoleServerDeviceFormValues {
  return { description: '', alias: '', speed: '', dataBits: '', stopBits: '', parity: '', sshPort: '' }
}

export function consoleServerDeviceToFormValues(device: ConsoleServerDevice): ConsoleServerDeviceFormValues {
  return {
    description: device.description ?? '',
    alias: device.alias ?? '',
    speed: device.speed ?? '',
    dataBits: device.dataBits ?? '',
    stopBits: device.stopBits ?? '',
    parity: device.parity ?? '',
    sshPort: device.sshPort ?? '',
  }
}

/** VyOS rejects `ssh` without a port, so clearing the port deletes it. */
export function consoleServerDeviceFormToOps(
  name: string,
  before: ConsoleServerDevice | undefined,
  values: ConsoleServerDeviceFormValues,
): ConfigOp[] {
  const beforeValues = before ? consoleServerDeviceToFormValues(before) : blankConsoleServerDeviceFormValues()
  return fieldOps(consoleServerDevicePath(name), beforeValues, values, FIELDS, [['ssh']])
}
