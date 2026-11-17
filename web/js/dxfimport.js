/* Hard Version 1.5 – DXF import: a self-contained ASCII DXF reader that turns an existing cut file into the app's
   contour model (pixel-space polygons + open lines), so imported cuts work with every existing tool.
   Supported: LWPOLYLINE (bulge arcs, closed flag), POLYLINE/VERTEX/SEQEND (2D/3D), LINE, ARC, CIRCLE, ELLIPSE,
   SPLINE (NURBS evaluation, or fit points), INSERT of BLOCKS (nested, scaled, rotated, arrays), $INSUNITS. */
(function(){
"use strict";
const TAU=Math.PI*2;
const UNIT_IN={0:1,1:1,2:12,3:63360,4:1/25.4,5:1/2.54,6:1000/25.4,7:1e6/25.4,8:1e-6,9:1e-3,10:36,11:1e-7/25.4,12:1e-6/25.4,13:1e-3/25.4,14:100/25.4,15:1e4/25.4,16:1e5/25.4,17:1e12/25.4,18:1.495978707e14/25.4,19:9.4607304725808e18/25.4,20:3.0856775814914e19/25.4};
const UNIT_NAME={0:'unitless (treated as inches)',1:'inches',2:'feet',3:'miles',4:'millimetres',5:'centimetres',6:'metres',7:'kilometres',8:'microinches',9:'mils',10:'yards',13:'microns',14:'decimetres'};
const CHORD_IN=0.0005, CHAIN_IN=0.002;            // arc chord tolerance and endpoint-join tolerance, in inches

// ---------- tokenizer: [[code,value],...]
function pairs(text){
  if(text.charCodeAt(0)===0xFEFF) text=text.slice(1);
  const L=text.split(/\r\n|\r|\n/), out=[];
  for(let i=0;i+1<L.length;i+=2){ const c=parseInt(L[i].trim(),10); if(isNaN(c)){ i--; continue; } out.push([c,L[i+1].trim()]); }
  return out;
}
function isBinary(head){ return /^AutoCAD Binary DXF/.test(head); }
function looksLikeDxf(head){ return /^\s*0\s*\r?\n\s*SECTION\b/.test(head)||/^\s*999\s*\r?\n[^\n]*\r?\n\s*0\s*\r?\n\s*SECTION\b/.test(head)||isBinary(head); }

// ---------- structure: header vars, layers, blocks, entities
function readEntities(P,i,stop){              // from index i (a code-0 pair) until a code-0 value in stop
  const ents=[];
  while(i<P.length){
    const [c,v]=P[i]; if(c!==0){ i++; continue; }
    if(stop.includes(v)) return {ents,i};
    const e={type:v,g:[]}; i++;
    while(i<P.length&&P[i][0]!==0){ e.g.push(P[i]); i++; }
    if(v==='POLYLINE'){ e.verts=[]; while(i<P.length&&P[i][0]===0&&P[i][1]==='VERTEX'){ const vx={g:[]}; i++; while(i<P.length&&P[i][0]!==0){ vx.g.push(P[i]); i++; } e.verts.push(vx); }
      if(i<P.length&&P[i][1]==='SEQEND'){ i++; while(i<P.length&&P[i][0]!==0) i++; } }
    ents.push(e);
  }
  return {ents,i};
}
function parse(text){
  const P=pairs(text), hdr={}, layers={}, blocks={}; let ents=[];
  for(let i=0;i<P.length;i++){
    if(!(P[i][0]===0&&P[i][1]==='SECTION')) continue;
    const name=(P[i+1]||[])[1]; i+=2;
    if(name==='HEADER'){ let k=null; for(;i<P.length&&!(P[i][0]===0&&P[i][1]==='ENDSEC');i++){ if(P[i][0]===9) k=P[i][1]; else if(k&&hdr[k]===undefined) hdr[k]=P[i][1]; } }
    else if(name==='TABLES'){ for(;i<P.length&&!(P[i][0]===0&&P[i][1]==='ENDSEC');i++){
        if(P[i][0]===0&&P[i][1]==='LAYER'){ let n=null,col=7,fl=0; for(i++;i<P.length&&P[i][0]!==0;i++){ if(P[i][0]===2) n=P[i][1]; else if(P[i][0]===62) col=+P[i][1]; else if(P[i][0]===70) fl=+P[i][1]; } i--; if(n!==null) layers[n]={off:col<0,frozen:!!(fl&1)}; } } }
    else if(name==='BLOCKS'){ while(i<P.length&&!(P[i][0]===0&&P[i][1]==='ENDSEC')){
        if(P[i][0]===0&&P[i][1]==='BLOCK'){ let n=null,bx=0,by=0; i++; for(;i<P.length&&P[i][0]!==0;i++){ if(P[i][0]===2&&n===null) n=P[i][1]; else if(P[i][0]===10) bx=+P[i][1]; else if(P[i][0]===20) by=+P[i][1]; }
          const r=readEntities(P,i,['ENDBLK','ENDSEC']); i=r.i; if(n!==null) blocks[n]={base:[bx,by],ents:r.ents};
          if(i<P.length&&P[i][1]==='ENDBLK'){ i++; while(i<P.length&&P[i][0]!==0) i++; } }
        else i++; } }
    else if(name==='ENTITIES'){ const r=readEntities(P,i,['ENDSEC']); ents=ents.concat(r.ents); i=r.i; }
    else { while(i<P.length&&!(P[i][0]===0&&P[i][1]==='ENDSEC')) i++; }
  }
  return {hdr,layers,blocks,ents};
}

// ---------- geometry helpers
const g1=(e,c,d)=>{ for(const [k,v] of e.g) if(k===c){ const n=parseFloat(v); return isFinite(n)?n:d; } return d; };
const gs=(e,c,d)=>{ for(const [k,v] of e.g) if(k===c) return v; return d; };
const gall=(e,c)=>e.g.filter(p=>p[0]===c).map(p=>parseFloat(p[1]));
function arcN(r,sweep,tol){ const st=r>tol?2*Math.acos(Math.max(-1,1-tol/r)):Math.PI/4; return Math.max(Math.ceil(16*Math.abs(sweep)/TAU),Math.min(2048,Math.ceil(Math.abs(sweep)/st)),1); }
function arcPts(cx,cy,r,a0,sweep,tol,withFirst){   // split at the 0/90/180/270° points so the arc's extents (and the size readout) are exact
  const H=Math.PI/2, dir=sweep<0?-1:1, a1=a0+sweep, cuts=[a0];
  let q=dir>0?Math.floor(a0/H+1e-9)+1:Math.ceil(a0/H-1e-9)-1;
  for(;dir>0?q*H<a1-1e-9:q*H>a1+1e-9;q+=dir) cuts.push(q*H);
  cuts.push(a1);
  const out=withFirst?[[cx+r*Math.cos(a0),cy+r*Math.sin(a0)]]:[];
  for(let i=0;i+1<cuts.length;i++){ const s0=cuts[i], sw=cuts[i+1]-s0, n=arcN(r,sw,tol)>1?Math.max(1,Math.round(arcN(r,sweep,tol)*Math.abs(sw/sweep))):1;
    for(let k=1;k<=n;k++){ const a=s0+sw*k/n; out.push([cx+r*Math.cos(a),cy+r*Math.sin(a)]); } }
  return out;
}
function bulgePts(p1,p2,b,tol){        // points after p1 up to and including p2
  if(!b||Math.abs(b)<1e-12) return [p2];
  const dx=p2[0]-p1[0], dy=p2[1]-p1[1], c=Math.hypot(dx,dy); if(c<1e-15) return [p2];
  const th=4*Math.atan(b), d=c/(2*Math.tan(th/2)), mx=(p1[0]+p2[0])/2, my=(p1[1]+p2[1])/2;
  const cx=mx-dy/c*d, cy=my+dx/c*d, r=Math.hypot(p1[0]-cx,p1[1]-cy), a0=Math.atan2(p1[1]-cy,p1[0]-cx);
  const pts=arcPts(cx,cy,r,a0,th,tol,false); pts[pts.length-1]=[p2[0],p2[1]]; return pts;
}
function vertsWithBulge(V,closed,tol){   // V: [{x,y,b}]
  if(!V.length) return [];
  const out=[[V[0].x,V[0].y]], n=V.length;
  for(let i=0;i<n-1;i++) out.push(...bulgePts([V[i].x,V[i].y],[V[i+1].x,V[i+1].y],V[i].b,tol));
  if(closed&&n>1&&V[n-1].b) out.push(...bulgePts([V[n-1].x,V[n-1].y],[V[0].x,V[0].y],V[n-1].b,tol));
  return out;
}
function deBoor(k,x,U,Pw,p){            // Pw: [[x*w,y*w,w]]
  const d=[]; for(let j=0;j<=p;j++) d.push(Pw[j+k-p].slice());
  for(let r=1;r<=p;r++) for(let j=p;j>=r;j--){ const den=U[j+1+k-r]-U[j+k-p]; const a=den?(x-U[j+k-p])/den:0;
    for(let q=0;q<3;q++) d[j][q]=(1-a)*d[j-1][q]+a*d[j][q]; }
  return [d[p][0]/d[p][2],d[p][1]/d[p][2]];
}
function splinePts(e,tol){
  const p=Math.round(g1(e,71,3)), fl=g1(e,70,0)|0, U=gall(e,40), W=gall(e,41), cx=gall(e,10), cy=gall(e,20), fx=gall(e,11), fy=gall(e,21);
  const n=Math.min(cx.length,cy.length); let pts=[];
  if(n>=p+1&&p>=1&&U.length===n+p+1){
    const Pw=[]; for(let i=0;i<n;i++){ const w=W.length===n&&W[i]>0?W[i]:1; Pw.push([cx[i]*w,cy[i]*w,w]); }
    const a=U[p], b=U[n]; let len=0; for(let i=1;i<n;i++) len+=Math.hypot(cx[i]-cx[i-1],cy[i]-cy[i-1]);
    const N=Math.max(24,Math.min(4000,Math.ceil(Math.max(n*12,len/Math.max(tol*40,1e-12)))));
    for(let s=0;s<=N;s++){ const x=s===N?b:a+(b-a)*s/N; let k=p; while(k<n-1&&U[k+1]<=x) k++; if(s===N){ k=n-1; while(k>p&&U[k]>=b) k--; }
      pts.push(deBoor(k,x,U,Pw,p)); }
  } else if(Math.min(fx.length,fy.length)>=2){
    const F=fx.map((x,i)=>[x,fy[i]]).slice(0,Math.min(fx.length,fy.length)), m=F.length; pts=[F[0]];
    for(let i=0;i<m-1;i++){ const p0=F[Math.max(0,i-1)],p1=F[i],p2=F[i+1],p3=F[Math.min(m-1,i+2)];   // Catmull-Rom through the fit points
      for(let s=1;s<=8;s++){ const t=s/8,t2=t*t,t3=t2*t; pts.push([0,1].map(q=>0.5*(2*p1[q]+(-p0[q]+p2[q])*t+(2*p0[q]-5*p1[q]+4*p2[q]-p3[q])*t2+(-p0[q]+3*p1[q]-3*p2[q]+p3[q])*t3))); } }
  } else if(n>=2){ for(let i=0;i<n;i++) pts.push([cx[i],cy[i]]); }
  return {pts,closed:!!(fl&1)};
}
// one entity -> [{pts,closed}] in its own (block / OCS) coordinates
function entityGeom(e,tol,ignored){
  const t=e.type, mir=g1(e,230,1)<0, M=a=>mir?a.map(([x,y])=>[-x,y]):a;
  if(t==='LINE') return [{pts:[[g1(e,10,0),g1(e,20,0)],[g1(e,11,0),g1(e,21,0)]],closed:false}];
  if(t==='CIRCLE'){ const r=g1(e,40,0); if(!(r>0)) return []; const q=arcPts(g1(e,10,0),g1(e,20,0),r,0,TAU,tol,true); q.pop(); return [{pts:M(q),closed:true}]; }
  if(t==='ARC'){ const r=g1(e,40,0); if(!(r>0)) return []; let a0=g1(e,50,0)*Math.PI/180, a1=g1(e,51,360)*Math.PI/180; let sw=a1-a0; while(sw<=0) sw+=TAU;
    return [{pts:M(arcPts(g1(e,10,0),g1(e,20,0),r,a0,sw,tol,true)),closed:false}]; }
  if(t==='ELLIPSE'){ const c=[g1(e,10,0),g1(e,20,0)], mj=[g1(e,11,1),g1(e,21,0)], ra=g1(e,40,1); let t0=g1(e,41,0), t1=g1(e,42,TAU);
    const mn=mir?[ra*mj[1],-ra*mj[0]]:[-ra*mj[1],ra*mj[0]]; let sw=t1-t0; while(sw<=0) sw+=TAU; const full=Math.abs(sw-TAU)<1e-6;
    const R=Math.hypot(mj[0],mj[1]), n=arcN(R,sw,tol), q=[]; for(let k=0;k<=n;k++){ const a=t0+sw*k/n; q.push([c[0]+mj[0]*Math.cos(a)+mn[0]*Math.sin(a),c[1]+mj[1]*Math.cos(a)+mn[1]*Math.sin(a)]); }
    if(full) q.pop(); return [{pts:q,closed:full}]; }
  if(t==='LWPOLYLINE'){ const V=[]; for(const [k,v] of e.g){ if(k===10) V.push({x:+v,y:0,b:0}); else if(k===20&&V.length) V[V.length-1].y=+v; else if(k===42&&V.length) V[V.length-1].b=+v; }
    const cl=!!(g1(e,70,0)&1); return V.length>=2||cl&&V.length?[{pts:M(vertsWithBulge(V,cl,tol)),closed:cl}]:[]; }
  if(t==='POLYLINE'){ const fl=g1(e,70,0)|0; if(fl&(16|64)){ ignored[t+' (mesh)']=(ignored[t+' (mesh)']||0)+1; return []; }
    const V=(e.verts||[]).filter(v=>!(g1(v,70,0)&16)).map(v=>({x:g1(v,10,0),y:g1(v,20,0),b:g1(v,42,0)})), cl=!!(fl&1);
    return V.length>=2?[{pts:(fl&8)?vertsWithBulge(V,cl,tol):M(vertsWithBulge(V,cl,tol)),closed:cl}]:[]; }
  if(t==='SPLINE'){ const s=splinePts(e,tol); return s.pts.length>=2?[s]:[]; }
  ignored[t]=(ignored[t]||0)+1; return [];
}
// affine [a,b,c,d,e,f]: x'=a x+c y+e, y'=b x+d y+f
const mul=(m,n)=>[m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]];
const apply=(m,pts)=>pts.map(([x,y])=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]]);
function flatten(D,ents,m,depth,tol,out,ignored){
  for(const e of ents){
    if(depth===0&&g1(e,67,0)===1){ ignored['paper-space entity']=(ignored['paper-space entity']||0)+1; continue; }
    const ly=D.layers[gs(e,8,'0')]; if(ly&&(ly.off||ly.frozen)){ ignored['hidden-layer entity']=(ignored['hidden-layer entity']||0)+1; continue; }
    if(e.type==='INSERT'){
      const B=D.blocks[gs(e,2,'')]; if(!B||depth>12){ ignored.INSERT=(ignored.INSERT||0)+1; continue; }
      const sx=g1(e,41,1), sy=g1(e,42,1), rot=g1(e,50,0)*Math.PI/180, cs=Math.cos(rot), sn=Math.sin(rot), ix=g1(e,10,0), iy=g1(e,20,0);
      const nc=Math.max(1,g1(e,70,1)|0), nr=Math.max(1,g1(e,71,1)|0), dc=g1(e,44,0), dr=g1(e,45,0), mir=g1(e,230,1)<0;
      const sc=Math.min(Math.abs(sx),Math.abs(sy))||1;
      for(let r=0;r<nr;r++) for(let c=0;c<nc;c++){
        const ox=ix+cs*c*dc-sn*r*dr, oy=iy+sn*c*dc+cs*r*dr;
        let L=[cs*sx,sn*sx,-sn*sy,cs*sy,ox,oy]; L=mul(L,[1,0,0,1,-B.base[0],-B.base[1]]); if(mir) L=mul([-1,0,0,1,0,0],L);
        flatten(D,B.ents,mul(m,L),depth+1,tol/sc,out,ignored);
      }
      continue;
    }
    for(const q of entityGeom(e,tol,ignored)) out.push({pts:apply(m,q.pts),closed:q.closed});
  }
}
function dedup(pts,eps){ const o=[]; for(const p of pts){ const l=o[o.length-1]; if(!l||Math.abs(l[0]-p[0])>eps||Math.abs(l[1]-p[1])>eps) o.push(p); } return o; }
// join loose open pieces whose endpoints touch into chains; closed chains become contours
function chain(pieces,tol){
  const cs=tol*2, key=(x,y)=>Math.floor(x/cs)+','+Math.floor(y/cs), grid=new Map(), used=new Uint8Array(pieces.length);
  pieces.forEach((p,i)=>[0,1].forEach(w=>{ const q=w?p[p.length-1]:p[0], k=key(q[0],q[1]); if(!grid.has(k)) grid.set(k,[]); grid.get(k).push([i,w]); }));
  const near=(q)=>{ const gx=Math.floor(q[0]/cs), gy=Math.floor(q[1]/cs); let best=null,bd=tol;
    for(let a=-1;a<=1;a++) for(let b=-1;b<=1;b++){ const L=grid.get((gx+a)+','+(gy+b)); if(!L) continue;
      for(const [i,w] of L){ if(used[i]) continue; const p=pieces[i], e=w?p[p.length-1]:p[0], d=Math.hypot(e[0]-q[0],e[1]-q[1]); if(d<=bd){ bd=d; best=[i,w]; } } }
    return best; };
  const closed=[], open=[];
  for(let i=0;i<pieces.length;i++){ if(used[i]) continue; used[i]=1; let c=pieces[i].slice();
    for(let side=0;side<2;side++){
      for(;;){ const end=c[c.length-1]; if(c.length>2&&Math.hypot(end[0]-c[0][0],end[1]-c[0][1])<=tol) break;
        const f=near(end); if(!f) break; used[f[0]]=1; const p=pieces[f[0]]; c=c.concat((f[1]?p.slice().reverse():p).slice(1)); }
      c.reverse();
    }
    const s=c[0], e=c[c.length-1];
    if(c.length>=3&&Math.hypot(e[0]-s[0],e[1]-s[1])<=tol){ c.pop(); closed.push(c); } else open.push(c);
  }
  return {closed,open};
}
const area2=q=>{ let a=0; for(let i=0,n=q.length;i<n;i++){ const [x,y]=q[i],[u,v]=q[(i+1)%n]; a+=x*v-u*y; } return a; };
function inside(pt,q){ let c=false; const [x,y]=pt; for(let i=0,j=q.length-1;i<q.length;j=i++){ const [xi,yi]=q[i],[xj,yj]=q[j]; if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi) c=!c; } return c; }
function holeFlags(polys){
  const bb=polys.map(q=>{ let a=[Infinity,Infinity,-Infinity,-Infinity]; q.forEach(([x,y])=>{ if(x<a[0])a[0]=x; if(y<a[1])a[1]=y; if(x>a[2])a[2]=x; if(y>a[3])a[3]=y; }); return a; }), ar=polys.map(q=>Math.abs(area2(q)));
  return polys.map((q,i)=>{ let d=0; const p=q[0]; for(let j=0;j<polys.length;j++){ if(j===i||ar[j]<=ar[i]) continue; const b=bb[j]; if(p[0]<b[0]||p[0]>b[2]||p[1]<b[1]||p[1]>b[3]) continue; if(inside(p,polys[j])) d++; } return d%2===1; });
}

/** Parse DXF text -> {closed:[[x,y]...] in inches (y up), open:[...], holes:[bool], unit, unitCode, ignored, bbox} */
function importText(text){
  if(isBinary(text.slice(0,22))) throw new Error('This is a binary DXF. Save it as an ASCII DXF (any DXF version) and import that instead.');
  const D=parse(text), uc=parseInt(D.hdr.$INSUNITS,10), code=isFinite(uc)&&UNIT_IN[uc]?uc:0, f=UNIT_IN[code]||1, ignored={};
  const raw=[]; flatten(D,D.ents,[1,0,0,1,0,0],0,CHORD_IN/f,raw,ignored);
  const eps=1e-9/f, tol=CHAIN_IN/f, closed=[], loose=[];
  raw.forEach(r=>{ let q=dedup(r.pts,eps); if(q.length<2) return;
    const s=q[0], e=q[q.length-1];
    if(r.closed||(q.length>=4&&Math.hypot(e[0]-s[0],e[1]-s[1])<=tol)){ if(q.length>2&&Math.hypot(e[0]-s[0],e[1]-s[1])<=tol) q.pop(); if(q.length>=3) closed.push(q); else loose.push(q); }
    else loose.push(q); });
  const ch=chain(loose,tol);
  const toIn=q=>q.map(([x,y])=>[x*f,y*f]);
  const C=closed.concat(ch.closed).map(toIn), O=ch.open.map(toIn);
  if(!C.length&&!O.length) throw new Error('No cut geometry found in this DXF'+(Object.keys(ignored).length?' (only '+Object.keys(ignored).join(', ')+')':'')+'.');
  let bb=[Infinity,Infinity,-Infinity,-Infinity]; C.concat(O).forEach(q=>q.forEach(([x,y])=>{ if(x<bb[0])bb[0]=x; if(y<bb[1])bb[1]=y; if(x>bb[2])bb[2]=x; if(y>bb[3])bb[3]=y; }));
  return {closed:C,open:O,holes:holeFlags(C),unitCode:code,unitName:UNIT_NAME[code]||('code '+code),hadUnits:isFinite(uc),ignored,bbox:bb,entities:D.ents.length,chained:loose.length};
}

// ---------- hooking into the app (globals from app.js)
const TARGET_PX=2000, PAD=40;
async function headOf(b){ try{ return await b.slice(0,64).text(); }catch(e){ return ''; } }
async function isDxf(b){
  if(/\.dxf$/i.test(b.name||'')||/dxf/i.test(b.type||'')) return true;
  if(/^image\//i.test(b.type||'')) return false;
  return looksLikeDxf(await headOf(b));
}
function pxPerInch(maxIn){ const t=TARGET_PX/Math.max(maxIn,1e-9); return t>=1?Math.floor(t):+t.toPrecision(6); }
// raster stand-in (shown under the vectors; used by Re-scan / Layers / history thumbnail)
async function raster(paths,lines,W,H){
  const c=document.createElement('canvas'); c.width=W; c.height=H; const x=c.getContext('2d',{willReadFrequently:true});
  x.fillStyle='#fff'; x.fillRect(0,0,W,H); x.fillStyle='#3a3f47'; x.beginPath();
  paths.forEach(q=>{ x.moveTo(q[0][0],q[0][1]); for(let i=1;i<q.length;i++) x.lineTo(q[i][0],q[i][1]); x.closePath(); }); x.fill('evenodd');
  x.strokeStyle='#3a3f47'; x.lineWidth=2; lines.forEach(l=>{ x.beginPath(); x.moveTo(l.pts[0][0],l.pts[0][1]); l.pts.slice(1).forEach(p=>x.lineTo(p[0],p[1])); x.stroke(); });
  const gray=T.toGray(x.getImageData(0,0,W,H).data,W,H), url=await grayURL(gray,W,H);
  return {gray,url};
}
let sizeBak=null;
function applyScale(){                         // 1:1 – PPI = pixels per real inch of the imported drawing
  if(!S.vec) return; const k=S.vec.k;
  $('sizeBy').value='dpi'; $('dpi').value=String(k); $('dpi').dataset.last=$('dpi').value;
}
function restoreSize(){                        // a raster image after a DXF: give the user's own size settings back
  if(!sizeBak) return; const b=sizeBak; sizeBak=null;
  ['sizeBy','dpi','width','height','pct','sizeRef'].forEach(k=>{ $(k).value=b[k]; $(k).dataset.last=b[k]; });
  $('lock').checked=b.lock;
}
async function load(b){
  const tok=++S.loadTok, name=b.name||'drawing.dxf';
  if(isBinary(await headOf(b))) throw new Error('This is a binary DXF. Save it as an ASCII DXF (any DXF version) and import that instead.');
  if(b.size>60*1024*1024) throw new Error('DXF too large (limit 60 MB)');
  const r=importText(await b.text());
  const [x0,y0,x1,y1]=r.bbox, wIn=Math.max(x1-x0,0), hIn=Math.max(y1-y0,0), k=pxPerInch(Math.max(wIn,hIn));
  const W=Math.max(8,Math.ceil(wIn*k)+2*PAD), H=Math.max(8,Math.ceil(hIn*k)+2*PAD);
  const px=q=>q.map(([x,y])=>[(x-x0)*k+PAD,(y1-y)*k+PAD]);
  const paths=r.closed.map(px), lines=r.open.map(q=>({pts:px(q),drawn:true,imported:true}));
  const {gray,url}=await raster(paths,lines,W,H);
  if(tok!==S.loadTok){ URL.revokeObjectURL(url); return; }
  if(!sizeBak) sizeBak={sizeBy:$('sizeBy').value,dpi:$('dpi').value,width:$('width').value,height:$('height').value,pct:$('pct').value,sizeRef:$('sizeRef').value,lock:$('lock').checked};
  revokeImageURLs(); resetState();
  Object.assign(S,{id:'dxf'+(++S.seq),gray,W,H,fullGray:gray,fullW:W,fullH:H,fullURL:url,imgURL:url,
    vec:{paths,holes:r.holes,lines,k,name,unitName:r.unitName,hadUnits:r.hadUnits,ignored:r.ignored,wIn,hIn}});
  applyScale(); if(window.I2D_ROT) I2D_ROT.newImage();
  $('empty').style.display='none'; $('svg').style.display='block';
  syncSize(); renderCrop(); await retrace(true);
  if(window.I2D_onLoad) try{ I2D_onLoad(b); }catch(e){ console.error(e); }
}
function summary(){
  const v=S.vec; if(!v) return ''; const ig=Object.entries(v.ignored).map(([t,n])=>`${n} ${t}`).join(', ');
  return `Imported ${v.name}: ${v.paths.length} closed cut(s)`+(v.lines.length?`, ${v.lines.length} open line(s)`:'')+` · ${v.wIn.toFixed(3)} × ${v.hIn.toFixed(3)} in (${(v.wIn*25.4).toFixed(2)} × ${(v.hIn*25.4).toFixed(2)} mm)`
    +` · file units: ${v.hadUnits?v.unitName:'not set, read as inches'}`+(ig?` · ignored: ${ig}`:'');
}
window.I2D_IMPORT={isDxf,load,raster,parse,importText,applyScale,restoreSize,summary,looksLikeDxf};

// UI: "Import DXF" source tab with its own picker + drop area
const inp=$('dxfIn'); if(inp){
  const iOS=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  if(!iOS) inp.setAttribute('accept','.dxf,.DXF,application/dxf,image/vnd.dxf,image/x-dxf,application/x-dxf');   // iOS greys out unknown types, so it shows all files
  inp.onchange=e=>{ const f=e.target.files[0]; if(f) sendFile(f); e.target.value=''; };
}
})();
(function(){ const b=document.getElementById('dxfPick'); if(b) b.onclick=()=>document.getElementById('dxfIn').click(); })();
