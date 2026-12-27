import { Button, Stack, TextInput } from '@mantine/core'
import { useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import FormDrawer from '../../components/FormDrawer'
import InfoTooltip from '../../components/InfoTooltip'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import { useInterfaceConfig } from '../../hooks/useInterfaceConfig'
import { noExtensionInputProps } from '../../lib/inputProtection'
import { vrfPath } from '../../lib/interfaceParse'
import type { Vrf } from '../../lib/interfaceTypes'
import { compareNumbers, compareStrings } from '../../lib/sortable'
import { isValidVyOSIdentifier } from '../../lib/vyosIdentifier'
import { usePendingChangesStore } from '../../store/pendingChanges'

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
  const { vrfs, vrfsLoaded, isError } = useInterfaceConfig()
  const [adding, setAdding] = useState(false)
  const add = usePendingChangesStore((s) => s.add)

  function queueDelete({ name }: Vrf) {
    add({ op: { op: 'delete', path: vrfPath(name) }, label: `delete vrf name ${name}` })
  }

  const addButton = <Button onClick={() => setAdding(true)}>Add VRF</Button>

  return (
    <>
      <AreaAction>{addButton}</AreaAction>

      <LoadState loaded={vrfsLoaded} isError={isError} error="Failed to load VRF configuration.">
        <DataTable
          rows={vrfs}
          rowKey={(vrf) => vrf.name}
          columns={columns}
          actions={(vrf) => <RowAction kind="delete" target={`VRF ${vrf.name}`} onClick={() => queueDelete(vrf)} />}
          empty="No VRFs yet."
          emptyAction={addButton}
        />
      </LoadState>

      {adding && <VrfForm existingNames={vrfs.map((vrf) => vrf.name)} onClose={() => setAdding(false)} />}
    </>
  )
}

function VrfForm({ existingNames, onClose }: { existingNames: string[]; onClose: () => void }) {
  const [nameInput, setNameInput] = useState('')
  const [tableInput, setTableInput] = useState('')
  const add = usePendingChangesStore((s) => s.add)

  const name = nameInput.trim()
  const table = tableInput.trim()

  function nameError() {
    if (!name) return 'Enter a name.'
    if (!isValidVyOSIdentifier(name)) return 'Use only letters, digits, - and _, starting with a letter or digit.'
    if (existingNames.includes(name)) return `VRF ${name} already exists.`
  }

  function tableError() {
    if (!table) return 'Enter a routing table ID.'
    if (!/^\d+$/.test(table)) return 'Must be a whole number.'
  }

  function queue() {
    add({
      op: { op: 'set', path: vrfPath(name, 'table'), value: table },
      label: `set vrf name ${name} table '${table}'`,
    })
  }

  return (
    <FormDrawer title="Add VRF" dirty={name !== '' || table !== ''} onSubmit={queue} onClose={onClose}>
      {(submitted) => (
        <Stack gap="sm">
          <TextInput
            {...noExtensionInputProps}
            label="Name"
            required
            data-autofocus
            placeholder="red"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            error={(submitted || name) && nameError()}
            rightSection={
              <InfoTooltip text="A VRF is a separate, isolated routing table. Interfaces are assigned to it on the Ethernet, Bonding and Bridge tabs." />
            }
            rightSectionPointerEvents="all"
          />
          <TextInput
            {...noExtensionInputProps}
            label="Routing table ID"
            required
            inputMode="numeric"
            placeholder="100"
            value={tableInput}
            onChange={(e) => setTableInput(e.target.value)}
            error={(submitted || table) && tableError()}
            rightSection={
              <InfoTooltip text="Can't be changed later. To use another one, delete the VRF and create it again." />
            }
            rightSectionPointerEvents="all"
          />
        </Stack>
      )}
    </FormDrawer>
  )
}
