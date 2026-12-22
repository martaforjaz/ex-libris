// Check the bundled books and, when present, a backup exported by the app.
import { readFileSync, statSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { baseBooks, baseCovers } from '../lib/catalog.ts'
import { catalogueKeys } from '../lib/keys.ts'

const backupFile = new URL('../backup/library.json', import.meta.url)
const states = ['Unread', 'Read', 'Reading']
const normalize = s => s.replace(/[łŁ]/g, 'l').normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
export const bookKey = (author, title) => [author, title].map(normalize).join('|')
const validText = s => typeof s === 'string' && s.length <= 500 && s.trim() === s &&
  !/[<>\x00-\x1f\x7f]/.test(s) && !!normalize(s)

function check(condition, message) {
  if (!condition) throw new Error(message)
}

function validImage(pic) {
  if (typeof pic !== 'string' || pic.length > 2300000) return false
  const parts = pic.match(/^data:image\/(jpeg|png|webp);base64,([a-zA-Z0-9+/]+={0,2})$/)
  if (!parts) return false
  const bytes = Buffer.from(parts[2], 'base64')
  if (bytes.length < 24 || bytes.toString('base64') !== parts[2]) return false
  const header = bytes.toString('latin1', 0, 12)
  if (parts[1] === 'jpeg') return header.startsWith('\xff\xd8\xff')
  if (parts[1] === 'png') return header.startsWith('\x89PNG\r\n\x1a\n')
  return header.startsWith('RIFF') && header.endsWith('WEBP')
}

function loadCatalog(requireBackup) {
  let source
  try {
    source = readFileSync(backupFile, 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    if (requireBackup) throw new Error('Place your exported backup at backup/library.json before restoring.')
    return {
      demo: true,
      snapshot: {
        library: 'ex-libris.v1',
        books: baseBooks.map(([author, title]) => ({ author, title, state: states[0] })),
        additions: [],
        removed: []
      }
    }
  }
  try {
    return { demo: false, snapshot: JSON.parse(source.replace(/^\uFEFF/, '')) }
  } catch {
    throw new Error('The backup does not contain valid JSON.')
  }
}

export function verifyCatalog({ requireBackup = false } = {}) {
  const { demo, snapshot } = loadCatalog(requireBackup)
  const { library, books, additions, removed } = snapshot ?? {}
  check(library === 'ex-libris.v1' && [books, additions, removed].every(Array.isArray),
    'Unrecognized backup format.')

  const records = new Map()
  check(baseBooks.length === baseCovers.length && baseBooks.length === catalogueKeys.length,
    'The bundled books, covers and keys have different lengths.')
  for (const [i, [a, t]] of baseBooks.entries()) {
    const key = catalogueKeys[i]
    check(bookKey(a, t) === key && !records.has(key), 'Invalid or duplicate bundled book key at position ' + (i + 1))
    records.set(key, { a, t })
    const cover = baseCovers[i]
    check(cover?.pic, 'A bundled book has no cover.')
    for (const url of [cover.pic, cover.edition].filter(Boolean)) {
      check(/^\/covers\/[\w.-]+\.(webp|png|jpe?g|svg)(\?.*)?$/.test(url), 'Invalid bundled cover path.')
      const file = statSync(new URL('../public' + url.split('?')[0], import.meta.url), { throwIfNoEntry: false })
      check(file?.isFile() && file.size, 'Missing or empty bundled cover at position ' + (i + 1))
    }
  }

  const operations = []
  for (const [i, item] of additions.entries()) {
    const { a, t, color, ink, accent, pic } = item ?? {}
    check(validText(a) && validText(t) && validImage(pic) &&
      [color, ink, accent].every(c => typeof c === 'string' && /^#[a-f0-9]{6}$/i.test(c)),
      'Invalid added book at position ' + (i + 1))
    const k = bookKey(a, t)
    check(!records.has(k), 'Duplicate added book.')
    records.set(k, { a, t })
    operations.push({ k, field: 'add', value: 0, previous: 0, book: { a, t, color, ink, accent, pic } })
  }

  const seen = new Set()
  for (const [i, book] of books.entries()) {
    const { author, title, state, coauthors = [] } = book ?? {}
    check(validText(author) && validText(title) && states.includes(state), 'Invalid book at position ' + (i + 1))
    const k = bookKey(author, title)
    const original = records.get(k)
    check(original?.a === author && original.t === title && !seen.has(k), 'Unknown or duplicate book.')
    seen.add(k)
    check(Array.isArray(coauthors) && coauthors.length <= 40 &&
      coauthors.every(name => validText(name) && name.length <= 120) &&
      new Set([author, ...coauthors].map(normalize)).size === 1 + coauthors.length, 'Invalid coauthors.')
    if (coauthors.length) operations.push({ k, field: 'coauthors', value: 0, previous: 0, book: { coauthors } })
    const value = states.indexOf(state)
    if (value) operations.push({ k, field: 'state', value, previous: 0 })
  }
  check(seen.size === records.size, 'The backup is missing book records.')
  check(new Set(removed).size === removed.length && removed.every(k => seen.has(k)), 'Invalid list of removed books.')
  for (const k of removed) operations.push({ k, field: 'removed', value: 1, previous: 0 })
  const count = books.length - removed.length
  const summary = (demo ? 'Demo catalog' : 'Local backup') + ' · ' + count +
    (count === 1 ? ' book · ' : ' books · ') + additions.length + ' added · ' + removed.length + ' removed'
  return { operations, summary, snapshot, demo }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(verifyCatalog().summary) }
  catch (error) { console.error(error.message); process.exitCode = 1 }
}
