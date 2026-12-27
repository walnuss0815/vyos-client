import { SimpleGrid } from '@mantine/core'
import ListField from '../../components/ListField'
import SelectField from '../../components/SelectField'
import TextField from '../../components/TextField'
import InterfaceCards, { type InterfaceType } from '../../components/interfaces/InterfaceCards'
import type { TypeFieldsProps } from '../../components/interfaces/InterfaceForm'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { numberError } from '../../lib/fieldChecks'
import {
  BOND_HASH_POLICIES,
  BOND_MODES,
  bondFormat,
  primaryError,
  type BondValues,
} from '../../lib/interfaceConfigForm'
import { isEthernetInterface } from '../../lib/interfaceType'

const BOND: InterfaceType<BondValues> = {
  node: 'bonding',
  kind: 'bond',
  prefix: 'bond',
  format: bondFormat,
  describe: ({ members, mode, primary }) => [
    members.length > 0 ? `members ${members.join(', ')}` : 'no members',
    mode || '802.3ad',
    primary && `primary ${primary}`,
  ],
  Fields: BondFields,
}

export default function BondingPage() {
  return <InterfaceCards type={BOND} />
}

function BondFields({ isNew, values, update, submitted }: TypeFieldsProps<BondValues>) {
  const ports = useInterfaceNames().filter(isEthernetInterface)

  return (
    <>
      <ListField
        label="Members"
        required={isNew}
        placeholder="eth1"
        suggestions={ports}
        value={values.members}
        onChange={(members) => update({ members })}
        error={submitted && isNew && values.members.length === 0 && 'Add at least one member.'}
        hint="The ports that work together as one link. They can't have addresses, VLANs or a VRF of their own."
      />
      <SimpleGrid cols={2} spacing="xs">
        <SelectField
          label="Mode"
          options={BOND_MODES}
          empty="Default (802.3ad)"
          value={values.mode}
          onChange={(mode) => update({ mode })}
          hint="802.3ad (LACP) needs a switch that supports it. active-backup works with any switch."
        />
        <SelectField
          label="Primary member"
          options={values.members}
          empty="None"
          value={values.primary}
          onChange={(primary) => update({ primary })}
          error={primaryError(values)}
          hint="Used whenever it is up. Only for active-backup and the two load balancing modes."
        />
        <SelectField
          label="Hash policy"
          options={BOND_HASH_POLICIES}
          empty="Default (layer2)"
          value={values.hashPolicy}
          onChange={(hashPolicy) => update({ hashPolicy })}
          hint="What decides which member a connection uses. Only for 802.3ad, xor-hash and transmit-load-balance."
        />
        <SelectField
          label="LACP rate"
          options={['slow', 'fast']}
          empty="Default (slow)"
          value={values.lacpRate}
          onChange={(lacpRate) => update({ lacpRate })}
          hint="How often the other side sends its state: every 30 seconds or every second. Only for 802.3ad."
        />
        <TextField
          label="Minimum links"
          inputMode="numeric"
          placeholder="0"
          value={values.minLinks}
          onChange={(minLinks) => update({ minLinks })}
          error={numberError(values.minLinks, 0, 16)}
          hint="How many members have to be up for the bond to be up. Only for 802.3ad."
        />
      </SimpleGrid>
    </>
  )
}
