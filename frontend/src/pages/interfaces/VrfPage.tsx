import { Button, Stack } from '@mantine/core'
import { useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import FormDrawer from '../../components/FormDrawer'
import LoadState from '../../components/LoadState'
import TextField from '../../components/TextField'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { parseVrfs, vrfPath, type Vrf } from '../../lib/interfaceParse'
import type { Queued } from '../../lib/queuedRows'
import { compareNumbers, compareStrings } from '../../lib/sortable'
import { isValidVyOSIdentifier } from '../../lib/vyosIdentifier'
import { queueChanges } from '../../store/pendingChanges'

const columns: Column<Vrf>[] = [
  { label: 'Name', render: (vrf) => vrf.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  {
    label: 'Routing table',
    render: (vrf) => vrf.table,
    compare: (a, b) => compareNumbers(Number(a.table), Number(b.table)),
    mono: true,
  },
]

export default function VrfPage() {
  const { rows, loaded, isError } = useQueuedConfig('vrf')
  const [adding, setAdding] = useState(false)

  const vrfs = rows(parseVrfs, (vrf) => vrfPath(vrf.name))

  const addButton = <Button onClick={() => setAdding(true)}>Add VRF</Button>

  return (
    <>
      <AreaAction>{addButton}</AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load VRF configuration.">
        <DataTable
          rows={vrfs}
          rowKey={(vrf) => vrf.name}
          columns={columns}
          actions={(vrf) => <DeleteAction row={vrf} path={vrfPath(vrf.name)} target={`VRF ${vrf.name}`} />}
          empty="No VRFs yet."
          emptyAction={addButton}
        />
      </LoadState>

      {adding && <VrfForm vrfs={vrfs} onClose={() => setAdding(false)} />}
    </>
  )
}

function VrfForm({ vrfs, onClose }: { vrfs: Queued<Vrf>[]; onClose: () => void }) {
  const [nameInput, setNameInput] = useState('')
  const [tableInput, setTableInput] = useState('')

  const name = nameInput.trim()
  const table = tableInput.trim()

  function nameError() {
    if (!name) return 'Enter a name.'
    if (!isValidVyOSIdentifier(name)) return 'Use only letters, digits, - and _, starting with a letter or digit.'
    const existing = vrfs.find((vrf) => vrf.name === name)
    if (existing?.queued === 'deleted') return `Commit the deletion of VRF ${name} before you use the name again.`
    if (existing) return `VRF ${name} already exists.`
  }

  function tableError() {
    if (!table) return 'Enter a routing table ID.'
    if (!/^\d+$/.test(table)) return 'Must be a whole number.'
  }

  function queue() {
    queueChanges([{ op: 'set', path: vrfPath(name, 'table'), value: table }], {
      kind: 'new',
      text: `VRF ${name}: routing table ${table}`,
    })
  }

  return (
    <FormDrawer title="Add VRF" dirty={name !== '' || table !== ''} onSubmit={queue} onClose={onClose}>
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Name"
            required
            data-autofocus
            placeholder="red"
            value={nameInput}
            onChange={setNameInput}
            error={(submitted || name) && nameError()}
            hint="A VRF is a separate, isolated routing table. Interfaces are assigned to it on the Ethernet, Bonding and Bridge tabs."
          />
          <TextField
            label="Routing table ID"
            required
            inputMode="numeric"
            placeholder="100"
            value={tableInput}
            onChange={setTableInput}
            error={(submitted || table) && tableError()}
            hint="Can't be changed later. To use another one, delete the VRF and create it again."
          />
        </Stack>
      )}
    </FormDrawer>
  )
}
