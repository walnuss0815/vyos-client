import { describe, expect, it } from 'vitest'
import {
  blankConsoleServerDeviceFormValues,
  consoleServerDeviceFormToOps,
  consoleServerDeviceToFormValues,
} from './serviceConsoleServerForm'

const PATH = ['service', 'console-server', 'device', 'ttyS0']

describe('consoleServerDeviceFormToOps', () => {
  it('sets what was entered for a new device', () => {
    const values = { ...blankConsoleServerDeviceFormValues(), speed: '115200', sshPort: '3001' }
    expect(consoleServerDeviceFormToOps('ttyS0', undefined, values)).toEqual([
      { op: 'set', path: [...PATH, 'speed'], value: '115200' },
      { op: 'set', path: [...PATH, 'ssh', 'port'], value: '3001' },
    ])
  })

  it('queues nothing when unchanged', () => {
    const device = { name: 'ttyS0', speed: '9600' }
    expect(consoleServerDeviceFormToOps('ttyS0', device, consoleServerDeviceToFormValues(device))).toEqual([])
  })

  it('deletes the ssh node with its port', () => {
    const device = { name: 'ttyS0', speed: '9600', sshPort: '3001' }
    const values = { ...consoleServerDeviceToFormValues(device), sshPort: '' }
    expect(consoleServerDeviceFormToOps('ttyS0', device, values)).toEqual([{ op: 'delete', path: [...PATH, 'ssh'] }])
  })
})
