'use strict'
const stateKey='ex-libris.v1'
let isReady=false

const personalStore = (() => {
  const fields = ['a', 't', 'pic', 'color', 'ink', 'accent'];
  const textOK = s => s.length <= 500 && !!s.trim() && !/[<>\u0000-\u001f\u007f-\u009f]/u.test(s);
  const colorOK = s => /^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(s);

  function imageOK(pic) {
    if (pic.length > 16 * 1024 * 1024) return false;
    const match = /^data:image\/(jpeg|png|webp);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(pic);
    if (!match || match[2].length < 16 || match[2].length % 4) return false;
    const header = atob(match[2].slice(0, 16));
    if (match[1] === 'jpeg') return header.startsWith('\xff\xd8\xff');
    if (match[1] === 'png') return header.startsWith('\x89PNG\r\n\x1a\n');
    return header.startsWith('RIFF') && header.slice(8) === 'WEBP';
  }

  function valid(b) {
    return !!b && typeof b === 'object' && !Array.isArray(b) &&
      Object.keys(b).length === fields.length &&
      fields.every(k => Object.hasOwn(b, k) && typeof b[k] === 'string') &&
      textOK(b.a) && textOK(b.t) && colorOK(b.color) && colorOK(b.ink) &&
      colorOK(b.accent) && imageOK(b.pic);
  }

  return {valid}
})()

// Writes use a shared queue. A per-field cursor preserves concurrent edits.
const cursor=new Map()
let since=0,working=false
function mark(text,error=false){
 $('#sync').textContent=text
 $('#sync').classList.toggle('problem',error)
}
async function callApi(change){
 const url='/api/changes?after='+since
 const init={cache:'no-store',signal:AbortSignal.timeout(20000)}
 if(change)Object.assign(init,{method:'POST',headers:{'Content-Type':'application/json','X-Ex-Libris':'1'},body:JSON.stringify(change)})
 const res=await fetch(url,init)
 if(res.status===409)throw new Error('Someone else changed this book. Review it and try again.')
 if(res.status===401||res.redirected)throw new Error('Reopen the library to keep editing.')
 if(res.status===403)throw new Error('Refresh the page to keep editing.')
 if(!res.ok)throw new Error('Could not confirm the change. Check your connection and try again.')
 return res.json()
}
function applyEvent(item){
 const {k,id,field,value,book}=item
 if(id<=since)return
 if(field==='add'&&!data.some(b=>b.key===k)&&!extras.some(b=>keyOf(b)===k))extras.push(JSON.parse(book))
 if(field==='add'&&book)credits[k]=JSON.parse(book).coauthors||[]
 if(field==='coauthors')credits[k]=JSON.parse(book).coauthors
 if(field==='cover'){const index=extras.findIndex(x=>keyOf(x)===k);if(index>=0)extras[index]=JSON.parse(book)}
 if(field==='state')states[k]=value
 if(field==='removed')value?removed.add(k):removed.delete(k)
 cursor.set(k+':'+field,id)
 since=id
}
function updateScreen(){
 const selected=document.querySelector('.states [data-book]')
 const key=selected&&data[+selected.dataset.book]?.key
 const author=dialog.open&&document.querySelector('#works [data-work]')?$('#name').textContent:null
 const reading=dialog.open&&$('#retired')?.open
 rebuild()
 render()
 if(!dialog.open)return
 if(key){
  const b=data.find(x=>x.key===key)
  if(!b||removed.has(key))openPanel('Book removed','<p>This book was removed. You can restore it under My reading.</p>')
  else{
   for(const el of $('.states').children)on(el,+el.dataset.state===b.s)
   const byline=$('.chosen .book-info .byline')
   if(byline&&byline.textContent!==b.byline){
    show(b.id,true,$('#name').textContent)
    return
   }
   const displayed=$('.chosen .cover img')
   if(displayed&&displayed.getAttribute('src')!==b.pic)displayed.src=b.pic
   $('#saved').textContent=stateLabels[b.s]+' · Synced'
   for(const row of document.querySelectorAll('[data-work]')){
    const item=data[+row.dataset.work]
    if(item)row.querySelector('.status').outerHTML=status(item.s)
    row.hidden=!item||removed.has(item.key)
   }
  }
 }else if(author&&authors.has(author))show(authors.get(author).id,false,author)
 else if($('#export')&&!$('#json')?.disabled){backup();if(reading&&$('#retired'))$('#retired').open=true}
}
async function fetchChanges(){
 const before=since
 let more
 do{
  const {items}=await callApi()
  for(const row of items)applyEvent(row)
  more=items.length===200
 }while(more)
 if(!isReady||before!==since)updateScreen()
 isReady=true
 $('#add').disabled=false
 mark('Synced')
}
let last=Promise.resolve()
function queue(task){
 const job=last.then(task,task)
 last=job.catch(()=>{})
 return job
}
function sync(){
 if(working)return last
 working=true
 return queue(async()=>{
  try{await fetchChanges()}
  catch{
   mark('Offline · Retry',true)
   if(!isReady)$('#notice').textContent='Could not load updates. Check your connection and try again.'
   return
  }finally{working=false}
  $('#notice').textContent=''
 })
}
async function sendChange(k,field,value,book=null,previous=cursor.get(k+':'+field)||0){
 return queue(async()=>{
  mark('Saving…')
  try{
   const result=await callApi({field,k,value,previous,book})
   await fetchChanges()
   if(since<result.id)throw Error('Waiting for confirmation. Refresh before trying again.')
  }catch(err){
   try{await fetchChanges()}catch{mark('Offline · Retry',true)}
   throw err
  }
 })
}
async function startLibrary(){
 $('#sync').onclick=sync
 $('#add').onclick=()=>addBook()
 await sync()
 setInterval(()=>{if(!document.hidden)sync()},9000)
 addEventListener('focus',sync)
 addEventListener('online',sync)
 addEventListener('offline',()=>mark('Offline · Retry',true))
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()})
}
async function changeState(btn){
 const b=data[+btn.dataset.book],saved=$('#saved')
 const buttons=[...$('.states').children]
 buttons.forEach(x=>x.disabled=true)
 saved.textContent='Saving…'
 try{
  await sendChange(b.key,'state',Number(btn.dataset.state))
  saved.textContent='Reading status synced.'
 }catch(err){ saved.textContent=err.message||'Could not save. Try again.' }
 finally{buttons.forEach(x=>x.disabled=false)}
}
async function downloadBackup(){
 const message=$('#message')
 const archive=[]
 $('#export').disabled=true
 try{
  message.textContent='Preparing backup…'
  for(const item of extras){
   const result=await fetch(item.pic)
   if(!result.ok)throw Error()
   const blob=await result.blob()
   if(!blob.type.startsWith('image/'))throw Error()
   const pic=await new Promise((resolve,reject)=>{
    const f=new FileReader()
    f.onload=()=>resolve(f.result);f.onerror=reject;f.readAsDataURL(blob)
   })
   const {a,t,color,ink,accent}=item
   archive.push({a,t,color,ink,accent,pic})
  }
  const copy={library:stateKey,books:data.map(b=>({author:b.a,coauthors:b.names.slice(1),title:b.t,state:stateLabels[b.s]})),additions:archive,removed:[...removed]}
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(copy)],{type:'application/json'}))
  link.download='Ex-Libris-'+new Date().toISOString().slice(0,10)+'.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  message.textContent='Backup ready.'
 }catch{message.textContent='Could not export all the covers. Try again.'}
 finally{if($('#export'))$('#export').disabled=false}
}
async function importCopy(field){
 const file=field.files[0],msg=$('#message')
 if(!file)return
 field.value=''
 field.disabled=true
 $('#export').disabled=$('#import').disabled=true
 let done=0
 try{
  const obj=JSON.parse(await file.text())
  const incoming=obj.additions??[]
  if(obj.library!==stateKey||!Array.isArray(obj.books)||!Array.isArray(incoming)||!incoming.every(personalStore.valid)||!Array.isArray(obj.removed??[]))throw Error()
  const keys=new Set(data.map(b=>b.key)),newItems=[],changes=[],seen=new Set()
  for(const item of incoming){
   const k=keyOf(item)
   if(keys.has(k))continue
   keys.add(k);newItems.push([k,'add',0,item,0])
  }
  const gone=new Set(obj.removed)
  for(const r of obj.books){
   if(typeof r?.author!=='string'||typeof r.title!=='string'||!stateLabels.includes(r.state))throw Error()
   const k=bookKey(r.author,r.title)
   if(!keys.has(k)||seen.has(k))continue
   seen.add(k)
   if(Object.hasOwn(r,'coauthors')){
    const names=r.coauthors
    if(!Array.isArray(names)||names.length>40||names.some(v=>typeof v!=='string'||!plain(v)||v.length>120||v!==v.trim()||/[<>\x00-\x1f\x7f]/.test(v))||new Set([r.author,...names].map(plain)).size!==names.length+1)throw Error()
    if(JSON.stringify(credits[k]||[])!==JSON.stringify(names))changes.push([k,'coauthors',0,{coauthors:names},cursor.get(k+':coauthors')||0])
   }
   const n=stateLabels.indexOf(r.state)
   if((states[k]||0)!==n)changes.push([k,'state',n,null,cursor.get(k+':state')||0])
   if(obj.removed&&gone.has(k)!==removed.has(k))changes.push([k,'removed',Number(gone.has(k)),null,cursor.get(k+':removed')||0])
  }
  if(!seen.size)throw Error()
  if(!changes.length&&!newItems.length){msg.textContent='This backup is already in sync.';return}
  if(!confirm('Add '+newItems.length+' books and apply '+changes.length+' changes to authors, reading statuses or removals across all devices? Other books will stay as they are.'))return
  for(const action of [...newItems,...changes]){
   await sendChange(...action)
   done++;msg.textContent='Changes saved · '+done+' of '+(newItems.length+changes.length)
  }
  if(msg.isConnected){backup();$('#message').textContent='Backup synced.'}
 }catch{msg.textContent='Import stopped after '+done+' changes. Check the file and your connection before trying again.'}
 finally{if(field.isConnected){field.disabled=false;$('#export').disabled=$('#import').disabled=false}}
}

function openPanel(title,body){
 $('#undo').hidden=true
 $('#name').textContent=title
 $('#works').innerHTML=body
 if(!dialog.open)dialog.showModal()
 dialog.scrollTop=0
}
function confirmRemove(b){
 openPanel('Remove this book?','<div class="form"><div class="book-info">'+cover(b)+'<div><h3>'+esc(b.t)+'</h3>'+esc(b.byline)+'</div></div><p>You can restore this book under My reading. Its reading status will be preserved.</p><section><button class="subtle" id="yesRemove">Remove book</button><button class="primary" id="cancelRemove">Cancel</button></section><div id="warning" role="alert"></div></div>')
 $('#cancelRemove').onclick=()=>show(b.id,true)
 $('#cancelRemove').focus()
 $('#yesRemove').onclick=async e=>{
  const button=e.currentTarget
  button.disabled=true
  try{await sendChange(b.key,'removed',1)}
  catch(err){button.disabled=false;if($('#warning'))$('#warning').textContent=err.message;return}
  if(!button.isConnected)return
  dialog.close()
  const undo=document.createElement('button')
  undo.textContent='Undo'
  undo.onclick=()=>restoreBook(b,'#undo')
  $('#undo').replaceChildren('Book removed. ',undo)
  $('#undo').hidden=false
  setTimeout(()=>{if(undo.isConnected)$('#undo').hidden=true},12000)
 }
}
async function restoreBook(b,target){
 try{await sendChange(b.key,'removed',0)}
 catch(err){if($(target))$(target).textContent=err.message;return}
 show(b.id,true)
 $('#saved').textContent='Book restored with its previous reading status.'
}
function backup(){
 const retired=data.filter(b=>removed.has(b.key))
 const totals=[0,2,1].map(n=>'<div>'+status(n)+'<strong>'+activeBooks().filter(b=>b.s===n).length+'</strong></div>').join('')
 const recovery=retired.length?'<details id="retired"><summary>Removed books · '+retired.length+'</summary>'+retired.map(b=>'<div class="tomb">'+cover(b)+'<span>'+esc(b.t)+'<small>'+esc(b.byline)+'</small></span><button data-restore="'+b.id+'">Restore</button></div>').join('')+'</details>':''
 openPanel("My reading",
  '<div class="readings"><div class="bookplate"><img src="/icon.svg" alt=""><strong>EX LIBRIS</strong></div>'+
  '<div style="flex:1"><p>Open a book to change its status. A gold bookmark shows what you’re reading.</p>'+
  '<div class="counts">'+totals+'</div></div></div>'+recovery+
  '<p class="note">Changes sync to all devices using this library. Backups include your reading history, removed books, and uploaded covers. Keep your backups private.</p>'+
  '<div class="backup"><button id="export">Save backup</button><button id="import">Import backup</button>'+
  '<input id="json" type="file" accept=".json,application/json" hidden></div><p class="note" role="status" id="message"></p>')
 for(const btn of document.querySelectorAll('[data-restore]'))btn.onclick=()=>restoreBook(data[+btn.dataset.restore],'#message')
 $('#import').disabled=$('#export').disabled=!isReady
 $('#export').onclick=downloadBackup
 $('#import').onclick=()=>$('#json').click()
 $('#json').onchange=e=>importCopy(e.target)
}
function canvasOf(w,h){
 const c=document.createElement('canvas')
 c.width=w;c.height=h
 const ctx=c.getContext('2d',{alpha:false})
 ctx.fillStyle='white';ctx.fillRect(0,0,w,h)
 return ctx
}
function plainCover(a,t){
 const ctx=canvasOf(408,636),color='#174e48',ink='#fff8e4',accent='#dfbe79'
 ctx.fillStyle=color;ctx.fillRect(0,0,408,636)
 ctx.strokeStyle=accent;ctx.lineWidth=2;ctx.strokeRect(15,15,378,606)
 ctx.textAlign='center';ctx.fillStyle=ink
 ctx.font='25px Georgia';ctx.fillText(a,204,124,328)
 ctx.fillStyle=accent;ctx.fillText('✦',204,194)
 ctx.fillStyle=ink
 let lines=[],size=40
 for(;size>=19;size--){
  ctx.font='bold '+size+'px Georgia'
  lines=['']
  for(const word of t.split(' ')){
   const str=(lines.at(-1)+' '+word).trim()
   if(lines.at(-1)&&ctx.measureText(str).width>332)lines.push(word)
   else lines[lines.length-1]=str
  }
  if(lines.length*size*1.2<270)break
 }
 lines.slice(0,11).forEach((line,i)=>ctx.fillText(line,204,354+(i-(Math.min(11,lines.length)-1)/2)*size*1.2,332))
 ctx.font='18px Georgia';ctx.fillStyle=accent;ctx.fillText('E X   L I B R I S',204,567)
 return {pic:ctx.canvas.toDataURL('image/jpeg',.9),color,ink,accent}
}
$('#backup').onclick=backup
startLibrary()
