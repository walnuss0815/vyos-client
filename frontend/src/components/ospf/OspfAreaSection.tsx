import { Button, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { newNameError, numberError, prefixError } from '../../lib/fieldChecks'
import {
  blankOspfArea,
  blankOspfRange,
  ospfAreaIdError,
  ospfAreaPath,
  ospfAreaToOps,
  type OspfArea,
  type OspfAreaValues,
  type OspfInterface,
  type OspfRange,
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
import ListField from '../ListField'
import RowAction from '../RowAction'
import Section from '../Section'
import SelectField from '../SelectField'
import TextField from '../TextField'

const MAX_COST = 16777215

interface OspfAreaSectionProps {
  version: OspfVersion
  /** Such as "OSPFv3". */
  name: string
  areas: Queued<OspfArea>[]
  interfaces: Queued<OspfInterface>[]
}

function describeType({ type, noSummary }: OspfArea) {
  if (!type) return 'normal'
  return type + (noSummary ? ', no summary' : '')
}

const describeRange = ({ prefix, notAdvertise, cost, substitute }: OspfRange) =>
  [prefix, notAdvertise && '(not announced)', cost && `cost ${cost}`, substitute && `as ${substitute}`]
    .filter(Boolean)
    .join(' ')

export default function OspfAreaSection(props: OspfAreaSectionProps) {
  const { version, name, areas } = props
  const [form, setForm] = useState<{ area?: OspfArea }>()

  const columns: Column<OspfArea>[] = [
    { label: 'Area', render: (area) => area.id, compare: (a, b) => compareNames(a.id, b.id), mono: true },
    { label: 'Type', render: describeType },
    ...(version === 'ospf'
      ? [
          { label: 'Networks', render: (area: OspfArea) => area.networks.join(', '), mono: true },
          { label: 'Authentication', render: (area: OspfArea) => area.authentication || 'none' },
        ]
      : []),
    { label: 'Ranges', render: (area) => area.ranges.map(describeRange).join(', '), mono: true },
  ]

  return (
    <Section
      title="Areas"
      help={
        version === 'ospf'
          ? 'OSPF runs on all interfaces with an address in one of the networks. Instead of networks, you can also set the area of each interface below.'
          : 'Which interfaces belong to an area is set for each interface below.'
      }
      action={<Button onClick={() => setForm({})}>Add area</Button>}
    >
      <DataTable
        rows={areas}
        rowKey={(area) => area.id}
        columns={columns}
        actions={(area) => {
          const target = `${name} area ${area.id}`
          return (
            <>
              {area.queued !== 'deleted' && (
                <RowAction kind="edit" target={target} onClick={() => setForm({ area })} />
              )}
              <DeleteAction row={area} path={ospfAreaPath(version, area.id)} target={target} />
            </>
          )
        }}
        empty="No areas yet."
      />
      {form && <AreaForm {...props} area={form.area} onClose={() => setForm(undefined)} />}
    </Section>
  )
}

interface AreaFormProps extends OspfAreaSectionProps {
  /** undefined = adding a new one. */
  area?: OspfArea
  onClose: () => void
}

function AreaForm({ version, name, areas, interfaces, area, onClose }: AreaFormProps) {
  const [idInput, setId] = useState(area?.id ?? (areas.length === 0 ? '0' : ''))
  const [values, setValues] = useState<OspfAreaValues>(area ?? blankOspfArea())

  const ipv6 = version === 'ospfv3'
  const id = idInput.trim()
  const ops = ospfAreaToOps(version, id, area, values)
  const withArea = interfaces.filter((iface) => iface.area && iface.queued !== 'deleted')

  function field<K extends keyof OspfAreaValues>(key: K) {
    return {
      value: values[key],
      onChange: (value: OspfAreaValues[K]) => setValues((v) => ({ ...v, [key]: value })),
    }
  }

  function idError(submitted: boolean) {
    if (area || (!submitted && !id)) return
    if (!id) return 'Enter a number.'
    return (
      ospfAreaIdError(id) ??
      newNameError(
        id,
        areas.map((other) => ({ name: other.id, queued: other.queued })),
      )
    )
  }

  function networkError(network: string) {
    const other = areas.find((row) => row.id !== id && row.queued !== 'deleted' && row.networks.includes(network))
    return other ? `Already in area ${other.id}.` : prefixError(network, false)
  }

  function rangeError(prefix: string, index: number, submitted: boolean) {
    if (!prefix.trim()) return submitted && 'Enter a prefix.'
    if (values.ranges.findIndex((range) => range.prefix.trim() === prefix.trim()) !== index) {
      return `${prefix.trim()} is already in the list.`
    }
    return prefixError(prefix, ipv6)
  }

  return (
    <FormDrawer
      title={area ? `Edit ${name} area ${id}` : `Add ${name} area`}
      dirty={area ? ops.length > 0 : ops.length > 1 || ops[0].path.length > ospfAreaPath(version, id).length}
      onSubmit={() => queueChanges(ops, { kind: area ? 'changed' : 'new', text: `${name} area ${id}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Area"
            required={!area}
            data-autofocus={area ? undefined : true}
            disabled={!!area}
            placeholder="0"
            value={idInput}
            onChange={setId}
            error={idError(submitted)}
            hint={area ? undefined : 'A number, also in the form 0.0.0.1. Area 0 connects all others.'}
          />
          {!ipv6 && (
            <>
              <ListField
                label="Networks"
                data-autofocus={area ? true : undefined}
                placeholder="192.0.2.0/24"
                {...field('networks')}
                check={networkError}
                error={
                  values.networks.length > 0 &&
                  withArea.length > 0 &&
                  `Not possible together with an area for interfaces, which ${withArea.map((iface) => iface.name).join(', ')} ${withArea.length === 1 ? 'has' : 'have'}.`
                }
                hint="OSPF runs on the interfaces with an address in one of them."
              />
              <SelectField
                label="Authentication"
                options={['plaintext-password', 'md5']}
                empty="None"
                {...field('authentication')}
                hint="For all interfaces of the area. The password or the keys are set for each interface."
              />
            </>
          )}

          <Fieldset legend="Type">
            <Stack gap="xs">
              <SelectField
                label="Area type"
                data-autofocus={area && ipv6 ? true : undefined}
                options={['stub', 'nssa']}
                empty="Normal"
                {...field('type')}
                hint="A stub area gets a default route instead of external routes. An NSSA is like it, but can have external routes of its own. Area 0 has to be normal."
              />
              {['stub', 'nssa'].includes(values.type) && (
                <>
                  <CheckField
                    label="No summary"
                    {...field('noSummary')}
                    hint="Also replaces the routes to other areas with the default route."
                  />
                  {!ipv6 && (
                    <TextField
                      label="Cost of the default route"
                      inputMode="numeric"
                      placeholder="1"
                      {...field('defaultCost')}
                      error={numberError(values.defaultCost, 0, MAX_COST)}
                    />
                  )}
                </>
              )}
              {values.type === 'nssa' && !ipv6 && (
                <SelectField
                  label="Translate external routes"
                  options={['always', 'candidate', 'never']}
                  empty="Default (candidate)"
                  {...field('translate')}
                  hint="Whether this router passes the area's external routes on to other areas. As candidate, the border routers choose one of them."
                />
              )}
              {values.type === 'nssa' && ipv6 && (
                <CheckField label="Announce a default route into the area" {...field('originateDefault')} />
              )}
            </Stack>
          </Fieldset>

          <EntriesField
            legend="Ranges"
            entryName="range"
            {...field('ranges')}
            entries={values.ranges}
            blank={blankOspfRange}
          >
            {(range, updateRange, isNew) => (
              <Stack gap="xs">
                <TextField
                  label="Prefix"
                  disabled={!isNew}
                  placeholder={ipv6 ? '2001:db8::/32' : '192.0.2.0/24'}
                  value={range.prefix}
                  onChange={(prefix) => updateRange({ prefix })}
                  error={rangeError(range.prefix, values.ranges.indexOf(range), submitted)}
                  hint="Other areas get this one route instead of one for each network in it."
                />
                {!ipv6 && (
                  <SimpleGrid cols={2} spacing="xs">
                    <TextField
                      label="Cost"
                      inputMode="numeric"
                      placeholder="automatic"
                      value={range.cost}
                      onChange={(cost) => updateRange({ cost })}
                      error={numberError(range.cost, 0, MAX_COST)}
                    />
                    <TextField
                      label="Announce as"
                      placeholder="the same prefix"
                      value={range.substitute}
                      onChange={(substitute) => updateRange({ substitute })}
                      error={prefixError(range.substitute, false)}
                    />
                  </SimpleGrid>
                )}
                <CheckField
                  label="Don't announce"
                  value={range.notAdvertise}
                  onChange={(notAdvertise) => updateRange({ notAdvertise })}
                  hint="Hides the networks in the range from other areas."
                />
              </Stack>
            )}
          </EntriesField>
        </Stack>
      )}
    </FormDrawer>
  )
}
