import {env} from 'cloudflare:workers'
import {libraryRole} from '../../../lib/access'
import {catalogueKeys} from '../../../lib/keys'
export const dynamic='force-dynamic'
const initial=new Set<string>(catalogueKeys)
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store, private'}})
const plain=(s:string)=>s.replace(/[łŁ]/g,'l').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
const bad=()=>reply({error:'Invalid data.'},400)
async function editorOnly(req:Request){
 const role=await libraryRole(req)
 if(role==='editor')return null
 return reply({error:'Reopen the library to make changes.'},role==='visitor'?401:403)
}
const stale=()=>reply({error:'Someone changed this book on another device. Check the latest version.'},409)
const positive=(n:number)=>Number.isSafeInteger(n)&&n>=0
function validCoauthors(names:unknown,primary:string):names is string[]{
 if(!Array.isArray(names)||names.length>40)return false
 const used=new Set([primary])
 for(const name of names){
  if(typeof name!=='string'||name.length>120||!name.trim()||name.trim()!==name||/[<>\x00-\x1f\x7f]/.test(name))return false
  const key=plain(name)
  if(!key||used.has(key))return false
  used.add(key)
 }
 return true
}
// The change history includes removed books. Readers receive a separate snapshot.
export async function GET(request:Request){
 const denied=await editorOnly(request)
 if(denied)return denied
 const after=Number(new URL(request.url).searchParams.get('after')||0)
 if(!positive(after))return bad()
 const {results}=await env.DB!.prepare('SELECT id,book_key AS k,field,value,book FROM updates WHERE id>? ORDER BY id LIMIT 200').bind(after).all()
 return reply({items:results})
}
export async function POST(req:Request){
 const denied=await editorOnly(req)
 if(denied)return denied
 if(req.headers.get('x-ex-libris')!=='1'||!req.headers.get('content-type')?.startsWith('application/json')||
  ['cross-site','same-site'].includes(req.headers.get('sec-fetch-site')||''))return reply({error:'Invalid request.'},403)
 if(Number(req.headers.get('content-length'))>2500000)return bad()
 let data
 try{data=await req.json() as any}catch{return bad()}
 const {field,k,value,previous,book}=data||{}
 if(typeof k!=='string'||k.length>1100||!positive(previous)||!positive(value)||!['add','cover','coauthors','state','removed'].includes(field))return bad()
 const db=env.DB!
 let record=null,objectName=''
 if(field==='add'||field==='cover'){
  if((field==='add'&&previous!==0)||value!==0||!book)return bad()
  const {a,t,pic,color,ink,accent}=book
  if(![a,t].every(s=>typeof s==='string'&&plain(s)&&!/[<>\x00-\x1f]/.test(s)&&s.length<=500)
    ||k!==plain(a)+'|'+plain(t)||![color,ink,accent].every(c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c))
    ||typeof pic!=='string'||pic.length>2300000)return bad()
  if(initial.has(k))return stale()
  const coauthors=field==='add' ? book.coauthors??[] : []
  if(!validCoauthors(coauthors,plain(a)))return bad()
  const original=await db.prepare("SELECT book FROM updates WHERE book_key=? AND field='add'").bind(k).first<{book:string}>()
  if(field==='add'&&original)return stale()
  if(field==='cover'){
   if(!original)return stale()
   const saved=JSON.parse(original.book)
   if(saved.a!==a||saved.t!==t)return bad()
  }
  const parts=pic.match(/^data:image\/(jpeg|png|webp);base64,([a-z0-9+/]+={0,2})$/i)
  if(!parts)return bad()
  let bytes
  try{bytes=atob(parts[2])}catch{return bad()}
  const type=parts[1].toLowerCase()
  if(bytes.length<24||!(type==='jpeg'?bytes.startsWith('\xff\xd8\xff'):type==='webp'?bytes.startsWith('RIFF')&&bytes.slice(8,12)==='WEBP':bytes.startsWith('\x89PNG\r\n\x1a\n')))return bad()
  objectName=crypto.randomUUID()+'.'+type
  await env.BUCKET!.put(objectName,Uint8Array.from(bytes,c=>c.charCodeAt(0)))
  record=JSON.stringify({a,t,color,ink,accent,pic:'/api/cover/'+objectName,...(coauthors.length?{coauthors}:{})})
 }else{
  if(field==='coauthors'){
   if(value!==0||!validCoauthors(book?.coauthors,k.split('|')[0]))return bad()
   record=JSON.stringify({coauthors:book.coauthors})
  }
  if(value>(field==='state'?2:1))return bad()
  if(!initial.has(k)&&!await db.prepare("SELECT 1 FROM updates WHERE book_key=? AND field='add'").bind(k).first())return bad()
 }
 // The latest revision check and insert form a single SQLite statement.
 const inserted=await db.prepare(
 'INSERT INTO updates(book_key,field,previous,value,book) SELECT ?,?,?,?,? WHERE ?=COALESCE((SELECT MAX(id) FROM updates WHERE book_key=? AND field=?),0) RETURNING id'
 ).bind(k,field,previous,value,record,previous,k,field).first()
 if(!inserted){
  if(objectName)await env.BUCKET!.delete(objectName)
  return stale()
 }
 return reply({id:inserted.id})
}
