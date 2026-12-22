// Book Cover Restorer, local worker edition. See LICENSE in this directory.
'use strict'
importScripts('detect.js?v=11', 'optics.js?v=10')

// Only use bright, nearly neutral highlights as white references. On a
// colour cover the white type at the top can be in much deeper shadow
// than the author's name. Don't bleach the warm stock of an old book.
function balanceLight({width:w,height:h,data}) {
  function reference(y0,y1) {
    const samples=[]
    for(let y=Math.floor(h*y0);y<h*y1;y+=2) {
      for(let x=Math.floor(w*.06);x<w*.94;x+=2) {
        const i=(y*w+x)*4
        const r=data[i], g=data[i+1], b=data[i+2]
        if(Math.min(r,g,b)>147 && Math.max(r,g,b)-Math.min(r,g,b)<46)
          samples.push(i)
      }
    }
    if(samples.length<w*h*.0008)return null
    samples.sort((a,b)=>data[b+1]-data[a+1])
    const count=Math.floor(Math.min(samples.length*.55, w*h*.0016))
    if(count<25)return null
    const rgb=[0,0,0]
    for(let n=0;n<count;n++)for(let c=0;c<3;c++)rgb[c]+=data[samples[n]+c]/count
    return rgb
  }
  const top=reference(.02,.34), bottom=reference(.66,.98)
  if(!top||!bottom||Math.max(top[1],bottom[1])<225||Math.abs(top[1]-bottom[1])<22)return
  const bright=top[1]>bottom[1]?top:bottom
  const dim=bright===top?bottom:top
  const gain=dim.map((v,c)=>Math.max(0, Math.min(.33,(bright[c]/v-1)*.88)))
  for(let y=0,i=0;y<h;y++) {
    const f=Math.max(0,Math.min(1,(y/h-.16)/.68))
    const k=dim===top?1-f:f
    for(let x=0;x<w;x++,i+=4) {
      const s=k*Math.min(1,data[i+1]/48)
      for(let c=0;c<3;c++)data[i+c]+=data[i+c]*s*gain[c]
    }
  }
  return true
}

// Some covers have a broad stripe of shade across otherwise uniform stock.
// Look for a large, low-texture field in two exposures. Require independent
// evidence of uneven light for coloured artwork. Leave ink and detail alone.
function evenBackground({width:w,height:h,data:p},uneven) {
  const clamp=v=>Math.min(1,Math.max(0,v))
  const tone=(r,g,b)=>(r+2*g+b)/4
  const paper=(r,g,b)=>Math.min(clamp((g-96)/36),clamp((r-g+23)/12),
    clamp((50-r+g)/15),clamp((g-b+3)/12),clamp((94-r+b)/24))
  const hue=(r,g,b)=>Math.atan2(1.732*(g-b),2*r-g-b)
  const distance=(a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)))
  const step=Math.max(2,Math.floor(Math.min(w,h)/105))
  const patches=[]
  let count=0,stock=0
  for(let y=step;y<h-step;y+=step)for(let x=step;x<w-step;x+=step){
    const i=(y*w+x)*4, r=p[i],g=p[i+1],b=p[i+2]
    count++
    let variation=0
    for(const j of [i+step*4,i-step*4,i+step*w*4,i-step*w*4])
      variation+=Math.abs(p[j]-r)+Math.abs(p[j+1]-g)+Math.abs(p[j+2]-b)
    if(variation>90)continue
    const warm=paper(r,g,b)>.7
    if(warm)stock++
    const angle=Math.max(r,g,b)-Math.min(r,g,b)>37 ? hue(r,g,b) : null
    patches.push({r,g,b,y:tone(r,g,b),warm,angle})
  }
  if(count<100||patches.length<count*.3)return
  const isPaper=stock>count*.64
  let candidates,angle
  if(isPaper)candidates=patches.filter(c=>c.warm)
  else if(uneven){
    const color=patches.filter(c=>c.angle!==null && c.y>60 && c.y<230)
    const bins=Array.from({length:24},(_,i)=>i*Math.PI/12)
    const votes=bins.map(a=>color.filter(c=>distance(c.angle,a)<.28).length)
    angle=bins[votes.indexOf(Math.max(...votes))]
    candidates=color.filter(c=>distance(c.angle,angle)<.32)
    if(candidates.length<count*.28)return
  }else return
  candidates.sort((a,b)=>a.y-b.y)
  const q=t=>candidates[Math.floor(t*candidates.length)].y
  const lo=q(.13),hi=q(.9),range=hi-lo
  if(range<37||range>127)return
  const target=lo+range*(isPaper?.72:.54)
  const tint=['r','g','b'].map(k=>candidates.reduce((s,c)=>s+c[k]-c.y,0)/candidates.length)
  // Correct low-frequency colour casts more conservatively than luminance.
  // Limit per-channel changes and preserve the grain of the original paper.
  const strength=clamp((range-37)/24)*(isPaper?.84:.69)
  for(let i=0;i<p.length;i+=4){
    const r=p[i],g=p[i+1],b=p[i+2],v=tone(r,g,b)
    let mix=strength*clamp((v-lo+38)/34)*clamp((hi+38-v)/34)
    if(!mix)continue
    mix*=isPaper ? paper(r,g,b) : clamp((.48-distance(hue(r,g,b),angle))/.22)*clamp((Math.max(r,g,b)-Math.min(r,g,b)-16)/25)
    if(!mix)continue
    for(let c=0;c<3;c++) {
      const offset=target-v + (tint[c]*(isPaper?1:.75)-(p[i+c]-v))*.83
      p[i+c]+=mix*Math.max(-65,Math.min(78,offset))
    }
  }
}

self.onmessage=({data:source})=>{
  const {width:w,height:h}=source
  const corners=CoverDetector.detect(source)
  const cropped=Optics.valid(corners)
  const whole=[{x:0,y:0},{x:w-1,y:0},{x:w-1,y:h-1},{x:0,y:h-1}]
  let points=whole
  if(cropped) {
    // A narrow bleed trims shelf colour left by subpixel edge localisation.
    const cx=corners.reduce((s,p)=>s+p.x/4,0)
    const cy=corners.reduce((s,p)=>s+p.y/4,0)
    points=corners.map(p=>({x:p.x+(cx-p.x)*.012,y:p.y+(cy-p.y)*.012}))
  }
  const settings=Optics.recommend(source,points)
  const output=Optics.restore(source,points,{...settings,maxEdge:1440})
  const uneven=settings.lighting<90&&balanceLight(output)
  evenBackground(output,uneven)
  self.postMessage({...output,cropped},[output.data.buffer])
}
