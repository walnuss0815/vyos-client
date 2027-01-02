import { SimpleGrid } from '@mantine/core'
import { useDhGroups } from '../../hooks/useDhGroups'
import { fieldOf, type HasField } from '../../lib/formFields'
import { nextRuleNumber } from '../../lib/ruleNumbers'
import {
  ENCRYPTION_CIPHERS,
  HASH_ALGORITHMS,
  HASHES_WITHOUT_PRF,
  newProposal,
  PRF_ALGORITHMS,
  type CryptoGroupKind,
  type Proposal,
} from '../../lib/vpnCryptoForm'
import EntriesField from '../EntriesField'
import SelectField from '../SelectField'
import TextField from '../TextField'

interface ProposalsFieldProps {
  kind: CryptoGroupKind
  value: Proposal[]
  onChange: (value: Proposal[]) => void
  hasField: HasField
}

export default function ProposalsField({ kind, value, onChange, hasField }: ProposalsFieldProps) {
  const isIke = kind === 'ike-group'
  const dhGroups = useDhGroups()

  function numberError(input: string) {
    const number = input.trim()
    if (!/^\d+$/.test(number)) return 'Enter a number.'
    if (value.filter((proposal) => proposal.number.trim() === number).length > 1) return 'Already in the list. Enter another one.'
  }

  return (
    <EntriesField
      legend="Proposals, in the order of their numbers"
      entryName="proposal"
      entries={value}
      onChange={onChange}
      blank={() => newProposal(kind, nextRuleNumber(value))}
    >
      {(proposal, update, isNew) => {
        // The first proposal of a new group is there from the start.
        const field = fieldOf<Proposal>({ values: proposal, update: (key, text) => update({ [key]: text }), hasField })
        return (
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Number"
              inputMode="numeric"
              required={isNew}
              locked={!isNew}
              {...field('number')}
              error={isNew && numberError(proposal.number)}
              hint="The other side gets the proposals in this order."
            />
            <SelectField
              label="Encryption"
              options={ENCRYPTION_CIPHERS}
              empty="Default (aes128)"
              {...field('encryption')}
            />
            <SelectField label="Hash" options={HASH_ALGORITHMS} empty="Default (sha1)" {...field('hash')} />
            {isIke && (
              <>
                <SelectField
                  label="DH group"
                  options={dhGroups}
                  empty="Default (2)"
                  {...field('dhGroup')}
                  hint="How strong the key exchange is. Groups below 14 can be broken today."
                />
                <SelectField
                  label="PRF"
                  options={PRF_ALGORITHMS}
                  empty="From the hash"
                  {...field('prf')}
                  error={
                    !proposal.prf && HASHES_WITHOUT_PRF.includes(proposal.hash) && `Choose one: ${proposal.hash} has none.`
                  }
                  hint="The function that derives the keys."
                />
              </>
            )}
            <SelectField
              label="Long packet counter"
              options={['optional', 'required', 'disabled']}
              empty="Default (disabled)"
              {...field('esn')}
              hint="Extended sequence numbers (ESN), for very fast tunnels that would run out of numbers for their packets."
            />
          </SimpleGrid>
        )
      }}
    </EntriesField>
  )
}
