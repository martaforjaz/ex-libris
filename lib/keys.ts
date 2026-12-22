import { baseBooks } from './catalog.ts'

// Keep these keys consistent with the browser and the backup tools.
function normalize(value: string) {
  return value.replace(/[łŁ]/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

export const catalogueKeys = baseBooks.map(book => book.map(normalize).join('|'))
