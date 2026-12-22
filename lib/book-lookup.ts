type Query = { isbn: string } | { title: string; author: string }
type Book = {
  title: string
  authors: string[]
  isbn?: string
  source: 'Open Library' | 'Google Books'
}

type Fetcher = (url: URL, init: RequestInit) => Promise<Response>
type RecordData = Record<string, unknown>

function record(value: unknown): RecordData {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as RecordData : {}
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function text(value: unknown, limit: number): string {
  if (typeof value !== 'string' || value.length > limit || /[<>\p{Cc}]/u.test(value)) return ''
  return /[\p{L}\p{N}]/u.test(value) ? value.trim().replace(/\s+/g, ' ') : ''
}

function isbn(value: unknown): string {
  if (typeof value !== 'string' || value.length > 32) return ''
  const code = value.replace(/[ -]/g, '').toUpperCase()
  if (/^\d{9}[\dX]$/.test(code)) {
    const sum = [...code].reduce((n, c, i) => n + (10 - i) * (c === 'X' ? 10 : Number(c)), 0)
    return sum % 11 === 0 && !/^0+$/.test(code) ? code : ''
  }
  if (!/^97[89]\d{10}$/.test(code)) return ''
  const sum = [...code].reduce((n, c, i) => n + Number(c) * (i % 2 ? 3 : 1), 0)
  return sum % 10 === 0 ? code : ''
}

// A valid ISBN-10 can also appear under the equivalent 978 ISBN-13.
function edition(code: string): string {
  return code.length === 10 ? '978' + code.slice(0, 9) : code.slice(0, 12)
}

function parse(params: URLSearchParams): Query | null {
  for (const key of params.keys()) {
    if (!['isbn', 'title', 'author'].includes(key) || params.getAll(key).length !== 1) return null
  }
  if (params.has('isbn')) {
    const code = isbn(params.get('isbn'))
    return code && !params.has('title') && !params.has('author') ? { isbn: code } : null
  }
  const title = text(params.get('title'), 220)
  const author = text(params.get('author'), 120)
  return title && (author || !params.get('author')?.trim()) ? { title, author } : null
}

function candidate(query: Query, source: Book['source'], name: unknown, names: unknown[], ids: unknown[]): Book[] {
  const title = text(name, 220)
  const authors = [...new Set(names.map(s => text(s, 120)).filter(Boolean))]
  if (!title || !authors.length || authors.length>41) return []
  const codes = ids.map(isbn).filter(Boolean)
  if ('isbn' in query) {
    if (!codes.some(code => edition(code) === edition(query.isbn))) return []
    return [{ title, authors, source, isbn: query.isbn }]
  }
  const code = codes.find(code => code.length === 13) || codes[0]
  return [{ title, authors, source, ...(code ? { isbn: code } : {}) }]
}

async function read(url: URL, send: Fetcher): Promise<RecordData> {
  const res = await send(url, {
    headers: { Accept: 'application/json' },
    redirect: 'manual',
    credentials: 'omit',
    signal: AbortSignal.timeout(5500),
  })
  if (!res.ok) throw Error('Catalog unavailable')
  const body: unknown = await res.json()
  if (!body || typeof body !== 'object' || Array.isArray(body) || 'error' in body) {
    throw Error('Unexpected catalog response')
  }
  return record(body)
}

async function openLibrary(query: Query, send: Fetcher) {
  if ('isbn' in query) {
    const url = new URL('https://openlibrary.org/api/books')
    const key = 'ISBN:' + query.isbn
    url.search = new URLSearchParams({ bibkeys: key, format: 'json', jscmd: 'data' }).toString()
    const book = record((await read(url, send))[key])
    const ids = record(book.identifiers)
    return candidate(query, 'Open Library', book.title, list(book.authors).map(a => record(a).name),
      [...list(ids.isbn_13), ...list(ids.isbn_10)])
  }
  const url = new URL('https://openlibrary.org/search.json')
  // This endpoint groups editions by work. Do not assign an arbitrary edition's ISBN.
  url.search = new URLSearchParams({ title: query.title, fields: 'title,author_name', limit: '10' }).toString()
  if (query.author) url.searchParams.set('author', query.author)
  const body = await read(url, send)
  if (!Array.isArray(body.docs)) throw Error('Missing search results')
  return list(body.docs).flatMap(row =>
    candidate(query, 'Open Library', record(row).title, list(record(row).author_name), []))
}

async function googleBooks(query: Query, send: Fetcher) {
  const url = new URL('https://www.googleapis.com/books/v1/volumes')
  const phrase = (s: string) => '"' + s.replace(/["\\]/g, ' ') + '"'
  const q = 'isbn' in query ? 'isbn:' + query.isbn :
    'intitle:' + phrase(query.title) + (query.author ? ' inauthor:' + phrase(query.author) : '')
  url.search = new URLSearchParams({
    q, maxResults: '10', fields: 'totalItems,items(volumeInfo(title,authors,industryIdentifiers))',
  }).toString()
  const body = await read(url, send)
  if (!Array.isArray(body.items) && body.totalItems !== 0) throw Error('Missing search results')
  return list(body.items).flatMap(row => {
    const info = record(record(row).volumeInfo)
    const ids = list(info.industryIdentifiers).map(record)
      .filter(id => id.type === 'ISBN_10' || id.type === 'ISBN_13')
      .map(id => id.identifier)
    return candidate(query, 'Google Books', info.title, list(info.authors), ids)
  })
}

function reply(items: Book[], status = 200) {
  return Response.json({ items }, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

export async function lookupBooks(params: URLSearchParams, send: Fetcher = fetch): Promise<Response> {
  const query = parse(params)
  if (!query) return reply([], 400)
  const results = await Promise.allSettled([openLibrary(query, send), googleBooks(query, send)])
  if (results.every(result => result.status === 'rejected')) return reply([], 502)
  const normalize = (s: string) => s.normalize('NFKC').toLowerCase()
  const unique = new Map<string, Book>()
  for (const result of results) {
    if (result.status !== 'fulfilled') continue
    for (const book of result.value) {
      const key = JSON.stringify([normalize(book.title), ...book.authors.map(normalize).sort()])
      if (!unique.has(key) || (!unique.get(key)?.isbn && book.isbn)) unique.set(key, book)
    }
  }
  const items = [...unique.values()]
  if ('title' in query) {
    const rank = (book: Book) => Number(normalize(book.title) === normalize(query.title)) * 2
      + Number(query.author && book.authors.some(author => normalize(author) === normalize(query.author)) || false)
    items.sort((a, b) => rank(b) - rank(a))
  }
  return reply(items.slice(0, 5))
}
