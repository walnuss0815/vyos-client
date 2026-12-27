import { Badge, Button, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { newNameError, numberError } from '../../lib/fieldChecks'
import {
  blankOspfInterface,
  OSPF_NETWORK_TYPES,
  ospfAreaIdError,
  ospfInterfacePath,
  ospfInterfaceToOps,
  type OspfArea,
  type OspfInterface,
  type OspfInterfaceValues,
  type OspfVersion,
} from '../../lib/ospfForm'
import type { Queued } from '../../lib/queuedRows'
import { compareNames } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'
import CheckField from '../CheckField'
import DataTable, { type Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import EntriesField from '../EntriesField'
import FormDrawer from '../FormDrawer'
import InterfaceField from '../InterfaceField'
import RowAction from '../RowAction'
import SecretField from '../SecretField'
import Section from '../Section'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

interface OspfInterfaceSectionProps {
  version: OspfVersion
  /** Such as "OSPFv3". */
  name: string
  areas: Queued<OspfArea>[]
  interfaces: Queued<OspfInterface>[]
}

export default function OspfInterfaceSection(props: OspfInterfaceSectionProps) {
  const { version, name, interfaces } = props
  const [form, setForm] = useState<{ iface?: OspfInterface }>()

  const columns: Column<OspfInterface>[] = [
    {
      label: 'Interface',
      render: (iface) => iface.name,
      compare: (a, b) => compareNames(a.name, b.name),
      mono: true,
    },
    { label: 'Area', render: (iface) => iface.area || (version === 'ospf' ? 'by network' : 'none') },
    { label: 'Cost', render: (iface) => iface.cost || 'automatic' },
    { label: 'Network type', render: (iface) => iface.networkType || 'default' },
    ...(version === 'ospf'
      ? [{ label: 'Authentication', render: (iface: OspfInterface) => describeAuthentication(iface) }]
      : []),
  ]

  return (
    <Section title="Interfaces" action={<Button onClick={() => setForm({})}>Add interface</Button>}>
      <DataTable
        rows={interfaces}
        rowKey={(iface) => iface.name}
        columns={columns}
        badges={(iface) => iface.passive && <Badge color="gray">Passive</Badge>}
        actions={(iface) => {
          const target = `${name} interface ${iface.name}`
          return (
            <>
              {iface.queued !== 'deleted' && (
                <RowAction kind="edit" target={target} onClick={() => setForm({ iface })} />
              )}
              <DeleteAction row={iface} path={ospfInterfacePath(version, iface.name)} target={target} />
            </>
          )
        }}
        empty="No interfaces yet."
      />
      {form && <InterfaceForm {...props} iface={form.iface} onClose={() => setForm(undefined)} />}
    </Section>
  )
}

function describeAuthentication({ authentication, keys }: OspfInterface) {
  if (authentication === 'md5') return `md5, key ${keys.map((key) => key.id).join(', ') || 'missing'}`
  if (authentication === 'null') return 'off'
  return authentication || 'as the area'
}

interface InterfaceFormProps extends OspfInterfaceSectionProps {
  /** undefined = adding a new one. */
  iface?: OspfInterface
  onClose: () => void
}

function InterfaceForm({ version, name, areas, interfaces, iface, onClose }: InterfaceFormProps) {
  const [ifaceInput, setIfaceInput] = useState(iface?.name ?? '')
  const [values, setValues] = useState<OspfInterfaceValues>(iface ?? blankOspfInterface())

  const ifaceName = ifaceInput.trim()
  const ops = ospfInterfaceToOps(version, ifaceName, iface, values)
  const path = ospfInterfacePath(version, ifaceName)
  const withNetworks = areas.filter((area) => area.networks.length > 0 && area.queued !== 'deleted')

  function field<K extends keyof OspfInterfaceValues>(key: K) {
    return {
      value: values[key],
      onChange: (value: OspfInterfaceValues[K]) => setValues((v) => ({ ...v, [key]: value })),
    }
  }

  function areaError() {
    const area = values.area.trim()
    if (area && withNetworks.length > 0) {
      return `Leave this empty: area ${withNetworks[0].id} has networks, and VyOS accepts only one of both.`
    }
    return area && ospfAreaIdError(area)
  }

  function keyIdError(id: string, index: number, submitted: boolean) {
    if (!id.trim()) return submitted && 'Enter a number.'
    if (values.keys.findIndex((key) => key.id.trim() === id.trim()) !== index) return `Key ${id.trim()} exists already.`
    return numberError(id, 1, 255)
  }

  return (
    <FormDrawer
      title={iface ? `Edit ${name} interface ${ifaceName}` : `Add ${name} interface`}
      dirty={iface ? ops.length > 0 : ifaceName !== '' || ops.length > 1}
      onSubmit={() => queueChanges(ops, { kind: iface ? 'changed' : 'new', text: `${name} interface ${ifaceName}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <SimpleGrid cols={2} spacing="xs">
            <InterfaceField
              label="Interface"
              required={!iface}
              data-autofocus={iface ? undefined : true}
              disabled={!!iface}
              placeholder="eth1"
              value={ifaceInput}
              onChange={setIfaceInput}
              error={!iface && (submitted || ifaceName) && interfaceError(ifaceName, interfaces)}
            />
            <SuggestField
              label="Area"
              data-autofocus={iface ? true : undefined}
              placeholder={version === 'ospf' ? 'by network' : 'none'}
              suggestions={areas.filter((area) => area.queued !== 'deleted').map((area) => area.id)}
              {...field('area')}
              error={areaError()}
              hint={
                version === 'ospf'
                  ? 'Only if no area has networks.'
                  : 'OSPFv3 only runs on interfaces with an area.'
              }
            />
          </SimpleGrid>

          <Fieldset legend="Link">
            <Stack gap="xs">
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <TextField
                  label="Cost"
                  inputMode="numeric"
                  placeholder="automatic"
                  {...field('cost')}
                  error={numberError(values.cost, 1, 65535)}
                  hint="Routers take the way with the lowest total cost."
                />
                <TextField
                  label="Priority"
                  inputMode="numeric"
                  placeholder="1"
                  {...field('priority')}
                  error={numberError(values.priority, 0, 255)}
                  hint="The router with the highest priority becomes the designated router of the link. With 0, never this one."
                />
                <TextField
                  label="Hello interval (seconds)"
                  inputMode="numeric"
                  placeholder="10"
                  {...field('helloInterval')}
                  error={numberError(values.helloInterval, 1, 65535)}
                  hint="Has to be the same on all routers of the link."
                />
                <TextField
                  label="Dead interval (seconds)"
                  inputMode="numeric"
                  placeholder="40"
                  {...field('deadInterval')}
                  error={numberError(values.deadInterval, 1, 65535)}
                  hint="How long a neighbor can be silent before it counts as down. Has to be the same on all routers of the link."
                />
              </SimpleGrid>
              <SelectField
                label="Network type"
                options={OSPF_NETWORK_TYPES[version]}
                empty="Default"
                {...field('networkType')}
                hint="Point-to-point is for links with only two routers. Has to be the same on both sides."
              />
              <CheckField
                label="Passive"
                {...field('passive')}
                hint="Announces the network of the interface, but looks for no neighbors there. For networks without other routers."
              />
              <CheckField
                label="Ignore different MTUs"
                {...field('mtuIgnore')}
                hint="Otherwise routers with different MTUs don't become neighbors."
              />
              <CheckField
                label="BFD"
                {...field('bfd')}
                hint="Notices a lost neighbor within a second. The neighbor needs it too."
              />
            </Stack>
          </Fieldset>

          {version === 'ospf' && (
            <Fieldset legend="Authentication">
              <Stack gap="xs">
                <SelectField
                  label="Method"
                  options={['plaintext-password', 'md5', 'null']}
                  empty="As set for the area"
                  {...field('authentication')}
                  hint="Has to be the same on all routers of the link. Null switches it off for this interface; older versions of VyOS don't have it."
                />
                {values.authentication === 'plaintext-password' && (
                  <SecretField
                    label="Password"
                    required
                    {...field('password')}
                    isSet={!!iface?.hasPassword}
                    path={[...path, 'authentication', 'plaintext-password']}
                    error={
                      secretError(values.password, 8) ??
                      (submitted && isMissing(values.password, !!iface?.hasPassword) && 'Enter a password.')
                    }
                    hint="Up to 8 characters."
                  />
                )}
                {values.authentication === 'md5' && (
                  <EntriesField
                    legend="Keys"
                    entryName="key"
                    {...field('keys')}
                    entries={values.keys}
                    blank={() => ({ id: nextKeyId(values.keys), key: undefined })}
                    error={submitted && values.keys.length === 0 && 'Add at least one key.'}
                  >
                    {(key, updateKey, isNew) => {
                      const isSet = !isNew && !!iface?.keys.some((other) => other.id === key.id)
                      return (
                        <Stack gap="xs">
                          <TextField
                            label="Key ID"
                            inputMode="numeric"
                            disabled={!isNew}
                            value={key.id}
                            onChange={(id) => updateKey({ id })}
                            error={keyIdError(key.id, values.keys.indexOf(key), submitted)}
                            hint="The same key needs the same ID on all routers of the link."
                          />
                          <SecretField
                            label="Key"
                            required
                            value={key.key}
                            onChange={(value) => updateKey({ key: value })}
                            isSet={isSet}
                            path={[...path, 'authentication', 'md5', 'key-id', key.id, 'md5-key']}
                            error={
                              secretError(key.key, 16) ??
                              (submitted && isMissing(key.key, isSet) && 'Enter a key, or remove the entry.')
                            }
                            hint="Up to 16 characters. To change it without an interruption, first add a new key on all routers, then remove the old one."
                          />
                        </Stack>
                      )
                    }}
                  </EntriesField>
                )}
              </Stack>
            </Fieldset>
          )}
        </Stack>
      )}
    </FormDrawer>
  )
}

const interfaceError = (name: string, interfaces: Queued<OspfInterface>[]) =>
  name ? newNameError(name, interfaces) : 'Enter an interface.'

function secretError(secret: string | null | undefined, maxLength: number) {
  if (secret && (/\s/.test(secret) || secret.length > maxLength)) return `Up to ${maxLength} characters without spaces.`
}

const isMissing = (secret: string | null | undefined, isSet: boolean) => !secret && !isSet

function nextKeyId(keys: { id: string }[]): string {
  let id = 1
  while (keys.some((key) => Number(key.id) === id)) id++
  return String(id)
}
