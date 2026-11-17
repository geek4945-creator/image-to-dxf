/* Hard 1.5 b12: straighten / rotate / flip the source before tracing. Raster images are resampled (canvas grows so the
   corners are kept, new area filled with the picture's own background); imported DXF geometry is transformed as vectors.
   Classic script: uses the globals of app.js (S, T, D, $, retrace, renderAll, ...). */
(function(){
'use strict';
const R={q:0,fh:false,fv:false,fine:0};               // applied state: total = flip(H/V) about the centre, then rotate q*90+fine deg clockwise
S.rot=Object.assign({},R); S.rotSrc=null;
const norm=st=>{ let q=((st.q%4)+4)%4, f=+st.fine||0; while(f>45){ f-=90; q=(q+1)%4; } while(f<=-45){ f+=90; q=(q+3)%4; } return {q,fh:!!st.fh,fv:!!st.fv,fine:Math.round(f*1000)/1000}; };
const same=(a,b)=>a.q===b.q&&a.fh===b.fh&&a.fv===b.fv&&Math.abs(a.fine-b.fine)<1e-9;
const isId=st=>same(norm(st),R);
function trig(st){                                    // exact values for quarter turns
  const q=st.q, f=st.fine; if(!f) return [[1,0],[0,1],[-1,0],[0,-1]][q];
  const a=(q*90+f)*Math.PI/180; return [Math.cos(a),Math.sin(a)];
}
// forward map of a point (source px, y down) -> output px for a source of size W x H; returns {map, W2, H2}
function mapper(st,W,H){
  const [c,s]=trig(st), cx=W/2, cy=H/2;
  const W2=st.fine?Math.ceil(Math.abs(W*c)+Math.abs(H*s)-1e-6):(st.q%2?H:W), H2=st.fine?Math.ceil(Math.abs(W*s)+Math.abs(H*c)-1e-6):(st.q%2?W:H);
  const fwd=([x,y])=>{ let u=x-cx, v=y-cy; if(st.fh) u=-u; if(st.fv) v=-v; return [c*u-s*v+W2/2, s*u+c*v+H2/2]; };
  const inv=([x,y])=>{ const u0=x-W2/2, v0=y-H2/2; let u=c*u0+s*v0, v=-s*u0+c*v0; if(st.fh) u=-u; if(st.fv) v=-v; return [u+cx,v+cy]; };
  return {fwd,inv,W2,H2,c,s};
}
function background(g,W,H){                           // median of the border pixels
  const h=new Uint32Array(256); let n=0; const add=i=>{ h[g[i]]++; n++; };
  for(let x=0;x<W;x++){ add(x); add((H-1)*W+x); } for(let y=1;y<H-1;y++){ add(y*W); add(y*W+W-1); }
  let a=0; for(let v=0;v<256;v++){ a+=h[v]; if(a*2>=n) return v; } return 255;
}
function rotGray(g,W,H,st){
  const M=mapper(st,W,H), W2=M.W2, H2=M.H2, out=new Uint8Array(W2*H2), bg=background(g,W,H);
  const c=M.c, s=M.s, cx=W/2, cy=H/2, sxu=st.fh?-1:1, syv=st.fv?-1:1;
  if(!st.fine){                                       // quarter turns / flips: exact pixel permutation
    for(let y=0;y<H2;y++){ const v0=y+0.5-H2/2; for(let x=0;x<W2;x++){ const u0=x+0.5-W2/2;
      const u=(c*u0+s*v0)*sxu, v=(-s*u0+c*v0)*syv; const sx=Math.floor(u+cx), sy=Math.floor(v+cy);
      out[y*W2+x]=(sx>=0&&sy>=0&&sx<W&&sy<H)?g[sy*W+sx]:bg; } }
    return {gray:out,w:W2,h:H2,bg};
  }
  for(let y=0;y<H2;y++){ const v0=y+0.5-H2/2; for(let x=0;x<W2;x++){ const u0=x+0.5-W2/2;
    const fx=(c*u0+s*v0)*sxu+cx-0.5, fy=(-s*u0+c*v0)*syv+cy-0.5, x0=Math.floor(fx), y0=Math.floor(fy), ax=fx-x0, ay=fy-y0;
    const px=(X,Y)=>(X>=0&&Y>=0&&X<W&&Y<H)?g[Y*W+X]:bg;
    out[y*W2+x]=Math.round((px(x0,y0)*(1-ax)+px(x0+1,y0)*ax)*(1-ay)+(px(x0,y0+1)*(1-ax)+px(x0+1,y0+1)*ax)*ay); } }
  return {gray:out,w:W2,h:H2,bg};
}
// ---------------------------------------------------------------- dominant edge angle
// Projection deskew: edge points are projected onto the normal (and the tangent) of each candidate angle; when long
// edges line up with the axis the projection histogram gets sharp peaks (sum of squared bin counts is largest).
// Robust to stair-stepped (aliased) pixel edges. Returns {angle (deg, (-45,45], y down / clockwise positive), strength}.
function deskew(P){
  if(P.length<40) return null;
  const score=th=>{ const t=th*Math.PI/180, c=Math.cos(t), s=Math.sin(t), A=new Map(), B=new Map(); let sc=0;
    for(let i=0;i<P.length;i+=2){ const x=P[i], y=P[i+1], n=Math.round(-s*x+c*y), m=Math.round(c*x+s*y); A.set(n,(A.get(n)||0)+1); B.set(m,(B.get(m)||0)+1); }
    A.forEach(v=>sc+=v*v); B.forEach(v=>sc+=v*v); return sc; };
  let best=-45, bs=-1, tot=0, cnt=0;
  for(let th=-44.5;th<=45;th+=0.5){ const v=score(th); tot+=v; cnt++; if(v>bs){ bs=v; best=th; } }
  for(const st of [0.1,0.02]){ const c0=best; for(let th=c0-st*5;th<=c0+st*5+1e-9;th+=st){ const v=score(th); if(v>bs){ bs=v; best=th; } } }
  let a=best; while(a>45) a-=90; while(a<=-45) a+=90;
  return {angle:Math.round(a*100)/100,strength:bs/(tot/cnt)};
}
function samplePaths(paths,lines,maxN=30000){
  let L=0; const segs=[]; const add=(q,closed)=>{ for(let i=0;i<q.length-(closed?0:1);i++){ const a=q[i], b=q[(i+1)%q.length], l=Math.hypot(b[0]-a[0],b[1]-a[1]); if(l>0){ segs.push([a,b,l]); L+=l; } } };
  paths.forEach(q=>add(q,true)); (lines||[]).forEach(l=>add(l.pts,false));
  const step=Math.max(1,L/maxN), P=[];
  segs.forEach(([a,b,l])=>{ const n=Math.max(1,Math.round(l/step)); for(let k=0;k<n;k++){ const t=k/n; P.push(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t); } });
  return P;
}
function vectorAngle(paths,lines){ return deskew(samplePaths(paths,lines)); }
function rasterAngle(g,W,H){
  const hist=new Float64Array(256); for(let i=0;i<g.length;i++) hist[g[i]]++;
  let sum=0; for(let i=0;i<256;i++) sum+=i*hist[i]; let wB=0,sB=0,best=0,thr=128;
  for(let t=0;t<256;t++){ wB+=hist[t]; if(!wB) continue; const wF=g.length-wB; if(!wF) break; sB+=t*hist[t]; const mB=sB/wB, mF=(sum-sB)/wF, v=wB*wF*(mB-mF)*(mB-mF); if(v>best){ best=v; thr=t; } }
  const P=[]; for(let y=0;y<H-1;y++) for(let x=0;x<W-1;x++){ const a=g[y*W+x]<=thr; if(a!==(g[y*W+x+1]<=thr)||a!==(g[(y+1)*W+x]<=thr)) P.push(x,y); }
  if(P.length>60000){ const k=Math.ceil(P.length/60000), Q=[]; for(let i=0;i<P.length;i+=2*k) Q.push(P[i],P[i+1]); return deskew(Q); }
  return deskew(P);
}
// ---------------------------------------------------------------- applying
function srcOf(){                                     // the untouched source of the current image (captured on first rotate)
  if(S.rotSrc&&S.rotSrc.id===S.id) return S.rotSrc;
  S.rotSrc=S.vec?{id:S.id,W:S.fullW,H:S.fullH,paths:S.vec.paths,lines:S.vec.lines}:{id:S.id,W:S.fullW,H:S.fullH,gray:S.fullGray};
  S.rot=Object.assign({},R); return S.rotSrc;
}
let tok=0;
async function apply(st,opts={}){
  if(!S.gray) return;
  st=norm(st); const src=srcOf(), old=S.rot; if(same(st,old)&&!opts.force){ writeInputs(st); preview(); return; }
  const my=++tok;
  const Mo=mapper(old,src.W,src.H), Mn=mapper(st,src.W,src.H), carry=p=>Mn.fwd(Mo.inv(p));    // current frame -> new frame
  const drawn=(S.lines||[]).filter(l=>l.drawn&&!l.imported);
  // user-drawn lines live in cropped coordinates: un-crop first
  const off=S.crop?[S.crop[0],S.crop[1]]:[0,0];
  const moved=drawn.map(l=>Object.assign({},l,{pts:l.pts.map(p=>carry([p[0]+off[0],p[1]+off[1]]))}));
  if(S.vec){
    const v=S.vec, PAD=40, M=mapper(st,src.W,src.H);
    let paths=src.paths.map(q=>q.map(M.fwd)), lines=src.lines.map(l=>Object.assign({},l,{pts:l.pts.map(M.fwd)}));
    let bb=[Infinity,Infinity,-Infinity,-Infinity]; paths.concat(lines.map(l=>l.pts)).forEach(q=>q.forEach(([x,y])=>{ if(x<bb[0])bb[0]=x; if(y<bb[1])bb[1]=y; if(x>bb[2])bb[2]=x; if(y>bb[3])bb[3]=y; }));
    const dx=PAD-bb[0], dy=PAD-bb[1], sh=q=>q.map(([x,y])=>[x+dx,y+dy]);
    paths=paths.map(sh); lines=lines.map(l=>Object.assign({},l,{pts:sh(l.pts)}));
    const W=Math.max(8,Math.ceil(bb[2]-bb[0])+2*PAD), H=Math.max(8,Math.ceil(bb[3]-bb[1])+2*PAD);
    const ras=await I2D_IMPORT.raster(paths,lines,W,H); if(my!==tok){ URL.revokeObjectURL(ras.url); return; }
    revoke();
    Object.assign(v,{paths,lines,wIn:(bb[2]-bb[0])/v.k,hIn:(bb[3]-bb[1])/v.k});
    Object.assign(S,{gray:ras.gray,W,H,fullGray:ras.gray,fullW:W,fullH:H,fullURL:ras.url,imgURL:ras.url,crop:null,cropURL:null});
    S.rot=st; resetGeometryState(); Object.assign(S,{rs:null,vb:null,lines:moved.map(l=>Object.assign({},l,{pts:sh(l.pts)}))});
    writeInputs(st); preview(); syncSize(); renderCrop(); await retrace(true);
  } else {
    const r=isId(st)?{gray:src.gray,w:src.W,h:src.H}:rotGray(src.gray,src.W,src.H,st);
    const lim=T.limitSize(r.gray,r.w,r.h), k=lim.w/r.w;
    const url=await grayURL(lim.gray,lim.w,lim.h); if(my!==tok){ URL.revokeObjectURL(url); return; }
    revoke();
    Object.assign(S,{gray:lim.gray,W:lim.w,H:lim.h,fullGray:lim.gray,fullW:lim.w,fullH:lim.h,fullURL:url,imgURL:url,crop:null,cropURL:null});
    S.rot=st; resetGeometryState(); Object.assign(S,{rs:null,vb:null,lines:moved.map(l=>Object.assign({},l,{pts:l.pts.map(([x,y])=>[x*k,y*k])}))});
    writeInputs(st); preview(); syncSize(); renderCrop();
    setStatus(`Rotated: ${label(st)} · ${lim.w}×${lim.h}px`); await retrace(true);
  }
  note(opts.msg);
  if(!opts.quiet) $('rotQ').dispatchEvent(new Event('input',{bubbles:true}));   // history entry keeps the rotation
}
function revoke(){ [S.fullURL,S.cropURL].forEach(u=>{ if(u) URL.revokeObjectURL(u); }); }
function label(st){ const a=st.q*90+st.fine; const parts=[]; if(st.fh) parts.push('flipped horizontally'); if(st.fv) parts.push('flipped vertically'); if(a) parts.push(`rotated ${+a.toFixed(3)}° ${a>0?'clockwise':''}`.trim()); return parts.join(', ')||'not rotated'; }
function note(extra){ $('rotNote').textContent=(S.gray?'Current: '+label(S.rot)+'.':'')+(extra?' '+extra:''); }
function writeInputs(st){ $('rotQ').value=String(st.q); $('rotFH').value=st.fh?'1':'0'; $('rotFV').value=st.fv?'1':'0'; $('rotFine').value=String(st.fine); $('rotFineR').value=String(st.fine); }
function readInputs(){ return norm({q:parseInt($('rotQ').value)||0,fh:$('rotFH').value==='1',fv:$('rotFV').value==='1',fine:parseFloat($('rotFine').value)||0}); }
const cur=()=>Object.assign({},S.rot);
// buttons
const need=()=>{ if(!S.gray){ setStatus('Load an image or DXF first',true); return false; } return true; };
$('rotL').onclick=()=>need()&&apply(Object.assign(cur(),{q:S.rot.q+3}));
$('rotR').onclick=()=>need()&&apply(Object.assign(cur(),{q:S.rot.q+1}));
$('rot180').onclick=()=>need()&&apply(Object.assign(cur(),{q:S.rot.q+2}));
// flipping the OUTPUT horizontally: Fh*R(a)*F = R(-a)*(Fh*F) -> toggle fh and negate the angle (same for a vertical flip)
$('flipH').onclick=()=>need()&&apply({q:-S.rot.q,fine:-S.rot.fine,fh:!S.rot.fh,fv:S.rot.fv});
$('flipV').onclick=()=>need()&&apply({q:-S.rot.q,fine:-S.rot.fine,fh:S.rot.fh,fv:!S.rot.fv});
$('rotReset').onclick=()=>need()&&apply(Object.assign({},R));
// fine slider: live CSS preview while dragging, real resample + re-trace on release
function preview(){
  const svg=$('svg'), d=(parseFloat($('rotFineR').value)||0)-S.rot.fine;
  svg.style.transform=Math.abs(d)>1e-9?`rotate(${d}deg)`:''; svg.style.transformOrigin='50% 50%';
  $('rotGrid').hidden=!$('rotGridOn').checked||!S.gray;
}
let fineT=null;
function fineCommit(v){ clearTimeout(fineT); fineT=setTimeout(()=>{ if(!S.gray) return; apply(Object.assign(cur(),{fine:v})); },60); }
$('rotFineR').addEventListener('input',()=>{ $('rotFine').value=$('rotFineR').value; preview(); });
$('rotFineR').addEventListener('change',()=>fineCommit(parseFloat($('rotFineR').value)||0));
$('rotFine').addEventListener('change',()=>{ let v=Math.max(-45,Math.min(45,parseFloat($('rotFine').value)||0)); $('rotFine').value=v; $('rotFineR').value=v; fineCommit(v); });
$('rotGridOn').addEventListener('input',preview);
// auto-straighten
// residual tilt of what is shown now: the traced / imported cut edges (long edges weigh most), else the picture's gradients
function detect(){
  let r=S.paths.length?vectorAngle(S.paths,S.lines):null;
  if(r&&r.strength>=1.2) return Object.assign(r,{how:'cut edges'});
  if(S.vec) return null;
  r=rasterAngle(S.fullGray,S.fullW,S.fullH); return r&&r.strength>=1.2?Object.assign(r,{how:'picture edges'}):null;
}
$('rotAuto').onclick=()=>{
  if(!need()) return; const r=detect();
  if(!r){ note('Auto-straighten: no clear straight edge found. Use the slider or the Level line tool.'); return; }
  const st=S.rot, fine=Math.round((st.fine-r.angle)*100)/100;              // the shown edges are r.angle off level / plumb
  if(Math.abs(r.angle)<0.05){ note(`Auto-straighten: already straight (main edges within ${Math.abs(r.angle).toFixed(2)}°).`); return; }
  apply(Object.assign(cur(),{fine}),{msg:`Auto-straighten found the main ${r.how} ${r.angle.toFixed(2)}° off level and turned the picture ${(-r.angle).toFixed(2)}°. Not right? Press Reset rotation.`});
};
// level / plumb line tool
const svgEl=$('svg'); let lv=null;
svgEl.addEventListener('pointerdown',e=>{ if(S.tool!=='level'||!S.gray) return; lv={a:pt(e),b:pt(e)}; svgEl.setPointerCapture(e.pointerId); e.preventDefault(); draw(); });
svgEl.addEventListener('pointermove',e=>{ if(!lv) return; lv.b=pt(e); draw(); });
svgEl.addEventListener('pointercancel',()=>{ lv=null; renderSvg(); });
svgEl.addEventListener('pointerup',e=>{ if(!lv) return; const {a,b}=lv; lv=null;
  const L=Math.hypot(b[0]-a[0],b[1]-a[1]); if(L<6){ renderSvg(); setStatus('Drag a longer line along an edge that should be level or plumb',true); return; }
  let t=Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI; while(t>90) t-=180; while(t<=-90) t+=180;   // (-90,90]
  const plumb=Math.abs(t)>45, r=plumb?(t>0?t-90:t+90):t;
  setTool('contour');
  apply(Object.assign(cur(),{fine:S.rot.fine-r}),{msg:`Level line: that edge was ${Math.abs(r).toFixed(2)}° off ${plumb?'plumb (vertical)':'level'}, so the picture was turned ${(-r).toFixed(2)}°.`});
});
function draw(){ let el=svgEl.querySelector('line.lvl'); if(!el){ el=document.createElementNS('http://www.w3.org/2000/svg','line'); el.setAttribute('class','lvl'); svgEl.appendChild(el); }
  el.setAttribute('x1',lv.a[0]); el.setAttribute('y1',lv.a[1]); el.setAttribute('x2',lv.b[0]); el.setAttribute('y2',lv.b[1]); }
$('rotLevel').onclick=()=>{ if(!need()) return; setTool('level'); setStatus('Drag along something in the picture that should be perfectly level (horizontal) or plumb (vertical)'); };
// lifecycle hooks
function newImage(){ tok++; S.rot=Object.assign({},R); S.rotSrc=null; writeInputs(R); preview(); note(); }
async function fromInputs(){ if(!S.gray) return; const st=readInputs(); if(!same(st,S.rot)) await apply(st,{quiet:true}); }
window.I2D_ROT={apply,newImage,fromInputs,pending:()=>!same(readInputs(),S.rot),rotGray,rasterAngle,vectorAngle,mapper,state:()=>Object.assign({},S.rot),norm};
note();
})();
