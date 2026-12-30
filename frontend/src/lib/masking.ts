/**
 * Sensitive-leaf masking, mirroring backend/internal/mask exactly. Both
 * sides read the same source of truth: /shared/sensitive-fields.json.
 * See that file's $comment for the matching rules.
 */
import sensitiveFields from '@shared/sensitive-fields.json'

export const MASK_PLACEHOLDER = '••••••••'

const sensitiveLeafNames = new Set(
  sensitiveFields.sensitiveLeafNames.map((name) => normalize(name)),
)

const sensitivePaths = sensitiveFields.sensitivePaths.map((path) => normalize(path).split(' '))
const sensitiveUrlPaths = sensitiveFields.sensitiveUrlPaths.map((path) => normalize(path).split(' '))
const sensitiveOptionPaths = sensitiveFields.sensitiveOptionPaths.map((path) => normalize(path).split(' '))
const publicValuePaths = sensitiveFields.publicValuePaths.map((path) => normalize(path).split(' '))

const sensitiveKeyPatterns = sensitiveFields.sensitiveKeyPatterns.map((pattern) => normalize(pattern))

function normalize(name: string): string {
  return name.toLowerCase().replaceAll('_', '-')
}

export function isSensitiveLeaf(leafName: string): boolean {
  return sensitiveLeafNames.has(normalize(leafName))
}

export function isSensitivePath(path: string[]): boolean {
  if (path.length === 0) return false
  return isSensitiveLeaf(path[path.length - 1])
}

/** Mirrors mask.IsSensitiveIdentifier in the Go backend - see that
 * function's own doc comment (and shared/sensitive-fields.json's
 * sensitiveKeyPatternsComment) for the full rationale: a
 * case-insensitive *substring* match against a tag-node's own
 * free-form identifier (e.g. a container environment variable's key,
 * "DB_PASSWORD"), deliberately different from isSensitiveLeaf's exact
 * match against fixed VyOS schema leaf names. */
export function isSensitiveIdentifier(name: string): boolean {
  const normalized = normalize(name)
  return sensitiveKeyPatterns.some((pattern) => normalized.includes(pattern))
}

/** Whether `path` ends like one of `ends`, which are from
 * shared/sensitive-fields.json. */
function endsLike(path: string[], ends: string[][]): boolean {
  return ends.some((end) => {
    const start = path.length - end.length
    return start >= 0 && end.every((name, i) => name === '*' || name === normalize(path[start + i]))
  })
}

/** Mirrors mask.IsMaskedPath in the Go backend - see that function's
 * own doc comment for the full rationale. Broader than
 * isSensitivePath: also catches the generic "value" leaf of a
 * tag-node collection (container/event-handler environment
 * variables, labels, sysctl parameters, ...) whose own identifier -
 * the second-to-last path segment - looks sensitive. The
 * publicValuePaths are exceptions from all of this. */
export function isMaskedPath(path: string[]): boolean {
  if (endsLike(path, publicValuePaths)) return false
  if (isSensitivePath(path) || [sensitivePaths, sensitiveUrlPaths, sensitiveOptionPaths].some((ends) => endsLike(path, ends)))
    return true
  if (path.length < 2 || path[path.length - 1] !== 'value') return false
  return isSensitiveIdentifier(path[path.length - 2])
}

/** Whether `op` contains a secret, so that it must not be stored. A URL or a
 * list of options only does with a login. */
export function carriesSecret(op: { path: string[]; value?: string }): boolean {
  return !!op.value && isMaskedPath(op.path) && maskValue(op.path, op.value) !== op.value
}

/** Returns value unchanged if path isn't masked, or the mask
 * placeholder if it is (see isMaskedPath). Of a URL, only the user name and
 * password are replaced, and of a list of options only the login. Mirrors mask.Value in the Go backend. */
export function maskValue(path: string[], value: string): string {
  if (endsLike(path, sensitiveOptionPaths)) return value.replace(/(^|\s)login=[^\s:]*:\S*/g, `$1login=${MASK_PLACEHOLDER}`)
  if (endsLike(path, sensitiveUrlPaths)) {
    if (!value.includes('@')) return value
    const [, scheme, address] = /^([a-z][a-z0-9+.-]*:\/\/).*@([^@]*)$/is.exec(value) ?? []
    if (scheme) return `${scheme}${MASK_PLACEHOLDER}@${address}`
  }
  return isMaskedPath(path) ? MASK_PLACEHOLDER : value
}
