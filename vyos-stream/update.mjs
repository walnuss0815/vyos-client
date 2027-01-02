// Writes version.json, the versions of VyOS Stream in the format that
// `system update-check url` of VyOS reads, newest first. VyOS has such a file
// only for rolling.
//
// Usage: node vyos-stream/update.mjs
//
// Some versions of VyOS run text from this file as root
// (https://vyos.dev/T8497). So only the version comes from the page, in one of
// the two known forms, and everything else is built here. Anything unexpected
// is an error, and the file stays as it is.

import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const pageAddress = 'https://vyos.net/get/stream/'
// Both forms sort by age as plain text. Look at the order below before you add another.
const isoName = /^vyos-(\d{4}\.\d{2}|1\.5-stream-\d{4}-Q[1-4])-generic-amd64\.iso$/

// As in e2e/download-vyos-iso.sh.
const isoAddress = (version) =>
  `https://community-downloads.vyos.dev/stream/${version}/vyos-${version}-generic-amd64.iso`

function versionsOf(page) {
  // Addresses of links, and names of files in their text.
  const found = page.match(/[^\s"'<>]*\.iso/gi) ?? []
  if (found.length === 0) throw new Error(`no versions on ${pageAddress}: has its layout changed?`)
  const versions = found.map((text) => {
    const name = text.split('/').at(-1)
    const match = isoName.exec(name)
    if (!match) throw new Error(`unexpected name of an ISO on ${pageAddress}: ${JSON.stringify(name)}`)
    // Otherwise a download that has moved would look like one that is gone.
    if (text !== name && text !== isoAddress(match[1])) {
      throw new Error(`unexpected address of an ISO on ${pageAddress}: ${JSON.stringify(text)}`)
    }
    if (!page.includes(`"${isoAddress(match[1])}"`)) throw new Error(`no link to the ISO of ${match[1]} on ${pageAddress}`)
    return match[1]
  })
  return [...new Set(versions)].sort().reverse()
}

export async function update(file, fetch = globalThis.fetch) {
  const request = async (address, method = 'GET') => {
    const response = await fetch(address, { method, signal: AbortSignal.timeout(30_000) })
    if (!response.ok && !(method === 'HEAD' && response.status === 404)) {
      throw new Error(`${address} answered with ${response.status}`)
    }
    return response
  }

  const entries = []
  for (const version of versionsOf(await (await request(pageAddress)).text())) {
    const url = isoAddress(version)
    if (!(await request(url, 'HEAD')).ok) {
      console.log(`${version}: left out, its ISO is gone`)
      continue
    }
    // The page has no dates, but the signature has one.
    const signature = await (await request(`${url}.minisig`)).text()
    const seconds = /^trusted comment: timestamp:(\d{10})(?:\s|$)/m.exec(signature)?.[1]
    if (!seconds) throw new Error(`no date in ${url}.minisig`)
    const timestamp = new Date(seconds * 1000).toISOString().replace('.000Z', 'Z')
    entries.push({ url, version, timestamp })
  }
  if (entries.length === 0) throw new Error('no ISO can be downloaded')

  writeFileSync(file, `${JSON.stringify(entries, null, 2)}\n`)
  console.log(`newest version: ${entries[0].version}`)
}

if (import.meta.main) await update(fileURLToPath(new URL('version.json', import.meta.url)))
