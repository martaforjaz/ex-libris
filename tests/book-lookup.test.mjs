import test from 'node:test'
import assert from 'node:assert/strict'
import { lookupBooks } from '../lib/book-lookup.ts'

const isbn = '9780141439518'
const title = 'Pride and Prejudice'
const author = 'Jane Austen'
const googleItem = (name, id) => ({
  volumeInfo: {
    title: name, authors: [author],
    industryIdentifiers: [{ type: 'ISBN_13', identifier: id }],
  },
})

test('invalid ISBN, duplicate, ambiguous and unexpected parameters never leave the server', async () => {
  let sent = 0
  for (const query of ['isbn=9780141439519', 'isbn=0141439514', 'isbn=123', 'isbn=0000000000',
    'author=Austen', 'title=', 'title=A&title=B', 'title=Book&photo=binary', 'isbn=' + isbn + '&title=A']) {
    const response = await lookupBooks(new URLSearchParams(query), () => { sent++ })
    assert.equal(response.status, 400)
  }
  assert.equal(sent, 0)
})

test('accepts a matching ISBN-10 while rejecting unrelated or unverified editions', async () => {
  const query = new URLSearchParams({ isbn: '978-0-14-143951-8' })
  const response = await lookupBooks(query, async url => {
    if (url.hostname === 'openlibrary.org') {
      assert.equal(url.searchParams.get('bibkeys'), 'ISBN:' + isbn)
      return Response.json({
        ['ISBN:' + isbn]: { title, authors: [{ name: author }], identifiers: { isbn_10: ['0141439513'] } },
      })
    }
    assert.equal(url.searchParams.get('q'), 'isbn:' + isbn)
    return Response.json({ items: [googleItem('Other edition', '9780141439600'), googleItem('Unknown', null)] })
  })
  assert.deepEqual(await response.json(), { items: [{ title, authors: [author], isbn, source: 'Open Library' }] })
})

test('an exact query with no verified identifier returns no matches', async () => {
  const response = await lookupBooks(new URLSearchParams({ isbn }), async url =>
    url.hostname === 'openlibrary.org'
      ? Response.json({ ['ISBN:' + isbn]: { title, authors: [{ name: author }] } })
      : Response.json({ totalItems: 0 }))
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { items: [] })
})

test('limits, ranks and deduplicates results without forwarding credentials or leaking upstream data', async () => {
  const response = await lookupBooks(new URLSearchParams({ title, author }), async (url, init) => {
    assert.equal(url.protocol, 'https:')
    assert.equal(init.redirect, 'manual')
    assert.equal(init.credentials, 'omit')
    assert.ok(init.signal instanceof AbortSignal)
    assert.deepEqual(init.headers, { Accept: 'application/json' })
    if (url.hostname === 'openlibrary.org') {
      assert.equal(url.searchParams.get('title'), title)
      assert.equal(url.searchParams.get('author'), author)
      return Response.json({ docs: Array.from({ length: 7 }, (_, i) => ({
        title: i ? title + ' ' + i : title, author_name: [author], privateField: 'private',
      })) })
    }
    assert.equal(url.hostname, 'www.googleapis.com')
    assert.equal(url.searchParams.get('q'), 'intitle:"Pride and Prejudice" inauthor:"Jane Austen"')
    return Response.json({ items: [googleItem(title, isbn)] })
  })
  const { items } = await response.json()
  assert.equal(items.length, 5)
  assert.deepEqual(items[0], { title, authors: [author], source: 'Google Books', isbn })
  assert.equal(items.filter(item => item.title === title).length, 1)
  assert.ok(!JSON.stringify(items).includes('private'))
})

test('uses the remaining catalog on quota errors and fails cleanly when both fail', async () => {
  const params = new URLSearchParams({ title })
  const response = await lookupBooks(params, async url => url.hostname === 'openlibrary.org'
    ? Response.json({ docs: [{ title, author_name: [author] }] })
    : new Response(null, { status: 429 }))
  assert.equal((await response.json()).items[0].source, 'Open Library')
  const failed = await lookupBooks(params, async () => { throw Error('private details') })
  assert.equal(failed.status, 502)
  assert.deepEqual(await failed.json(), { items: [] })
})
