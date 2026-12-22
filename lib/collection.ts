import { env } from 'cloudflare:workers'
import { catalogueKeys } from './keys'
import { baseBooks, baseCovers } from './viewer'

type AddedBook = { a:string, t:string, pic:string, color:string, ink:string, accent:string, coauthors?:string[] }
type Change = { book_key:string, field:'add'|'cover'|'coauthors'|'removed'|'state', value:number, book:string|null }

// Resolve the latest value for each field in one consistent database read.
export async function publicCollection() {
  const { results } = await env.DB!.prepare(
    'SELECT book_key, field, value, book FROM updates WHERE id IN (' +
    'SELECT max(id) FROM updates GROUP BY book_key, field) ORDER BY id'
  ).all<Change>()
  const hidden = new Set<string>()
  const readings = new Map<string,number>()
  const additions = new Map<string,AddedBook>()
  const coauthors:Record<string,string[]> = Object.create(null)
  for (const change of results) {
    if (change.field === 'removed' && change.value) hidden.add(change.book_key)
    if (change.field === 'state') readings.set(change.book_key, change.value)
    if ((change.field === 'add' || change.field === 'cover') && change.book) {
      const item:AddedBook=JSON.parse(change.book)
      additions.set(change.book_key, item)
      if(change.field==='add'&&item.coauthors)coauthors[change.book_key]=item.coauthors
    }
    if(change.field==='coauthors'&&change.book)coauthors[change.book_key]=JSON.parse(change.book).coauthors
  }
  const books:string[][] = []
  const covers:unknown[] = []
  const states:Record<string,number> = Object.create(null)
  const credits:Record<string,string[]> = Object.create(null)
  function append(key:string, book:string[], cover:unknown) {
    if (hidden.has(key)) return
    books.push(book)
    covers.push(cover)
    if (readings.has(key)) states[key] = readings.get(key)!
    if (coauthors[key]?.length) credits[key]=coauthors[key]
  }
  catalogueKeys.forEach((key,i) => append(key,baseBooks[i],baseCovers[i]))
  for (const [key,{a,t,color,ink,accent,pic}] of additions) {
    append(key, [a,t], {color,ink,accent,pic})
  }
  return {books,covers,states,credits}
}

// Uploaded covers are public only while their book is in the collection.
export async function visibleCover(name:string) {
  const row = await env.DB!.prepare(
    "SELECT 1 AS visible FROM updates a WHERE a.field IN ('add','cover') AND json_extract(a.book,'$.pic')=? " +
    "AND NOT EXISTS(SELECT 1 FROM updates c WHERE c.book_key=a.book_key AND c.field='cover' AND c.id>a.id) " +
    "AND COALESCE((SELECT r.value FROM updates r WHERE r.book_key=a.book_key AND r.field='removed' ORDER BY r.id DESC LIMIT 1),0)=0 LIMIT 1"
  ).bind('/api/cover/'+name).first()
  return Boolean(row)
}
