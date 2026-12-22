// The camera stays local. Only a deliberate search sends bibliographic data.
function attachBookLookup({form,title,author,fields,apply,scan,available}) {
 const words={
  toggle:'Find by ISBN or title',
  scan:'Scan barcode',find:'Search',label:'ISBN',searchTitle:'Search by title and author',
  explain:'Photograph the barcode on the back, enter its ISBN or use the title above. Only the search terms go to Open Library and Google Books.',
  busy:'Searching…',reading:'Reading barcode…',readError:'Center the full barcode in a well-lit photo or type the ISBN.',
  invalid:'Check the ISBN. It should have 10 or 13 characters.',need:'Enter a title first.',
  missing:'No matches. Check the number or try searching by title.',
  offline:'Search is temporarily unavailable. You can still enter the details.',
  choose:'Select the correct book.',check:'Check the title and authors before saving.',
  found:'Edition found by ISBN. Check the title and authors.',
  unavailable:'The photo did not provide a clear match. Try the barcode or check the details.'
 }
 const box=document.createElement('details')
 box.className='book-lookup'
 box.innerHTML='<summary>'+words.toggle+'</summary><p class="note">'+words.explain+'</p>'+
  '<input type="file" accept="image/*" capture="environment" hidden data-barcode>'+
  '<button class="secondary" type="button" data-scan>'+words.scan+'</button>'+
  '<div class="isbn-entry"><input aria-label="ISBN" placeholder="ISBN" maxlength="24" autocomplete="off" type="text" autocapitalize="characters">'+
  '<button type="button" class="secondary" data-find>'+words.find+'</button></div>'+
  '<button type="button" class="subtle" data-title>'+words.searchTitle+'</button>'+
  '<p class="note" role="status"></p><div data-results></div>'
 form.querySelector('.otherCover').before(box)
 const el=s=>box.querySelector(s)
 const file=el('[data-barcode]'),number=el('.isbn-entry input'),note=el('[role=status]'),list=el('[data-results]')
 let generation=0,controller
 const values=()=>JSON.stringify([title.value,author.value,...fields.entries().map(f=>f.value)])
 function reset(){
  generation++
  controller?.abort()
  note.textContent=''
  list.replaceChildren()
 }
 function choose(book,exact){
  reset()
  apply({a:book.authors[0],coauthors:book.authors.slice(1),t:book.title})
  box.open=false
  scan.textContent=(exact?words.found:words.check)+' · '+book.source
 }
 async function lookup(query){
  reset()
  const token=generation,previous=values()
  controller=new AbortController()
  const pending=controller
  const timer=setTimeout(()=>pending.abort(),10500)
  note.textContent=words.busy
  try{
   const response=await fetch('/api/books?'+new URLSearchParams(query),{signal:controller.signal,cache:'no-store'})
   if(!response.ok)throw Error()
   const {items}=await response.json()
   if(token!==generation||!available())return
   if(!items.length){note.textContent=words.missing;return}
   // A typed correction or a conflicting suggestion always wins over a late response.
   if(query.isbn&&items.length===1&&values()===previous&&
      !title.value&&!author.value&&!fields.entries().length){choose(items[0],true);return}
   note.textContent=words.choose
   for(const book of items){
    const button=document.createElement('button')
    button.type='button'
    const byline=document.createElement('small')
    byline.textContent=book.authors.join(', ')+' · '+book.source+(book.isbn?' · '+book.isbn:'')
    button.append(book.title,byline)
    button.onclick=()=>choose(book,Boolean(query.isbn))
    list.appendChild(button)
   }
  }catch{if(token===generation)note.textContent=words.offline}
  finally{clearTimeout(timer)}
 }
 el('[data-scan]').onclick=()=>file.click()
 file.onchange=async()=>{
  const photo=file.files[0]
  file.value=''
  if(!photo)return
  reset()
  const token=generation
  note.textContent=words.reading
  let canvas,id=''
  try{canvas=await decodePhoto(photo);id=await BookISBN.scan(canvas)}catch{}
  finally{if(canvas)canvas.width=0}
  if(token!==generation||!available())return
  if(!id){note.textContent=words.readError;return}
  number.value=id
  lookup({isbn:id})
 }
 const find=()=>{
  const isbn=BookISBN.normalize(number.value)
  if(!isbn){reset();note.textContent=words.invalid;number.focus();return}
  lookup({isbn})
 }
 number.oninput=reset
 number.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();find()}}
 el('[data-find]').onclick=find
 el('[data-title]').onclick=()=>{
  if(!title.value.trim()){reset();note.textContent=words.need;title.focus();return}
  lookup({title:clean(title.value),author:clean(author.value)})
 }
 return {reset,lock(value){box.inert=value},clear(){reset();number.value='';box.open=false},words}
}
