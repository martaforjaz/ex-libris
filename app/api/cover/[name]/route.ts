import {env} from 'cloudflare:workers'
import {libraryRole} from '../../../../lib/access'
import {visibleCover} from '../../../../lib/collection'
export const dynamic='force-dynamic'
export async function GET(req:Request){
 const name=new URL(req.url).pathname.split('/').pop()||''
 if(!/^[a-f0-9-]{36}\.(jpeg|png|webp)$/.test(name))return new Response(null,{status:404})
 if(await libraryRole(req)!=='editor' && !await visibleCover(name))return new Response(null,{status:404})
 const img=await env.BUCKET!.get(name)
 if(!img)return new Response(null,{status:404})
 return new Response(img.body,{headers:{'Content-Type':'image/'+name.split('.')[1],'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
}
