import { MASK_PLACEHOLDER } from './masking'

/** The version of VyOS that wrote a configuration file. VyOS writes it at the
 * very end, so a file without it is incomplete. */
export function backupRelease(content: string): string | undefined {
  return /config-version: "[^"]+".*\s+\S+ Release version: (\S+)(?: \*\/)?\s*$/.exec(content)?.[1]
}

/** Why a file can't be restored. */
export function backupFileError(content: string): string | undefined {
  if (content.includes(MASK_PLACEHOLDER)) {
    return 'Passwords and keys are masked in this file, as in every download from the Config Tree. Choose a backup from this page or a copy of /config/config.boot.'
  }
  if (/^\s*(set|delete) /.test(content)) {
    return "This file contains commands and isn't a backup. Choose a backup from this page or a copy of /config/config.boot."
  }
  if (!backupRelease(content)) {
    return "This isn't a complete VyOS configuration: the version at its end is missing. Choose a backup from this page or a copy of /config/config.boot."
  }
}

/** The statements of a configuration file: a node that opens with its words, a node that
 * closes, or a line of words. Comments are left out, and a quoted value is one word, so
 * words inside of it never count. Lines don't matter, so `a { b { } }` is read as VyOS
 * writes it on several. */
function* statements(content: string): Generator<{ words: string[]; opens?: boolean; closes?: boolean }> {
  let words: string[] = []
  let word: string | undefined
  const endWord = () => {
    if (word !== undefined) words.push(word)
    word = undefined
  }
  const endLine = function* () {
    endWord()
    if (words.length > 0) yield { words }
    words = []
  }
  for (let i = 0; i < content.length; i++) {
    const char = content[i]
    if (char === '"' || char === "'") {
      // VyOS writes a quote inside of a value as \" and a backslash as \\.
      let end = i + 1
      while (end < content.length && content[end] !== char) end += char === '"' && content[end] === '\\' ? 2 : 1
      word = (word ?? '') + content.slice(i + 1, end)
      i = end
    } else if (char === '/' && word === undefined && content[i + 1] === '*') {
      const end = content.indexOf('*/', i + 2)
      i = end < 0 ? content.length : end + 1
    } else if (char === '/' && word === undefined && content[i + 1] === '/') {
      const end = content.indexOf('\n', i)
      i = end < 0 ? content.length : end - 1
    } else if (char === '\n') {
      yield* endLine()
    } else if (char === '{') {
      endWord()
      yield { words, opens: true }
      words = []
    } else if (char === '}') {
      // A node can close on the line of its last value.
      yield* endLine()
      yield { words: [], closes: true }
    } else if (/\s/.test(char)) {
      endWord()
    } else {
      word = (word ?? '') + char
    }
  }
  yield* endLine()
}

/** What the file says about `service https api`, which this app needs to reach the
 * router: that node at the right place, `service https` without it, or neither. */
export function backupHttpsApi(content: string): 'api' | 'https' | 'none' {
  const path: string[] = []
  let found: 'api' | 'https' | 'none' = 'none'
  for (const { words, opens, closes } of statements(content)) {
    if (closes) {
      path.pop()
      continue
    }
    const here = [...path, words[0]].join(' ')
    if (here === 'service https api') found = 'api'
    else if (here === 'service https' && found === 'none') found = 'https'
    if (opens) path.push(words[0])
  }
  return found
}
