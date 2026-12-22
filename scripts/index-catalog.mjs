// Only the demo index belongs in docs. Keep personal indexes and covers next to the backup.
import { mkdirSync, writeFileSync } from 'node:fs'
import { baseCovers } from '../lib/catalog.ts'
import { catalogueKeys } from '../lib/keys.ts'
import { bookKey, verifyCatalog } from './verify-catalog.mjs'

const { snapshot, demo } = verifyCatalog()
const folder = demo ? 'docs/' : 'backup/'
const dir = new URL('../' + folder, import.meta.url)
mkdirSync(dir, { recursive: true })

const escapeText = s => s.replace(/[&<>"|\\[\]*_\x60~]/g, c => '&#' + c.codePointAt(0) + ';')
const removed = new Set(snapshot.removed)
const images = new Map(catalogueKeys.map((id, i) => [id, '../public' + baseCovers[i].pic.split('?')[0]]))
if (!demo && snapshot.additions.length) {
  mkdirSync(new URL('covers/', dir), { recursive: true })
  for (const [i, { a, t, pic }] of snapshot.additions.entries()) {
    const key = bookKey(a, t)
    if (removed.has(key)) continue
    const [, type, data] = pic.match(/^data:image\/(jpeg|png|webp);base64,(.+)$/)
    const path = 'covers/cover-' + (i + 1) + '.' + type
    writeFileSync(new URL(path, dir), Buffer.from(data, 'base64'))
    images.set(key, path)
  }
}

const compare = new Intl.Collator('en', { sensitivity: 'base', numeric: true }).compare
const surname = name => name === 'Various authors' ? 'Various' : name.split(' ').at(-1)
const books = snapshot.books.filter(book => !removed.has(bookKey(book.author, book.title)))
  .sort((x, y) => compare(surname(x.author), surname(y.author)) ||
    compare(x.author, y.author) || compare(x.title, y.title))
const authors = new Set(books.flatMap(book => [book.author, ...(book.coauthors || [])]))
const totals = books.length + (books.length === 1 ? ' book · ' : ' books · ') +
  authors.size + (authors.size === 1 ? ' author' : ' authors')
const lines = [demo ? '# Demo catalog' : '# My catalog', '', totals, '',
  'Books are sorted by the first author’s last name. Select a cover to view it at full size.', '',
  '| Cover | Title | Authors | Reading status |', '| --- | --- | --- | --- |']
for (const { author, title, coauthors = [], state } of books) {
  const image = images.get(bookKey(author, title))
  const names = [author, ...coauthors].map(escapeText).join('<br>')
  lines.push('| [<img src="' + image + '" width="54" alt="Cover">](' + image + ') | ' +
    escapeText(title) + ' | ' + names + ' | ' + state + ' |')
}
writeFileSync(new URL('catalog.md', dir), lines.join('\n') + '\n')
console.log(folder + 'catalog.md · ' + lines[2])
