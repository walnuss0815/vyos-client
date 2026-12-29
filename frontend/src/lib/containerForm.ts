import { entryOps, fieldOps, type Secret } from './configOps'
import { containerNamePath } from './containerParse'
import type { ContainerDefinition } from './containerTypes'
import { isMaskedPath } from './masking'
import type { ConfigOp } from './vyosApi'

/** An environment variable, label or kernel parameter. */
export interface NameValueFormValues {
  name: string
  /** undefined for a value that is masked: it can be replaced, not read. */
  value: Secret
}

export interface PortFormValues {
  id: string
  source: string
  destination: string
  protocol: string
  listenAddresses: string[]
}

export interface VolumeFormValues {
  id: string
  source: string
  destination: string
  mode: string
  propagation: string
}

export interface TmpfsFormValues {
  id: string
  destination: string
  size: string
  chown: boolean
}

export interface DeviceFormValues {
  id: string
  source: string
  destination: string
}

export interface ContainerFormValues {
  image: string
  description: string
  disabled: boolean
  entrypoint: string
  command: string
  arguments: string
  hostName: string
  restart: string
  stopTimeout: string
  uid: string
  gid: string
  cpuQuota: string
  memory: string
  sharedMemory: string
  logDriver: string
  allowHostPid: boolean
  allowHostCgroups: boolean
  privileged: boolean
  capabilities: string[]
  nameServers: string[]
  healthCommand: string
  healthInterval: string
  healthTimeout: string
  healthRetry: string
  allowHostNetworks: boolean
  /** Only used without allowHostNetworks. VyOS accepts just one network. */
  network: string
  addresses: string[]
  mac: string
  ports: PortFormValues[]
  volumes: VolumeFormValues[]
  tmpfs: TmpfsFormValues[]
  devices: DeviceFormValues[]
  environment: NameValueFormValues[]
  labels: NameValueFormValues[]
  sysctl: NameValueFormValues[]
}

export const blankPort = (): PortFormValues => ({
  id: '',
  source: '',
  destination: '',
  protocol: '',
  listenAddresses: [],
})
export const blankVolume = (): VolumeFormValues => ({ id: '', source: '', destination: '', mode: '', propagation: '' })
export const blankTmpfs = (): TmpfsFormValues => ({ id: '', destination: '', size: '', chown: false })
export const blankDevice = (): DeviceFormValues => ({ id: '', source: '', destination: '' })
export const blankNameValue = (): NameValueFormValues => ({ name: '', value: undefined })

/** Whether the value of a variable with this name is treated as a secret. */
export const isSecretName = (name: string) => isMaskedPath([name.trim(), 'value'])

export function containerToFormValues(container: Omit<ContainerDefinition, 'name'>): ContainerFormValues {
  const { healthCheck } = container
  const [network] = container.networks
  const nameValue = ({ name, value }: { name: string; value: string }): NameValueFormValues => ({
    name,
    value: isSecretName(name) ? undefined : value,
  })

  return {
    image: container.image ?? '',
    description: container.description ?? '',
    disabled: container.disabled,
    entrypoint: container.entrypoint ?? '',
    command: container.command ?? '',
    arguments: container.arguments ?? '',
    hostName: container.hostName ?? '',
    restart: container.restart ?? '',
    stopTimeout: container.stopTimeout ?? '',
    uid: container.uid ?? '',
    gid: container.gid ?? '',
    cpuQuota: container.cpuQuota ?? '',
    memory: container.memory ?? '',
    sharedMemory: container.sharedMemory ?? '',
    logDriver: container.logDriver ?? '',
    allowHostPid: container.allowHostPid,
    allowHostCgroups: container.allowHostCgroups,
    privileged: container.privileged,
    capabilities: container.capabilities,
    nameServers: container.nameServers,
    healthCommand: healthCheck.command ?? '',
    healthInterval: healthCheck.interval ?? '',
    healthTimeout: healthCheck.timeout ?? '',
    healthRetry: healthCheck.retry ?? '',
    allowHostNetworks: container.allowHostNetworks,
    network: network?.networkName ?? '',
    addresses: network?.addresses ?? [],
    mac: network?.mac ?? '',
    ports: container.ports.map((port) => ({
      id: port.id,
      source: port.source ?? '',
      destination: port.destination ?? '',
      protocol: port.protocol ?? '',
      listenAddresses: port.listenAddresses,
    })),
    volumes: container.volumes.map((volume) => ({
      id: volume.id,
      source: volume.source ?? '',
      destination: volume.destination ?? '',
      mode: volume.mode ?? '',
      propagation: volume.propagation ?? '',
    })),
    tmpfs: container.tmpfs.map(({ id, destination = '', size = '', chown }) => ({ id, destination, size, chown })),
    devices: container.devices.map(({ id, source = '', destination = '' }) => ({ id, source, destination })),
    environment: container.environment.map(nameValue),
    labels: container.labels.map(nameValue),
    sysctl: container.sysctl.map(({ parameter, value }) => nameValue({ name: parameter, value })),
  }
}

/** An empty `health-check` switches on the one of the image, while VyOS
 * switches it off without the node. */
export function containerFormToOps(name: string, before: ContainerFormValues, after: ContainerFormValues): ConfigOp[] {
  const nameValueOps = (key: 'environment' | 'labels' | 'sysctl', ...path: string[]) =>
    entryOps({
      path: containerNamePath(name, ...path),
      id: 'name',
      before: before[key],
      after: after[key],
      blank: { value: undefined },
      fields: { value: ['value'] },
    })

  return [
    ...fieldOps<Omit<ContainerFormValues, 'network' | 'addresses' | 'mac'>>(
      containerNamePath(name),
      before,
      after,
      {
        image: ['image'],
        description: ['description'],
        disabled: ['disable'],
        entrypoint: ['entrypoint'],
        command: ['command'],
        arguments: ['arguments'],
        hostName: ['host-name'],
        restart: ['restart'],
        stopTimeout: ['stop-timeout'],
        uid: ['uid'],
        gid: ['gid'],
        cpuQuota: ['cpu-quota'],
        memory: ['memory'],
        sharedMemory: ['shared-memory'],
        logDriver: ['log-driver'],
        allowHostPid: ['allow-host-pid'],
        allowHostCgroups: ['allow-host-cgroups'],
        privileged: ['privileged'],
        capabilities: ['capability'],
        nameServers: ['name-server'],
        healthCommand: ['health-check', 'command'],
        healthInterval: ['health-check', 'interval'],
        healthTimeout: ['health-check', 'timeout'],
        healthRetry: ['health-check', 'retry'],
        allowHostNetworks: ['allow-host-networks'],
      },
      [['health-check']],
    ),
    ...networkOps(name, before, after),
    ...entryOps({
      path: containerNamePath(name, 'port'),
      id: 'id',
      before: before.ports,
      after: after.ports,
      blank: blankPort(),
      fields: {
        source: ['source'],
        destination: ['destination'],
        protocol: ['protocol'],
        listenAddresses: ['listen-address'],
      },
    }),
    ...entryOps({
      path: containerNamePath(name, 'volume'),
      id: 'id',
      before: before.volumes,
      after: after.volumes,
      blank: blankVolume(),
      fields: {
        source: ['source'],
        destination: ['destination'],
        mode: ['mode'],
        propagation: ['propagation'],
      },
    }),
    ...entryOps({
      path: containerNamePath(name, 'tmpfs'),
      id: 'id',
      before: before.tmpfs,
      after: after.tmpfs,
      blank: blankTmpfs(),
      fields: { destination: ['destination'], size: ['size'], chown: ['chown'] },
    }),
    ...entryOps({
      path: containerNamePath(name, 'device'),
      id: 'id',
      before: before.devices,
      after: after.devices,
      blank: blankDevice(),
      fields: { source: ['source'], destination: ['destination'] },
    }),
    ...nameValueOps('environment', 'environment'),
    ...nameValueOps('labels', 'label'),
    ...nameValueOps('sysctl', 'sysctl', 'parameter'),
  ]
}

function networkOps(name: string, before: ContainerFormValues, after: ContainerFormValues): ConfigOp[] {
  const attached = (values: ContainerFormValues) => (values.allowHostNetworks ? '' : values.network)
  const [from, to] = [attached(before), attached(after)]
  const ops: ConfigOp[] = []
  if (from && from !== to) ops.push({ op: 'delete', path: containerNamePath(name, 'network', from) })
  if (to && from !== to) ops.push({ op: 'set', path: containerNamePath(name, 'network', to) })
  if (to) {
    ops.push(
      ...fieldOps<Pick<ContainerFormValues, 'addresses' | 'mac'>>(
        containerNamePath(name, 'network', to),
        from === to ? before : { addresses: [], mac: '' },
        after,
        { addresses: ['address'], mac: ['mac'] },
      ),
    )
  }
  return ops
}
