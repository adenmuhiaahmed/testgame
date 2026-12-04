(function(){
'use strict';
if(!window.THREE){document.getElementById('err').style.display='grid';return;}

/* ───────────── Real-world dimensions (metres) ───────────── */
const H = 0.762;                 // playing surface height
const R = 0.05715/2;             // ball radius
const L = 1.83/2, W = 0.915/2;  // half bed
const XO = 2.13/2, ZO = 1.22/2;// half overall
const DC = 0.04;                 // cushion depth (nose to rail)
const XI = L+DC, ZI = W+DC;      // cushion back line
const RAIL_TOP = H+0.045;
const C = 0.105/Math.SQRT2;      // corner mouth leg (0.105 m across)
const S = 0.115/2;               // side mouth half (0.115 m across)
const g = 9.81, MU_S = 0.2, MU_R = 0.011, E_BALL = 0.94, E_RAIL = 0.78;

/* pockets in table-plane coords (x, z) */
const PK = [
  {x:0,      z:-(W+0.052), r:0.050, cap:0.042, side:true,  ein:'B', eout:'B'},
  {x:L+0.020,z:-(W+0.020), r:0.044, cap:0.036, side:false, ein:'B', eout:'R'},
  {x:L+0.020,z: (W+0.020), r:0.044, cap:0.036, side:false, ein:'R', eout:'T'},
  {x:0,      z: (W+0.052), r:0.050, cap:0.042, side:true,  ein:'T', eout:'T'},
  {x:-(L+0.020),z:(W+0.020),r:0.044,cap:0.036, side:false, ein:'T', eout:'L'},
  {x:-(L+0.020),z:-(W+0.020),r:0.044,cap:0.036,side:false, ein:'L', eout:'B'}
];

/* cushions: [nose1, nose2, back2, back1] */
const CUSH = [];
for(const s of [-1,1]){
  for(const m of [-1,1]){
    CUSH.push([[m*S, s*W],[m*(L-C), s*W],[m*(L-C+DC*1.25), s*ZI],[m*(S-0.006), s*ZI]]);
  }
}
for(const m of [-1,1]) CUSH.push([[m*L,-(W-C)],[m*L,(W-C)],[m*XI,(W-C+DC*1.25)],[m*XI,-(W-C+DC*1.25)]]);
const SEGS = [];
for(const c of CUSH){ SEGS.push([c[0],c[1]],[c[0],c[3]],[c[1],c[2]]); }

/* ───────────── Renderer & scene ───────────── */
const canvas = document.getElementById('gl');
let renderer;
try{ renderer = new THREE.WebGLRenderer({canvas, antialias:true, powerPreference:'high-performance'}); }
catch(e){ document.getElementById('err').style.display='grid'; document.getElementById('loading').style.display='none'; return; }
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1, 1.5));
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = false;   // soft shadows are pre-drawn textures instead
const maxAniso = renderer.capabilities.getMaxAnisotropy();

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0c0b0a);
scene.fog = new THREE.Fog(0x0c0b0a, 6, 14);
const camera = new THREE.PerspectiveCamera(42, 1, 0.02, 40);

/* ───────────── Procedural textures ───────────── */
function rng(seed){ let s = seed>>>0 || 1; return ()=>{ s = (s*1664525 + 1013904223)>>>0; return s/4294967296; }; }
function periodicNoise(seed){
  const r = rng(seed), T = new Float32Array(256*256);
  for(let i=0;i<T.length;i++) T[i]=r();
  const f = t=>t*t*(3-2*t);
  return function(x,y,px,py){
    const xi=Math.floor(x), yi=Math.floor(y), xf=x-xi, yf=y-yi;
    const x0=((xi%px)+px)%px, x1=(x0+1)%px, y0=((yi%py)+py)%py, y1=(y0+1)%py;
    const a=T[(y0&255)*256+(x0&255)], b=T[(y0&255)*256+(x1&255)], c=T[(y1&255)*256+(x0&255)], d=T[(y1&255)*256+(x1&255)];
    const u=f(xf), v=f(yf);
    return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v;
  };
}
function canvasTex(w,h,fn,srgb){
  const c=document.createElement('canvas'); c.width=w; c.height=h;
  const ctx=c.getContext('2d'); const img=ctx.createImageData(w,h); const d=img.data;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){ const o=(y*w+x)*4; const col=fn(x,y); d[o]=col[0]; d[o+1]=col[1]; d[o+2]=col[2]; d[o+3]=255; }
  ctx.putImageData(img,0,0);
  const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=maxAniso;
  if(srgb) t.encoding=THREE.sRGBEncoding;
  return t;
}
function lerp3(a,b,t){ return [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t]; }

// Cloth: fine fibres + faint twill
const clothR = rng(3);
const clothMap = canvasTex(256,256,(x,y)=>{
  const tw = ((x+y)%6<3)?6:0;
  const v = 228 + clothR()*22 + tw;
  return [v,v,v];
}, true);
clothMap.repeat.set(26,13);
// Contact shadow
function radialTex(){
  const c=document.createElement('canvas'); c.width=c.height=128; const x=c.getContext('2d');
  const gr=x.createRadialGradient(64,64,0,64,64,64);
  gr.addColorStop(0,'rgba(0,0,0,0.78)'); gr.addColorStop(0.35,'rgba(0,0,0,0.5)'); gr.addColorStop(1,'rgba(0,0,0,0)');
  x.fillStyle=gr; x.fillRect(0,0,128,128); return new THREE.CanvasTexture(c);
}
const shadowTex = radialTex();

/* ───────────── Materials (lightweight) ───────────── */
const phong = o => new THREE.MeshPhongMaterial(Object.assign({specular:0x000000}, o));
const flat  = o => new THREE.MeshBasicMaterial(o);
const woodCol = () => new THREE.Color(0xe6e1d9).convertSRGBToLinear();
const M = {
  walnut: phong({color:woodCol()}),
  walnutDark: phong({color:woodCol()}),
  legBlack: phong({color:0x0a0a0a, specular:0x222222, shininess:25}),
  spot: flat({color:0x000000, polygonOffset:true, polygonOffsetFactor:-2}),
  cloth: phong({color:0x075a33, map:clothMap}),
  clothCush: phong({color:0x06512e, map:clothMap}),
  slate: flat({color:0x0e0f0e}),
  leather: phong({color:0x0c0b0b, specular:0x1a1a1a, shininess:15, side:THREE.DoubleSide}),
  leatherIn: flat({color:0x030303, side:THREE.DoubleSide}),
  steel: phong({color:0x8a8e92, specular:0x777777, shininess:50}),
  rubber: flat({color:0x080808}),
  thread: flat({color:0x7a6a4c}),
  floor: flat({color:0x0b0a08}),
  rug: flat({color:0x34312e}),
  wall: flat({color:0x100e0b})
};

/* ───────────── Table geometry ───────────── */
const table = new THREE.Group(); table.name='PoolTable'; scene.add(table);

function edgeRoots(p, e){
  let pts=[];
  if(e==='B'||e==='T'){ const y = e==='B'?-ZI:ZI; const dy=y-p.z; if(Math.abs(dy)>p.r) return []; const dx=Math.sqrt(p.r*p.r-dy*dy); pts=[[p.x-dx,y],[p.x+dx,y]]; if(e==='T') pts.reverse(); }
  else { const x = e==='R'?XI:-XI; const dx=x-p.x; if(Math.abs(dx)>p.r) return []; const dy=Math.sqrt(p.r*p.r-dx*dx); pts=[[x,p.z-dy],[x,p.z+dy]]; if(e==='L') pts.reverse(); }
  return pts;
}
// mode 'outer' = rail cut-out (bulges outward), 'inner' = cloth outline (notched)
function pocketPath(mode){
  const out=[];
  for(const p of PK){
    const en = edgeRoots(p,p.ein)[0], ex = edgeRoots(p,p.eout).slice(-1)[0];
    let a1=Math.atan2(en[1]-p.z, en[0]-p.x), a2=Math.atan2(ex[1]-p.z, ex[0]-p.x);
    if(mode==='outer'){ while(a2<=a1) a2+=Math.PI*2; } else { while(a2>=a1) a2-=Math.PI*2; }
    const n=32;
    for(let i=0;i<=n;i++){ const a=a1+(a2-a1)*i/n; out.push(new THREE.Vector2(p.x+Math.cos(a)*p.r, p.z+Math.sin(a)*p.r)); }
    p['a1'+mode]=a1; p['a2'+mode]=a2;
  }
  return out;
}
function roundRect(hx,hz,r){
  const s=new THREE.Shape();
  s.moveTo(-hx+r,-hz); s.lineTo(hx-r,-hz); s.quadraticCurveTo(hx,-hz,hx,-hz+r);
  s.lineTo(hx,hz-r); s.quadraticCurveTo(hx,hz,hx-r,hz); s.lineTo(-hx+r,hz);
  s.quadraticCurveTo(-hx,hz,-hx,hz-r); s.lineTo(-hx,-hz+r); s.quadraticCurveTo(-hx,-hz,-hx+r,-hz);
  return s;
}
// Shapes are drawn in (x, z); rotateX(+90°) maps shape y → world z and extrudes downward.
function extrudeDown(shape, depth, bevel){
  const opts={depth, bevelEnabled:!!bevel, curveSegments:24, steps:1};
  if(bevel){ opts.bevelThickness=bevel; opts.bevelSize=bevel; opts.bevelOffset=-bevel; opts.bevelSegments=4; }
  const geo=new THREE.ExtrudeGeometry(shape, opts); geo.rotateX(Math.PI/2); return geo;
}

const outerPath = pocketPath('outer');
const innerPath = pocketPath('inner');

// Playing_Cloth (with slate under it)
{
  const sh = new THREE.Shape(innerPath);
  const geo = extrudeDown(sh, 0.028, 0);
  const cloth = new THREE.Mesh(geo, [M.cloth, M.slate]);
  cloth.name='Playing_Cloth'; cloth.position.y=H; cloth.receiveShadow=true; table.add(cloth);
}
// Rail tops (Table_Frame) — one continuous walnut frame, named rails split logically via groups
{
  const sh = roundRect(XO, ZO, 0.035); sh.holes.push(new THREE.Path(outerPath));
  const bev=0.004;
  const geo = extrudeDown(sh, RAIL_TOP-H-bev*2, bev);
  const rail = new THREE.Mesh(geo, M.walnut); rail.name='Table_Frame'; rail.position.y=RAIL_TOP-bev; rail.castShadow=true; rail.receiveShadow=true; table.add(rail);
  // Apron
  const sh2 = roundRect(XO-0.006, ZO-0.006, 0.03); sh2.holes.push(new THREE.Path(outerPath));
  const ap = new THREE.Mesh(extrudeDown(sh2, 0.15, 0), M.walnutDark); ap.name='Apron'; ap.position.y=H-0.002; ap.castShadow=true; ap.receiveShadow=true; table.add(ap);
  // Base molding
  const sh3 = roundRect(XO+0.004, ZO+0.004, 0.035); sh3.holes.push(new THREE.Path(outerPath));
  const mo = new THREE.Mesh(extrudeDown(sh3, 0.022, 0.006), M.walnut); mo.position.y=H-0.15; mo.castShadow=true; table.add(mo);
}
// Cushions + rubber feather strip
CUSH.forEach((c,i)=>{
  const sh = new THREE.Shape(c.map(p=>new THREE.Vector2(p[0],p[1])));
  const bev=0.006;
  const m = new THREE.Mesh(extrudeDown(sh, 0.044-bev*2, bev), M.clothCush);
  m.name='Cushion_0'+(i+1); m.position.y=H+0.040-bev+0.002; m.castShadow=true; m.receiveShadow=true; table.add(m);
  // feather strip along the back
  const a=c[3], b=c[2]; const len=Math.hypot(b[0]-a[0],b[1]-a[1]);
  const fs = new THREE.Mesh(new THREE.BoxGeometry(len,0.004,0.006), M.rubber);
  fs.position.set((a[0]+b[0])/2, RAIL_TOP+0.0005, (a[1]+b[1])/2);
  const dir=Math.atan2(b[1]-a[1], b[0]-a[0]); fs.rotation.y=-dir;
  const nx=-(b[1]-a[1])/len, nz=(b[0]-a[0])/len; // shift slightly toward the cushion
  const sgn = (nx*(-a[0])+nz*(-a[1]))>0?1:-1; fs.position.x+=nx*sgn*0.003; fs.position.z+=nz*sgn*0.003;
  table.add(fs);
});
// Pockets: leather cups, rim and stitching
{
  const stitchGeo = new THREE.BoxGeometry(0.0055,0.0012,0.0014);
  const stitchesPerPocket = 34;
  const stitches = new THREE.InstancedMesh(stitchGeo, M.thread, PK.length*stitchesPerPocket);
  let si=0; const dummy=new THREE.Object3D();
  PK.forEach((p,i)=>{
    const grp=new THREE.Group(); grp.name='Pocket_0'+(i+1); grp.position.set(p.x,0,p.z); table.add(grp);
    // cup (lathe)
    const prof=[]; const top=H-0.002, bot=H-0.12;
    for(let k=0;k<=14;k++){ const t=k/14; const y=top+(bot-top)*t; const rr=(p.r-0.003)*(1-0.32*Math.pow(t,2.2)); prof.push(new THREE.Vector2(rr,y)); }
    prof.push(new THREE.Vector2(0.0, bot-0.004));
    const cup=new THREE.Mesh(new THREE.LatheGeometry(prof,40), M.leatherIn); grp.add(cup);
    // leather drape over the rail cut (arc)
    const a1=p.a1outer, a2=p.a2outer;
    // leather liner on the wooden wall of the cut, from cloth level to rail top
    const liner=new THREE.Mesh(new THREE.CylinderGeometry(p.r-0.0006, p.r-0.0006, RAIL_TOP-H+0.004, 40, 1, true, -a2+Math.PI/2, a2-a1), M.leather);
    liner.position.y=(RAIL_TOP+H)/2-0.002; grp.add(liner);
    const rim=new THREE.Mesh(new THREE.TorusGeometry(p.r+0.002,0.0085,12,48,a2-a1), M.leather);
    rim.rotation.set(Math.PI/2,0,a1); rim.scale.set(1,1,0.55); rim.position.y=RAIL_TOP+0.0005; rim.castShadow=true; grp.add(rim);
    // outer leather cap block behind pocket
    const capR = p.r+0.016;
    const cap=new THREE.Mesh(new THREE.CylinderGeometry(capR, capR, 0.012, 40, 1, true, -a2+Math.PI/2, a2-a1), M.leather);
    cap.position.y=RAIL_TOP-0.006; grp.add(cap);
    // stitching dashes following the rim
    for(let k=0;k<stitchesPerPocket;k++){
      const a=a1+(a2-a1)*(k+0.5)/stitchesPerPocket; const rr=p.r+0.0105;
      dummy.position.set(p.x+Math.cos(a)*rr, RAIL_TOP+0.0042, p.z+Math.sin(a)*rr);
      dummy.rotation.set(0,-a-Math.PI/2,0); dummy.updateMatrix(); stitches.setMatrixAt(si++, dummy.matrix);
    }
  });
  stitches.count=si; table.add(stitches);
}
// Diamond_Sights
{
  const ds=new THREE.Shape(); const a=0.011, b=0.0055;
  ds.moveTo(a,0); ds.lineTo(0,b); ds.lineTo(-a,0); ds.lineTo(0,-b); ds.lineTo(a,0);
  const geo=new THREE.ShapeGeometry(ds);
  geo.rotateX(-Math.PI/2);
  const pos=[];
  const zr=(ZI+ZO)/2, xr=(XI+XO)/2;
  for(let k=1;k<8;k++){ if(k===4) continue; const x=-L+k*(2*L/8); pos.push([x,zr,0],[x,-zr,0]); }
  for(let k=1;k<4;k++){ const z=-W+k*(2*W/4); pos.push([xr,z,Math.PI/2],[-xr,z,Math.PI/2]); }
  const inst=new THREE.InstancedMesh(geo, M.spot, pos.length); inst.name='Diamond_Sights';
  const d=new THREE.Object3D();
  pos.forEach((p,i)=>{ d.position.set(p[0],RAIL_TOP+0.0004,p[1]); d.rotation.set(0,p[2],0); d.updateMatrix(); inst.setMatrixAt(i,d.matrix); });
  table.add(inst);
}
// Legs: black X frame at each end
{
  const h = H-0.168, a = 0.40, w = 0.12, t = 0.075;
  [-1,1].forEach((end,i)=>{
    const leg=new THREE.Group(); leg.name='Leg_X_0'+(i+1); leg.position.x=end*(XO-0.30); table.add(leg);
    [-1,1].forEach(m=>{
      const sh=new THREE.Shape();
      sh.moveTo(-m*a-w/2,0); sh.lineTo(-m*a+w/2,0); sh.lineTo(m*a+w/2,h); sh.lineTo(m*a-w/2,h); sh.closePath();
      const th=t+(m>0?0.001:0);
      const geo=new THREE.ExtrudeGeometry(sh,{depth:th,bevelEnabled:false}); geo.translate(0,0,-th/2); geo.rotateY(Math.PI/2);
      const beam=new THREE.Mesh(geo, M.legBlack); beam.castShadow=true; beam.receiveShadow=true; leg.add(beam);
    });
  });
  const bottom=new THREE.Mesh(new THREE.BoxGeometry(2*XO-0.04,0.016,2*ZO-0.04), M.walnut);
  bottom.name='Cabinet_Bottom'; bottom.position.y=H-0.16; bottom.castShadow=true; table.add(bottom);
}

/* ───────────── Room & lighting ───────────── */
{
  const fl=new THREE.Mesh(new THREE.PlaneGeometry(30,30), M.floor); fl.rotation.x=-Math.PI/2; fl.receiveShadow=true; scene.add(fl);
  const rug=new THREE.Mesh(new THREE.PlaneGeometry(4.2,3.1), M.rug); rug.rotation.x=-Math.PI/2; rug.position.y=0.003; rug.receiveShadow=true; scene.add(rug);
  const room=new THREE.Mesh(new THREE.BoxGeometry(12,4.2,10), M.wall); room.material.side=THREE.BackSide; room.position.y=2.1; scene.add(room);
  // hanging lamp
  const lamp=new THREE.Group(); lamp.position.y=H+1.02; scene.add(lamp); window.__lamp=lamp;
  const rod=new THREE.Mesh(new THREE.CylinderGeometry(0.005,0.005,3,8), M.legBlack); rod.position.y=1.5; lamp.add(rod);
  const glowMat=new THREE.MeshBasicMaterial({color:0xfff1d6});
  const shadeMat=flat({color:0x111111, side:THREE.DoubleSide});
  const shade=new THREE.Mesh(new THREE.CylinderGeometry(0.1,0.26,0.18,32,1,true), shadeMat); shade.position.y=-0.08; lamp.add(shade);
  const glow=new THREE.Mesh(new THREE.CircleGeometry(0.23,32), glowMat); glow.rotation.x=Math.PI/2; glow.position.y=-0.16; lamp.add(glow);
  const sp=new THREE.SpotLight(0xfff0d8, 1.25, 7, 1.25, 0.7, 1.3);
  sp.position.set(0, H+0.95, 0); sp.target.position.set(0, 0, 0); scene.add(sp); scene.add(sp.target);
  scene.add(new THREE.HemisphereLight(0xffe9cc, 0x2a2119, 0.42));   // soft fill, very cheap
}

/* ───────────── Pre-drawn soft shadows ───────────── */
function softShadow(w,d,x,z,rot,opacity){
  const c=document.createElement('canvas'); c.width=c.height=128; const k=c.getContext('2d');
  k.shadowColor='rgba(0,0,0,1)'; k.shadowBlur=22; k.shadowOffsetX=200; k.fillStyle='#000';
  k.fillRect(-200+24,24,80,80);   // only the blurred copy lands on the canvas
  const geo=new THREE.PlaneGeometry(w*1.6,d*1.6); geo.rotateX(-Math.PI/2);
  const m=new THREE.Mesh(geo, new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c), transparent:true, opacity, depthWrite:false}));
  m.position.set(x,0.006,z); m.rotation.y=rot; m.renderOrder=1; scene.add(m);
}
softShadow(2.13,1.22,0,0,0,0.6);                                                   // table
for(const e of [-1,1]) softShadow(0.12,1.04,e*(2.13/2-0.30),0,0,0.7);              // X legs

/* ───────────── Balls ───────────── */
const BALL_COL = {1:'#f2b705',2:'#1d43a6',3:'#c8102e',4:'#4b2a7f',5:'#e8601c',6:'#0d6b3a',7:'#7c1527',8:'#111111'};
function ballCol(n){ return BALL_COL[n>8?n-8:n]; }
function ballTexture(n){
  const c=document.createElement('canvas'); c.width=1024; c.height=512; const x=c.getContext('2d');
  const ivory='#f4f0e6';
  if(n===0){ x.fillStyle=ivory; x.fillRect(0,0,1024,512); x.fillStyle='#c0262d'; for(const cx of [256,768]){ x.beginPath(); x.arc(cx,256,9,0,7); x.fill(); } }
  else if(n<=8){ x.fillStyle=ballCol(n); x.fillRect(0,0,1024,512); }
  else { x.fillStyle=ivory; x.fillRect(0,0,1024,512); x.fillStyle=ballCol(n); x.fillRect(0,512*0.27,1024,512*0.46); }
  if(n>0){
    for(const cx of [256,768]){
      x.fillStyle=ivory; x.beginPath(); x.arc(cx,256,74,0,7); x.fill();
      x.fillStyle='#141414'; x.font='700 '+(n>9?78:92)+'px "Manrope", "Helvetica Neue", Arial, sans-serif'; x.textAlign='center'; x.textBaseline='middle';
      x.fillText(String(n), cx, 262);
      if(n===6||n===9){ x.fillRect(cx-22,312,44,7); }
    }
  }
  const t=new THREE.CanvasTexture(c); t.encoding=THREE.sRGBEncoding; t.anisotropy=maxAniso; return t;
}
const ballGeo=new THREE.SphereGeometry(R,31,25);
const shadowGeo=new THREE.PlaneGeometry(R*3.1,R*3.1); shadowGeo.rotateX(-Math.PI/2);
const shadowMat=new THREE.MeshBasicMaterial({map:shadowTex, transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-2});
const balls=[];
for(let n=0;n<16;n++){
  const mat=new THREE.MeshPhongMaterial({map:ballTexture(n), specular:0x666666, shininess:90});
  const mesh=new THREE.Mesh(ballGeo, mat); mesh.castShadow=true; scene.add(mesh);
  const sh=new THREE.Mesh(shadowGeo, shadowMat); sh.renderOrder=1; scene.add(sh);
  balls.push({n, x:0,z:0, vx:0,vz:0, wx:0,wy:0,wz:0, on:true, fall:null, mesh, sh});
}
const cue=balls[0];
function group(n){ return n===0?'cue':n===8?'eight':n<8?'solids':'stripes'; }


/* ───────────── WWE-style steel barricade ring ───────────── */
{
  const padMat=flat({color:0x070707});
  const bodyMat=flat({color:0x0f0f0f});
  const frameMat=flat({color:0x25282b});
  function panel(w){
    const g=new THREE.Group();
    const add=(geo,mat,x,y,z)=>{const m=new THREE.Mesh(geo,mat); m.position.set(x,y,z); m.castShadow=true; m.receiveShadow=true; g.add(m); return m};
    add(new THREE.BoxGeometry(w-0.08,0.74,0.045),bodyMat,0,0.52,0);                 // body plate
    const pad=new THREE.Mesh(new THREE.CylinderGeometry(0.065,0.065,w-0.02,20),padMat); pad.rotation.z=Math.PI/2; pad.position.set(0,0.98,0); pad.castShadow=true; g.add(pad);   // padded top
    add(new THREE.BoxGeometry(w-0.02,0.05,0.07),frameMat,0,0.12,0);                 // lower steel rail
    for(const sx of [-1,1]){
      add(new THREE.BoxGeometry(0.05,1.0,0.07),frameMat,sx*(w/2-0.025),0.5,0);       // posts
      add(new THREE.BoxGeometry(0.05,0.04,0.7),frameMat,sx*(w/2-0.025),0.02,0);      // floor stabiliser feet
    }
    return g;
  }
  const hx=2.6, hz=1.9, ring=new THREE.Group(); ring.name='Barricade'; scene.add(ring);
  function side(n,len,cx,cz,rotY,axis){
    const w=len/n;
    for(let i=0;i<n;i++){const o=-len/2+w*(i+0.5),p=panel(w-0.005);
      p.position.set(axis==='x'?cx+o:cx,0,axis==='x'?cz:cz+o); p.rotation.y=rotY; ring.add(p)}
  }
  side(1,2*hx,0,hz,0,'x'); side(1,2*hx,0,-hz,Math.PI,'x');
  side(1,2*hz-0.12,hx,0,Math.PI/2,'z'); side(1,2*hz-0.12,-hx,0,-Math.PI/2,'z');
  for(const m of [-1,1]){ softShadow(2*hx,0.12,0,m*hz,0,0.55); softShadow(0.12,2*hz-0.12,m*hx,0,0,0.55); }
}
/* ───────────── Corner banners: 3.5 ft wide x 6 ft tall ───────────── */
{
  const BW=1.0668, BH=1.8288;
  const c=document.createElement('canvas'); c.width=896; c.height=1536; const x=c.getContext('2d');
  x.fillStyle='#0e0e0f'; x.fillRect(0,0,896,1536);
  x.fillStyle='#c4161c'; x.beginPath(); x.moveTo(0,1010); x.lineTo(896,870); x.lineTo(896,1190); x.lineTo(0,1330); x.closePath(); x.fill();
  x.textAlign='center'; x.textBaseline='middle'; x.fillStyle='#f4f4f4';
  x.font='italic 900 300px Impact, "Arial Black", sans-serif';
  x.fillText('CUE',448,380,780); x.fillText('CONTROL',448,690,800);
  const tex=new THREE.CanvasTexture(c); tex.encoding=THREE.sRGBEncoding; tex.anisotropy=maxAniso;
  const face=flat({map:tex, color:0xd0d0d0});
  const back=flat({color:0x0b0b0b});
  const metal=flat({color:0x25282b});
  [[1,1],[1,-1],[-1,1],[-1,-1]].forEach((s,i)=>{
    const g=new THREE.Group(); g.name='Banner_0'+(i+1);
    g.position.set(s[0]*2.14, 0, s[1]*1.44); g.rotation.y=Math.atan2(-s[0],-s[1]); scene.add(g);
    const body=new THREE.Mesh(new THREE.BoxGeometry(BW,BH,0.012), back); body.position.y=0.03+BH/2; body.castShadow=true; g.add(body);
    const f=new THREE.Mesh(new THREE.PlaneGeometry(BW,BH), face); f.position.set(0,0.03+BH/2,0.0065); g.add(f);
    softShadow(BW,0.2,s[0]*2.14,s[1]*1.44,g.rotation.y,0.55);
    const base=new THREE.Mesh(new THREE.BoxGeometry(BW+0.04,0.03,0.22), metal); base.position.y=0.015; g.add(base);
  });
}
/* ───────────── Game ───────────── */
const $=id=>document.getElementById(id);
const GR=window.Pool;
let G=null, vsCpu=true, aim=0, power=0.6, view='top', dirty=true, cpuTimer=0, last=0, acc=0;
const invalidate=()=>{dirty=true};
const lamp=window.__lamp; lamp.visible=false;
const guideMat=new THREE.LineBasicMaterial({color:0xffffff, transparent:true, opacity:0.75});
const guideGeo=new THREE.BufferGeometry(); guideGeo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(12),3));
const guide=new THREE.LineSegments(guideGeo,guideMat); guide.frustumCulled=false; scene.add(guide);
const ghost=new THREE.Mesh(new THREE.RingGeometry(R*0.82,R,24), new THREE.MeshBasicMaterial({color:0xffffff, side:THREE.DoubleSide})); ghost.rotation.x=-Math.PI/2; scene.add(ghost);
const stick=new THREE.Group(); scene.add(stick);
const shaft=new THREE.Mesh(new THREE.CylinderGeometry(0.006,0.013,1.2,12), new THREE.MeshBasicMaterial({color:0xc9a36a})); shaft.rotation.z=Math.PI/2; shaft.position.x=-0.6; stick.add(shaft);

const human=()=>G&&!G.moving&&G.winner===null&&!(vsCpu&&G.turn===1);
function sync(){
  for(const b of balls){ const s=G.balls[b.n]; b.mesh.visible=b.sh.visible=s.on; b.mesh.position.set(s.x,H+R,s.z); b.sh.position.set(s.x,H+0.0008,s.z); }
}
function drawAim(){
  const show=human(); guide.visible=ghost.visible=stick.visible=show; if(!show) return;
  const c=G.balls[0], dx=Math.cos(aim), dz=Math.sin(aim);
  let t=3, hit=null;
  for(const b of G.balls){ if(!b.on||b.n===0) continue; const rx=b.x-c.x, rz=b.z-c.z, p=rx*dx+rz*dz, q=rx*rx+rz*rz-p*p, m=4*R*R; if(p>0&&q<m){ const d=p-Math.sqrt(m-q); if(d<t){t=d;hit=b;} } }
  if(dx) t=Math.min(t,((dx>0?GR.L-R:-GR.L+R)-c.x)/dx); if(dz) t=Math.min(t,((dz>0?GR.W-R:-GR.W+R)-c.z)/dz);
  t=Math.max(t,0); const gx=c.x+dx*t, gz=c.z+dz*t, y=H+R, a=guideGeo.attributes.position;
  let ex=gx, ez=gz; if(hit&&Math.hypot(hit.x-gx,hit.z-gz)<2.1*R){ ex=hit.x+(hit.x-gx)*3.5; ez=hit.z+(hit.z-gz)*3.5; }
  const o=(ex===gx&&ez===gz)?null:hit;
  a.setXYZ(0,c.x,y,c.z); a.setXYZ(1,gx,y,gz); a.setXYZ(2,o?o.x:gx,y,o?o.z:gz); a.setXYZ(3,ex,y,ez); a.needsUpdate=true;
  ghost.position.set(gx,y,gz);
  const back=R+0.015+power*0.16; stick.position.set(c.x-dx*back,y+0.012,c.z-dz*back); stick.rotation.set(0,-aim,-0.055,'YXZ');
}
function frameCamera(){
  const tan=Math.tan(camera.fov*Math.PI/360);
  if(view==='top'){
    const portrait=camera.aspect<1, hx=portrait?0.78:1.22, hz=portrait?1.35:0.86;
    const d=Math.max(hz/tan, hx/(tan*camera.aspect));
    camera.up.set(portrait?1:0,0,portrait?0:-1); camera.position.set(0,H+d,0); camera.lookAt(0,H,0);
  } else {
    const c=G.balls[0].on?G.balls[0]:{x:0,z:0}; camera.up.set(0,1,0);
    camera.position.set(c.x-Math.cos(aim)*1.15, H+0.8, c.z-Math.sin(aim)*1.15);
    camera.lookAt(c.x+Math.cos(aim)*0.35, H, c.z+Math.sin(aim)*0.35);
  }
}
function hud(){
  const nm=i=>(vsCpu&&i===1)?'Computer':(vsCpu?'You':'Player '+(i+1));
  let m=G.msg; if(vsCpu) m=m.replace('Player 1 wins','You win').replace('Player 2','Computer').replace(/Player 1 (shoots|has)/,(a,v)=>'You '+(v==='has'?'have':'shoot')).replace('Player 1','You');
  $('msg').textContent=m;
  [0,1].forEach(i=>{ const e=$('p'+i); e.textContent=nm(i)+(G.groups[i]?' · '+G.groups[i]:''); e.className=(G.turn===i&&G.winner===null)?'on':''; });
  $('shoot').disabled=!human();
  $('hint').textContent=human()?(G.inHand?'Drag the cue ball to move it. Drag elsewhere to aim.':'Drag on the table to aim, set power, then Shoot.'):'';
}
function turnStart(){
  const t=G.targets()[0]; if(t) aim=Math.atan2(t.z-G.balls[0].z,t.x-G.balls[0].x);
  hud(); invalidate();
  clearTimeout(cpuTimer);
  if(vsCpu&&G.turn===1&&G.winner===null) cpuTimer=setTimeout(()=>{ const s=G.think(); if(G.inHand) G.place(s.x,s.z); aim=s.angle; power=s.power; G.shoot(s.angle,s.power); sync(); hud(); invalidate(); },900);
}
function start(cpu){ vsCpu=cpu; clearTimeout(cpuTimer); G=GR.create(); aim=0; for(const b of balls) b.mesh.rotation.set(Math.random()*6,Math.random()*6,Math.random()*6); $('menu').style.display='none'; sync(); turnStart(); aim=0; }
const ray=new THREE.Raycaster(), plane=new THREE.Plane(new THREE.Vector3(0,1,0),-(H+R)), pt=new THREE.Vector3();
let drag=null, lastX=0;
function point(e){ ray.setFromCamera({x:e.clientX/innerWidth*2-1, y:-(e.clientY/innerHeight)*2+1},camera); return ray.ray.intersectPlane(plane,pt); }
function move(e){
  if(!drag||!human()) return;
  if(drag==='turn'){ aim+=(e.clientX-lastX)*0.004; lastX=e.clientX; }
  else { const p=point(e); if(!p) return; const c=G.balls[0]; if(drag==='ball'){ G.place(p.x,p.z); sync(); } else aim=Math.atan2(p.z-c.z,p.x-c.x); }
  invalidate();
}
canvas.addEventListener('pointerdown',e=>{ if(!human()) return; canvas.setPointerCapture(e.pointerId); lastX=e.clientX;
  if(view!=='top') drag='turn'; else { const p=point(e), c=G.balls[0]; drag=(G.inHand&&p&&Math.hypot(p.x-c.x,p.z-c.z)<R*2.5)?'ball':'aim'; move(e); } });
canvas.addEventListener('pointermove',move);
for(const n of ['pointerup','pointercancel']) canvas.addEventListener(n,()=>{drag=null});
$('power').oninput=e=>{power=e.target.value/100; invalidate()};
$('left').onclick=()=>{aim-=0.004; invalidate()}; $('right').onclick=()=>{aim+=0.004; invalidate()};
$('shoot').onclick=()=>{ if(human()){ G.shoot(aim,power); hud(); invalidate(); } };
$('view').onclick=()=>{ view=view==='top'?'3d':'top'; invalidate(); };
$('new').onclick=()=>{ clearTimeout(cpuTimer); $('menu').style.display='flex'; };
$('cpu').onclick=()=>start(true); $('two').onclick=()=>start(false);
function resize(){ renderer.setSize(innerWidth,innerHeight,false); camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix(); invalidate(); }
addEventListener('resize',resize); document.addEventListener('visibilitychange',()=>{last=0; invalidate()});
const axis=new THREE.Vector3();
start(true); clearTimeout(cpuTimer); $('menu').style.display='flex'; resize();
(function loop(now){
  requestAnimationFrame(loop);
  const dt=last?Math.min((now-last)/1000,0.05):0; last=now||0;
  if(G.moving){
    acc+=dt; while(acc>=GR.DT&&G.moving){ G.step(); acc-=GR.DT; }
    for(const b of balls){ const s=G.balls[b.n], w=Math.hypot(s.wx,s.wz); if(s.on&&w>0.01) b.mesh.rotateOnWorldAxis(axis.set(s.wx/w,0,s.wz/w),w*dt); }
    sync(); dirty=true; if(!G.moving){ acc=0; turnStart(); }
  }
  if(dirty){ dirty=false; frameCamera(); drawAim(); renderer.render(scene,camera); }
})(0);
})();
