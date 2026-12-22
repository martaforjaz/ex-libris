'use strict'

// OCR runs in a worker with a local, gzip-compressed English model.
async function scanLines(canvas,mode){
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
 const image=new Uint8Array(await blob.arrayBuffer())
 const bytes=await (await fetch('/english.bin')).arrayBuffer()
 const input=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
 const language=new Uint8Array(await new Response(input).arrayBuffer())
 const url='/ocr.js'
 let worker,timer
 try{
  worker=new Worker(url)
  return await new Promise((resolve,reject)=>{
   timer=setTimeout(()=>reject(Error('Reading the cover took too long.')),20000)
   worker.onerror=e=>reject(Error(e.message))
   worker.onmessage=e=>e.data.error?reject(Error(e.data.error)):resolve(e.data.lines)
   worker.postMessage({language,image,mode},[language.buffer,image.buffer])
  })
 }finally{clearTimeout(timer);worker?.terminate();}
}
const capWord=w=>w.slice(0,1).toLocaleUpperCase('en-US')+w.slice(1)
function fromCaps(s){
 if(s!==s.toLocaleUpperCase('en-US'))return s
 return s.toLocaleLowerCase('en-US').split(' ').map((w,i)=>{
  if(i&&/^(a|an|the|and|or|but|as|for|nor|at|by|in|of|on|to|up|with|from)$/.test(w))return w
  if(/^[ivxl]+$/.test(w))return w.toUpperCase()
  return w.split('-').map(capWord).join('-')
 }).join(' ')
}
function coverFields(raw,height){
 const editor=/^(published by|edited by|translated by|with a foreword|introduction by|recommended|winner of|a novel\b|an? (?:award|new york times)|national book|pulitzer prize|booker prize|award winning|bestselling|best seller|the international bestseller|also by|by the author|from the author|author of|random house|penguin|harpercollins|oxford university press|vintage classics|puffin|simon schuster|dover publications|macmillan)\b/
 const lines=raw.map(r=>({...r,text:clean(r.text.replace(/[<>|{}[\]~_=]/g,' ').replace(/^[^\p{L}\d]+|[^\p{L}\d?!.,]+$/gu,''))}))
 .filter(l=>l.conf>=62&&l.h>=height*.012&&l.h<height*.26&&l.text.length<102&&/\p{L}{2}/u.test(l.text)&&!editor.test(plain(l.text)))
 .sort((a,b)=>a.y-b.y)
 if(!lines.length)return {}
 const match=lines.map(l=>plain(l.text)).join(' ')
 const contains=t=>(' '+match+' ').includes(' '+plain(t)+' ')
 const candidates=[...new Set(data.flatMap(b=>b.names))].sort((a,b)=>b.length-a.length)
 let a=candidates.find(s=>contains(s))
 const titles=[...data,...Object.entries(references).flatMap(([a,titles])=>titles.map(t=>({a,t})))]
 const found=titles.filter(b=>(!a||a===b.a)&&contains(b.t)&&(a||plain(b.t).length>=7)).sort((x,y)=>y.t.length-x.t.length)
 if(found.length&&new Set(found.filter(b=>b.t===found[0].t).map(b=>b.a)).size===1)return {a:found[0].a,t:found[0].t}
 const groups=[]
 for(const line of lines){
  if(a&&(' '+plain(a)+' ').includes(' '+plain(line.text)+' '))continue
  const group=groups.at(-1)
  const same=group&&line.y-group.bottom<Math.max(line.h,group.h)*.92&&Math.min(group.h,line.h)>Math.max(group.h,line.h)*.63
  if(same&&group.text.length+line.text.length<100){
   group.text+=' '+line.text
   group.bottom=line.y+line.h
   group.h=Math.max(group.h,line.h)
   group.conf=Math.min(group.conf,line.conf)
  }else groups.push({...line,bottom:line.y+line.h})
 }
 const namePattern=s=>{
  const terms=s.split(' ')
  return terms.length>=2&&terms.length<=5&&!/^(the|a|an|and|as|if|of|in|on|at|by|with|for|from|i|you|my|your|this|that|when|where|how|who)\b/.test(plain(s))
   &&terms.every(w=>/^(\p{Lu}[\p{L}.'’\-]*|de|da|van|von|del|du|di|la)$/u.test(w))
 }
 const ranked=groups.filter(g=>g.conf>=68&&plain(g.text).length>2).sort((x,y)=>y.h*y.conf-x.h*x.conf)
 if(!a&&ranked.length>1){
  const likely=ranked.slice(0,4).filter(g=>namePattern(g.text)).sort((x,y)=>x.h-y.h||x.y-y.y)[0]
  if(likely){a=fromCaps(likely.text);ranked.splice(ranked.indexOf(likely),1)}
 }
 const t=ranked[0]&&!/^(written by|illustrated by|translated by|with a foreword|edited by)\b/.test(plain(ranked[0].text))?fromCaps(ranked[0].text):''
 return {a,t}
}
