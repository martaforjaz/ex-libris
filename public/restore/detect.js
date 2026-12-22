// Local four-edge detection for a single book. Coordinates are pixel centres.
(function () {
  'use strict';
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi,n));
  const distance = (a,b) => Math.hypot(a.x-b.x, a.y-b.y);

  // Bound the work on a large phone image. Average neighbouring pixels
  // before measuring the strongest colour edge (including coloured ink).
  function edges({width, height, data}) {
    const scale = Math.min(1, 448/Math.max(width,height));
    const w = Math.round(width*scale), h = Math.round(height*scale);
    if (Math.min(w,h) < 48) return null;
    const pixels = new Uint8Array(3*w*h);
    for (let y=0; y<h; y++) {
      const y0 = Math.floor(y*height/h), y1 = Math.floor((y+1)*height/h);
      for (let x=0; x<w; x++) {
        const x0 = Math.floor(x*width/w), x1 = Math.floor((x+1)*width/w);
        let r=0, g=0, b=0;
        for (let j=y0; j<y1; j++) {
          for (let i=(j*width+x0)*4; i<(j*width+x1)*4; i+=4) {
            if (data[i+3]<128) continue;
            r+=data[i]; g+=data[i+1]; b+=data[i+2];
          }
        }
        const n=(x1-x0)*(y1-y0), p=(y*w+x)*3;
        pixels[p]=r/n; pixels[p+1]=g/n; pixels[p+2]=b/n;
      }
    }
    const dx = new Float32Array(w*h), dy = new Float32Array(w*h);
    const row = w*3;
    for (let y=1;y<h-1;y++) for (let x=1;x<w-1;x++) {
      const pos=y*w+x;
      let best=0;
      for(let i=pos*3; i<pos*3+3; i++) {
        const a=pixels[i+row+3]-pixels[i-row-3], b=pixels[i-row+3]-pixels[i+row-3];
        const u=a+b+2*(pixels[i+3]-pixels[i-3]);
        const v=a-b+2*(pixels[i+row]-pixels[i-row]);
        if(u*u+v*v > best) {
          dx[pos]=u/4; dy[pos]=v/4; best=u*u+v*v;
        }
      }
    }
    return {dx,dy,w,h,pixels};
  }

  // Each edge votes only for lines near its gradient direction. Run once
  // for x = offset + slope*y, then again with x and y interchanged.
  function lines({dx,dy,w,h}, vertical) {
    const across=vertical?w:h, span=vertical?h:w;
    const step=vertical?1:w, stride=vertical?w:1;
    const gx=vertical?dx:dy, gy=vertical?dy:dx;
    const bins=Math.ceil(span/2), half=(span-1)/2;
    const votes=new Float32Array((2*bins+1)*across);
    for(let y=1;y<span-1;y++) for(let x=1;x<across-1;x++) {
      const i=x*step+y*stride, s=Math.abs(gx[i]);
      if(s<10 || s<Math.abs(gx[i-step]) || s<=Math.abs(gx[i+step])) continue;
      const slope=-gy[i]/gx[i];
      const start=Math.max(-bins,Math.ceil((slope-.35)*bins));
      const end=Math.min(bins,Math.floor((slope+.35)*bins));
      const weight=Math.min(1,s/55);
      for(let j=start;j<=end;j++) {
        const pos=Math.round(x-j*(y-half)/bins);
        if(pos>0 && pos<across-1) votes[(bins+j)*across+pos]+=weight;
      }
    }
    const peaks=[];
    for(let a=1;a<2*bins;a++) for(let x=1;x<across-1;x++) {
      const i=a*across+x;
      const value=votes[i]+.5*(votes[i-1]+votes[i+1]);
      if(value<Math.min(w,h)*.029 || votes[i]<votes[i-1] || votes[i]<votes[i+1]) continue;
      peaks.push({slope:(a-bins)/bins, center:x, value});
    }
    peaks.sort((a,b)=>b.value-a.value);
    const found=[];
    for(const {slope,center,value} of peaks) {
      if(found.length>=56) break;
      if(found.some(l=>Math.abs(l.center-center)<4 && Math.abs(l.slope-slope)*span<10)) continue;
      const offset=center-half*slope;
      const profile=new Float32Array(span+1);
      for(let y=0;y<span;y++) {
        const expected=offset+slope*y;
        let strongest=0;
        for(let x=Math.max(1,Math.ceil(expected-2.5));x<=Math.min(across-2,expected+2.5);x++) {
          const i=x*step+y*stride, s=Math.abs(gx[i]);
          if(s<8 || Math.abs(gy[i]+gx[i]*slope)>s*.65) continue;
          strongest=Math.max(strongest, Math.min(1,s/32)*(1-.095*Math.abs(expected-x)));
        }
        profile[y+1]=profile[y]+strongest;
      }
      found.push({slope,offset,center,profile,value});
    }
    // Keep candidates from each side even when there are many shelves or
    // lines of text competing with a low-contrast outer edge.
    const sides=[[],[]];
    for(const l of found) {
      for(let s=0;s<=1;s++) {
        if((s ? across-1-l.center : l.center) > .58*across) continue;
        const list=sides[s];
        if(list.length<16 && list.every(p=>Math.abs(l.center-p.center)>5 || Math.abs(l.slope-p.slope)*span>20)) list.push(l);
      }
    }
    return sides;
  }

  function intersect(v,h) {
    const x=(v.offset+v.slope*h.offset)/(1-v.slope*h.slope);
    return {x,y:h.offset+h.slope*x};
  }
  function support({profile},from,to) {
    const end=profile.length-1;
    const a=clamp(Math.round(from),0,end), b=clamp(Math.round(to),0,end);
    if(b-a<8) return 0;
    const before=Math.max(0,a-16), after=Math.min(end,b+16);
    const extra=(profile[after]-profile[b]+profile[a]-profile[before])/(after-b+a-before+1);
    const rim=Math.max(3, Math.round(.14*(b-a)));
    const ends=(profile[a+rim]-profile[a]+profile[b]-profile[b-rim])/(2*rim);
    return .66*(profile[b]-profile[a])/(b-a)+.34*ends-.24*extra;
  }

  // Printed rules and nearby spines also make strong lines. Check for a
  // sustained colour change and matching paper just inside all four edges.
  function boundary({w,h,pixels}, points) {
    const paper=[], samples=20;
    let contrast=0, variation=0, stripe=0;
    for(let side=0;side<4;side++) {
      const a=points[side], b=points[(side+1)%4];
      const ux=b.x-a.x, uy=b.y-a.y, length=Math.hypot(ux,uy);
      const index=(x,y,d)=>3*(clamp(Math.round(y+d*ux/length),0,h-1)*w
        +clamp(Math.round(x-d*uy/length),0,w-1));
      const depth=distance(a,points[(side+3)%4])*.16;
      let abrupt=0;
      for(let j=0;j<samples;j++) {
        const f=(j+.5)/samples, x=a.x+f*ux, y=a.y+f*uy;
        const inner=index(x,y,3), outer=index(x,y,-4), deeper=index(x,y,8);
        paper.push(inner);
        const middle=index(x,y,depth);
        let diff=0, change=0, jump=0;
        for(let k=0;k<3;k++) {
          diff+=Math.abs(pixels[inner+k]-pixels[outer+k]);
          change+=Math.abs(pixels[inner+k]-pixels[deeper+k]);
          jump+=Math.abs(pixels[inner+k]-pixels[middle+k]);
        }
        contrast+=Math.min(1,diff/135);
        variation+=Math.min(1,change/135);
        if(jump>210) abrupt++;
      }
      stripe+=Math.max(0,abrupt/samples-.4);
    }
    let match=0;
    for(let i=0;i<paper.length;i++) {
      const a=paper[i], b=paper[(i+29)%paper.length];
      let diff=0;
      for(let k=0;k<3;k++) diff+=Math.abs(pixels[a+k]-pixels[b+k]);
      match+=Math.max(0,1-diff/180);
    }
    return (.28*contrast-.19*variation+.22*match)/paper.length-.13*stripe;
  }

  // When a scan already fills the image, a thin printed border may be
  // the strongest rectangle. Preserve the margins if its paper continues
  // on both sides. A row of spines can also form a false rectangle.
  function ambiguous({w,h,pixels}, points) {
    const [a,b,c,d]=points;
    const at=(u,v)=>{
      const x=(1-v)*(a.x+u*(b.x-a.x))+v*(d.x+u*(c.x-d.x));
      const y=(1-v)*(a.y+u*(b.y-a.y))+v*(d.y+u*(c.y-d.y));
      return 3*(clamp(Math.round(x),0,w-1)+w*clamp(Math.round(y),0,h-1));
    };
    const diff=(p,q)=>Math.abs(pixels[p]-pixels[q])+Math.abs(pixels[p+1]-pixels[q+1])
      +Math.abs(pixels[p+2]-pixels[q+2]);
    let same=0;
    for(let n=0;n<20;n++) {
      const f=(n+.5)/20;
      for(const edge of [0,1]) {
        if(diff(at(f,edge-.025),at(f,edge+.025))<84) same++;
        if(diff(at(edge-.025,f),at(edge+.025,f))<84) same++;
      }
    }
    if(same>56) return true;
    let seams=0;
    for(let i=5;i<95;i++) {
      let strong=0;
      for(let j=1;j<20;j++) {
        if(diff(at(i/100-.018,j/20),at(i/100+.018,j/20))>140) strong++;
      }
      if(strong>=15) { seams++; i+=5; }
    }
    return seams>=3;
  }

  function find(map) {
    const {w,h}=map;
    const [left,right]=lines(map,true), [top,bottom]=lines(map,false);
    const options=[];
    let best=null, high=-Infinity;
    const margin=Math.min(w,h)*.022;
    const inside=p=>p.x>=-margin && p.y>=-margin && p.x<w+margin && p.y<h+margin;
    for(const l of left) for(const r of right) {
      if(r.center-l.center<.155*w || Math.abs(l.slope-r.slope)>.65) continue;
      for(const t of top) {
        const a=intersect(l,t), b=intersect(r,t);
        if(!inside(a) || !inside(b) || b.x-a.x<w*.1) continue;
        const topScore=support(t,a.x,b.x);
        if(topScore<.24) continue;
        for(const u of bottom) {
          if(u.center-t.center<.23*h || Math.abs(t.slope-u.slope)>.65) continue;
          const c=intersect(r,u), d=intersect(l,u);
          if(!inside(c) || !inside(d) || c.x-d.x<w*.1 || c.y-b.y<h*.14 || d.y-a.y<h*.14) continue;
          const area=((c.x-a.x)*(d.y-b.y)-(c.y-a.y)*(d.x-b.x))/(2*w*h);
          if(area<.09 || area>.975) continue;
          const bl=support(l,a.y,d.y), br=support(r,b.y,c.y), bu=support(u,d.x,c.x);
          const low=Math.min(topScore,bl,br,bu), mean=(topScore+bl+br+bu)/4;
          if(low<.23 || mean<.56) continue;
          const width=(distance(a,b)+distance(c,d))/2, height=(distance(a,d)+distance(b,c))/2;
          const aspect=width/height;
          if(aspect<.34 || aspect>2.15) continue;
          const angle=Math.abs(Math.atan((t.slope+u.slope)/2)+Math.atan((l.slope+r.slope)/2));
          if(angle>.58) continue;
          const center=Math.hypot((a.x+b.x+c.x+d.x)/(4*w)-.5,(a.y+b.y+c.y+d.y)/(4*h)-.5);
          const shape=Math.min(Math.abs(Math.log(aspect/.68)),Math.abs(Math.log(aspect/1.5))+.24);
          // Prefer a whole book over a near-square illustration inside its cover.
          const square=Math.max(0,Math.min(aspect,1/aspect)-.8);
          // A well-lit horizontal title panel in a portrait shot can have
          // stronger edges than the actual book against a dark background.
          const panel=w<h && aspect>1.15 ? .10 : 0;
          const score=mean+.18*low+.32*Math.sqrt(area)-.44*center-.14*shape-.16*angle-.8*square-panel;
          if(score>.62) options.push({score,points:[a,b,c,d]});
        }
      }
    }
    options.sort((a,b)=>b.score-a.score);
    for(const {points,score} of options.slice(0,100)) {
      const total=score+boundary(map,points);
      if(total>high) {
        high=total;
        best=points;
      }
    }
    return high>=.98 && !ambiguous(map,best) ? best : null;
  }

  function detect(image) {
    const map=edges(image);
    if(!map) return null;
    const points=find(map);
    if(!points) return null;
    return points.map(({x,y})=>({
      x:clamp((x+.5)*image.width/map.w-.5,0,image.width-1),
      y:clamp((y+.5)*image.height/map.h-.5,0,image.height-1)
    }));
  }

  const api=Object.freeze({detect});
  if(typeof module!=='undefined' && module.exports) module.exports=api;
  if(typeof self!=='undefined') self.CoverDetector=api;
}());
