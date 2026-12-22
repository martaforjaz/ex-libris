// Run against a fresh local database while the development server is running.
import { isDeepStrictEqual } from 'node:util'
import { verifyCatalog } from './verify-catalog.mjs'

async function restore() {
  const port = process.argv[2] ?? '5173'
  if (process.argv.length > 3 || !/^[1-9]\d{0,4}$/.test(port) || +port > 65535) {
    throw new Error('The only supported argument is the local port number.')
  }
  const { operations, summary } = verifyCatalog({ requireBackup: true })
  const origin = 'http://127.0.0.1:' + port
  const headers = {}
  async function request(path, data) {
    const response = await fetch(origin + path, {
      headers, redirect: 'error', signal: AbortSignal.timeout(30000),
      ...(data ? { method: 'POST', body: JSON.stringify(data) } : {})
    })
    if (!response.ok) throw new Error('The local server returned HTTP ' + response.status)
    return response
  }

  const page = await request('/library')
  const cookie = page.headers.getSetCookie().find(c => c.startsWith('exlibris_edit='))
  if (!cookie) throw new Error('The local server did not grant editing access.')
  headers.Cookie = cookie.split(';')[0]
  headers['X-Ex-Libris'] = '1'
  headers['Content-Type'] = 'application/json'

  // Resume only if every existing change matches the beginning of this restore.
  // Check cover bytes too, since the database stores a new URL for each upload.
  async function verifiedCount() {
    let count = 0, after = 0
    const conflict = new Error('Local changes differ from the backup. Restore into an empty local database.')
    for (;;) {
      const { items } = await (await request('/api/changes?after=' + after)).json()
      if (!Array.isArray(items)) throw conflict
      for (const { id, k, field, value, book } of items) {
        const operation = operations[count++]
        if (!operation || k !== operation.k || field !== operation.field || value !== operation.value ||
          !Number.isSafeInteger(id) || id <= after) throw conflict
        after = id
        if (field === 'add') {
          const { pic, ...item } = JSON.parse(book)
          if (!/^\/api\/cover\/[a-f0-9-]{36}\.(jpeg|png|webp)$/.test(pic)) throw conflict
          const cover = await request(pic)
          const image = Buffer.from(await cover.arrayBuffer()).toString('base64')
          const url = 'data:' + cover.headers.get('content-type') + ';base64,' + image
          if (!isDeepStrictEqual({ ...item, pic: url }, operation.book)) throw conflict
        } else if (field === 'coauthors' && !isDeepStrictEqual(JSON.parse(book), operation.book)) throw conflict
      }
      if (items.length < 200) return count
    }
  }

  const completed = await verifiedCount()
  const pending = operations.slice(completed)
  for (const operation of pending) await (await request('/api/changes', operation)).json()
  if (pending.length && await verifiedCount() !== operations.length) throw new Error('The restore is incomplete.')
  console.log(pending.length ? 'Restored the backup.' : 'This backup is already restored.', summary)
}

restore().catch(error => {
  console.error(error.message === 'fetch failed' ? 'Check that the local server is running on the specified port.' : error.message)
  process.exitCode = 1
})
