// A book has one permanent key. The shelf can present it under a different
// surname without changing the stored book, its cover or its reading state.
'use strict'
const shownBooks=new Map()
const formatNames=names=>names.length<2?names[0]:names.slice(0,-1).join(', ')+' and '+names.at(-1)
function indexAuthors(books){
 const index=new Map()
 for(const book of books){
  for(const name of book.names){
   if(!index.has(name))index.set(name,{a:name,last:surname(name),id:book.id,works:[]})
   index.get(name).works.push(book)
  }
 }
 return index
}
function resultsForAuthors(isPeople,q,filterValue){
 const words=q.split(' ')
 const starts=s=>!letter||plain(s).startsWith(letter.toLowerCase())
 const matches=s=>!q||words.every(word=>s.includes(word))
 const named=people.filter(p=>(!isPeople||starts(p.last))&&(!q||p.works.some(b=>
   matches(plain(p.a+' '+b.t+b.tags)))))
 const byName=order==='author'
 const books=[]
 shownBooks.clear()
 for(const b of byName?byAuthor:byTitle){
  if(!matches(b.search)||filterValue!=='all'&&b.s!==Number(filterValue))continue
  if(!byName&&!starts(b.t))continue
  const eligible=byName&&letter?b.names.filter(a=>starts(surname(a))):b.names
  if(!eligible.length)continue
  const name=eligible.find(a=>matches(plain(a+' '+b.t+b.tags)))||eligible[0]
  const shown=name===b.a?b:{...b,a:name,last:surname(name)}
  shownBooks.set(b.id,shown)
  books.push(shown)
 }
 if(byName&&(letter||q))books.sort((x,y)=>cmp(x.last,y.last)||cmp(x.a,y.a)||cmp(x.t,y.t))
 return {named,books}
}
