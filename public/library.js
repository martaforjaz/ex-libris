'use strict'

// The editor receives the seed collection and replays local changes.
// Readers receive only the current, visible collection.
const $=s=>document.querySelector(s)
const canEdit=Boolean($('#add'))
const {books:catalogBooks,covers:media,states={},credits={}}=JSON.parse($('#collection').textContent)
const references=JSON.parse($('#references').textContent)
const extras=[],removed=new Set()
const stateLabels=['Unread','Read','Reading']
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const clean=s=>s.replace(/\s+/g,' ').trim()
const keyOf=x=>bookKey(x.a,x.t)

const paths={close:'M5 5l14 14M19 5 5 19',right:'M9 5l7 7-7 7',left:'M15 5l-7 7 7 7',up:'M12 20V4M6 10l6-6 6 6',down:'M12 4v16M6 14l6 6 6-6',sort:'M8 20V4m-4 4 4-4 4 4m4-4v16m-4-4 4 4 4-4'}
const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[k]+'"/></svg>'
$('#close').innerHTML=$('#clear').innerHTML=icon('close')
const plain=s=>s.replace(/[łŁ]/g,'l').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
const surname=a=>a.split(' ').pop()
const bookKey=(a,t)=>plain(a)+'|'+plain(t)
const cmp=new Intl.Collator('en',{sensitivity:'base',numeric:true}).compare
let data=[],authors,people,byTitle,byAuthor
function rebuild(){
 data=[...catalogBooks,...extras.map(x=>[x.a,x.t])].map(([a,t],id)=>{
  const item=media[id]||extras[id-catalogBooks.length],key=bookKey(a,t)
  const [bg,fg,mark,width,height,symbol]=item.sp||[item.color.slice(1),item.ink.slice(1),item.accent.slice(1),41,200,'◆']
  const tags=item.tags?' '+item.tags:''
  const names=[a,...(credits[key]||[])]
  return {a,t,key,id,names,byline:formatNames(names),tags,last:surname(a),s:[1,2].includes(states[key])?states[key]:0,search:plain(names.join(' ')+' '+t+tags),pic:item.pic,ref:id<catalogBooks.length?(item.ref||String(id)):'personal',w:+width,h:+height,symbol,style:'--color:#'+bg+';--light:#'+fg+';--mark:#'+mark}
 })
 authors=indexAuthors(activeBooks())
 people=[...authors.values()].sort((a,b)=>cmp(a.last,b.last)||cmp(a.a,b.a))
 for(const p of people)p.works.sort((a,b)=>cmp(a.t,b.t))
 byTitle=activeBooks().sort((a,b)=>cmp(a.t,b.t)||cmp(a.last,b.last))
 byAuthor=people.flatMap(p=>p.works.filter(b=>b.a===p.a))
}
function activeBooks(){return data.filter(b=>!removed.has(b.key))}
const input=$('#q'),filter=$('#filter'),results=$('#results'),dialog=$('dialog'),alpha=$('.alpha'),pager=$('.pager')
let section='books',view='shelves',order='author',direction=1,letter='',page=0
let preferredView='shelves'
const pageSize=total=>window.comparisonPageSize || (view==='shelves'&&section==='books'&&total ? Math.ceil(total/Math.ceil(total/56)) : 48)
const on=(el,yes)=>el.setAttribute('aria-pressed',yes)

function cover(b,large=false){
 return '<span aria-hidden="true" class="cover '+(large?'face':'')+'" style="'+b.style+'">'+(b.pic?'<img draggable="false" src="'+esc(b.pic)+'" alt="">':'<span class="cloth"><small>'+esc(b.byline)+'</small><b>'+esc(b.t)+'</b><i>✦</i></span>')+'</span>'
}
function gallery(items){
 return '<div class="tiles">'+items.map(b=>'<button class="tile" data-id="'+b.id+'">'+cover(b)+'<b>'+esc(b.t)+'</b><span class="writer">'+esc(b.byline)+'</span>'+status(b.s)+'</button>').join('')+'</div>'
}
function status(s){
 return '<span class="status s'+s+'"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/>'+(s===1?'<path d="m8 12 3 3 5-6"/>':s===2?'<path d="M12 7v5l4 2"/>':'')+'</svg>'+stateLabels[s]+'</span>'
}
function row(b){
 return '<button class="row" data-id="'+b.id+'"><span class="title">'+cover(b)+'<span>'+esc(b.t)+'</span></span><span class="author">'+esc(b.byline)+'</span>'+status(b.s)+icon('right')+'</button>'
}
function person(p){
 return '<button class="person" data-person="'+esc(p.a)+'" data-id="'+p.id+'"><strong>'+esc(p.a)+'</strong><small>'+p.works.length+' in library · '+p.works.filter(b=>b.s===1).length+' read'+'</small>'+icon('right')+'</button>'
}
const spineWidth=b=>Math.max(b.w,b.t.length>53?59:b.t.length>34?50:b.t.length>20?40:b.t.length>=17?37:34)
function spineHTML(b,bookWidth,bounds,face){
   let printed=b.t.replace(' — Volume ',' · ')
   if(printed.length>72)printed=printed.slice(0,66).trimEnd()+'…'
   return '<button data-ref="'+esc(b.ref)+'" class="spine '+['','done','reading'][b.s]+'" aria-label="'+esc(b.t)+', '+esc(b.byline)+', '+stateLabels[b.s]+'" data-id="'+b.id+'" style="'+b.style+';height:'+b.h+'px;--width:'+bookWidth+'px'+bounds+'"><strong style="font-size:'+(printed.length>44?11.5:printed.length>31?12.5:printed.length>20?13.5:15)+'px">'+esc(printed)+'</strong><i aria-hidden="true">'+b.symbol+'</i>'+face+'</button>'
}
function shelves(items,available=results.clientWidth){
 const space=available-16,rows=[[]],groups=[]
 const width=spineWidth
 // Keep works by the same author together unless they exceed one shelf.
 for(const b of items){
  let g=groups.at(-1)
  if(!g||g.a!==b.a||g.used+3+width(b)>space){
   g={a:b.a,last:b.last,books:[],used:0}
   groups.push(g)
  }
  g.used+=(g.used?3:0)+width(b)
  g.books.push(b)
 }
 let used=0
 for(const g of groups){
  const w=Math.max(g.used,Math.min(space,Math.ceil(8+g.last.length*7.55)))
  if(used&&used+12+w>space){rows.push([]);used=0}
  if(used)used+=12
  let x=used+(w-g.used)/2
  const spines=g.books.map(b=>{
   const bounds=';--left:'+(72-x)+'px;--right:'+(space-x-72)+'px'
   x+=width(b)+3
   return spineHTML(b,width(b),bounds,cover(b,true))
  }).join('')
  rows.at(-1).push('<div class="group" role="group" aria-label="'+esc(g.a)+'" style="width:'+w+'px"><button class="surname" title="'+esc(g.a)+'" data-author="'+g.books[0].id+'">'+esc(g.last)+'</button>'+spines+'</div>')
  used+=w
 }
 return rows.map(r=>'<div class="shelf">'+r.join('')+'</div>').join('')
}
function render(){
 const isPeople=section==='authors'
 const {named,books}=resultsForAuthors(isPeople,plain(input.value),filter.value)
 if(direction<0)books.reverse()
 const items=isPeople?named:books
 $('#clear').hidden=!input.value
 $('.options').hidden=isPeople
 $('.labels').hidden=isPeople||view!=='list'
 $('#num').textContent=byAuthor.length.toLocaleString('en-US')
 $('#num').title='Total books in the library'
 $('#match').hidden=isPeople||books.length===byAuthor.length
 $('#match').textContent=books.length+' of '+byAuthor.length+' books'
 $('#numA').textContent=named.length
 for(const k of ['books','authors','list','shelves','gallery'])on($('#'+k),k===section||k===view)
 for(const k of ['title','author']){
  const button=$('#'+k+'Sort'),active=order===k
  button.classList.toggle('active',active)
  button.innerHTML=(k==='title'?'Title':'Author (last name)')+icon(active?(direction===1?'up':'down'):'sort')
 }
 alpha.setAttribute('aria-label',isPeople||order==='author'?'Browse by last name':'Browse by title')
 for(const btn of alpha.children)on(btn,btn.dataset.letter===letter)
 const total=items.length, size=pageSize(total)
 page=Math.min(page,Math.max(0,Math.ceil(total/size)-1))
 const start=page*size,slice=items.slice(start,start+size)
 results.innerHTML=!total?'<div class="empty"><p>No matches found.</p><button class="reset">Clear filters</button></div>':isPeople?slice.map(person).join(''):view==='list'?slice.map(row).join(''):view==='gallery'?gallery(slice):(window.drawShelves||shelves)(slice)
 pager.hidden=total<=size
 pager.innerHTML='<span>'+(start+1)+'–'+(start+slice.length)+' of '+total+'</span><button data-step="-1" '+(!page?'disabled':'')+'>'+icon('left')+'Previous</button><button data-step="1" '+(start+size>=total?'disabled':'')+'>Next'+icon('right')+'</button>'
}
function restart(){page=0;render();window.scrollTo(0,0)}
function reset(){input.value='';letter='';filter.value='all';view=preferredView;restart()}

function show(id,selected=section==='books',context=shownBooks.get(id)?.a){
 $('#undo').hidden=true
 const b=data[id],p=authors.get(b.names.includes(context)?context:b.a)
 if(!p){dialog.close();return}
 $('#name').textContent=p.a
 const rest=p.works.filter(w=>!selected||w.id!==id)
 const detail=media[b.id]?.description
 const edition=media[b.id]?.edition
 const presentation=edition?'<div class="book-info bound"><div><h3>'+esc(b.t)+'</h3><span class="byline">'+esc(b.byline)+'</span></div><div class="pair"><figure>'+cover(b)+'<figcaption>Binding</figcaption></figure><figure>'+cover({...b,pic:edition})+'<figcaption>Original cover</figcaption></figure></div></div>':'<div class="book-info">'+cover(b)+'<div><h3>'+esc(b.t)+'</h3><span class="byline">'+esc(b.byline)+'</span></div></div>'
 const action=canEdit?'<div class="states" role="group" aria-label="Reading status">'+[0,2,1].map(n=>'<button data-state="'+n+'" data-book="'+id+'" aria-pressed="'+(b.s===n)+'">'+status(n)+'</button>').join('')+'</div><p id="saved" role="status">'+(b.s?'':'Choose a reading status.')+'</p>':'<div class="read-state">'+status(b.s)+'</div>'
 const chosen=selected?'<div class="chosen">'+presentation+(detail?'<p class="note">'+esc(detail)+'</p>':'')+action+'</div>':''
 const others=rest.length?'<h3>'+(selected?'Also in your library':'In your library')+' · '+rest.length+'</h3>'+rest.map(w=>'<button class="work" data-work="'+w.id+'">'+cover(w)+'<b>'+esc(w.t)+'</b>'+status(w.s)+'</button>').join(''):''
 const more=(Object.hasOwn(references,p.a)?references[p.a]:[]).filter(t=>!p.works.some(v=>plain(v.t)===plain(t)))
 const missing=more.length?'<details><summary>Other books by this author · '+more.length+'</summary><p class="note">Selected titles outside this collection.</p>'+more.map(t=>'<div class="work">'+esc(t)+'</div>').join('')+'</details>':''
 const source=media[b.id]
 const credit=source?.url?'<p class="note"><a href="'+esc(source.url)+'" target="_blank" rel="noopener noreferrer">'+(source.edition?'Print edition':source.recreated?'Reference image':'Cover source')+'</a> · '+esc(source.note||'')+'</p>':source?.recreated?'<p class="note">'+esc(source.note||'')+'</p>':''
 const variant=source?.recreated?'<p class="note">This cover was recreated from a reference edition. Some details may differ.</p>':source?.variant?'<p class="note variant">This cover comes from another edition.</p>':''
 const options=canEdit?'<details class="quiet"><summary>More options</summary>'+credit+'<button data-authors="'+id+'">'+(b.names.length>1?'Edit authors':'+ Add author')+'</button>'+(b.ref==='personal'?'<button data-replace="'+id+'">Replace cover</button>':'')+'<button data-remove="'+id+'">Remove from library</button></details>':credit
 $('#works').innerHTML=chosen+(selected?variant:'')+others+missing+(selected?options:'')
 if(!dialog.open)dialog.showModal()
 dialog.scrollTop=0
}
$('#works').onclick=e=>{
 const btn=e.target.closest('button')
 if(!btn)return
 if(btn.hasAttribute('data-work'))return show(+btn.dataset.work,true,$('#name').textContent)
 if(!canEdit)return
 if(btn.hasAttribute('data-authors'))return editAuthors(data[+btn.dataset.authors])
 if(btn.hasAttribute('data-replace'))return addBook(data[+btn.dataset.replace])
 if(btn.hasAttribute('data-remove'))return confirmRemove(data[+btn.dataset.remove])
 if(!btn.hasAttribute('data-state'))return
 return changeState(btn)
}

alpha.innerHTML=['',...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(c=>'<button data-letter="'+c+'">'+(c||'All')+'</button>').join('')
alpha.onclick=e=>{if(e.target.dataset.letter!==undefined){letter=e.target.dataset.letter;restart()}}
for(const k of ['books','authors'])$('#'+k).onclick=()=>{section=k;letter='';filter.value='all';if(!input.value.trim())view=preferredView;restart()}
for(const k of ['list','shelves','gallery'])$('#'+k).onclick=()=>{
 preferredView=view=k
 if(k!=='list'&&(order!=='author'||direction!==1)){order='author';direction=1;letter='';restart()}
 else render()
}
for(const k of ['title','author'])$('#'+k+'Sort').onclick=()=>{direction=order===k?-direction:1;if(order!==k)letter='';order=k;restart()}
$('#brand').onclick=()=>{section='books';preferredView=view='shelves';order='author';direction=1;reset()}
input.oninput=()=>{letter='';view=preferredView==='gallery'?'gallery':input.value.trim()&&!(window.drawShelves&&preferredView==='shelves')?'list':preferredView;if(view==='shelves'){order='author';direction=1}restart()}
$('#clear').onclick=()=>{input.value='';input.oninput();input.focus()}
filter.onchange=()=>{view=preferredView==='gallery'?'gallery':input.value.trim()&&!(window.drawShelves&&preferredView==='shelves')?'list':preferredView;restart()}
results.onclick=e=>{const btn=e.target.closest('button');if(!btn)return;if(btn.matches('.reset'))reset();else if(btn.hasAttribute('data-author'))show(+btn.dataset.author,false);else show(+btn.dataset.id,section==='books',btn.dataset.person)}
pager.onclick=e=>{const btn=e.target.closest('button');if(btn){page+=Number(btn.dataset.step);render();window.scrollTo(0,0)}}
$('#close').onclick=()=>dialog.close()
dialog.onclick=e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()}}
let prevWidth=innerWidth
window.onresize=()=>{if(view==='shelves'&&innerWidth!==prevWidth)render();prevWidth=innerWidth}
const coversQuery=new URLSearchParams(location.search).get('covers')
if(coversQuery){input.value=coversQuery.slice(0,150);preferredView=view='gallery'}
rebuild()
render()
