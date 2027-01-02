import { Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { asArray, isRecord } from '../../lib/configTree'
import { isMaskedPath, maskValue } from '../../lib/masking'
import { get } from '../../lib/queuedRows'
import { queueChanges } from '../../store/pendingChanges'
import FormDrawer from '../FormDrawer'
import SecretField from '../SecretField'
import TextField from '../TextField'

interface AddNodeDrawerProps {
  /** Empty for the whole configuration. */
  path: string[]
  /** The node at `path` after the commit. If it is a list, a value is added
   * to it, otherwise a node below it. */
  node: unknown
  onAdded?: () => void
  onClose: () => void
}

/** Adds any node or value that VyOS knows. */
export default function AddNodeDrawer({ path, node, onAdded, onClose }: AddNodeDrawerProps) {
  const isList = path.length > 0 && !isRecord(node)
  const [name, setName] = useState('')
  const [value, setValue] = useState('')

  const words = isList ? [] : splitWords(name)
  const target = [...path, ...words]
  const existing = words.length > 0 || isList ? get(node, words) : undefined
  const isLeaf = existing !== undefined && !isRecord(existing)
  const isTaken = isLeaf
    ? asArray(existing).includes(value)
    : existing !== undefined && (value === '' || get(existing, [value]) !== undefined)

  function nameError(submitted: boolean) {
    if (words.length === 0) return submitted && 'Enter a name.'
    // A secret in the name would be shown, and stored in the browser.
    const leaf = words.findIndex((_, i) => {
      const above = words.slice(0, i + 1)
      const found = get(node, above)
      return (
        i < words.length - 1 &&
        (isMaskedPath([...path, ...above]) || (found !== undefined && !isRecord(found)))
      )
    })
    if (leaf !== -1) return `Enter what comes after ${words[leaf]} as the value.`
    return !isLeaf && isTaken && 'This node already exists. Enter another one.'
  }

  function valueError(submitted: boolean) {
    if (value === '') return submitted && (isList || isLeaf) && 'Enter a value.'
    return isLeaf && isTaken && 'This value is already added.'
  }

  const valueField = {
    label: 'Value',
    required: isList,
    'data-autofocus': isList ? (true as const) : undefined,
    placeholder: isList ? undefined : 'Leave blank for a node without a value',
  }

  return (
    <FormDrawer
      title={isList ? `Add value to ${path.join(' ')}` : path.length > 0 ? `Add to ${path.join(' ')}` : 'Add node'}
      dirty={name !== '' || value !== ''}
      numbered
      onSubmit={() => {
        queueChanges(
          [{ op: 'set', path: target, value: value || undefined, ...(isLeaf && { additive: true }) }],
          { kind: 'new', text: target.join(' ') + (value && `: ${maskValue(target, value)}`) },
          { anyPath: true },
        )
        onAdded?.()
      }}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          {!isList && (
            <TextField
              label="Node"
              required
              data-autofocus
              placeholder={path.length > 0 ? undefined : 'system host-name'}
              hint="As on the command line, without “set”. You can enter several levels, separated by spaces. Put a name with spaces in quotes."
              value={name}
              onChange={setName}
              error={nameError(submitted)}
            />
          )}
          {isMaskedPath(target) ? (
            <SecretField
              {...valueField}
              isSet={false}
              path={target}
              value={value || undefined}
              onChange={(secret) => setValue(secret ?? '')}
              error={valueError(submitted)}
            />
          ) : (
            <TextField {...valueField} value={value} onChange={setValue} error={valueError(submitted)} />
          )}
          {!isList && isLeaf && !Array.isArray(existing) && (
            <Text size="xs" c="dimmed">
              This node already has a value. If VyOS allows several, yours is added, otherwise it replaces the old one.
            </Text>
          )}
        </Stack>
      )}
    </FormDrawer>
  )
}

/** Splits like a shell: `name "a b"` has two words. */
function splitWords(text: string): string[] {
  return [...text.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]).filter(Boolean)
}
