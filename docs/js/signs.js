/* Hard Version 1.5 · Signs tab: sign / plaque generator (text, plate shapes, letter-centre bridges, border, mounting holes,
   built-in motifs + imported DXF / picture layers, presets, DXF export, send to editor). Classic script; uses app.js globals
   ($, T, D, fmt, setStatus, saveFile) and window.I2D_ART, I2D_IMPORT, I2D15.shapes, polygonClipping, opentype (lazy). All geometry in inches, y up. */
(function(){
'use strict';
const PC=()=>window.polygonClipping, ART=()=>window.I2D_ART, SH=()=>window.I2D15.shapes;
const V=window.I2D_VERSION||{build:'dev'};
const TAU=Math.PI*2;
const IN=()=>$('unit').value==='mm'?1/25.4:1;            // inches per display unit
const dispv=v=>fmt(v/IN(),5);
const esc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const LS={get(k,d){ try{ const v=localStorage.getItem(k); return v==null?d:JSON.parse(v); }catch(e){ return d; } }, set(k,v){ try{ localStorage.setItem(k,JSON.stringify(v)); return true; }catch(e){ return false; } }};

// ================================================================ libraries (loaded when the Signs tab opens)
const FONT_IDS=['archivo','alfa','anton','rye','lobster','saira','stardos'];
let libP=null; const fontCache={};
function loadScript(src){ return new Promise((res,rej)=>{ const s=document.createElement('script'); s.src=src+'?v='+V.build; s.onload=res; s.onerror=()=>rej(new Error('Could not load '+src)); document.head.appendChild(s); }); }
function loadLibs(){ if(libP) return libP; libP=(async()=>{ if(!window.opentype) await loadScript('js/opentype.min.js'); if(!window.I2D_FONTS) await loadScript('js/signfonts.js'); })(); libP.catch(()=>{ libP=null; }); return libP; }
function fontOf(id){
  if(!FONTS_OK()) throw new Error('Fonts are not loaded yet');
  const F=window.I2D_FONTS; if(!F[id]) id='archivo';
  if(!fontCache[id]){ const bin=atob(F[id].b64), u=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u[i]=bin.charCodeAt(i);
    const font=opentype.parse(u.buffer), os=font.tables.os2||{}; let cap=(os.sCapHeight||0)/font.unitsPerEm;
    if(!(cap>0.2)){ const g=font.charToGlyph('H'), b=g.getBoundingBox(); cap=(b.y2-b.y1)/font.unitsPerEm||0.7; }
    fontCache[id]={font,cap,id,gl:new Map()}; }
  return fontCache[id];
}
const FONTS_OK=()=>!!(window.opentype&&window.I2D_FONTS);

// ================================================================ small geometry helpers
const area=q=>{ let a=0; for(let i=0,n=q.length;i<n;i++){ const p=q[i], r=q[(i+1)%n]; a+=p[0]*r[1]-r[0]*p[1]; } return a/2; };
function inRing(x,y,q){ let c=false; for(let i=0,j=q.length-1;i<q.length;j=i++){ const a=q[i], b=q[j]; if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]) c=!c; } return c; }
const bbRing=q=>{ let a=[Infinity,Infinity,-Infinity,-Infinity]; q.forEach(([x,y])=>{ if(x<a[0])a[0]=x; if(y<a[1])a[1]=y; if(x>a[2])a[2]=x; if(y>a[3])a[3]=y; }); return a; };
const bbMP=mp=>ART().bboxMP(mp);
const openRing=q=>{ q=q.slice(); if(q.length>1&&q[0][0]===q[q.length-1][0]&&q[0][1]===q[q.length-1][1]) q.pop(); return q; };
const mapMP=(mp,f)=>mp.map(P=>P.map(r=>r.map(f)));
const emptyMP=mp=>!mp||!mp.length;
function U(list){ const L=list.filter(x=>x&&x.length); return !L.length?[]:L.length===1?L[0]:PC().union(...L); }
function DIFF(a,list){ const L=list.filter(x=>x&&x.length); if(!a.length||!L.length) return a; return PC().difference(a,...L); }
function cleanMP(mp,minA=1e-7){ const out=[]; mp.forEach(P=>{ const o=openRing(P[0]); if(o.length<3||Math.abs(area(o))<minA) return; const hs=P.slice(1).map(openRing).filter(h=>h.length>=3&&Math.abs(area(h))>=minA); out.push([o].concat(hs)); }); return out; }
function densify(mp,maxSeg){ return mapMP2(mp,r=>{ const o=[]; for(let i=0;i<r.length;i++){ const a=r[i], b=r[(i+1)%r.length], L=Math.hypot(b[0]-a[0],b[1]-a[1]), n=Math.max(1,Math.ceil(L/maxSeg)); for(let k=0;k<n;k++) o.push([a[0]+(b[0]-a[0])*k/n,a[1]+(b[1]-a[1])*k/n]); } return o; }); }
const mapMP2=(mp,f)=>mp.map(P=>P.map(r=>f(r)));
function xorRings(rings){ const L=rings.filter(r=>r.length>=3).map(r=>[[openRing(r)]]); if(!L.length) return []; return L.length===1?L[0]:PC().xor(...L); }

// ================================================================ glyphs -> polygons
function flatten(cmds){
  const out=[]; let cur=null, px=0, py=0;
  const steps=(len)=>Math.max(2,Math.min(14,Math.ceil(len/0.035)));
  const fin=()=>{ if(cur&&cur.length>=3) out.push(cur); cur=null; };
  cmds.forEach(c=>{
    if(c.type==='M'){ fin(); cur=[[c.x,-c.y]]; px=c.x; py=c.y; }
    else if(c.type==='L'){ cur.push([c.x,-c.y]); px=c.x; py=c.y; }
    else if(c.type==='Q'){ const n=steps(Math.hypot(c.x1-px,c.y1-py)+Math.hypot(c.x-c.x1,c.y-c.y1)); for(let k=1;k<=n;k++){ const t=k/n, u=1-t; cur.push([u*u*px+2*u*t*c.x1+t*t*c.x,-(u*u*py+2*u*t*c.y1+t*t*c.y)]); } px=c.x; py=c.y; }
    else if(c.type==='C'){ const n=steps(Math.hypot(c.x1-px,c.y1-py)+Math.hypot(c.x2-c.x1,c.y2-c.y1)+Math.hypot(c.x-c.x2,c.y-c.y2)); for(let k=1;k<=n;k++){ const t=k/n, u=1-t; cur.push([u*u*u*px+3*u*u*t*c.x1+3*u*t*t*c.x2+t*t*t*c.x,-(u*u*u*py+3*u*u*t*c.y1+3*u*t*t*c.y2+t*t*t*c.y)]); } px=c.x; py=c.y; }
    else if(c.type==='Z') fin();
  });
  fin();
  return out.map(q=>{ const o=[]; q.forEach(p=>{ const l=o[o.length-1]; if(!l||Math.hypot(p[0]-l[0],p[1]-l[1])>1e-6) o.push(p); }); while(o.length>2&&Math.hypot(o[0][0]-o[o.length-1][0],o[0][1]-o[o.length-1][1])<1e-6) o.pop(); return o; }).filter(q=>q.length>=3);
}
const WEIGHT={light:-0.03,reg:0,bold:0.035,xbold:0.07};
function glyphMP(fo,ch,weight){                   // nominal units: cap height = 1, baseline y=0, origin at the pen position
  const key=ch+'|'+weight; if(fo.gl.has(key)) return fo.gl.get(key);
  const g=fo.font.charToGlyph(ch), fs=1/fo.cap; let mp=[];
  if(!(g.index===0&&ch!==' ')){
    const rings=flatten(g.getPath(0,0,fs).commands);
    if(rings.length){ const big=rings.reduce((m,r)=>Math.abs(area(r))>Math.abs(area(m))?r:m), sg=Math.sign(area(big))||1;
      let outers=rings.filter(r=>Math.sign(area(r))===sg), holes=rings.filter(r=>Math.sign(area(r))!==sg);
      const d=WEIGHT[weight]||0, off=SH().offsetRing;
      if(d){ outers=outers.map(r=>off(r,d)); holes=holes.map(r=>off(r,-d)); }
      mp=U(outers.map(r=>[[r]]));
      if(holes.length) mp=DIFF(mp,[U(holes.map(r=>[[r]]))]);
      mp=cleanMP(mp,1e-9); } }
  fo.gl.set(key,mp); return mp;
}
function lineGeom(fid,text,weight,trk){
  const fo=fontOf(fid), sc=1/fo.cap/fo.font.unitsPerEm; let x=0, prev=null; const parts=[];
  Array.from(text).forEach(ch=>{ const g=fo.font.charToGlyph(ch); if(prev){ try{ x+=fo.font.getKerningValue(prev,g)*sc; }catch(e){} }
    const mp=glyphMP(fo,ch,weight); if(mp.length) parts.push(mapMP(mp,([px,py])=>[px+x,py])); x+=g.advanceWidth*sc+trk; prev=g; });
  const mp=U(parts); return mp;
}

// ================================================================ plate shapes
const SHAPES=[['round','Rounded rectangle'],['rect','Rectangle (square corners)'],['arch','Arch top (ranch / gate)'],['ellipse','Oval'],['circle','Circle'],['stadium','Pill / stadium'],['hexagon','Hexagon'],['octagon','Octagon'],['diamond','Diamond'],['shield','Shield']];
function fitBox(q,W,H){ const b=bbRing(q), cx=(b[0]+b[2])/2, cy=(b[1]+b[3])/2, sx=W/(b[2]-b[0]), sy=H/(b[3]-b[1]); return q.map(([x,y])=>[(x-cx)*sx,(y-cy)*sy]); }
function plateRing(c){
  const W=c.W, H=c.H, hw=W/2, hh=H/2, sh=SH(); let q, r=Math.max(0,c.corner||0);
  switch(c.shape){
    case 'rect': q=[[-hw,-hh],[hw,-hh],[hw,hh],[-hw,hh]]; r=0; break;
    case 'round': q=[[-hw,-hh],[hw,-hh],[hw,hh],[-hw,hh]]; r=Math.min(r,hw,hh); break;
    case 'ellipse': q=[]; for(let k=0;k<144;k++){ const t=TAU*k/144; q.push([hw*Math.cos(t),hh*Math.sin(t)]); } r=0; break;
    case 'circle': { const a=Math.min(hw,hh); q=[]; for(let k=0;k<144;k++){ const t=TAU*k/144; q.push([a*Math.cos(t),a*Math.sin(t)]); } r=0; break; }
    case 'stadium': { const R=Math.min(hw,hh), L=Math.max(hw,hh)-R, horiz=hw>=hh; q=[]; for(let k=0;k<=36;k++){ const t=-Math.PI/2+Math.PI*k/36; q.push([L+R*Math.cos(t),R*Math.sin(t)]); } for(let k=0;k<=36;k++){ const t=Math.PI/2+Math.PI*k/36; q.push([-L+R*Math.cos(t),R*Math.sin(t)]); } if(!horiz) q=q.map(([x,y])=>[y,x]); r=0; break; }
    case 'arch': { const rise=Math.max(0.01,Math.min(c.rise||H*0.3,H*0.95)), R=(hw*hw+rise*rise)/(2*rise), cy=hh-R, a0=Math.atan2(hh-rise-cy,hw), n=96;
      q=[[-hw,-hh],[hw,-hh],[hw,hh-rise]]; for(let k=1;k<n;k++){ const t=a0+(Math.PI-2*a0)*k/n; q.push([R*Math.cos(t),cy+R*Math.sin(t)]); } q.push([-hw,hh-rise]); break; }
    default: q=fitBox(sh.baseShape(c.shape,hw,hh)||[[-hw,-hh],[hw,-hh],[hw,hh],[-hw,hh]],W,H);
  }
  if(r>0) q=sh.fillet(q,r);
  return sh.ccw(q);
}
function archGeom(c){ const hw=c.W/2, hh=c.H/2, rise=Math.max(0.01,Math.min(c.rise||c.H*0.3,c.H*0.95)), R=(hw*hw+rise*rise)/(2*rise); return {R,cy:hh-R,rise}; }
const SAFE={round:[1,1],rect:[1,1],arch:[1,1],ellipse:[0.72,0.72],circle:[0.72,0.72],stadium:[0.86,0.78],hexagon:[0.88,0.8],octagon:[0.84,0.84],diamond:[0.52,0.52],shield:[0.82,0.6]};
function pointToRingDist(p,q){ let best=Infinity; for(let i=0;i<q.length;i++){ const a=q[i], b=q[(i+1)%q.length], dx=b[0]-a[0], dy=b[1]-a[1], L=dx*dx+dy*dy; let t=L?((p[0]-a[0])*dx+(p[1]-a[1])*dy)/L:0; t=Math.max(0,Math.min(1,t)); best=Math.min(best,Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)); } return best; }

// ================================================================ item transform
function itemMP(it){
  const base=it.mp||((ART().motif(it.motif)||{}).mp); if(!base) return [];
  const s=it.w||1, a=(it.rot||0)*Math.PI/180, ca=Math.cos(a), sa=Math.sin(a), m=it.mir?-1:1;
  return mapMP(base,([x,y])=>{ x*=s*m; y*=s; return [x*ca-y*sa+(it.x||0),x*sa+y*ca+(it.y||0)]; });
}

// ================================================================ layout of the text
function placeLines(lines,cfg,fid){                  // natural block (cap 1 = 100%), aligned; returns {mp, bbox, items:[{mp,bbox,cap,base}]}
  const ls=(cfg.ls||0)/100, items=[]; let y=0, first=true;
  lines.forEach(l=>{ const cap=Math.max(0.05,(l.size||100)/100), geo=lineGeom(l.font||fid,cfg.caps?l.t.toUpperCase():l.t,l.weight||'reg',ls);
    if(!geo.length) return; const g=mapMP(geo,([x,py])=>[x*cap,py*cap]); if(!first) y-=cap+0.45*(cfg.lsp==null?100:cfg.lsp)/100*cap; first=false;
    items.push({mp:g,cap,base:y,bb:bbMP(g)}); });
  if(!items.length) return null;
  const bw=Math.max(...items.map(i=>i.bb[2]-i.bb[0]));
  items.forEach(i=>{ const w=i.bb[2]-i.bb[0], x0=cfg.align==='left'?0:cfg.align==='right'?bw-w:(bw-w)/2; i.mp=mapMP(i.mp,([x,py])=>[x-i.bb[0]+x0,py+i.base]); i.bb=bbMP(i.mp); });
  const mp=U(items.map(i=>i.mp)); return {mp,bb:bbMP(mp),items};
}
function fitRect(block,rect,cfg){                     // scale the natural block into rect {x0,y0,x1,y1}; fixed size: centred, no shrink
  const [bx0,by0,bx1,by1]=block.bb, bw=bx1-bx0||1, bh=by1-by0||1, rw=rect.x1-rect.x0, rh=rect.y1-rect.y0;
  let s=Math.min(rw/bw,rh/bh); if(cfg.fit==='fixed'){ const mc=Math.max(...block.items.map(i=>i.cap)); s=cfg.cap/mc; }
  const cx=(rect.x0+rect.x1)/2+(cfg.tx||0), cy=(rect.y0+rect.y1)/2+(cfg.ty||0), ox=(bx0+bx1)/2, oy=(by0+by1)/2;
  return {mp:mapMP(block.mp,([x,y])=>[(x-ox)*s+cx,(y-oy)*s+cy]),s};
}

// ================================================================ the sign
function compute(cfg){
  const A=ART(), res={warn:[],info:{letters:0,islands:0,bridges:0,holes:0,parts:0}};
  const fid=cfg.font||'archivo', raised=cfg.style==='raised';
  const lines=(cfg.lines||[]).filter(l=>l&&String(l.t||'').trim());
  const main=lines.filter(l=>!l.box), boxed=lines.filter(l=>l.box);
  let W=cfg.W, H=cfg.H;
  // ---- automatic second dimension (width or height locked)
  let mainBlock=main.length?placeLines(main,cfg,fid):null;
  if(!raised&&cfg.sizeBy!=='both'&&!boxed.length&&mainBlock){
    const sf=SAFE[cfg.shape]||[1,1], a=(mainBlock.bb[3]-mainBlock.bb[1])/(mainBlock.bb[2]-mainBlock.bb[0]||1), m=cfg.margin;
    if(cfg.sizeBy==='width'){ const hw=W/2*sf[0]-m, hh=hw*a; H=Math.max(0.2*W,Math.min(1.6*W,2*(hh+m)/sf[1]+(cfg.curve1?0.18*W:0))); }
    else { const hh=H/2*sf[1]-m, hw=hh/a; W=Math.max(0.3*H,Math.min(5*H,2*(hw+m)/sf[0])); }
  }
  res.W=W; res.H=H;
  const c2=Object.assign({},cfg,{W,H});
  let plate=null, textMP=[], rails=[];
  if(!raised) plate=[[plateRing(c2)]];
  // ---- text
  const hwP=W/2, hhP=H/2, m=cfg.margin||0;
  if(raised){
    if(mainBlock||boxed.length){ const all=lines.length?placeLines(lines,cfg,fid):null;
      if(all){ const bar=[], bx0=Math.min(...all.items.map(i=>i.bb[0]))-0.12*all.items[0].cap, bx1=Math.max(...all.items.map(i=>i.bb[2]))+0.12*all.items[0].cap; all.items.forEach((i,k)=>{ const h=Math.max(0.08,(cfg.rail||30)/100)*i.cap, y1=i.base+0.16*i.cap; bar.push([[[bx0,y1-h],[bx1,y1-h],[bx1,y1],[bx0,y1]]]); });
        if(all.items.length>1){ const h=Math.max(0.08,(cfg.rail||30)/100)*Math.min(...all.items.map(i=>i.cap)); const top=all.items[0].base+0.16*all.items[0].cap, last=all.items[all.items.length-1], bot=last.base+0.16*last.cap-Math.max(0.08,(cfg.rail||30)/100)*last.cap;
          const xl=Math.min(...all.items.map(i=>i.bb[0]))-0.12*all.items[0].cap, xr=Math.max(...all.items.map(i=>i.bb[2]))+0.12*all.items[0].cap;
          bar.push([[[xl,bot],[xl+h,bot],[xl+h,top],[xl,top]]]); bar.push([[[xr-h,bot],[xr,bot],[xr,top],[xr-h,top]]]); }
        const asm=U([all.mp].concat(bar)), bb=bbMP(asm), bw=bb[2]-bb[0], bh=bb[3]-bb[1]; let s;
        if(cfg.sizeBy==='width') s=W/bw; else if(cfg.sizeBy==='height') s=H/bh; else s=Math.min((W-2*m)/bw,(H-2*m)/bh);
        if(cfg.fit==='fixed'){ s=cfg.cap/Math.max(...all.items.map(i=>i.cap)); }
        const ox=(bb[0]+bb[2])/2, oy=(bb[1]+bb[3])/2; textMP=mapMP(asm,([x,y])=>[(x-ox)*s+(cfg.tx||0),(y-oy)*s+(cfg.ty||0)]); res.W=bw*s; res.H=bh*s; W=res.W; H=res.H;
        res.info.letters=all.items.reduce((n,i)=>n+i.mp.length,0); } }
  } else {
    let rect={x0:-hwP*(SAFE[cfg.shape]||[1,1])[0]+m,x1:hwP*(SAFE[cfg.shape]||[1,1])[0]-m,y0:-hhP*(SAFE[cfg.shape]||[1,1])[1]+m,y1:hhP*(SAFE[cfg.shape]||[1,1])[1]-m};
    if(cfg.shape==='shield'){ rect.y0+=0.2*hhP; rect.y1+=0.2*hhP; }
    if(cfg.shape==='round'&&cfg.corner>0){ const k=0.29*Math.min(cfg.corner,hwP,hhP); rect.x0+=k; rect.x1-=k; rect.y0+=k; rect.y1-=k; }
    const parts=[];
    // curved first line
    let bodyLines=main;
    if(cfg.curve1&&main.length&&mainBlock){
      const first=main[0], rest=main.slice(1), geo=lineGeom(first.font||fid,cfg.caps?first.t.toUpperCase():first.t,first.weight||'reg',(cfg.ls||0)/100);
      if(geo.length){ const bb=bbMP(geo), w0=bb[2]-bb[0], arch=cfg.shape==='arch'?archGeom(c2):null, Lt=(arch?0.84:0.7)*W*(first.size||100)/100;
        const maxCap=Math.min(0.26*H,Lt/Math.max(0.5,w0)); let cap=Math.min(maxCap,Lt/w0); if(cfg.fit==='fixed') cap=cfg.cap;
        let Rb, Cy; if(arch){ Rb=arch.R-m-cap; Cy=arch.cy; } else { Rb=0.6*W; Cy=hhP-m-cap-Rb; }
        if(Rb>cap){ const ox=(bb[0]+bb[2])/2; let g=mapMP(geo,([x,y])=>[(x-ox)*cap,y*cap]); g=densify(g,Math.max(0.012,cap*0.05));
          g=mapMP(g,([x,y])=>{ const phi=x/Rb, r=Rb+y; return [r*Math.sin(phi)+(cfg.tx||0),Cy+r*Math.cos(phi)]; });
          parts.push(g); const sag=Rb-Math.sqrt(Math.max(0,Rb*Rb-Math.pow(0.3*W,2))); rect.y1=Math.min(rect.y1,Cy+Rb-0.45*cap-sag); bodyLines=rest; }
        else res.warn.push('The sign is too small to curve line 1.'); } }
    if(bodyLines.length){ const blk=bodyLines===main?mainBlock:placeLines(bodyLines,cfg,fid);
      if(blk&&rect.x1>rect.x0&&rect.y1>rect.y0) parts.push(fitRect(blk,rect,cfg).mp); else if(blk) res.warn.push('No room left for the text.'); }
    boxed.forEach(l=>{ const b=l.box, rc={x0:-hwP+b[0]*W,x1:-hwP+b[2]*W,y0:-hhP+b[1]*H,y1:-hhP+b[3]*H}, blk=placeLines([l],Object.assign({},cfg,{align:'center'}),fid); if(blk) parts.push(fitRect(blk,rc,Object.assign({},cfg,{tx:0,ty:0})).mp); });
    textMP=U(parts); res.info.letters=textMP.length;
  }
  if(!textMP.length&&lines.length) res.warn.push('None of the text could be drawn (unsupported characters).');
  // ---- solid: plate (or letters + rails), then the layers in list order
  let sol=raised?textMP:plate; const seps=[];
  (cfg.items||[]).forEach(it=>{ if(it.vis===false) return; const mp=itemMP(it); if(!mp.length) return;
    if(it.mode==='separate') seps.push(mp); else if(it.mode==='weld') sol=raised&&!sol.length?mp:U([sol,mp]); else if(sol.length) sol=DIFF(sol,[mp]); });
  if(!raised) sol=DIFF(sol,[textMP]);
  // border cut-outs (plate style only)
  if(!raised&&cfg.border&&cfg.border!=='none'){ const ring=SH().offsetRing(plateRing(c2),-Math.abs(cfg.binset||0.3)), pcs=A.borderPieces(ring,cfg.border,cfg.bsize||0.14,Math.max(0.05,cfg.bw||0.125)*1.5); sol=DIFF(sol,pcs); res.info.border=pcs.length; }
  // mounting holes
  if(!raised&&cfg.mount&&cfg.mount!=='none'){ const d=cfg.mdia||0.375; let ins=cfg.minset||0.5; const ring=plateRing(c2), pts=[];
    if(cfg.border&&cfg.border!=='none'){ const need=Math.abs(cfg.binset||0.3)+(cfg.bsize||0.14)*1.5+d/2+0.08; if(ins<need){ ins=need; res.warn.push('Mounting holes were moved in to '+fmt(ins/IN(),3)+' '+$('unit').value+' from the edge to stay clear of the border.'); } }
    const want={top2:[[-1,1],[1,1]],side2:[[-1,0],[1,0]],four:[[-1,1],[1,1],[-1,-1],[1,-1]]}[cfg.mount]||[];
    want.forEach(([sx,sy])=>{ let ok=null; for(let f=1;f>0.15;f-=0.01){ const p=[sx*(hwP-ins)*f,sy*(hhP-ins)*f]; if(inRing(p[0],p[1],ring)&&pointToRingDist(p,ring)>=d/2+ins*0.6){ ok=p; break; } } if(ok) pts.push(ok); });
    const holes=pts.map(p=>[[A.circle(p[0],p[1],d/2,28)]]); sol=DIFF(sol,holes); res.info.holes=holes.length; res.holes=pts; if(pts.length<want.length) res.warn.push('A mounting hole did not fit on this plate shape.'); }
  sol=cleanMP(sol);
  // ---- letter centres: bridges
  if(!raised||true){ const r=bridgeIslands(sol,cfg); sol=r.mp; res.info.islands=r.islands; res.info.bridges=r.bridges; res.info.looseLeft=r.left; if(r.left&&cfg.bridge==='auto') res.warn.push(r.left+' centre(s) could not be bridged and will drop out.'); }
  const parts=sol.length; res.info.parts=sol.filter(P=>!isIsland(sol,P)).length;
  if(res.info.parts>1&&cfg.bridge==='auto') res.warn.push('The sign is in '+res.info.parts+' separate pieces (a layer or letter does not touch the rest).');
  // overlap of separate parts with the plate
  const sepMP=cleanMP(U(seps)); if(seps.length&&sol.length){ try{ const ov=PC().intersection(sol,sepMP); if(ov.length) res.warn.push('A "separate part" layer overlaps the sign; its cut lines will cross the sign.'); }catch(e){} }
  res.solid=sol; res.sep=seps.map(cleanMP); res.text=textMP;
  const all=sol.concat(...res.sep); res.bbox=all.length?bbMP(all):[0,0,0,0];
  res.rings=[]; all.forEach(P=>P.forEach(r=>res.rings.push(openRing(r))));
  res.W=res.bbox[2]-res.bbox[0]; res.H=res.bbox[3]-res.bbox[1];
  return res;
}
function isIsland(mp,P){ const p=P[0][0]; for(const Q of mp){ if(Q===P) continue; for(let k=1;k<Q.length;k++) if(inRing(p[0],p[1],Q[k])) return true; } return false; }

// ---- stencil bridges: every piece of plate that sits inside a hole of another piece gets 1-2 bridges across the gap
function interiorPoint(P){
  const o=P[0], bb=bbRing(o); let best=null, bw=-1;
  [0.5,0.42,0.58,0.34,0.66,0.26,0.74].forEach(f=>{ const y=bb[1]+(bb[3]-bb[1])*f, xs=[];
    P.forEach(r=>{ for(let i=0;i<r.length;i++){ const a=r[i], b=r[(i+1)%r.length]; if((a[1]>y)!==(b[1]>y)) xs.push(a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1])); } });
    xs.sort((p,q)=>p-q); for(let i=0;i+1<xs.length;i+=2){ const w=xs[i+1]-xs[i]; if(w>bw){ bw=w; best=[(xs[i]+xs[i+1])/2,y]; } } });
  return best||[(bb[0]+bb[2])/2,(bb[1]+bb[3])/2];
}
function rayHits(p,d,rings){ const t=[]; rings.forEach(({r,bb})=>{ if(d[0]===0){ if(p[0]<bb[0]||p[0]>bb[2]) return; } else if(p[1]<bb[1]||p[1]>bb[3]) return;
  for(let i=0;i<r.length;i++){ const a=r[i], b=r[(i+1)%r.length]; let tt;
    if(d[0]!==0){ if((a[1]>p[1])===(b[1]>p[1])) continue; const x=a[0]+(p[1]-a[1])*(b[0]-a[0])/(b[1]-a[1]); tt=(x-p[0])*d[0]; }
    else { if((a[0]>p[0])===(b[0]>p[0])) continue; const y=a[1]+(p[0]-a[0])*(b[1]-a[1])/(b[0]-a[0]); tt=(y-p[1])*d[1]; }
    if(tt>1e-9) t.push(tt); } }); return t.sort((x,y)=>x-y); }
function bridgeIslands(mp,cfg){
  const out={mp,islands:0,bridges:0,left:0}; if(cfg.bridge!=='auto'||mp.length<2) return out;
  const bw=Math.max(0.01,cfg.bw||0.125), per=cfg.bn===2?2:1, DIRS=[[1,0],[-1,0],[0,1],[0,-1]];
  let cur=mp;
  for(let pass=0;pass<5;pass++){
    const islands=cur.filter(P=>isIsland(cur,P)); if(!islands.length){ out.left=0; break; }
    if(pass===0) out.islands=islands.length;
    const rings=[]; cur.forEach(P=>P.forEach((r,k)=>rings.push({r,bb:bbRing(r),P,k})));
    const rects=[];
    islands.forEach(P=>{ const p=interiorPoint(P), own=new Set(P), cand=[];
      DIRS.forEach(d=>{ const own0=rings.filter(x=>x.P===P&&x.k===0), tOut=rayHits(p,d,own0)[0]; if(tOut==null) return;
        const tin=rayHits(p,d,rings.filter(x=>x.P!==P)).filter(t=>t>tOut)[0]; if(tin==null) return; cand.push({d,t0:tOut,t1:tin,g:tin-tOut}); });
      cand.sort((a,b)=>a.g-b.g); const pick=[]; if(cand[0]){ pick.push(cand[0]); const opp=cand.find(c=>c.d[0]===-cand[0].d[0]&&c.d[1]===-cand[0].d[1]); if(per===2&&opp&&opp.g<3*cand[0].g+0.5) pick.push(opp); }
      pick.forEach(c=>{ const dl=Math.min(0.06,c.g*0.5+0.02), a=Math.max(0,c.t0-dl), b=c.t1+dl, n=[-c.d[1],c.d[0]], h=bw/2;
        const s=[p[0]+c.d[0]*a,p[1]+c.d[1]*a], e=[p[0]+c.d[0]*b,p[1]+c.d[1]*b];
        rects.push([[[s[0]+n[0]*h,s[1]+n[1]*h],[e[0]+n[0]*h,e[1]+n[1]*h],[e[0]-n[0]*h,e[1]-n[1]*h],[s[0]-n[0]*h,s[1]-n[1]*h]]]); out.bridges++; }); });
    if(!rects.length){ out.left=islands.length; break; }
    cur=cleanMP(PC().union(cur,...rects)); out.left=cur.filter(P=>isIsland(cur,P)).length; if(!out.left) break;
  }
  out.mp=cur; return out;
}

// ================================================================ presets (design gallery)
const FONT_LIST=[['archivo','Archivo Black','bold sans'],['alfa','Alfa Slab One','slab serif'],['anton','Anton','condensed bold'],['rye','Rye','western'],['lobster','Lobster','script'],['saira','Saira Stencil One','stencil sans'],['stardos','Stardos Stencil','stencil serif']];
const DEFAULTS={style:'cut',shape:'round',sizeBy:'both',W:14,H:6,margin:0.5,corner:0.5,rise:3,font:'archivo',align:'center',ls:0,lsp:100,tx:0,ty:0,fit:'auto',cap:2,curve1:false,caps:false,rail:30,
  bridge:'auto',bw:0.125,bn:1,border:'none',binset:0.35,bsize:0.14,mount:'none',mdia:0.375,minset:0.5,lines:[{t:'YOUR NAME',size:100,weight:'reg',font:''}],items:[]};
const L=(t,size=100,o={})=>Object.assign({t,size,weight:'reg',font:''},o);
const IT=(motif,x,y,w,o={})=>Object.assign({kind:'motif',motif,name:(ART().MOTIFS[motif]||{}).name||motif,x,y,w,rot:0,mir:false,vis:true,mode:'subtract'},o);
const PRESETS=[
  {id:'name',name:'Name sign',cfg:{shape:'round',W:16,H:7,lines:[L('YOUR NAME')],border:'line',mount:'four'}},
  {id:'pnw',name:'Mountain / PNW',cfg:{shape:'round',W:18,H:12,corner:0.6,font:'archivo',lines:[L('CANNON',100,{box:[0.1,0.1,0.9,0.4]}),L('EST. 2026',100,{box:[0.3,0.045,0.7,0.1]})],
    items:()=>[IT('mountain',0,2.3,12.5),IT('pine',-7.1,1.7,2.3),IT('pine',7.1,1.7,2.3)],mount:'four',minset:0.42}},
  {id:'pines',name:'Pine tree border',cfg:{shape:'round',W:20,H:11,corner:0.6,font:'alfa',lines:[L('THE CANNONS',100,{box:[0.08,0.46,0.92,0.68]}),L('EST. 2026',100,{box:[0.3,0.31,0.7,0.41]})],items:()=>[IT('pines',0,3.7,15.5),IT('pines',0,-3.7,15.5,{rot:180})],mount:'four',minset:0.45}},
  {id:'ranch',name:'Western ranch arch',cfg:{shape:'arch',W:22,H:20,rise:7,font:'rye',curve1:true,lines:[L('CANNON',100),L('RANCH',78),L('EST. 2026',34)],border:'rope',bsize:0.24,binset:0.5,items:()=>[IT('stars',0,-8.1,4.6)],mount:'top2',minset:0.9,margin:1.2,ty:0.6}},
  {id:'address',name:'Address plaque',cfg:{shape:'round',W:14,H:8,corner:0.7,font:'alfa',lines:[L('1234',100,{font:'anton'}),L('OAK RIDGE RD',34)],border:'line',bsize:0.12,mount:'four',minset:0.5,margin:0.9}},
  {id:'family',name:'Family established',cfg:{shape:'round',W:20,H:10,corner:0.8,font:'alfa',lines:[L('THE CANNONS',100,{box:[0.07,0.38,0.93,0.7]}),L('EST. 2026',100,{box:[0.3,0.14,0.7,0.3]})],border:'line',bsize:0.14,items:()=>[IT('stars',0,3.5,4.6)],mount:'four',minset:0.55}},
  {id:'ribbon',name:'Rustic ribbon',cfg:{shape:'round',W:18,H:12,corner:0.8,font:'rye',lines:[L('CANNON',100,{box:[0.1,0.42,0.9,0.92]}),L('EST. 2026',100,{font:'alfa',box:[0.22,0.17,0.78,0.31]})],items:()=>[IT('ribbon',0,-3.5,20,{mode:'weld'})],mount:'top2',minset:0.55}},
  {id:'fish',name:'Fishing',cfg:{shape:'round',W:16,H:10,corner:0.7,font:'rye',lines:[L('GONE FISHING',100,{box:[0.1,0.1,0.9,0.4]})],items:()=>[IT('fish',0,2.1,7.5)],border:'line',mount:'four',minset:0.5}},
  {id:'elk',name:'Hunting camp',cfg:{shape:'round',W:16,H:11,corner:0.7,font:'alfa',lines:[L('CANNON',100,{box:[0.1,0.17,0.9,0.4]}),L('HUNTING CAMP',100,{box:[0.2,0.06,0.8,0.13]})],items:()=>[IT('elk',0,1.75,4.0)],mount:'four',minset:0.5}},
  {id:'logo',name:'Business logo plate',cfg:{shape:'round',W:14,H:10,corner:0.6,lines:[L('YOUR COMPANY',100,{box:[0.1,0.07,0.9,0.25]})],items:[],mount:'four',minset:0.45}},
  {id:'minimal',name:'Modern minimal',cfg:{shape:'stadium',W:14,H:4.5,font:'anton',ls:22,lines:[L('YOUR NAME')],mount:'side2',minset:0.55,margin:0.7}},
  {id:'raised',name:'Raised letters',cfg:{style:'raised',sizeBy:'width',W:18,H:8,font:'lobster',rail:20,lines:[L('Cannon'),L('est. 2026',38)]}},
  {id:'plain',name:'Plain plate',cfg:{shape:'rect',W:12,H:6,lines:[L('YOUR TEXT')],mount:'none'}}
];
function presetCfg(id){ const p=PRESETS.find(x=>x.id===id)||PRESETS[0]; const c=JSON.parse(JSON.stringify(DEFAULTS)); Object.assign(c,JSON.parse(JSON.stringify(p.cfg,(k,v)=>k==='items'?undefined:v))); c.items=typeof p.cfg.items==='function'?p.cfg.items():(p.cfg.items||[]).map(x=>Object.assign({},x)); c.preset=p.id; return c; }

// ================================================================ UI state
const ST={lines:[],items:[],sel:-1,preset:'name'};
let ready=false, timer=null, last=null, thumbs={};
const nv=(id,d)=>{ const v=parseFloat($(id).value); return isFinite(v)?v:d; };
const lv=(id,d)=>{ const v=parseFloat($(id).value); return (isFinite(v)?v:d/IN())*IN(); };
function readCfg(){
  return {style:$('sgStyle').value,shape:$('sgShape').value,sizeBy:$('sgBy').value,W:lv('sgW',14),H:lv('sgH',6),margin:lv('sgMargin',0.5),corner:lv('sgCorner',0.5),rise:lv('sgRise',3),
    font:$('sgFont').value,align:$('sgAlign').value,ls:nv('sgLs',0),lsp:nv('sgLsp',100),tx:lv('sgTx',0),ty:lv('sgTy',0),fit:$('sgFit').value,cap:lv('sgCap',2),curve1:$('sgCurve').checked,caps:$('sgCaps').checked,rail:nv('sgRail',30),
    bridge:$('sgBridge').value,bw:lv('sgBw',0.125),bn:+$('sgBn').value,border:$('sgBorder').value,binset:lv('sgBInset',0.35),bsize:lv('sgBSize',0.14),mount:$('sgMount').value,mdia:lv('sgMDia',0.375),minset:lv('sgMInset',0.5),
    lines:ST.lines.map(l=>Object.assign({},l)),items:ST.items,preset:ST.preset};
}
function setCfg(c){
  c=Object.assign(JSON.parse(JSON.stringify(DEFAULTS)),c);
  const sv=(id,v)=>{ $(id).value=v; }, sl=(id,v)=>{ $(id).value=dispv(v); };
  sv('sgStyle',c.style); sv('sgShape',c.shape); sv('sgBy',c.sizeBy); sl('sgW',c.W); sl('sgH',c.H); sl('sgMargin',c.margin); sl('sgCorner',c.corner); sl('sgRise',c.rise);
  sv('sgFont',c.font); sv('sgAlign',c.align); sv('sgLs',c.ls); sv('sgLsp',c.lsp); sl('sgTx',c.tx); sl('sgTy',c.ty); sv('sgFit',c.fit); sl('sgCap',c.cap); $('sgCurve').checked=!!c.curve1; $('sgCaps').checked=!!c.caps; sv('sgRail',c.rail);
  sv('sgBridge',c.bridge); sl('sgBw',c.bw); sv('sgBn',String(c.bn)); sv('sgBorder',c.border); sl('sgBInset',c.binset); sl('sgBSize',c.bsize); sv('sgMount',c.mount); sl('sgMDia',c.mdia); sl('sgMInset',c.minset);
  ST.lines=(c.lines||[]).map(l=>Object.assign({t:'',size:100,weight:'reg',font:''},l)); ST.items=(c.items||[]).map(x=>Object.assign({vis:true,mode:'subtract',rot:0,mir:false,x:0,y:0},x));
  ST.items.forEach(it=>{ if(it.kind==='motif'&&!it.mp&&!ART().motif(it.motif)) it.vis=false; }); ST.sel=-1; ST.preset=c.preset||'';
  renderLines(); renderItems(); syncUi();
}
function syncUi(){
  const raised=$('sgStyle').value==='raised', by=$('sgBy').value, sh=$('sgShape').value;
  $('sgW').closest('label').hidden=false; $('sgShape').closest('.row').hidden=raised; $('sgCornerRow').hidden=raised||!/^(round|hexagon|octagon|diamond|shield|arch)$/.test(sh);
  $('sgRiseRow').hidden=raised||sh!=='arch'; $('sgRailRow').hidden=!raised; $('sgBorderBox').hidden=raised; $('sgMountBox').hidden=raised;
  $('sgW').disabled=by==='height'; $('sgH').disabled=by==='width'&&!raised?true:(by==='width'&&raised);
  $('sgCapRow').hidden=$('sgFit').value!=='fixed'; $('sgBw').closest('.row').hidden=$('sgBridge').value!=='auto'; $('sgBn').closest('label').hidden=$('sgBridge').value!=='auto';
  document.querySelectorAll('#sgGallery .sgcard').forEach(b=>b.classList.toggle('on',b.dataset.id===ST.preset));
}
function renderLines(){
  const wopts=[['light','light'],['reg','normal'],['bold','bold'],['xbold','extra bold']];
  $('sgLines').innerHTML=ST.lines.map((l,i)=>'<div class="sgline" data-i="'+i+'"><input type="text" class="sgt" maxlength="60" value="'+esc(l.t)+'" aria-label="Line '+(i+1)+' text" placeholder="Line '+(i+1)+'" autocapitalize="characters" spellcheck="false" autocomplete="off">'
    +'<div class="row"><label>Size <input type="number" class="sgs n50" min="10" max="400" step="5" value="'+l.size+'" aria-label="Line '+(i+1)+' size percent"> %</label>'
    +'<select class="sgw" aria-label="Line '+(i+1)+' weight">'+wopts.map(([v,n])=>'<option value="'+v+'"'+(l.weight===v?' selected':'')+'>'+n+'</option>').join('')+'</select>'
    +'<select class="sgf" aria-label="Line '+(i+1)+' font"><option value="">sign font</option>'+FONT_LIST.map(([v,n])=>'<option value="'+v+'"'+(l.font===v?' selected':'')+'>'+n+'</option>').join('')+'</select>'
    +(l.box?'<button type="button" class="sgfree" title="This line sits in a fixed zone of the design. Click to let it flow with the other text.">free</button>':'')
    +'<button type="button" class="sgd" title="Remove this line" aria-label="Remove line '+(i+1)+'"'+(ST.lines.length<2?' disabled':'')+'>✕</button></div></div>').join('');
  helpBtns($('sgLines'));
}
const MODES=[['subtract','cut out of the plate'],['weld','weld into the plate'],['separate','separate part']];
function renderItems(){
  $('sgItems').innerHTML=ST.items.length?ST.items.map((it,i)=>'<div class="sgitem'+(i===ST.sel?' on':'')+'" data-i="'+i+'">'
    +'<div class="row"><label class="row"><input type="checkbox" class="iv"'+(it.vis!==false?' checked':'')+' aria-label="Show layer"> <b>'+esc(it.name||'Layer')+'</b></label>'
    +'<select class="im" aria-label="Combine mode">'+MODES.map(([v,n])=>'<option value="'+v+'"'+(it.mode===v?' selected':'')+'>'+n+'</option>').join('')+'</select></div>'
    +'<div class="row"><label>X <input type="number" class="ix n60" step="any" value="'+dispv(it.x||0)+'" inputmode="decimal"></label><label>Y <input type="number" class="iy n60" step="any" value="'+dispv(it.y||0)+'" inputmode="decimal"></label>'
    +'<label>Width <input type="number" class="iw n60" min="0.01" step="any" value="'+dispv(it.w||1)+'" inputmode="decimal"></label><span class="u">'+$('unit').value+'</span></div>'
    +'<div class="row"><label>Rotate <input type="number" class="ir n50" step="1" value="'+(it.rot||0)+'" inputmode="decimal"> °</label><label class="row"><input type="checkbox" class="imr"'+(it.mir?' checked':'')+'> mirror</label>'
    +'<button type="button" class="in" data-d="-1,0" aria-label="Move left">←</button><button type="button" class="in" data-d="1,0" aria-label="Move right">→</button><button type="button" class="in" data-d="0,1" aria-label="Move up">↑</button><button type="button" class="in" data-d="0,-1" aria-label="Move down">↓</button></div>'
    +'<div class="row"><button type="button" class="iup" aria-label="Move layer earlier">▲</button><button type="button" class="idn" aria-label="Move layer later">▼</button><button type="button" class="idel" aria-label="Delete layer">Delete</button></div></div>').join('')
    :'<p class="note">No layers yet. Add a built-in decoration, or import your own DXF or picture.</p>';
  helpBtns($('sgItems'),true);
}
function helpBtn(text){ const b=document.createElement('button'); b.type='button'; b.className='hlp'; b.dataset.text=text; b.textContent='ⓘ'; b.setAttribute('aria-label','Help: '+text.slice(0,40)); return b; }
function helpBtns(root,items){
  if(items){ root.querySelectorAll('.sgitem').forEach(r=>{ r.querySelector('.im').after(helpBtn(HELP.im)); r.querySelector('.iw').closest('label').after(helpBtn(HELP.iw)); r.querySelector('.ir').closest('label').after(helpBtn(HELP.ir)); }); }
  else root.querySelectorAll('.sgline').forEach(r=>{ r.querySelector('.sgs').closest('label').after(helpBtn(HELP.sgs)); r.querySelector('.sgf').after(helpBtn(HELP.sgf)); });
}
const HELP={
  sgs:'How big this line is compared with the others (100% = the full size). Use 40% for a small second line such as EST. 2026.', sgf:'Use a different font for just this line.', im:'How this layer is combined with the sign: cut out of the plate (a hole in the shape of the art), welded into the plate (adds metal, e.g. a banner that sticks out), or kept as a separate part (its own cut).', iw:'Width of the layer. Height follows the shape.', ir:'Turn the layer, in degrees.',
  sgUnit:'Inches or millimetres for every size in the app (same setting as the Units box on the Trace tab).', sgGallery:'Pick a ready-made design. Everything stays editable: change the text, size, font, decorations and more.', sgAddLine:'Add another line of text (up to 6).', sgCaps:'Turn all the text into capital letters.',
  sgFont:'The default font for every line. Stencil fonts already have the bridges built into the letters.', sgAlign:'How lines of different length line up with each other.', sgLs:'Extra space between letters, as a percent of the letter height. Negative tightens the letters.', sgLsp:'Space between lines. 100% is the normal gap.',
  sgFit:'Auto-fit makes the text as large as possible inside the sign. Fixed lets you set the letter height yourself.', sgCap:'Height of the tallest letters when the text size is fixed.', sgTx:'Nudge the whole text block sideways.', sgTy:'Nudge the whole text block up (+) or down (-).',
  sgCurve:'Bends line 1 along the top edge. Best on the Arch top plate: the text follows the curve of the arch.',
  sgStyle:'Cut-out letters: the letters are holes in a solid plate. Raised letters: only the letters are kept, joined by a bar (rail) underneath, with no plate.', sgShape:'The outline of the plate.', sgBy:'Lock the width or the height and let the other one follow the text, or set both.',
  sgW:'Overall width of the sign.', sgH:'Overall height of the sign.', sgMargin:'Clear space between the text and the edge of the plate.', sgCorner:'How round the corners are.', sgRise:'How tall the curved top of the arch is. Bigger = rounder arch.', sgRail:'Thickness of the bar under raised letters, as a percent of the letter height.',
  sgBridge:'Letters like O, A, B, D, P, R, 4, 6, 8, 9 and 0 have centres that would fall out. Auto-bridge leaves a small strip of metal holding each centre (stencil style). Let them drop cuts the centres free.', sgBw:'Width of each bridge strip.', sgBn:'How many strips hold each centre. Two is stronger, one looks cleaner.',
  sgBorder:'A decorative cut-out pattern along the edge: dashed line, rope, barbed wire, dots or stars. It is made of separate pieces so the plate stays in one piece.', sgBInset:'Distance from the edge of the plate to the middle of the border.', sgBSize:'Thickness of the border cuts.',
  sgMount:'Holes to screw or hang the sign: none, two at the top, two at the sides, or four corners.', sgMDia:'Diameter of the mounting holes.', sgMInset:'Distance from the edge of the sign to the hole centre.',
  sgAddMotif:'Pick a built-in decoration to add as a layer (mountains, pines, stars, ribbon banner, fish, elk and more).', sgAddBtn:'Adds the chosen decoration to the sign as a layer you can move, resize, turn and mirror.',
  sgImpDxf:'Import one or more DXF files as layers: background art, a logo or a combined DXF. Shapes are placed at their real size; scale and move them afterwards.', sgImpImg:'Trace a picture with the app and add the result as a layer.', sgImgInv:'On: dark parts of the picture become the shapes. Off: the light parts do.', sgImpEd:'Use the contours currently shown in the Trace tab as a layer.',
  sgFmt:'DXF file format: current R2000, TorchMate-friendly (R12, one CUT layer, closed polylines) or plain R12.', sgDl:'Downloads the sign as a DXF. Inner cuts are written first and the outer edge of the plate last.', sgSend:'Opens the sign in the main editor (Trace tab) so you can use every tool there: tabs, merge, edit, table passes, frame.',
  sgPresetName:'A name for your own saved design.', sgPSave:'Saves the sign (text, size, layers and imported art) on this device.', sgPLoad:'Loads the saved design chosen in the list.', sgPDel:'Deletes the saved design chosen in the list.', sgPSel:'Your saved designs.', sgPExp:'Saves the sign design to a file you can keep or copy to another device.', sgPImp:'Loads a design file saved earlier.', sgReset:'Puts the whole Signs tab back to its starting design.'
};

// ================================================================ render preview
const fm=v=>fmt(v/IN(),3);
function pathOf(mp,flip=true){ return mp.map(P=>P.map(r=>'M'+r.map(([x,y])=>x.toFixed(4)+' '+(-y).toFixed(4)).join('L')+'Z').join('')).join(''); }
function drawSvg(svg,res,opt){
  const b=res.bbox, w=b[2]-b[0], h=b[3]-b[1], pad=opt.dims?Math.max(w,h)*0.14:Math.max(w,h)*0.04, sw=Math.max(w,h)/(opt.dims?450:200);
  svg.setAttribute('viewBox',(b[0]-pad)+' '+(-b[3]-pad)+' '+(w+2*pad)+' '+(h+2*pad));
  let s='<path class="sgsolid" fill-rule="evenodd" stroke-width="'+sw+'" d="'+pathOf(res.solid)+'"/>';
  res.sep.forEach(m=>{ s+='<path class="sgsep" fill-rule="evenodd" stroke-width="'+sw+'" d="'+pathOf(m)+'"/>'; });
  if(opt.sel){ s+='<path class="sgsel" fill="none" stroke-width="'+sw*1.6+'" stroke-dasharray="'+sw*6+' '+sw*4+'" d="'+pathOf(opt.sel)+'"/>'; }
  if(opt.dims){ const y0=-b[1]+pad*0.45, x0=b[2]+pad*0.45, t=Math.max(w,h)/55, fs=Math.max(w,h)/28;
    s+='<g class="sgdim" stroke-width="'+sw*1.2+'"><line x1="'+b[0]+'" y1="'+y0+'" x2="'+b[2]+'" y2="'+y0+'"/><line x1="'+b[0]+'" y1="'+(y0-t)+'" x2="'+b[0]+'" y2="'+(y0+t)+'"/><line x1="'+b[2]+'" y1="'+(y0-t)+'" x2="'+b[2]+'" y2="'+(y0+t)+'"/>'
      +'<line x1="'+x0+'" y1="'+(-b[3])+'" x2="'+x0+'" y2="'+(-b[1])+'"/><line x1="'+(x0-t)+'" y1="'+(-b[3])+'" x2="'+(x0+t)+'" y2="'+(-b[3])+'"/><line x1="'+(x0-t)+'" y1="'+(-b[1])+'" x2="'+(x0+t)+'" y2="'+(-b[1])+'"/></g>'
      +'<text class="sgdimt" id="sgDimW" x="'+(b[0]+b[2])/2+'" y="'+(y0+fs*1.15)+'" font-size="'+fs+'" text-anchor="middle">'+fm(w)+' '+$('unit').value+'</text>'
      +'<text class="sgdimt" id="sgDimH" x="'+(x0+fs*0.5)+'" y="'+(-(b[1]+b[3])/2)+'" font-size="'+fs+'" text-anchor="middle" transform="rotate(90 '+(x0+fs*0.5)+' '+(-(b[1]+b[3])/2)+')">'+fm(h)+' '+$('unit').value+'</text>'; }
  svg.innerHTML=s;
}
function update(){
  if(!ready) return; let res;
  try{ res=compute(readCfg()); }catch(e){ console.error(e); $('sgNote').textContent='⚠ '+e.message; return; }
  last=res; window.__lastSign=res;
  const sel=ST.sel>=0&&ST.items[ST.sel]&&ST.items[ST.sel].vis!==false?itemMP(ST.items[ST.sel]):null;
  drawSvg($('sgSvg'),res,{dims:true,sel});
  const u=$('unit').value, i=res.info;
  $('sgInfo').textContent=fm(res.W)+' × '+fm(res.H)+' '+u+' · '+res.rings.length+' cut(s)';
  $('sgNote').innerHTML='Sign size <b>'+fm(res.W)+' × '+fm(res.H)+' '+u+'</b> ('+fmt(res.W,3)+' × '+fmt(res.H,3)+' in). '+res.rings.length+' closed cuts'+(i.islands?' · '+i.islands+' letter centre(s) held by '+i.bridges+' bridge(s)':'')+(i.holes?' · '+i.holes+' mounting hole(s)':'')+(i.border?' · border of '+i.border+' pieces':'')+'.'
    +(res.warn.length?'<br>⚠ '+res.warn.map(esc).join('<br>⚠ '):'');
  persist();
}
function schedule(ms=140){ clearTimeout(timer); timer=setTimeout(update,ms); }
let pTimer=null;
function persist(){ clearTimeout(pTimer); pTimer=setTimeout(()=>{ const c=readCfg(); LS.set('i2d.signs.cur',slim(c)); },400); }
function slim(c){ return Object.assign({},c,{items:c.items.map(it=>Object.assign({},it,{mp:it.mp?roundMP(it.mp):undefined}))}); }
const roundMP=mp=>mp.map(P=>P.map(r=>r.map(p=>[Math.round(p[0]*1e5)/1e5,Math.round(p[1]*1e5)/1e5])));

// ================================================================ layers: add / import
function addItem(it){ ST.items.push(Object.assign({vis:true,mode:'subtract',rot:0,mir:false,x:0,y:0},it)); ST.sel=ST.items.length-1; renderItems(); schedule(0); }
const MOTIF_W={mountain:8,pine:2.5,pines:10,star:2,stars:6,sun:4,ribbon:12,fish:6,elk:4};
function addMotif(id){ const m=ART().motif(id); if(!m) return; const c=readCfg(); addItem({kind:'motif',motif:id,name:m.name,w:Math.min(MOTIF_W[id]||4,c.W*0.8),mode:id==='ribbon'?'weld':'subtract'}); }
async function addDxfFile(f){
  const txt=await f.text(), r=I2D_IMPORT.importText(txt), mp=xorRings(r.closed);
  if(!mp.length) throw new Error('No closed cut shapes were found in '+f.name);
  const bb=bbMP(mp), wNat=bb[2]-bb[0], n=ART().normalise(mp), c=readCfg(); let w=wNat, note='';
  if(wNat>c.W*0.95){ w=c.W*0.8; note=' (scaled down to fit the sign; set the width to change it)'; }
  addItem({kind:'dxf',name:f.name.replace(/\.dxf$/i,''),mp:n.mp,w,mode:'subtract'});
  const open=r.open.length; setStatus('Imported '+f.name+' as a layer: '+r.closed.length+' closed shape(s), '+fmt(wNat,3)+' in wide'+(open?', '+open+' open line(s) ignored':'')+note);
}
async function addImageFile(f){
  const url=URL.createObjectURL(f); let im; try{ im=new Image(); im.src=url; await im.decode(); } finally{ setTimeout(()=>URL.revokeObjectURL(url),30000); }
  const k=Math.min(1,700/Math.max(im.width,im.height)), w=Math.max(1,Math.round(im.width*k)), h=Math.max(1,Math.round(im.height*k)), cv=document.createElement('canvas'); cv.width=w; cv.height=h;
  const x=cv.getContext('2d',{willReadFrequently:true}); x.fillStyle='#fff'; x.fillRect(0,0,w,h); x.drawImage(im,0,0,w,h); const gray=T.toGray(x.getImageData(0,0,w,h).data,w,h);
  const c=readCfg(), s=Math.min(6,c.W*0.6)/Math.max(w,h);
  const r=T.trace(gray,w,h,{threshold:128,auto:true,invert:!$('sgImgInv').checked,blur:1,speckle:6,tolerance:0.012,min_feature:0.03,holes:true,drop_frame:true,scale:s,scaleY:s,width:s*w});
  const rings=r.polys.map(q=>q.map(([px,py])=>[(px-w/2)*s,(h/2-py)*s])), mp=xorRings(rings);
  if(!mp.length) throw new Error('Nothing was traced from this picture (try the Invert option)');
  const bb=bbMP(mp), n=ART().normalise(mp); addItem({kind:'image',name:f.name.replace(/\.[a-z0-9]+$/i,''),mp:n.mp,w:bb[2]-bb[0],mode:'subtract'});
  setStatus('Traced '+f.name+' as a layer: '+rings.length+' shape(s)');
}
function addFromEditor(){
  if(!S.paths||!S.paths.length) throw new Error('Nothing is traced in the Trace tab yet');
  const sc=computeScale(); if(!sc.ok) throw new Error('The Trace tab size is not set'); const ids=effectiveSelected(); const k=IN()*0+ (($('unit').value==='mm')?1/25.4:1);
  const rings=ids.map(i=>S.paths[i].map(([px,py])=>[(px-S.W/2)*sc.sx*k,(S.H/2-py)*sc.sy*k])); const mp=xorRings(rings); if(!mp.length) throw new Error('No contours are selected in the Trace tab');
  const bb=bbMP(mp), n=ART().normalise(mp); addItem({kind:'editor',name:'Traced art',mp:n.mp,w:bb[2]-bb[0],mode:'subtract'}); setStatus('Added '+rings.length+' contour(s) from the Trace tab as a layer');
}
const guard=fn=>async(...a)=>{ try{ await fn(...a); }catch(e){ setStatus(e.message,true); $('sgNote').textContent='⚠ '+e.message; console.error(e); } };

// ================================================================ export
function entities(res){
  const k=1/IN(), b=res.bbox, rings=res.rings.map(r=>r.map(([x,y])=>[(x-b[0])*k,(y-b[1])*k])), dep=D.nestingDepths(rings);
  return rings.map((r,i)=>({layer:'CUT',pts:r,closed:true,d:dep[i]})).sort((a,c)=>c.d-a.d).map(({layer,pts,closed})=>({layer,pts,closed}));
}
function dxfText(fmtName){ const res=compute(readCfg()); const ents=entities(res); D.setFormat(fmtName); try{ return {text:D.writeEntities(ents,$('unit').value),res,ents}; } finally{ D.setFormat('r2000'); } }
async function download(){
  try{ const o=dxfText($('sgFmt').value); window.__lastSignDxf={text:o.text,format:$('sgFmt').value,bbox:o.res.bbox};
    const f={bytes:new TextEncoder().encode(o.text),mime:'application/dxf',filename:'sign_'+fm(o.res.W)+'x'+fm(o.res.H)+$('unit').value+'.dxf'}; const how=await saveFile(f); setStatus((how==='share'?'Shared ':'Downloaded ')+f.filename); }
  catch(e){ setStatus(e.message,true); }
}
async function sendToEditor(){
  try{ const o=dxfText('r2000'); const file=new File([o.text],'sign.dxf',{type:'application/dxf'}); setStatus('Opening the sign in the editor…'); await I2D_IMPORT.load(file); window.__i2d.tab('trace'); setStatus('The sign is open in the Trace tab: use any tool there (Edit, tabs, merge, table passes, frame) and export from there.'); }
  catch(e){ setStatus(e.message,true); }
}

// ================================================================ saved designs
const PKEY='i2d.signs.presets';
function presetsAll(){ return LS.get(PKEY,{}); }
function renderPresetList(sel){ const P=presetsAll(), names=Object.keys(P).sort(); $('sgPSel').innerHTML=names.length?names.map(n=>'<option>'+esc(n)+'</option>').join(''):'<option value="">(none saved yet)</option>'; if(sel) $('sgPSel').value=sel; }
function saveDesign(){ const n=$('sgPresetName').value.trim(); if(!n) return setStatus('Type a name for the design first',true); const P=presetsAll(); P[n]=slim(readCfg()); if(!LS.set(PKEY,P)) return setStatus('Could not save: browser storage is full (imported art is large). Use "Save to file" instead.',true); renderPresetList(n); setStatus('Saved the design "'+n+'" on this device'); }
function loadDesign(){ const n=$('sgPSel').value, c=presetsAll()[n]; if(!c) return setStatus('Pick a saved design first',true); setCfg(c); $('sgPresetName').value=n; schedule(0); setStatus('Loaded "'+n+'"'); }
function delDesign(){ const n=$('sgPSel').value, P=presetsAll(); if(!P[n]) return; delete P[n]; LS.set(PKEY,P); renderPresetList(); setStatus('Deleted "'+n+'"'); }
async function exportDesign(){ const c=slim(readCfg()); const f={bytes:new TextEncoder().encode(JSON.stringify({i2dSign:1,build:V.build,cfg:c})),mime:'application/json',filename:'sign-design.json'}; await saveFile(f); setStatus('Saved sign-design.json'); }
async function importDesign(file){ const j=JSON.parse(await file.text()); if(!j||!j.cfg) throw new Error('This is not a sign design file'); setCfg(j.cfg); schedule(0); setStatus('Loaded the design from '+file.name); }
function resetTab(){ const c=presetCfg('name'); setCfg(c); schedule(0); }

// ================================================================ gallery
function buildGallery(){
  $('sgGallery').innerHTML=PRESETS.map(p=>'<button type="button" class="sgcard" data-id="'+p.id+'" role="listitem" aria-label="Design: '+esc(p.name)+'"><svg class="sgth" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 6"></svg><span>'+esc(p.name)+'</span></button>').join('');
  let i=0; const next=()=>{ if(i>=PRESETS.length) return; const p=PRESETS[i++]; try{ const res=compute(sampleCfg(p.id)); const btn=document.querySelector('#sgGallery .sgcard[data-id="'+p.id+'"] svg'); if(btn){ drawSvg(btn,res,{dims:false}); thumbs[p.id]=1; } }catch(e){ console.error(p.id,e); } setTimeout(next,0); }; setTimeout(next,30);
}
function sampleCfg(id){ const c=presetCfg(id); if(id==='pnw'){ c.lines[0].t='CANNON'; c.lines[1].t='EST. 2026'; } return c; }
function pickPreset(id){ const c=presetCfg(id); ST.preset=id; setCfg(c); schedule(0); setStatus('Design: '+(PRESETS.find(p=>p.id===id)||{}).name+' — now edit the text'); }

// ================================================================ wiring
function init(){
  if(ready) return;
  $('sgFont').innerHTML=FONT_LIST.map(([v,n,k])=>'<option value="'+v+'">'+n+' ('+k+')</option>').join('');
  $('sgShape').innerHTML=SHAPES.map(([v,n])=>'<option value="'+v+'">'+n+'</option>').join('');
  $('sgAddMotif').innerHTML=ART().ORDER.map(id=>'<option value="'+id+'">'+ART().MOTIFS[id].name+'</option>').join('');
  Object.keys(HELP).forEach(id=>{ const el=$(id); if(!el||el.dataset.hasHelp) return; el.dataset.hasHelp='1'; el.after(helpBtn(HELP[id])); });
  document.querySelectorAll('#s-signs input[id], #s-signs select[id], #s-signs button[id]').forEach(el=>{ if(el.type!=='file') el.dataset.keep='1'; });
  let saved=LS.get('i2d.signs.cur',null); const c=saved&&saved.lines?saved:presetCfg('name'); ready=true; setCfg(c); renderPresetList(); buildGallery();
  const root=$('s-signs');
  root.addEventListener('input',e=>{ const t=e.target;
    if(t.closest('#sgLines')){ const i=+t.closest('.sgline').dataset.i, l=ST.lines[i]; if(t.classList.contains('sgt')) l.t=t.value; else if(t.classList.contains('sgs')) l.size=Math.max(5,parseFloat(t.value)||100); else if(t.classList.contains('sgw')) l.weight=t.value; else if(t.classList.contains('sgf')) l.font=t.value; ST.preset=''; schedule(); return; }
    if(t.closest('#sgItems')){ const r=t.closest('.sgitem'), i=+r.dataset.i, it=ST.items[i]; ST.sel=i; const k=IN();
      if(t.classList.contains('iv')) it.vis=t.checked; else if(t.classList.contains('im')) it.mode=t.value; else if(t.classList.contains('ix')) it.x=(parseFloat(t.value)||0)*k; else if(t.classList.contains('iy')) it.y=(parseFloat(t.value)||0)*k;
      else if(t.classList.contains('iw')) it.w=Math.max(0.01,(parseFloat(t.value)||1)*k); else if(t.classList.contains('ir')) it.rot=parseFloat(t.value)||0; else if(t.classList.contains('imr')) it.mir=t.checked;
      root.querySelectorAll('.sgitem').forEach(x=>x.classList.toggle('on',+x.dataset.i===i)); schedule(); return; }
    if(t.id&&/^sg/.test(t.id)&&!/^(sgPresetName|sgPSel|sgFmt|sgAddMotif|sgImpDxf|sgImpImg|sgImgInv|sgPImp)$/.test(t.id)){ if(/^(sgW|sgH|sgBy|sgShape|sgStyle)$/.test(t.id)) ST.preset=ST.preset; syncUi(); schedule(); } });
  root.addEventListener('change',e=>{ const t=e.target; if(t.id&&/^sg(Style|Shape|By|Fit|Bridge)$/.test(t.id)){ syncUi(); schedule(0); } });
  root.addEventListener('click',e=>{ const b=e.target.closest('button'); if(!b) return;
    if(b.classList.contains('sgcard')) return pickPreset(b.dataset.id);
    const lr=b.closest('.sgline'); if(lr){ const i=+lr.dataset.i; if(b.classList.contains('sgd')){ if(ST.lines.length>1){ ST.lines.splice(i,1); renderLines(); schedule(0); } } else if(b.classList.contains('sgfree')){ delete ST.lines[i].box; renderLines(); schedule(0); } return; }
    const ir=b.closest('.sgitem'); if(ir){ const i=+ir.dataset.i; ST.sel=i;
      if(b.classList.contains('in')){ const [dx,dy]=b.dataset.d.split(',').map(Number), st=0.25*(IN()===1?1:1/25.4*25.4)*1; ST.items[i].x=(ST.items[i].x||0)+dx*0.25; ST.items[i].y=(ST.items[i].y||0)+dy*0.25; renderItems(); schedule(0); }
      else if(b.classList.contains('iup')&&i>0){ [ST.items[i-1],ST.items[i]]=[ST.items[i],ST.items[i-1]]; ST.sel=i-1; renderItems(); schedule(0); }
      else if(b.classList.contains('idn')&&i<ST.items.length-1){ [ST.items[i+1],ST.items[i]]=[ST.items[i],ST.items[i+1]]; ST.sel=i+1; renderItems(); schedule(0); }
      else if(b.classList.contains('idel')){ ST.items.splice(i,1); ST.sel=-1; renderItems(); schedule(0); }
      return; } });
  root.addEventListener('focusin',e=>{ const r=e.target.closest&&e.target.closest('.sgitem'); if(r&&ST.sel!==+r.dataset.i){ ST.sel=+r.dataset.i; root.querySelectorAll('.sgitem').forEach(x=>x.classList.toggle('on',+x.dataset.i===ST.sel)); schedule(0); } });
  $('sgAddLine').onclick=()=>{ if(ST.lines.length>=6) return setStatus('Up to 6 lines',true); ST.lines.push({t:'',size:60,weight:'reg',font:''}); renderLines(); $('sgLines').querySelector('.sgline:last-child .sgt').focus(); };
  $('sgAddBtn').onclick=()=>addMotif($('sgAddMotif').value);
  $('sgImpDxf').onchange=guard(async e=>{ for(const f of e.target.files) await addDxfFile(f); e.target.value=''; });
  $('sgImpImg').onchange=guard(async e=>{ for(const f of e.target.files) await addImageFile(f); e.target.value=''; });
  $('sgImpEd').onclick=guard(async()=>addFromEditor());
  $('sgDl').onclick=download; $('sgSend').onclick=sendToEditor;
  $('sgPSave').onclick=saveDesign; $('sgPLoad').onclick=loadDesign; $('sgPDel').onclick=delDesign; $('sgPExp').onclick=guard(exportDesign);
  $('sgPImp').onchange=guard(async e=>{ if(e.target.files[0]) await importDesign(e.target.files[0]); e.target.value=''; });
  $('sgReset').onclick=resetTab;
  $('sgFmt').value=$('dxfFmt').value||'r2000';
  $('sgUnit').value=$('unit').value;
  $('sgUnit').addEventListener('change',()=>{ const u=$('unit'); u.value=$('sgUnit').value; u.dispatchEvent(new Event('input',{bubbles:true})); u.dispatchEvent(new Event('change',{bubbles:true})); });
  $('unit').addEventListener('input',()=>setTimeout(()=>{ $('sgUnit').value=$('unit').value; renderItems(); schedule(0); },0));
  schedule(0);
}
let started=false;
function show(){
  if(ready){ schedule(0); return; }
  if(started) return; started=true; $('sgNote').textContent='Loading fonts…';
  loadLibs().then(()=>{ started=false; init(); }).catch(e=>{ started=false; $('sgNote').textContent='⚠ '+e.message; });
}
function reset(){ if(ready) resetTab(); }
window.I2D_SIGNS={show,reset,compute,readCfg,setCfg,presets:PRESETS,presetCfg,entities,dxfText,state:ST,ready:()=>ready,loadLibs,addMotif,drawSvg};
})();
