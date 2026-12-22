// Author spotlight is the default for the catalogue and home-screen shortcut.
(() => {
  const compare = location.pathname.startsWith('/compare')
  let mode = compare ? 'both' : 'new'
  if (compare) window.comparisonPageSize = innerWidth < 650 ? 12 : 24
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const canHover = matchMedia('(any-hover: hover)')
  let motion = true
  let expanded
  const choices = new Map()

  function controls() {
    const layouts = compare ? '<div class="layout-choice" role="group" aria-label="Layout">'+
      '<button data-layout="old">Classic</button><button data-layout="both">Side by side</button>'+
      '<button data-layout="new">Spotlight</button></div>' : ''
    return '<div class="layout-bar">'+layouts+
      (mode === 'old' ? '' : '<button class="movement" role="switch" aria-checked="'+motion+'"><span></span>Motion</button>')+
      '</div>'
  }
  function authorText(book) {
    const n = authors.get(book.a).works.length
    return esc(book.a)+'<small>'+n+(n===1?' book':' books')+'</small>'
  }
  // Choose all breaks together, including the last one. Prefer breaks between
  // authors, but let a long run of books continue on the next shelf.
  function balancedRows(books, space) {
    const best = [{ cost:0 }]
    for(let end=1;end<=books.length;end++){
      let width=0
      const split=end<books.length && books[end-1].a===books[end].a
      for(let start=end-1;start>=0;start--){
        width+=spineWidth(books[start])
        if(width>space*1.12 && start<end-1)break
        const cost=best[start].cost + (1-width/space)**2 + (split ? .035 : 0)
        if(!best[end] || cost<best[end].cost)best[end]={cost,start,width}
      }
    }
    const rows=[]
    for(let end=books.length;end>0;){
      const {start,width}=best[end]
      const groups=[]
      for(const b of books.slice(start,end)){
        if(groups.at(-1)?.a!==b.a)groups.push({a:b.a,w:0,books:[]})
        const g=groups.at(-1)
        g.books.push(b)
        g.w+=spineWidth(b)
      }
      rows.unshift({groups,width})
      end=start
    }
    return rows
  }
  function compact(books, available) {
    const rows=balancedRows(books,Math.max(1,available))
    return rows.map(({width,groups},idx)=>{
      const key = groups[0].books[0].id
      const current = groups.find(g=>g.a===choices.get(key)) ||
        groups.find(g=>g.books.length>1) || groups[Math.floor((groups.length-1)/2)]
      const selected = current.books[0]
      const hidden = groups.length===1?' hidden':''
      const line = groups.map(g=>{
        const copies = g.books.map(b=>{
          const w=spineWidth(b)
          return '<span class="volume" style="--share:'+w+';--bh:'+b.h+'px" data-width="'+w+'">'+
            spineHTML(b,w,'','')+cover(b)+'</span>'
        }).join('')
        return '<div class="compact-group'+(current===g?' is-current':'')+'" role="group" aria-label="'+esc(g.a)+'">'+copies+'</div>'
      }).join('')
      const left=groups.slice(0,groups.indexOf(current)).reduce((sum,g)=>sum+g.w,0)+current.w/2
      // Keep spines proportional when a search returns only a few books.
      const limit=rows.length===1?' style="--limit:'+Math.ceil(width*1.55)+'px"':''
      return '<section class="compact-shelf"'+limit+' data-key="'+key+'" aria-label="Shelf '+(idx+1)+'">'+
        '<div class="compact-line" data-used="'+width+'">'+
          '<button class="compact-name" data-author="'+selected.id+'" style="--anchor:'+100*left/width+'%">'+esc(selected.last)+'</button>'+line+
        '</div><div class="author-nav">'+
          '<button data-jump="-1" aria-label="Previous author"'+hidden+'>'+icon('left')+'</button>'+
          '<button class="author-detail" data-author="'+selected.id+'">'+authorText(selected)+'</button>'+
          '<button data-jump="1" aria-label="Next author"'+hidden+'>'+icon('right')+'</button>'+
        '</div></section>'
    }).join('')
  }

  window.drawShelves = books => {
    expanded = null
    const both = mode==='both'
    const width = results.clientWidth
    const gap = width<620?12:32
    const zoom = both ? Math.max(.68, Math.min(1, (width-gap)/515)) : 1
    const column = both ? Math.floor((width-gap)/(2*zoom)) : width
    const start='<div class="books-preview" data-mode="'+mode+'" style="--between:'+gap+'px;--magnification:'+zoom+'">'
    const bar=controls().replace('data-layout="'+mode+'"','data-layout="'+mode+'" aria-pressed="true"')
    const current=mode==='new'?'':'<div class="current-column">'+(both?'<h2>Classic</h2>':'')+
      '<div class="stack">'+shelves(books,column)+'</div></div>'
    const next=mode==='old'?'':'<div class="new-column">'+(both?'<h2>Author spotlight</h2>':'')+
      '<div class="stack">'+compact(books,column)+'</div></div>'
    if (next) requestAnimationFrame(() => {
      results.querySelectorAll('.compact-group.is-current').forEach(placeName)
    })
    return start+bar+'<div class="side-by-side">'+current+next+'</div></div>'
  }

  function selectGroup(group) {
    const shelf=group.closest('.compact-shelf')
    const id=+group.querySelector('.spine').dataset.id
    const book=typeof shownBooks!=='undefined'&&shownBooks.get(id)||data[id]
    const last=shelf.querySelector('.is-current')
    if(last !== group){
      last.classList.remove('is-current')
      group.classList.add('is-current')
      choices.set(+shelf.dataset.key, book.a)
      const detail=shelf.querySelector('.author-detail')
      detail.dataset.author=book.id
      detail.innerHTML=authorText(book)
      const name=shelf.querySelector('.compact-name')
      name.textContent=book.last
      name.dataset.author=book.id
    }
    placeName(group)
  }
  function placeName(group){
    const line=group.closest('.compact-line')
    const opened=line.querySelector('.is-open')
    const rest=+line.dataset.used - (opened ? +opened.dataset.width : 0)
    const available=line.clientWidth - (opened ? parseFloat(opened.style.flexBasis) : 0)
    let x=0
    for (const g of line.querySelectorAll('.compact-group')) {
      const w=[...g.children].reduce((s,v)=>s+(v===opened ? parseFloat(v.style.flexBasis) : available*Number(v.dataset.width)/rest),0)
      if (g===group) {x+=w/2;break}
      x+=w
    }
    const name=line.querySelector('.compact-name')
    const half=Math.min(line.clientWidth,name.offsetWidth)/2
    name.style.setProperty('--anchor',Math.min(line.clientWidth-half,Math.max(x,half))+'px')
  }
  function closeBook() {
    if(!expanded)return
    const line=expanded.closest('.compact-line')
    expanded.classList.remove('is-open')
    expanded.querySelector('.spine').setAttribute('aria-expanded','false')
    expanded.style.removeProperty('flex-basis')
    line.style.removeProperty('max-width')
    line.style.removeProperty('--ratio')
    placeName(line.querySelector('.is-current'))
    expanded=null
  }
  function reveal(volume) {
    if(expanded===volume)return
    closeBook()
    const group=volume.closest('.compact-group')
    selectGroup(group)
    if(!motion)return
    const line=group.closest('.compact-line')
    const bookWidth=+volume.dataset.width
    const used=+line.dataset.used
    if(line.clientWidth<240)line.style.maxWidth=(137+Math.ceil((used-bookWidth)*1.55))+'px'
    // Fit the turning book on the current shelf. The next shelf never reflows.
    const target=used===bookWidth ? line.clientWidth : Math.min(137,Math.max(100,Math.floor(line.clientWidth*.55)))
    const factor=used===bookWidth ? 1 : (1-target/line.clientWidth)/(1-bookWidth/used)
    volume.style.flexBasis=target+'px'
    line.style.setProperty('--ratio',Math.min(1,Math.max(.35,factor)))
    volume.classList.add('is-open')
    volume.querySelector('.spine').setAttribute('aria-expanded','true')
    expanded=volume
    placeName(group)
  }
  document.addEventListener('DOMContentLoaded',()=>{
    const root=document.getElementById('results')
    let lastPointer='', returning=false
    root.addEventListener('pointerdown',e=>{lastPointer=e.pointerType})
    root.addEventListener('pointerover',e=>{
      if(e.pointerType!=='mouse'||e.buttons||!canHover.matches)return
      const volume=e.target.closest('.volume')
      if(volume && !volume.contains(e.relatedTarget))reveal(volume)
    })
    root.addEventListener('pointerout',e=>{
      const line=e.target.closest('.compact-line')
      if(canHover.matches && e.pointerType==='mouse' && line && !line.contains(e.relatedTarget))closeBook()
    })
    root.addEventListener('focusin',e=>{
      if(!lastPointer && e.target.matches('.volume .spine:focus-visible') && !dialog.open && !returning)reveal(e.target.parentNode)
    })
    root.addEventListener('focusout',e=>{
      if(!lastPointer && e.target.matches('.volume .spine')&&!e.target.closest('.volume').contains(e.relatedTarget))closeBook()
    })
    document.addEventListener('keydown',e=>{lastPointer='';if(e.key==='Escape')closeBook()})
    dialog.addEventListener('close',()=>{returning=false;closeBook()})
    document.addEventListener('pointerdown',e=>{if(!e.target.closest('.volume'))closeBook()},true)
    root.addEventListener('click',e=>{
      const button=e.target.closest('button')
      const volume=e.target.closest('.volume')
      if (!volume && !button?.matches('[data-jump],[data-layout],.movement'))return
      e.stopPropagation()
      if(volume){
        // WebKit can report a touch-generated click as a mouse click.
        const touch=e.detail && (lastPointer || e.pointerType)!=='mouse'
        if(touch && motion && expanded!==volume){reveal(volume);return}
        closeBook()
        selectGroup(volume.closest('.compact-group'))
        returning=true
        show(+volume.querySelector('.spine').dataset.id,true)
      }else if(button.hasAttribute('data-layout')){
        mode=button.dataset.layout
        render()
        root.querySelector('[data-layout="'+mode+'"]').focus({preventScroll:true})
      }else if(button.matches('.movement')){
        motion=!motion
        closeBook()
        button.setAttribute('aria-checked',String(motion))
      }else{
        closeBook()
        const row=button.closest('.compact-shelf')
        const groups=[...row.querySelectorAll('.compact-group')]
        const i=groups.indexOf(row.querySelector('.is-current'))
        selectGroup(groups[(i+Number(button.dataset.jump)+groups.length)%groups.length])
      }
    },true)
    reduced.addEventListener('change',closeBook)
  })
})()
