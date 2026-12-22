// Reconcile independent OCR passes. Never take the title from one guess
// and the author from an unrelated guess. Saving is always a separate action.
;(() => {
  'use strict'
  const fold = value => value.replace(/[łŁ]/g,'l').normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
  const tidy = text => text.replace(/[<>{}[\]~_=]/g,' ').replace(/\s+/g,' ')
    .replace(/^[^\p{L}\d]+|[^\p{L}\d?!]+$/gu,'').trim()
  const contains = (text, phrase) => Boolean(phrase) && (' '+text+' ').includes(' '+phrase+' ')
  const singles = new WeakMap()
  function wordsOf(line) {
    if (!singles.has(line)) singles.set(line, fold(line.text))
    return singles.get(line)
  }
  function ordered(lines,height) {
    return lines.filter(l=>l.conf>=40 && l.h>=height*.011 && l.h<height*.30 && l.text.length<120)
      .sort((a,b)=>Math.abs(a.y-b.y)<Math.min(a.h,b.h)*.5 ? a.x-b.x : a.y-b.y)
  }
  function nameLike(text) {
    const parts=text.split(' ')
    return parts.length>=2 && parts.length<=6 && !/^(the|a|an|as|os|o|um|uma|de|on|my|for|i|do|da|to|in)\b/.test(fold(text))
      && parts.every(w=>/^(?:\p{Lu}[\p{L}.'’\-]*|de|da|do|dos|das|del|van|von|la|le|du)$/u.test(w))
  }
  function authorRow(lines) {
    for(const [i,line] of lines.entries()) {
      if(line.conf<76)continue
      const parts=line.text.split(/\s*[|•·&;]\s*|\s+(?:and|AND|e|E)\s+/u).map(tidy).filter(Boolean)
      if(parts.length>1 && parts.every(nameLike))return parts
      const by=line.text.match(/^(?:written by|by|escrito por|por)\s+(.+)/i)
      if(by && nameLike(tidy(by[1])))return [tidy(by[1])]
      if(!nameLike(tidy(line.text)))continue
      const next=lines[i+1]
      if (next && next.conf>=76 && Math.abs(next.y-line.y)<line.h*.4 &&
          next.x>line.x+line.w && nameLike(tidy(next.text)))return [tidy(line.text),tidy(next.text)]
    }
    return []
  }
  function splitName(lines,height){
    const rows=ordered(lines,height).filter(l=>l.conf>=82 && l.h>=height*.022)
    for(const [i,line] of rows.entries()){
      const next=rows[i+1]
      if(!next)break
      const separated=rows.some(r=>r!==line&&r!==next&&wordsOf(r).length>=4&&r.h>height*.026)
      if(!separated||next.y<line.y+.55*line.h||next.y>line.y+line.h*2.4)continue
      const single=s=>/^\p{Lu}[\p{L}’'-]{2,}$/u.test(s)
      if(single(line.text)&&single(next.text)&&nameLike(line.text+' '+next.text)&&
        (line.y<height*.24||line.y>height*.6))return line.text+' '+next.text
    }
    return ''
  }
  function resolve(passes,books,otherTitles,parse,pretty) {
    const all=passes.map(({lines,height})=>ordered(lines,height))
    const texts=all.map(lines=>lines.filter(l=>!/^(edited by|adapted by|foreword by|introduction by|illustrated by|by the author|from the author|translated by|also by)\b/.test(wordsOf(l))).map(wordsOf).join(' '))
    const seen=s=>texts.some(text=>contains(text,fold(s)))
    const bylines=all.map(authorRow).filter(row=>row.length).sort((a,b)=>b.length-a.length)
    const known=[...new Set([...books.flatMap(b=>b.names||[b.a]), ...Object.keys(otherTitles)])]
      .filter(a=>fold(a).length>=5 && seen(a)).sort((a,b)=>b.length-a.length)
    const catalog=[...books,...Object.entries(otherTitles).flatMap(([a,titles])=>titles.map(t=>({a,t})))]
    const hits=new Map()
    for(const b of catalog) {
      const names=b.names||[b.a]
      const author=names.some(a=>known.includes(a))
      if(known.length && !author)continue
      if(bylines.length && !bylines[0].some(person=>names.some(n=>fold(n)===fold(person))))continue
      const title=fold(b.t)
      const exact=seen(title)
      const distinctive=title.split(' ').filter(w=>w.length>=4)
      // Long titles can be split by artwork. Require a matching byline
      // and several distinctive pieces, never just a shared surname.
      const partial=author && distinctive.length>=3 &&
        distinctive.filter(w=>seen(w)||w.length>=7&&texts.some(t=>t.split(' ').some(v=>v.length>=5&&w.startsWith(v)))).length>=Math.max(2,Math.ceil(distinctive.length*.6))
      if(!(exact && (author || title.length>=7)) && !partial)continue
      const key=fold(b.a)+'|'+title
      if(!hits.has(key))hits.set(key,{a:b.a,t:b.t,coauthors:names.slice(1),score:(exact?1000:0)+title.length})
    }
    const matches=[...hits.values()].sort((a,b)=>b.score-a.score)
    if(matches.length===1 || matches.length>1&&matches.slice(1).every(b=>fold(b.a)===fold(matches[0].a)&&contains(fold(matches[0].t),fold(b.t)))){
      const {a,t,coauthors}=matches[0]
      const row=bylines.find(row=>fold(row[0])===fold(a))
      return {a,t,coauthors:coauthors.length?coauthors:row?.slice(1).map(pretty)||[],matched:true}
    }

    const names=bylines[0]?.map(s=>known.find(a=>fold(a)===fold(s))||pretty(s)) || []
    const split=passes.map(({lines,height})=>splitName(lines,height)).find(Boolean)
    if(!names.length&&!known.length&&split)names.push(pretty(split))
    const filter=lines=>lines.filter(l=>!names.some(name=>contains(wordsOf(l),fold(name))||contains(fold(name),wordsOf(l))))
    const candidates=passes.map(({lines,height})=>parse(filter(lines),height))
    const safeTitle=(text,idx)=>{
      if(!text||fold(text).length<3||names.some(n=>fold(n)===fold(text)))return false
      const row=all[idx].find(l=>fold(l.text)===fold(text))
      return !row||row.conf>=76&&row.h>=passes[idx].height*.018
    }
    const clear=candidates.find((c,i)=>c.a&&safeTitle(c.t,i)&&all[i].some(l=>l.conf>=85&&l.h>=passes[i].height*.022&&fold(c.a)===wordsOf(l)))
    const first=clear||candidates.find((c,i)=>c.t&&c.a&&safeTitle(c.t,i))||
      candidates.find((c,i)=>safeTitle(c.t,i))||candidates.find(c=>c.a)||{}
    const guess=first.a&&!/\b[\p{L}]{2,}\.\s/u.test(first.a)?first.a:""
    const a=names[0]||known[0]||guess||''
    let t=first.t||''
    const conflicts=!clear&&candidates.some((c,i)=>c.t&&safeTitle(c.t,i)&&fold(c.t)!==fold(t)&&!contains(fold(t),fold(c.t)))
    const shortFragment=fold(t).length<4 && !/^\d{3,}$/.test(t)
    if(!a&&known.length===0&&passes.length>1&&passes.filter(({lines})=>lines.some(l=>fold(l.text)===fold(t)&&l.conf>=75)).length<2)t=""
    if(conflicts||shortFragment||fold(t)===fold(a)||matches.length>1)t=''
    const authorsDisagree=!clear&&!names.length&&!known.length&&candidates.some(c=>c.a&&fold(c.a)!==fold(a))
    return {a:authorsDisagree?'':a,t,coauthors:names.slice(1),matched:false}
  }
  globalThis.CoverReader={resolve}
})()

async function identifyCover(canvas) {
  const familiar=await familiarCover(canvas).catch(()=>null)
  if(familiar?.exact)return {a:familiar.a,t:familiar.t,coauthors:familiar.names.slice(1),matched:true}
  const passes=[]
  const started=Date.now()
  const read=async (source,mode)=>{
    const height=source.height
    if(!height)return
    try{passes.push({height,lines:await scanLines(source,mode)})}catch{}
  }
  const resolve=()=>CoverReader.resolve(passes,data,references,coverFields,fromCaps)
  await read(canvas)
  const first=resolve()
  if(first.matched||!canvas.height)return first
  const h=canvas.height>950?850:1250
  const ctx=canvasOf(Math.min(1350,Math.round(canvas.width*h/canvas.height)),h)
  ctx.drawImage(canvas,0,0,ctx.canvas.width,h)
  // Canvas filters are unavailable on some phones. Process luminance directly.
  const pixels=ctx.getImageData(0,0,ctx.canvas.width,h), p=pixels.data
  for(let i=0;i<p.length;i+=4){
    p[i]=p[i+1]=p[i+2]=128+1.3*(.2126*p[i]+.7152*p[i+1]+.0722*p[i+2]-128)
  }
  ctx.putImageData(pixels,0,0)
  await read(ctx.canvas)
  ctx.canvas.width=0
  let result=resolve()
  if(!result.matched && canvas.height && Date.now()-started<9000){
    const extra=localContrast(canvas)
    await read(extra,'columns')
    extra.width=0
    result=resolve()
  }
  if(familiar&&!result.matched&&(!result.a||plain(familiar.a)===plain(result.a))&&
      (!result.t||plain(familiar.t)===plain(result.t))&&(result.a||result.t)) {
    return {a:familiar.a,t:familiar.t,coauthors:familiar.names.slice(1),matched:true}
  }
  return result
}

// Estimate the paper around each pixel to suppress irregular light and shadows.
// Limit the working size to avoid large allocations on phone cameras.
function localContrast(canvas){
  const h=1220,w=Math.min(1300,Math.max(1,Math.round(canvas.width*h/canvas.height)))
  const ctx=canvasOf(w,h)
  ctx.drawImage(canvas,0,0,w,h)
  const frame=ctx.getImageData(0,0,w,h),p=frame.data,gray=new Float32Array(w*h)
  const stride=w+1,sum=new Float64Array(stride*(h+1))
  let total=0
  for(let i=0,j=0;i<gray.length;i++,j+=4){
    gray[i]=.2126*p[j]+.7152*p[j+1]+.0722*p[j+2]
    total+=gray[i]
  }
  const inverse=total/gray.length<112
  for(let y=0;y<h;y++){
    let row=0
    for(let x=0;x<w;x++){
      const i=y*w+x
      if(inverse)gray[i]=255-gray[i]
      row+=gray[i]
      sum[(y+1)*stride+x+1]=row+sum[y*stride+x+1]
    }
  }
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const l=Math.max(0,x-22),r=Math.min(w,x+23),t=Math.max(0,y-22),b=Math.min(h,y+23)
    const mean=(sum[b*stride+r]-sum[t*stride+r]-sum[b*stride+l]+sum[t*stride+l])/((r-l)*(b-t))
    const i=y*w+x
    p[4*i]=p[4*i+1]=p[4*i+2]=245+3.5*(gray[i]-mean)
  }
  ctx.putImageData(frame,0,0)
  return ctx.canvas
}
