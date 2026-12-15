/* Signs tab: built-in vector motifs (hand-authored, cut-ready, plain polygons) and small geometry helpers.
   Every motif is a MultiPolygon [[outer, hole, ...], ...] (y up) normalised to width 1 and centred on 0,0. window.I2D_ART */
(function(){
'use strict';
const PC=()=>window.polygonClipping;
const TAU=Math.PI*2;
function circle(cx,cy,r,n=28){ const q=[]; for(let i=0;i<n;i++){ const t=TAU*i/n; q.push([cx+r*Math.cos(t),cy+r*Math.sin(t)]); } return q; }
function ellipse(cx,cy,rx,ry,n=36){ const q=[]; for(let i=0;i<n;i++){ const t=TAU*i/n; q.push([cx+rx*Math.cos(t),cy+ry*Math.sin(t)]); } return q; }
function capsule(p,q,r,n=7){                       // stadium polygon around the segment p-q, radius r
  const a=Math.atan2(q[1]-p[1],q[0]-p[0]), o=[];
  for(let i=0;i<=n;i++){ const t=a-Math.PI/2+Math.PI*i/n; o.push([q[0]+r*Math.cos(t),q[1]+r*Math.sin(t)]); }
  for(let i=0;i<=n;i++){ const t=a+Math.PI/2+Math.PI*i/n; o.push([p[0]+r*Math.cos(t),p[1]+r*Math.sin(t)]); }
  return o;
}
const mp1=q=>[[q]];
function union(list){ const L=list.filter(x=>x&&x.length); if(!L.length) return []; return L.length===1?L[0]:PC().union(...L); }
function thick(path,r,n=6){ const L=[]; for(let i=0;i<path.length-1;i++) if(Math.hypot(path[i+1][0]-path[i][0],path[i+1][1]-path[i][1])>1e-9) L.push(mp1(capsule(path[i],path[i+1],r,n))); return union(L); }
function star(cx,cy,R,r,n=5,rot=Math.PI/2){ const q=[]; for(let i=0;i<2*n;i++){ const t=rot+Math.PI*i/n, k=i%2?r:R; q.push([cx+k*Math.cos(t),cy+k*Math.sin(t)]); } return q; }
function bboxMP(mp){ let a=[Infinity,Infinity,-Infinity,-Infinity]; mp.forEach(P=>P.forEach(r=>r.forEach(([x,y])=>{ if(x<a[0])a[0]=x; if(y<a[1])a[1]=y; if(x>a[2])a[2]=x; if(y>a[3])a[3]=y; }))); return a; }
function mapMP(mp,f){ return mp.map(P=>P.map(r=>r.map(p=>f(p)))); }
function normalise(mp){ const b=bboxMP(mp), w=b[2]-b[0]||1, cx=(b[0]+b[2])/2, cy=(b[1]+b[3])/2; return {mp:mapMP(mp,([x,y])=>[(x-cx)/w,(y-cy)/w]),aspect:(b[3]-b[1])/w}; }

// ---- motifs (raw coordinates, any scale; normalised after) --------------------------------------------------
function pine(x0,w,h){                              // three tiers + trunk, base at y=0, centre x0
  const tr=[[x0-0.07*w,0],[x0+0.07*w,0],[x0+0.07*w,0.16*h],[x0-0.07*w,0.16*h]];
  const tier=(yb,hw,yt)=>[[x0-hw*w,yb*h],[x0+hw*w,yb*h],[x0,yt*h]];
  return union([mp1(tr),mp1(tier(0.12,0.5,0.52)),mp1(tier(0.38,0.4,0.78)),mp1(tier(0.62,0.3,1.0))]);
}
function pines(){                                   // a row of five trees on a base bar
  const L=[mp1([[-0.0,0],[1.1,0],[1.1,0.025],[-0.0,0.025]])], hs=[0.15,0.21,0.16,0.23,0.18,0.23,0.16,0.21,0.15], xs=[0.07,0.19,0.31,0.43,0.55,0.67,0.79,0.91,1.03].map(x=>x-0.0), ws=hs.map(h=>0.115);
  hs.forEach((h,i)=>{ L.push(pineAt(xs[i]-0.0,ws[i],h)); }); return union(L);
}
function pineAt(x0,w,h){ const mp=pine(0,w,h); return mapMP(mp,([x,y])=>[x+x0,y+0.03]); }
const MOTIFS={
  mountain:{name:'Mountains',build(){ return mp1([[0,0],[0.07,0.13],[0.13,0.1],[0.27,0.33],[0.33,0.27],[0.42,0.46],[0.47,0.39],[0.52,0.44],[0.6,0.3],[0.66,0.34],[0.78,0.16],[0.84,0.2],[0.93,0.07],[1,0.1],[1,0]]); }},
  pine:{name:'Pine tree',build(){ return pine(0.5,1,1.3); }},
  pines:{name:'Pine row',build(){ return pines(); }},
  star:{name:'Star',build(){ return mp1(star(0,0,1,0.42)); }},
  stars:{name:'3 stars',build(){ return union([mp1(star(0,0,0.5,0.21)),mp1(star(1.4,0.1,0.34,0.14)),mp1(star(-1.4,0.1,0.34,0.14))]); }},
  sun:{name:'Sunburst',build(){ return union([mp1(circle(0,0,0.5,32)),mp1(star(0,0,1,0.62,16,Math.PI/2))]); }},
  ribbon:{name:'Ribbon banner',build(){ const c=mp1([[0.1,0.04],[0.9,0.04],[0.9,0.2],[0.1,0.2]]);
    const l=mp1([[0,0],[0.17,0],[0.17,0.14],[0,0.14],[0.05,0.07]]), r=mp1([[1,0],[0.83,0],[0.83,0.14],[1,0.14],[0.95,0.07]]); return union([c,l,r]); }},
  fish:{name:'Fish',build(){ const body=mp1(ellipse(0.42,0.25,0.38,0.2,40)), tail=mp1([[0.74,0.25],[1,0.5],[0.94,0.25],[1,0]]),
    d=mp1([[0.26,0.4],[0.46,0.52],[0.58,0.4]]), b=mp1([[0.34,0.1],[0.5,0],[0.56,0.12]]);
    return PC().difference(union([body,tail,d,b]),mp1(circle(0.2,0.3,0.032,14))); }},
  elk:{name:'Elk head',build(){
    const face=mp1([[0.42,0.0],[0.58,0.0],[0.62,0.14],[0.6,0.3],[0.55,0.42],[0.45,0.42],[0.4,0.3],[0.38,0.14]]);
    const ears=union([mp1([[0.41,0.36],[0.27,0.42],[0.33,0.3]]),mp1([[0.59,0.36],[0.73,0.42],[0.67,0.3]])]);
    const beam=[[0.44,0.4],[0.36,0.55],[0.3,0.75],[0.22,0.93]], tines=[[[0.36,0.55],[0.2,0.56]],[[0.31,0.7],[0.14,0.76]],[[0.26,0.82],[0.3,0.99]],[[0.34,0.6],[0.33,0.7]]];
    let ant=thick(beam,0.022); tines.forEach(t=>{ ant=union([ant,thick(t,0.016)]); });
    const antR=mapMP(ant,([x,y])=>[1-x,y]);
    const nose=mp1(ellipse(0.5,0.02,0.1,0.045,16));
    return PC().difference(union([face,ears,ant,antR,nose]),mp1(circle(0.44,0.25,0.02,10)),mp1(circle(0.56,0.25,0.02,10))); }}
};
const ORDER=['mountain','pine','pines','star','stars','sun','ribbon','fish','elk'];
const cache={};
function motif(id){ if(!cache[id]){ const m=MOTIFS[id]; if(!m) return null; const n=normalise(m.build()); cache[id]={id,name:m.name,mp:n.mp,aspect:n.aspect}; } return cache[id]; }

// ---- border patterns along a closed ring (cut-outs; separate pieces, so the plate stays in one piece) -----------------
function ringPath(q){ const n=q.length, pts=q.concat([q[0]]), cum=[0]; for(let i=1;i<pts.length;i++) cum.push(cum[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1])); return {pts,cum,len:cum[cum.length-1]}; }
function atS(P,s){ s=((s%P.len)+P.len)%P.len; let lo=0,hi=P.cum.length-1; while(hi-lo>1){ const m=(lo+hi)>>1; if(P.cum[m]<=s) lo=m; else hi=m; }
  const a=P.pts[lo], b=P.pts[hi], d=P.cum[hi]-P.cum[lo]||1, t=(s-P.cum[lo])/d; return {p:[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],a:Math.atan2(b[1]-a[1],b[0]-a[0])}; }
function sub(P,s0,s1,step){ const out=[atS(P,s0).p]; for(let s=s0+step;s<s1;s+=step) out.push(atS(P,s).p); out.push(atS(P,s1).p);
  // keep the corners
  const res=[out[0]]; const k0=P.cum.findIndex(c=>c>s0+1e-9); for(let i=Math.max(k0,0);i<P.cum.length&&P.cum[i]<s1-1e-9;i++){} return out; }
function borderPieces(ring,type,w,gap){            // ring: closed polygon (CCW), w: element width, gap: uncut gap between pieces
  const P=ringPath(ring), pieces=[]; if(!(P.len>0)||!(w>0)) return pieces;
  if(type==='line'){
    const target=Math.max(6*w,0.7), n=Math.max(2,Math.round(P.len/(target+gap))), run=P.len/n-gap;
    for(let i=0;i<n;i++){ const s0=i*(run+gap)+gap/2, s1=s0+run, path=[atS(P,s0).p]; P.cum.forEach((c,k)=>{ if(c>s0+1e-6&&c<s1-1e-6) path.push(P.pts[k]); }); path.push(atS(P,s1).p); pieces.push(thick(path,w/2,5)); }
  } else if(type==='rope'){
    const step=2.1*w, n=Math.max(8,Math.round(P.len/step)), st=P.len/n;
    for(let i=0;i<n;i++){ const c=atS(P,(i+0.5)*st), a=c.a+0.62, L=1.35*st/2, dx=Math.cos(a)*L, dy=Math.sin(a)*L; pieces.push(mp1(capsule([c.p[0]-dx,c.p[1]-dy],[c.p[0]+dx,c.p[1]+dy],w*0.36,6))); }
  } else if(type==='wire'){
    const run0=Math.max(7*w,1.0), n=Math.max(2,Math.round(P.len/(run0+gap))), run=P.len/n-gap, amp=w*0.6;
    for(let i=0;i<n;i++){ const s0=i*(run+gap)+gap/2, path=[], m=Math.max(10,Math.round(run/(w*0.5)));
      for(let k=0;k<=m;k++){ const s=s0+run*k/m, c=atS(P,s), nx=-Math.sin(c.a), ny=Math.cos(c.a), o=amp*Math.sin(k/m*TAU*Math.max(1,Math.round(run/(5*w)))); path.push([c.p[0]+nx*o,c.p[1]+ny*o]); }
      pieces.push(thick(path,w*0.17,4));
      const c=atS(P,s0+run/2), b=w*1.0; pieces.push(union([thick([[c.p[0]-b*Math.cos(c.a+0.8),c.p[1]-b*Math.sin(c.a+0.8)],[c.p[0]+b*Math.cos(c.a+0.8),c.p[1]+b*Math.sin(c.a+0.8)]],w*0.12,3),thick([[c.p[0]-b*Math.cos(c.a-0.8),c.p[1]-b*Math.sin(c.a-0.8)],[c.p[0]+b*Math.cos(c.a-0.8),c.p[1]+b*Math.sin(c.a-0.8)]],w*0.12,3)]));
      void 0; }
  } else if(type==='dots'){
    const step=2.6*w, n=Math.max(8,Math.round(P.len/step)); for(let i=0;i<n;i++){ const c=atS(P,(i+0.5)*P.len/n); pieces.push(mp1(circle(c.p[0],c.p[1],w*0.5,14))); }
  } else if(type==='stars'){
    const step=3.4*w, n=Math.max(6,Math.round(P.len/step)); for(let i=0;i<n;i++){ const c=atS(P,(i+0.5)*P.len/n); pieces.push(mp1(star(c.p[0],c.p[1],w*0.95,w*0.4,5,c.a+Math.PI/2))); }
  }
  return pieces;
}
window.I2D_ART={circle,ellipse,capsule,thick,star,union,bboxMP,mapMP,normalise,MOTIFS,ORDER,motif,borderPieces,ringPath,atS};
})();
