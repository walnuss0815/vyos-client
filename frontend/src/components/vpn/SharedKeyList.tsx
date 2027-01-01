import { useDhcpInterfaces } from '../../hooks/useDhcpInterfaces'
import { useIsSince } from '../../hooks/useIsSince'
import type { Queued } from '../../lib/queuedRows'
import { randomHex } from '../../lib/randomKeys'
import { compareStrings } from '../../lib/sortable'
import {
  blankSharedKey,
  sharedKeyPath,
  sharedKeyToOps,
  type SharedKey,
  type SharedKeyKind,
} from '../../lib/vpnCryptoForm'
import { fieldOf } from '../../lib/formFields'
import type { Column } from '../DataTable'
import ListField from '../ListField'
import GeneratedSecretField from '../GeneratedSecretField'
import SelectField from '../SelectField'
import EntryDrawer from '../EntryDrawer'
import EntryList from '../EntryList'

const KINDS = {
  psk: {
    title: 'Pre-shared keys',
    noun: 'pre-shared key',
    help: 'Peers with a pre-shared key find it here by their local and remote ID, or by their addresses if they have no IDs.',
    idHint: 'The local and remote IDs of the peers that use the key, or their addresses if they have no IDs.',
    idPlaceholder: '192.0.2.1, 203.0.113.1',
  },
  ppk: {
    title: 'Post-quantum keys',
    noun: 'post-quantum key',
    help: "An additional key for IKEv2 that also protects against quantum computers. A peer names it by its ID.",
    idHint: 'The names under which peers ask for the key. Each ID can only be in one key.',
    idPlaceholder: 'offices-2026',
  },
}

const columns: Column<SharedKey>[] = [
  { label: 'Name', render: (key) => key.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  { label: 'IDs', render: (key) => key.ids.join(', '), mono: true },
  { label: 'Key', render: (key) => (key.isSet.secret ? 'set' : 'none') },
]

export default function SharedKeyList({ kind, keys }: { kind: SharedKeyKind; keys: Queued<SharedKey>[] }) {
  const { title, noun, help, idHint, idPlaceholder } = KINDS[kind]
  const dhcpInterfaces = useDhcpInterfaces()
  const hasHex = useIsSince(2026, 3)

  function idError(id: string, own: string) {
    if (kind === 'psk') return
    const other = keys.find((key) => key.queued !== 'deleted' && key.name !== own.trim() && key.ids.includes(id))
    return other && `Already used by ${other.name}.`
  }

  return (
    <EntryList
      title={title}
      help={help}
      noun={noun}
      area="IPsec"
      rows={keys}
      path={(name) => sharedKeyPath(kind, name)}
      columns={columns}
      form={(key, onClose) => (
        <EntryDrawer
          noun={noun}
          area="IPsec"
          namePlaceholder="branch-office"
          entry={key}
          blank={blankSharedKey()}
          rows={keys}
          toOps={(before, after) => sharedKeyToOps(kind, before, after)}
          onClose={onClose}
        >
          {(form) => {
            const { values, submitted } = form
            const field = fieldOf(form)
            return (
              <>
                <ListField
                  label="IDs"
                  required
                  placeholder={idPlaceholder}
                  {...field('ids')}
                  check={(id) => idError(id, values.name)}
                  error={submitted && values.ids.length === 0 && 'Enter at least one ID.'}
                  hint={idHint}
                />
                <GeneratedSecretField
                  label="Key"
                  required
                  generate={() => randomHex(32)}
                  {...field('secret')}
                  isSet={values.isSet.secret}
                  path={[...sharedKeyPath(kind, values.name.trim()), 'secret']}
                  error={submitted && !values.isSet.secret && !values.secret?.trim() && 'Enter the key.'}
                  hint="The same on both sides."
                />
                {kind === 'psk' && (
                  <ListField
                    label="Addresses from DHCP on"
                    placeholder="none"
                    suggestions={dhcpInterfaces}
                    {...field('dhcpInterfaces')}
                    hint="Interfaces of this router whose address can change. It counts as another ID."
                  />
                )}
                <SelectField
                  label="Format of the key"
                  options={['plaintext', 'base64', ...(hasHex ? ['hex'] : [])]}
                  empty="Default (plaintext)"
                  {...field('secretType')}
                />
              </>
            )
          }}
        </EntryDrawer>
      )}
    />
  )
}
