import { useState } from 'react'
import { buttonClass, inputClass } from '../lib/formStyles'
import { noExtensionInputProps } from '../lib/inputProtection'
import { onEnter } from '../lib/onEnter'
import { ApiError } from '../lib/api'
import { MASK_PLACEHOLDER, isMaskedPath } from '../lib/masking'
import type { ConfigOp } from '../lib/vyosApi'
import { revealValue } from '../lib/vyosApi'
import { usePendingChangesStore } from '../store/pendingChanges'

/**
 * Generic add/remove UI for any VyOS tagNode-keyed id+value pair list
 * (`<tag> <id> value <value>`) - e.g. an event handler's
 * `environment` entries. Mirrors ChipList.tsx's
 * "build ops inline, queue immediately by default" convention for
 * simple multi-entry leaves, extended to two fields (an id and a
 * value) instead of one.
 */
export default function KeyValuePairList({
  items,
  basePath,
  pathLabel,
  idPlaceholder,
  valuePlaceholder,
}: {
  items: { id: string; value: string }[]
  /** Path up to and including the tagNode name itself, e.g.
   * containerNamePath(name, 'environment') - the id and 'value' are
   * appended by this component. */
  basePath: string[]
  /** Human-readable dotted path for the pending-changes label. */
  pathLabel: string
  idPlaceholder?: string
  valuePlaceholder?: string
}) {
  const [newId, setNewId] = useState('')
  const [newValue, setNewValue] = useState('')
  const add = usePendingChangesStore((s) => s.add)

  const trimmedId = newId.trim()
  const taken = items.some((i) => i.id === trimmedId)
  const valid = trimmedId !== '' && !taken && newValue.trim() !== ''

  function queueAdd() {
    if (!valid) return
    const op: ConfigOp = { op: 'set', path: [...basePath, trimmedId, 'value'], value: newValue.trim() }
    add({ op, label: `set ${pathLabel} ${trimmedId} value '${newValue.trim()}'` })
    setNewId('')
    setNewValue('')
  }

  function queueRemove(id: string) {
    const op: ConfigOp = { op: 'delete', path: [...basePath, id] }
    add({ op, label: `delete ${pathLabel} ${id}` })
  }

  return (
    <div>
      <ul className="space-y-1">
        {items.map((item) => (
          <Entry
            key={item.id}
            item={item}
            path={[...basePath, item.id, 'value']}
            masked={isMaskedPath([...basePath, item.id, 'value'])}
            onRemove={() => queueRemove(item.id)}
          />
        ))}
        {items.length === 0 && <li className="text-xs text-slate-500">None configured.</li>}
      </ul>
      <div className="mt-2 flex items-center gap-2">
        <input
          {...noExtensionInputProps}
          value={newId}
          onChange={(e) => setNewId(e.target.value)}
          onKeyDown={onEnter(queueAdd)}
          placeholder={idPlaceholder ?? 'name'}
          className={inputClass}
        />
        <input
          {...noExtensionInputProps}
          value={newValue}
          onChange={(e) => setNewValue(e.target.value)}
          onKeyDown={onEnter(queueAdd)}
          placeholder={valuePlaceholder ?? 'value'}
          className={inputClass}
        />
        <button type="button" onClick={queueAdd} disabled={!valid} className={`bg-accent-600 ${buttonClass}`}>
          Add
        </button>
      </div>
      {taken && <p className="mt-1 text-xs text-danger-500">This name is already used.</p>}
    </div>
  )
}

/**
 * A single id/value row. Mirrors TreeNode.tsx's LeafRow Reveal
 * pattern for a masked entry (same POST /api/config/reveal
 * mechanism, same Reveal/Hide toggle), scaled down to this
 * component's flatter, single-line-per-entry layout.
 */
function Entry({
  item,
  path,
  masked,
  onRemove,
}: {
  item: { id: string; value: string }
  path: string[]
  masked: boolean
  onRemove: () => void
}) {
  const [revealed, setRevealed] = useState<string | null>(null)
  const [revealing, setRevealing] = useState(false)
  const [revealError, setRevealError] = useState<string | null>(null)

  const displayValue = revealed ?? (masked ? MASK_PLACEHOLDER : item.value)

  async function reveal() {
    setRevealing(true)
    setRevealError(null)
    try {
      const { value: real } = await revealValue(path)
      setRevealed(real)
    } catch (err) {
      setRevealError(err instanceof ApiError ? err.message : 'Failed to reveal value.')
    } finally {
      setRevealing(false)
    }
  }

  function hide() {
    setRevealed(null)
    setRevealError(null)
  }

  return (
    <li className="flex flex-col gap-1 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-mono text-slate-300">
          {item.id}{' '}
          <span className={masked && !revealed ? 'italic text-slate-500' : 'text-slate-500'}>
            = {displayValue}
          </span>
        </span>
        <div className="flex items-center gap-2">
          {masked &&
            (revealed ? (
              <button type="button" onClick={hide} className="text-accent-500 hover:text-accent-400">
                Hide
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void reveal()}
                disabled={revealing}
                className="text-accent-500 hover:text-accent-400 disabled:opacity-50"
              >
                {revealing ? 'Revealing…' : 'Reveal'}
              </button>
            ))}
          <button
            type="button"
            onClick={onRemove}
            className="text-slate-500 hover:text-danger-500"
            aria-label={`Remove ${item.id}`}
          >
            Remove
          </button>
        </div>
      </div>
      {revealError && <p className="text-danger-500">{revealError}</p>}
    </li>
  )
}
