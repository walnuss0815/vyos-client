import { Alert, Button, Stack } from '@mantine/core'
import { useState } from 'react'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import EntryDrawer from '../../components/EntryDrawer'
import FormDrawer from '../../components/FormDrawer'
import GenerateButton from '../../components/GenerateButton'
import GeneratedSecretField from '../../components/GeneratedSecretField'
import LoadState from '../../components/LoadState'
import PemField from '../../components/pki/PemField'
import PrivateKeyFields from '../../components/pki/PrivateKeyFields'
import RowAction from '../../components/RowAction'
import SecretField from '../../components/SecretField'
import Section from '../../components/Section'
import ShownOnce from '../../components/ShownOnce'
import TextField from '../../components/TextField'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { requestErrorText } from '../../lib/api'
import type { Secret } from '../../lib/configOps'
import { newNameError } from '../../lib/fieldChecks'
import { pemError, privateKeyError, publicKeyFile, type PrivateKeyValues } from '../../lib/pem'
import {
  blankKeyPairFormValues,
  dhFormToOps,
  keyPairFormToOps,
  keyPairToFormValues,
  opensshFormToOps,
  opensshPrivateKeyError,
  opensshPublicKeyError,
  type PKIKeyPairFormValues,
} from '../../lib/pkiKeyMaterialForm'
import {
  openvpnKeyError,
  openvpnKeyOps,
  openvpnKeyPath,
  parseOpenvpnKeys,
  type OpenvpnKey,
} from '../../lib/openvpnKeyForm'
import { parsePKIConfig, pkiDHPath, pkiKeyPairPath, pkiNameError, pkiOpensshPath } from '../../lib/pkiParse'
import type { PKIDHParams, PKIKeyPair, PKIOpensshKey } from '../../lib/pkiTypes'
import type { Queued } from '../../lib/queuedRows'
import { createOpenvpnKey } from '../../lib/randomKeys'
import { compareStrings } from '../../lib/sortable'
import { generateKeyPair, type ConfigOp } from '../../lib/vyosApi'
import { queueChanges } from '../../store/pendingChanges'

const keyPairColumns: Column<PKIKeyPair>[] = [
  { label: 'Name', render: (pair) => pair.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  { label: 'Public key', render: (pair) => (pair.hasPublicKey ? 'set' : 'none') },
  { label: 'Private key', render: (pair) => (pair.hasPrivateKey ? 'set' : 'none') },
]

const dhColumns: Column<PKIDHParams>[] = [
  { label: 'Name', render: (dh) => dh.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
]

export default function KeyMaterialPage() {
  const { rows, loaded, isError } = useQueuedConfig('pki')

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load PKI configuration.">
      <KeyPairs
        {...KEY_PAIRS}
        pairs={rows(
          (pki) => parsePKIConfig(pki).keyPairs,
          (pair) => pkiKeyPairPath(pair.name),
        )}
      />
      <KeyPairs
        {...OPENSSH_KEYS}
        pairs={rows(
          (pki) => parsePKIConfig(pki).opensshKeys,
          (key) => pkiOpensshPath(key.name),
        )}
      />
      <DHParameters
        entries={rows(
          (pki) => parsePKIConfig(pki).dhParams,
          (dh) => pkiDHPath(dh.name),
        )}
      />
      <OpenvpnKeys keys={rows(parseOpenvpnKeys, ({ name }) => openvpnKeyPath(name))} />
    </LoadState>
  )
}

/** What differs between the two kinds of keys. */
interface KeyKind<K extends PKIKeyPair> {
  title: string
  help: string
  noun: string
  path: (name: string, ...rest: string[]) => string[]
  toOps: (name: string, before: K | undefined, values: PKIKeyPairFormValues) => ConfigOp[]
  /** Creates a new one, with the public key as the other side needs it. */
  generate: () => Promise<{ publicKey: string; privateKey: string }>
  publicKeyHint: string
  checkPublicKey: (text: Secret) => string | undefined
  checkPrivateKey: (values: PrivateKeyValues) => string | undefined
}

const KEY_PAIRS: KeyKind<PKIKeyPair> = {
  title: 'Key pairs',
  help: 'Keys without a certificate, for example for IPsec.',
  noun: 'key pair',
  path: pkiKeyPairPath,
  toOps: keyPairFormToOps,
  generate: async () => {
    const { publicKey, privateKey } = await generateKeyPair('key-pair')
    return { publicKey: publicKeyFile(publicKey), privateKey }
  },
  publicKeyHint: 'Paste the whole text of the key file. The BEGIN and END lines can stay.',
  checkPublicKey: (text) => pemError(text ?? '', 'publicKey'),
  checkPrivateKey: privateKeyError,
}

const OPENSSH_KEYS: KeyKind<PKIOpensshKey> = {
  title: 'OpenSSH keys',
  help: 'Keys in the format of ssh-keygen. SSH can trust one as the CA that signs the keys of users: that only needs its public key.',
  noun: 'OpenSSH key',
  path: pkiOpensshPath,
  toOps: opensshFormToOps,
  generate: () => generateKeyPair('ssh'),
  publicKeyHint: 'Paste the line of the .pub file. VyOS only accepts RSA keys here.',
  checkPublicKey: opensshPublicKeyError,
  checkPrivateKey: opensshPrivateKeyError,
}

function KeyPairs<K extends PKIKeyPair>({ pairs, ...kind }: KeyKind<K> & { pairs: Queued<K>[] }) {
  const { title, help, noun, path } = kind
  const [form, setForm] = useState<{ pair?: K }>()
  const addButton = <Button onClick={() => setForm({})}>Add {noun}</Button>

  return (
    <Section title={title} help={help} action={addButton}>
      <DataTable
        rows={pairs}
        rowKey={(pair) => pair.name}
        columns={keyPairColumns}
        actions={(pair) => {
          const target = `${noun} ${pair.name}`
          return (
            <>
              {pair.queued !== 'deleted' && <RowAction kind="edit" target={target} onClick={() => setForm({ pair })} />}
              <DeleteAction row={pair} path={path(pair.name)} target={target} />
            </>
          )
        }}
        empty={`No ${noun}s yet.`}
        emptyAction={addButton}
      />
      {form && <KeyPairForm kind={kind} pair={form.pair} pairs={pairs} onClose={() => setForm(undefined)} />}
    </Section>
  )
}

interface KeyPairFormProps<K extends PKIKeyPair> {
  kind: KeyKind<K>
  /** undefined = adding a new key. */
  pair?: K
  pairs: Queued<K>[]
  onClose: () => void
}

function KeyPairForm<K extends PKIKeyPair>({ kind, pair, pairs, onClose }: KeyPairFormProps<K>) {
  const { noun, path } = kind
  const [nameInput, setNameInput] = useState(pair?.name ?? '')
  const [values, setValues] = useState(pair ? keyPairToFormValues(pair) : blankKeyPairFormValues())
  const [generated, setGenerated] = useState<{ busy?: true; publicKey?: string; error?: string }>({})

  const name = nameInput.trim()
  const ops = kind.toOps(name, pair, values)

  const update = (changed: Partial<PKIKeyPairFormValues>) => setValues((v) => ({ ...v, ...changed }))

  async function generate() {
    setGenerated({ busy: true })
    try {
      const keys = await kind.generate()
      update({ ...keys, passwordProtected: false })
      setGenerated({ publicKey: keys.publicKey })
    } catch (err) {
      setGenerated({ error: requestErrorText(err) })
    }
  }

  return (
    <FormDrawer
      waiting={generated.busy}
      title={pair ? `Edit ${noun} ${name}` : `Add ${noun}`}
      dirty={pair ? ops.length > 0 : name !== '' || ops[0].path.length > 3}
      onSubmit={() => queueChanges(ops, { kind: pair ? 'changed' : 'new', text: `${noun} ${name}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Name"
            required={!pair}
            data-autofocus={pair ? undefined : true}
            locked={!!pair}
            value={nameInput}
            onChange={setNameInput}
            error={
              !pair &&
              (submitted || name) &&
              (newNameError(name, pairs) ?? (/\s/.test(name) ? 'Leave out the spaces.' : undefined))
            }
          />
          <div>
            <GenerateButton
              target={noun}
              exists={!!(pair?.hasPublicKey || pair?.hasPrivateKey || values.publicKey || values.privateKey)}
              loading={generated.busy}
              onGenerate={() => void generate()}
            />
            {generated.error && (
              <Alert color="red" py="xs" mt="xs" role="alert">
                {generated.error}
              </Alert>
            )}
            {generated.publicKey && values.publicKey === generated.publicKey && (
              <ShownOnce target="Public key" text={generated.publicKey} />
            )}
          </div>
          {/* So that nothing is typed that the new key would replace. */}
          <Stack gap="sm" inert={generated.busy}>
            <SecretField
              label="Public key"
              data-autofocus={pair ? true : undefined}
              placeholder="none"
              value={values.publicKey}
              onChange={(publicKey) => update({ publicKey })}
              isSet={!!pair?.hasPublicKey}
              path={path(name, 'public', 'key')}
              error={kind.checkPublicKey(values.publicKey)}
              hint={kind.publicKeyHint}
            />
            <PrivateKeyFields
              values={values}
              onChange={update}
              isSet={!!pair?.hasPrivateKey}
              path={path(name, 'private', 'key')}
              check={kind.checkPrivateKey}
            />
          </Stack>
        </Stack>
      )}
    </FormDrawer>
  )
}

function DHParameters({ entries }: { entries: Queued<PKIDHParams>[] }) {
  const [form, setForm] = useState<{ dh?: PKIDHParams }>()
  const addButton = <Button onClick={() => setForm({})}>Add DH parameters</Button>

  return (
    <Section
      title="Diffie-Hellman parameters"
      help="Some services, such as OpenVPN, use them to agree on a key. They are not secret."
      action={addButton}
    >
      <DataTable
        rows={entries}
        rowKey={(dh) => dh.name}
        columns={dhColumns}
        actions={(dh) => {
          const target = `DH parameters ${dh.name}`
          return (
            <>
              {dh.queued !== 'deleted' && <RowAction kind="edit" target={target} onClick={() => setForm({ dh })} />}
              <DeleteAction row={dh} path={pkiDHPath(dh.name)} target={target} />
            </>
          )
        }}
        empty="No DH parameters yet."
        emptyAction={addButton}
      />
      {form && <DHForm dh={form.dh} entries={entries} onClose={() => setForm(undefined)} />}
    </Section>
  )
}

interface DHFormProps {
  /** undefined = adding new parameters. */
  dh?: PKIDHParams
  entries: Queued<PKIDHParams>[]
  onClose: () => void
}

function DHForm({ dh, entries, onClose }: DHFormProps) {
  const [nameInput, setNameInput] = useState(dh?.name ?? '')
  const [parameters, setParameters] = useState(dh?.parameters ?? '')

  const name = nameInput.trim()
  const ops = dhFormToOps(name, dh, parameters)

  return (
    <FormDrawer
      title={dh ? `Edit DH parameters ${name}` : 'Add DH parameters'}
      dirty={ops.length > 0 || (!dh && name !== '')}
      onSubmit={() => queueChanges(ops, { kind: dh ? 'changed' : 'new', text: `DH parameters ${name}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Name"
            required={!dh}
            data-autofocus={dh ? undefined : true}
            locked={!!dh}
            value={nameInput}
            onChange={setNameInput}
            error={!dh && (submitted || name) && (newNameError(name, entries) ?? pkiNameError(name))}
          />
          <PemField
            label="Parameters"
            required
            data-autofocus={dh ? true : undefined}
            value={parameters}
            onChange={setParameters}
            error={submitted && !parameters.trim() ? 'Paste the parameters.' : pemError(parameters, 'dh')}
          />
        </Stack>
      )}
    </FormDrawer>
  )
}

const openvpnKeyColumns: Column<OpenvpnKey>[] = [
  { label: 'Name', render: ({ name }) => name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  { label: 'Key', render: ({ hasKey }) => (hasKey ? 'set' : 'none') },
]

function OpenvpnKeys({ keys }: { keys: Queued<OpenvpnKey>[] }) {
  const [form, setForm] = useState<{ entry?: OpenvpnKey }>()
  const addButton = <Button onClick={() => setForm({})}>Add OpenVPN key</Button>

  return (
    <Section
      title="OpenVPN keys"
      help="Keys that both sides of an OpenVPN tunnel have, in addition to certificates. VyOS calls them shared secrets."
      action={addButton}
    >
      <DataTable
        rows={keys}
        rowKey={({ name }) => name}
        columns={openvpnKeyColumns}
        actions={(entry) => {
          const target = `OpenVPN key ${entry.name}`
          return (
            <>
              {entry.queued !== 'deleted' && <RowAction kind="edit" target={target} onClick={() => setForm({ entry })} />}
              <DeleteAction row={entry} path={openvpnKeyPath(entry.name)} target={target} />
            </>
          )
        }}
        empty="No OpenVPN keys yet."
        emptyAction={addButton}
      />
      {form && (
        <EntryDrawer<OpenvpnKey & { key?: Secret }>
          noun="OpenVPN key"
          entry={form.entry}
          blank={{ name: '', hasKey: false, version: '' }}
          rows={keys}
          toOps={(before, { name, key, version }) => openvpnKeyOps(name.trim(), before, { key, version })}
          onClose={() => setForm(undefined)}
        >
          {({ values, update, submitted }) => (
            <>
              <GeneratedSecretField
                label="Key"
                required
                generate={() => {
                  update('version', '1')
                  return createOpenvpnKey()
                }}
                value={values.key}
                onChange={(key) => update('key', key)}
                isSet={values.hasKey}
                path={openvpnKeyPath(values.name.trim(), 'key')}
                error={openvpnKeyError(values.key ?? '') ?? (submitted && !values.key && !values.hasKey && 'Generate a key, or paste one.')}
                hint="Paste the whole file if the other side already has one."
              />
              <TextField
                label="Version"
                inputMode="numeric"
                placeholder="1"
                value={values.version}
                onChange={(version) => update('version', version)}
                hint="Of the key format. VyOS stores this value, but the current versions always use 1."
              />
            </>
          )}
        </EntryDrawer>
      )}
    </Section>
  )
}
