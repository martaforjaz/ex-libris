// The camera file never leaves this tab. Only the preview selected for
// saving is serialised, and only when the user confirms the book.
'use strict'

// Distinguish a change of light from a different cover. These small local
// descriptors only suggest metadata. They never select the image to save.
const jacketSamples=new Map()
// Fetch the sample grid once, instead of downloading every book to check a
// single photo. Its keys include the cover revision, so stale entries miss.
let sampleIndex
function preloadSamples(){
 if(!sampleIndex)sampleIndex=fetch('/restore/fingerprints.json?v=11',{signal:AbortSignal.timeout(5500)})
  .then(r=>r.json()).then(rows=>{
   for(const [url,encoded] of Object.entries(rows)){
    const rgb=atob(encoded)
    if(rgb.length!==12*18*3)continue
    const pixels=new Uint8ClampedArray(12*18*4)
    for(let i=0;i<12*18;i++){
     for(let c=0;c<3;c++)pixels[i*4+c]=rgb.charCodeAt(i*3+c)
     pixels[i*4+3]=255
    }
    jacketSamples.set(url,describeCover(pixels))
   }
  }).catch(()=>{sampleIndex=null})
 return sampleIndex
}
function coverSignature(img) {
 // WebKit can use a point sample when downscaling to very small sizes.
 // Average each cell so a single letter cannot stand for its whole block.
 const ctx=canvasOf(96,144)
 ctx.imageSmoothingQuality='high'
 ctx.drawImage(img,0,0,96,144)
 const raw=ctx.getImageData(0,0,96,144).data
 const cells=new Float32Array(12*18*4)
 for(let y=0;y<144;y++)for(let x=0;x<96;x++){
  const j=4*((y>>3)*12+(x>>3)),i=(y*96+x)*4
  for(let c=0;c<3;c++)cells[j+c]+=raw[i+c]/64
 }
 return describeCover(cells)
}
function describeCover(pixels){
 const lum=[],chroma=[],detail=[]
 for(let i=0;i<pixels.length;i+=4){
  const v=.30*pixels[i]+.59*pixels[i+1]+.11*pixels[i+2]
  lum.push(v)
  chroma.push(pixels[i]-v,pixels[i+2]-v)
 }
 for(let i=0;i<lum.length;i++){
  const x=i%12,y=Math.floor(i/12)
  let sum=0,n=0
  for(let j=Math.max(0,y-2);j<=Math.min(17,y+2);j++){
   for(let k=Math.max(0,x-2);k<=Math.min(11,x+2);k++){sum+=lum[j*12+k];n++}
  }
  detail.push(lum[i]-sum/n)
 }
 function normalize(values){
  const avg=values.reduce((s,x)=>s+x,0)/values.length
  const sd=Math.max(4,Math.sqrt(values.reduce((s,x)=>s+(x-avg)**2,0)/values.length))
  return Float32Array.from(values,x=>(x-avg)/sd)
 }
 return {pixels,detail:normalize(detail),lum:normalize(lum),chroma:normalize(chroma)}
}
async function familiarCover(canvas){
 const thumb=coverSignature(canvas)
 await Promise.race([preloadSamples(),new Promise(r=>setTimeout(r,1900))])
 const present=new Map([...document.querySelectorAll('#results .cover img')].map(img=>[img.getAttribute('src'),img]))
 const missing=data.filter(b=>!jacketSamples.has(b.pic)).reverse()
 // Bound work on a slow connection, so suggestions never wait for the
 // entire collection to download. Reuse the covers already on screen.
 const deadline=performance.now()+800
 for(const b of missing){
  const img=present.get(b.pic)
  if(img?.complete&&img.naturalWidth)jacketSamples.set(b.pic,coverSignature(img))
 }
 let next=0
 async function load(){
  while(next<Math.min(10,missing.length)&&performance.now()<deadline){
   const b=missing[next++]
   if(jacketSamples.has(b.pic))continue
   const img=new Image()
   img.src=b.pic
   try{await img.decode();jacketSamples.set(b.pic,coverSignature(img))}catch{}
  }
 }
 if(missing.length)await Promise.race([Promise.all([load(),load(),load()]),new Promise(r=>setTimeout(r,800))])
 const corr=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0)/a.length
 let best=Infinity,runner=Infinity,match,score=-1,second=-1,similar
 for(const b of data){
  const s=jacketSamples.get(b.pic)
  if(!s)continue
  let diff=0
  for(let i=0;i<s.pixels.length;i+=4)for(let c=i;c<i+3;c++)diff+=Math.abs(s.pixels[c]-thumb.pixels[c])
  diff/=12*18*3
  if(diff<best){runner=best;best=diff;match=b}
  else if(diff<runner)runner=diff
  const rank=.50*corr(s.detail,thumb.detail)+.28*corr(s.chroma,thumb.chroma)+.22*corr(s.lum,thumb.lum)
  if(rank>score){second=score;score=rank;similar=b}
  else if(rank>second)second=rank
 }
 if(match&&best<13&&best<runner*.62)return {...match,exact:true}
 if(score>.66 && score-second>.25 && jacketSamples.size>=catalogBooks.length*.96)return similar
}

async function decodePhoto(file) {
 const img=new Image(), url=URL.createObjectURL(file)
 try {
  img.src=url
  await img.decode()
  const ratio=Math.min(1,2200/Math.max(img.naturalWidth,img.naturalHeight))
  const w=Math.round(img.naturalWidth*ratio),h=Math.round(img.naturalHeight*ratio)
  if(Math.min(w,h)<32)throw Error('Image too small')
  const ctx=canvasOf(w,h)
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(img,0,0,w,h)
  return ctx.canvas
 }finally{URL.revokeObjectURL(url)}
}

function restorePhoto(canvas,signal) {
 return new Promise((resolve,reject)=>{
  const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height)
  const worker=new Worker('/restore/process.js?v=11')
  const abort=()=>{finish();reject(Error('Cover processing interrupted'))}
  const timer=setTimeout(abort,20000)
  function finish(){
   clearTimeout(timer)
   worker.terminate()
   signal.removeEventListener('abort',abort)
  }
  signal.addEventListener('abort',abort,{once:true})
  worker.onerror=abort
  worker.onmessage=({data})=>{
   finish()
   try{
    const ctx=canvasOf(data.width,data.height)
    ctx.putImageData(new ImageData(data.data,data.width,data.height),0,0)
    resolve({cover:ctx.canvas,cropped:data.cropped})
   }catch(err){reject(err)}
  }
  worker.postMessage(pixels,[pixels.data.buffer])
 })
}

function makeJacket(source){
 const ratio=Math.min(1,1440/Math.max(source.width,source.height))
 const target=canvasOf(Math.round(source.width*ratio),Math.round(source.height*ratio))
 target.imageSmoothingQuality='high'
 target.drawImage(source,0,0,target.canvas.width,target.canvas.height)
 // The API accepts up to 2,300,000 characters, including the JPEG prefix.
 let pic
 for(const quality of [.93,.86,.77,.64]){
  pic=target.canvas.toDataURL('image/jpeg',quality)
  if(pic.length<2250000)break
 }
 target.canvas.width=0
 if(!pic.startsWith('data:image/jpeg;')||pic.length>2250000)throw Error('Invalid image')
 const swatch=canvasOf(48,72)
 swatch.drawImage(source,0,0,48,72)
 const pixels=swatch.getImageData(3,4,42,64).data,bins=new Map()
 for(let i=0;i<pixels.length;i+=4){
  const r=pixels[i],g=pixels[i+1],b=pixels[i+2],index=(r>>5)*64+(g>>5)*8+(b>>5)
  const bin=bins.get(index)||[0,0,0,0]
  bin[0]++;bin[1]+=r;bin[2]+=g;bin[3]+=b;bins.set(index,bin)
 }
 const [n,...sums]=[...bins.values()].sort((a,b)=>b[0]-a[0])[0]
 const rgb=sums.map(v=>Math.round(v/n))
 const color='#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('')
 const light=rgb.reduce((v,c,i)=>v+Math.pow(c/255,2.2)*[.2126,.7152,.0722][i],0)>.19
 return {pic,color,ink:light?'#101817':'#ffffff',accent:light?'#63371a':'#ffd98a'}
}

// Keep the first author's name as part of the stable book key. Every other
// credit is independently editable without replacing the cover or reading.
function extraAuthorControls(){
 return '<div id="extraAuthors"></div><button type="button" id="addAuthor" aria-controls="extraAuthors">+ Add author</button>'+
  '<p class="note" id="authorHint" hidden>Find the book under each author’s last name. The full shelf lists it once, under the first author.</p>'+
  '<datalist id="knownAuthors"></datalist>'
}
function setupAuthors(initial=[]){
 const list=$('#extraAuthors'),button=$('#addAuthor'),hint=$('#authorHint')
 const entries=()=>[...list.querySelectorAll('.coauthor-name')]
 $('#knownAuthors').innerHTML=people.map(p=>'<option value="'+esc(p.a)+'"></option>').join('')
 function refresh(){
  const rows=entries()
  rows.forEach((field,i)=>{
   field.parentNode.querySelector('span').textContent='Author '+(i+2)
   field.closest('.coauthor').querySelector('button').setAttribute('aria-label','Remove author '+(i+2))
  })
  button.hidden=rows.length>=40
  hint.hidden=!rows.length
  $('#warning').textContent=''
 }
 function append(value=''){
  const row=document.createElement('div')
  row.className='coauthor'
  row.innerHTML='<label><span></span><input class="coauthor-name" type="text" autocomplete="off" list="knownAuthors" maxlength="120" placeholder="Full name" required></label><button type="button" class="remove-author">×</button>'
  const input=row.querySelector('input')
  input.value=value
  row.querySelector('button').onclick=()=>{row.remove();refresh();button.focus()}
  list.appendChild(row)
  refresh()
  return input
 }
 button.onclick=()=>append().focus()
 initial.forEach(name=>append(name))
 return {entries,replace(names){list.replaceChildren();names.forEach(append);refresh()},read(primary){
  const names=[],seen=new Set([plain(primary)])
  for(const field of entries()){
   const name=clean(field.value),key=plain(name)
   const error=!key||/[<>]/.test(name)?'Check the author’s name.':seen.has(key)?'You already added this author.':''
   if(error){$('#warning').textContent=error;field.focus();return null}
   seen.add(key)
   names.push(knownName(name))
  }
  return names
 }}
}
function knownName(name){
 return people.find(p=>plain(p.a)===plain(name))?.a||name
}
function editAuthors(book){
 const revision=cursor.get(book.key+':coauthors')||0
 openPanel('Book authors','<form class="form" id="authorForm">'+
  '<div class="book-info">'+cover(book)+'<div><h3>'+esc(book.t)+'</h3><span>'+esc(book.a)+'</span></div></div>'+
  extraAuthorControls()+'<div id="warning" role="alert"></div>'+
  '<section><button type="button" class="secondary" id="cancelAuthors">Cancel</button><button class="primary" type="submit">Save authors</button></section></form>')
 const form=$('#authorForm'),warning=$('#warning'),fields=setupAuthors(book.names.slice(1))
 if(book.names.length===1)$('#addAuthor').click()
 $('#cancelAuthors').onclick=()=>show(book.id,true)
 form.oninput=()=>warning.textContent=''
 form.onsubmit=async e=>{
  e.preventDefault()
  if(form.inert)return
  const coauthors=fields.read(book.a)
  if(!coauthors)return
  if(JSON.stringify(coauthors)===JSON.stringify(book.names.slice(1)))return show(book.id,true)
  form.inert=true
  try{await sendChange(book.key,'coauthors',0,{coauthors},revision)}
  catch(err){form.inert=false;warning.textContent=err.message||'Could not save the authors.';return}
  if(!form.isConnected||!dialog.open)return
  if(removed.has(book.key)){dialog.close();return}
  show(book.id,true)
  $('#saved').textContent='Authors updated · '+stateLabels[data[book.id].s]
 }
}
function addBook(existingBook=null){
 if(!existingBook)preloadSamples()
 const revision=existingBook ? cursor.get(existingBook.key+':cover')||0 : 0
 openPanel(existingBook?'Replace cover':'Add book',`
  <form id="newBook" class="form">
   <div class="pick">
    <button id="preview" type="button" disabled aria-label="Enlarge cover">
     <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20V5a2 2 0 0 1 2-2h12v18H7a2 2 0 0 1 0-4h12M9 3v14"/></svg>
    </button>
    <div class="photo-actions">
     <input id="camera" type="file" accept="image/*" capture="environment" hidden>
     <input id="file" type="file" accept="image/*" hidden>
     <strong id="photoResult" role="status" hidden></strong>
     <button type="button" id="shoot" class="secondary">Take photo</button>
     <button type="button" id="pick" class="secondary">Choose photo</button>
     <p class="note" id="scan" role="status">Keep all four corners in view. The app crops and enhances the cover automatically.</p>
    </div>
   </div>
   <div id="photoTools" hidden>
    <button id="comparePhoto" type="button" class="subtle">View original</button>
    <button id="rotatePhoto" type="button" class="subtle">Rotate cover</button>
   </div>
   <p class="note" id="cropWarning" role="status" hidden></p>
   <label>Title<input id="newTitle" type="text" required maxlength="220" autocomplete="off"></label>
   <label>Author<input id="newAuthor" type="text" required maxlength="120" autocomplete="off" list="knownAuthors" placeholder="Full name"></label>
   ${existingBook?'':extraAuthorControls()}
   <button class="subtle" type="button" id="swap" hidden>Swap title and author</button>
   <details class="quiet otherCover">
    <summary>Other cover options</summary>
    <p class="note">You can use a digital cover without retouching it. Google Images searches use only the title and author names.</p>
    <button type="button" id="google">Search Google Images</button>
    <button type="button" id="digital">Use a saved image</button>
    <input hidden type="file" accept="image/*" id="alternate">
    <button type="button" id="noPhoto">Use title and author only</button>
   </details>
   <p class="note" id="bookNotice">New books start as “Unread”.</p>
   <div id="warning" role="alert"></div>
   <section><button type="button" class="secondary" id="cancelAdd">Cancel</button><button type="submit" class="primary">Save book</button></section>
  </form>`)
 const form=$('#newBook'),title=$('#newTitle'),author=$('#newAuthor'),warning=$('#warning'),scan=$('#scan'),save=form.querySelector('[type=submit]'),preview=$('#preview'),swap=$('#swap')
 const other=form.querySelector('details'),tools=$('#photoTools'),result=$('#photoResult'),crop=$('#cropWarning'),compare=$('#comparePhoto')
 const originalPreview=preview.innerHTML
 const authorFields=existingBook?null:setupAuthors()
 if(existingBook){
  title.value=existingBook.t
  author.value=existingBook.a
  title.closest('label').hidden=author.closest('label').hidden=true
  $('#noPhoto').hidden=true
  $('#bookNotice').textContent='Changing the cover keeps your reading status.'
  const info=document.createElement('p')
  info.textContent=existingBook.t+' · '+existingBook.byline
  info.className='cover-book'
  form.prepend(info)
  save.textContent='Save cover'
  save.disabled=true
 }
 let jacket,version=0,prior={},controller,active,original,comparing=false,saving=false
 function clearImage(){
  lookup?.clear()
  lookup?.lock(false)
  controller?.abort()
  version++
  if(active)active.width=0
  active=null;original=null;jacket=undefined
  preview.innerHTML=originalPreview
  preview.disabled=true
  preview.setAttribute('aria-label','Enlarge cover')
  result.hidden=tools.hidden=crop.hidden=true
  form.classList.remove('has-photo','enlarged')
  other.open=false
  warning.textContent=''
 }
 dialog.addEventListener('close',clearImage,{once:true})
 function display(){
  const img=new Image()
  img.alt=comparing?'Original photo':'Cover to save to your library'
  img.src=comparing?original:jacket.pic
  preview.replaceChildren(img)
  preview.disabled=false
  compare.textContent=comparing?'View enhanced cover':'View original'
  result.textContent=comparing?'Original photo':!original?'Digital cover':crop.hidden?'Restored cover':'Full image'
  result.hidden=false
  tools.hidden=false
  compare.hidden=!original
  form.classList.add('has-photo')
 }
 function present(canvas){
  active=canvas
  jacket=makeJacket(canvas)
  comparing=false
  display()
 }
 preview.onclick=()=>{
  const large=form.classList.toggle('enlarged')
  preview.setAttribute('aria-label',large?'Reduce cover size':'Enlarge cover')
  dialog.scrollTop=0
 }
 compare.onclick=()=>{comparing=!comparing;display()}
 $('#google').onclick=()=>{
  if(!title.value.trim()){warning.textContent='Enter the title first.';title.focus();return}
  const extra=authorFields?.entries().map(el=>el.value).join(' ')||''
  window.open('https://www.google.com/search?tbm=isch&hl=en&q='+encodeURIComponent(clean(title.value+' '+author.value+' '+extra+' book cover')),'_blank','noopener,noreferrer')
 }
 $('#digital').onclick=()=>$('#alternate').click()
 $('#noPhoto').onclick=()=>{
  clearImage()
  save.disabled=false
  scan.textContent='The app will create a cover using the title and author.'
 }
 $('#cancelAdd').onclick=()=>{if(existingBook){clearImage();show(existingBook.id,true)}else dialog.close()}
 $('#pick').onclick=()=>$('#file').click()
 $('#shoot').onclick=()=>$('#camera').click()
 swap.onclick=()=>{[title.value,author.value]=[author.value,title.value];prior={}}
 form.oninput=()=>warning.textContent=''
 function current(token){return token===version&&form.isConnected&&dialog.open&&!saving}
 const lookup=existingBook?null:attachBookLookup({form,title,author,fields:authorFields,scan,
  available:()=>form.isConnected&&dialog.open&&!saving,
  apply(book){
   version++
   title.value=book.t
   author.value=book.a
   authorFields.replace(book.coauthors)
   prior={}
   swap.hidden=false
   const duplicate=data.find(b=>b.key===bookKey(book.a,book.t))
   if(duplicate)showDuplicate(duplicate)
  }
 })
 async function suggest(token){
  lookup.reset()
  if(prior.more&&JSON.stringify(authorFields.entries().map(el=>el.value))===prior.more)authorFields.replace([])
  if(title.value===prior.t)title.value=''
  if(author.value===prior.a)author.value=''
  prior={}
  swap.hidden=true
  scan.textContent='Reading title and author…'
  let guess
  try{guess=await identifyCover(active)}catch{}
  if(!current(token))return
  if(!title.value&&guess?.t)title.value=prior.t=guess.t
  if(!author.value&&guess?.a)author.value=prior.a=guess.a
  if(guess?.coauthors?.length && prior.a && plain(author.value)===plain(guess.a) && !authorFields.entries().length){
   authorFields.replace(guess.coauthors)
   prior.more=JSON.stringify(guess.coauthors)
  }
  swap.hidden=!prior.t&&!prior.a
  scan.textContent=title.value&&author.value?lookup.words.check:lookup.words.unavailable
  const duplicate=data.find(b=>b.key===bookKey(author.value,title.value))
  if(duplicate)showDuplicate(duplicate)
 }
 $('#rotatePhoto').onclick=()=>{
  if(!active||saving)return
  const turned=canvasOf(active.height,active.width)
  turned.translate(active.height,0);turned.rotate(Math.PI/2)
  turned.drawImage(active,0,0)
  active.width=0
  present(turned.canvas)
  warning.textContent=''
  if(original&&!existingBook)suggest(++version)
 }
 $('#camera').onchange=$('#file').onchange=$('#alternate').onchange=async e=>{
  const file=e.target.files[0],digital=e.target.id==='alternate'
  if(!file||saving)return
  e.target.value=''
  clearImage()
  const token=version
  controller=new AbortController()
  lookup?.lock(true)
  save.disabled=true
  scan.textContent=digital?'Opening cover…':'Cropping and enhancing the cover…'
  try{
   const source=await decodePhoto(file)
   if(!current(token))return
   if(digital){
    present(source)
    scan.textContent=existingBook?'Check the new cover.':'Check the title and author.'
   }else{
    const restored=await restorePhoto(source,controller.signal)
    if(!current(token))return
    original=source.toDataURL('image/jpeg',.88)
    source.width=0
    if(!restored.cropped){
     crop.hidden=false
     crop.textContent='The app couldn’t find all four corners, so it enhanced the full photo. If the background is still visible, try again on a surface that contrasts with the cover.'
    }
    present(restored.cover)
    if(existingBook)scan.textContent='Check the new cover.'
    else suggest(token)
   }
   lookup?.lock(false)
   save.disabled=!!existingBook&&!jacket
  }catch{
   if(!current(token))return
   clearImage()
   scan.textContent='Could not prepare the cover. Try another photo or choose a JPEG or PNG file.'
   save.disabled=!!existingBook
  }
 }
 function showDuplicate(existing){
  const retired=removed.has(existing.key)
  const btn=document.createElement('button')
  btn.type='button'
  btn.textContent=retired?'Restore book':'View book'
  btn.onclick=()=>retired?restoreBook(existing,'#warning'):show(existing.id,true)
  warning.replaceChildren(retired?'You previously removed this book. ':'This book is already in your library. ',btn)
 }
 form.onsubmit=async e=>{
  e.preventDefault()
  if(save.disabled||saving)return
  if(existingBook){
   if(!jacket)return
   saving=true
   form.inert=true
   save.disabled=true
   const {a,t,key}=existingBook
   try{
    await sendChange(key,'cover',0,{a,t,...jacket},revision)
   }catch(err){
    saving=false;form.inert=false;save.disabled=false
    warning.textContent=err.message||'Could not save the cover.'
    return
   }
   if(!form.isConnected||!dialog.open)return
   clearImage()
   const book=data.find(b=>b.key===key)
   if(!book||removed.has(key)){dialog.close();return}
   show(book.id,true)
   $('#saved').textContent='Cover updated · '+stateLabels[book.s]
   return
  }
  const t=clean(title.value),entered=clean(author.value)
  const a=knownName(entered)
  if(!plain(t)||!plain(a)||/[<>]/.test(t+a)){
   warning.textContent='Check the title and author. Avoid the characters < and >.'
   return
  }
  const coauthors=authorFields.read(a)
  if(!coauthors)return
  const names=[a,...coauthors],keys=new Set(names.map(plain))
  const existing=data.find(b=>plain(b.t)===plain(t)&&b.names.some(name=>keys.has(plain(name))))
  if(existing)return showDuplicate(existing)
  const close=data.find(b=>plain(b.last)===plain(surname(a))&&plain(b.t.split(' — ')[0])===plain(t.split(' — ')[0]))
  if(close&&!confirm('Your library already has “'+close.t+'” by '+close.a+'. Save “'+t+'” as a separate book?'))return
  const item={a,t,...(coauthors.length?{coauthors}:{}),...(jacket||plainCover(formatNames(names),t))}
  saving=true
  form.inert=true
  save.disabled=true
  try{await sendChange(bookKey(a,t),'add',0,item)}
  catch(err){saving=false;form.inert=false;save.disabled=false;const dupe=data.find(b=>b.key===bookKey(a,t));if(dupe)showDuplicate(dupe);else warning.textContent='Could not confirm that the book was saved. Please try again.';return}
  if(!form.isConnected||!dialog.open)return
  section='books'
  order='author';direction=1
  reset()
  const b=data.find(b=>b.key===bookKey(a,t))
  page=Math.floor(byAuthor.indexOf(b)/pageSize(byAuthor.length))
  render()
  show(b.id,true)
  $('#saved').textContent='Book added. Your library has '+byAuthor.length+(byAuthor.length===1?' book.':' books.')
 }
}
