/* Cue Control: physics, 8-ball rules and computer player (no graphics here) */
(function(root){
'use strict';
const R=0.05715/2, L=1.83/2, W=0.915/2, XO=2.13/2, ZO=1.22/2, DC=0.04, XI=L+DC, ZI=W+DC;
const C=0.105/Math.SQRT2, S=0.115/2, g=9.81, MU_S=0.2, MU_R=0.011, E_BALL=0.94, E_RAIL=0.78, DT=1/480, MAXV=5.5;
const PK=[[0,-(W+0.052),0.042],[L+0.02,-(W+0.02),0.036],[L+0.02,W+0.02,0.036],[0,W+0.052,0.042],[-(L+0.02),W+0.02,0.036],[-(L+0.02),-(W+0.02),0.036]].map(p=>({x:p[0],z:p[1],cap:p[2]}));
const SEGS=[];
const cush=[];
for(const s of [-1,1]) for(const m of [-1,1]) cush.push([[m*S,s*W],[m*(L-C),s*W],[m*(L-C+DC*1.25),s*ZI],[m*(S-0.006),s*ZI]]);
for(const m of [-1,1]) cush.push([[m*L,-(W-C)],[m*L,W-C],[m*XI,W-C+DC*1.25],[m*XI,-(W-C+DC*1.25)]]);
for(const c of cush) SEGS.push([c[0],c[1]],[c[0],c[3]],[c[1],c[2]]);

const group=n=>n===0?'cue':n===8?'eight':n<8?'solids':'stripes';
function create(rand){
  rand=rand||Math.random;
  const G={balls:[],turn:0,groups:[null,null],isBreak:true,inHand:true,winner:null,moving:false,msg:'',shot:null,time:0};
  for(let n=0;n<16;n++) G.balls.push({n,x:0,z:0,vx:0,vz:0,wx:0,wz:0,on:true});
  const order=[1,9,2,10,8,3,11,4,12,5,13,6,14,7,15], dx=R*Math.sqrt(3)+0.0004, dz=2*R+0.0004; let k=0;
  for(let r=0;r<5;r++) for(let j=0;j<=r;j++){ const b=G.balls[order[k++]]; b.x=L/2+r*dx; b.z=(j-r/2)*dz; }
  G.balls[0].x=-L/2;
  G.msg='Player 1 to break';

  const free=(x,z,skip)=>G.balls.every(b=>!b.on||skip.includes(b.n)||Math.hypot(b.x-x,b.z-z)>2*R+0.0005);
  G.canPlace=(x,z)=>Math.abs(x)<=L-R&&Math.abs(z)<=W-R&&free(x,z,[0]);
  G.place=(x,z)=>{ if(!G.inHand||!G.canPlace(x,z)) return false; G.balls[0].x=x; G.balls[0].z=z; return true; };

  G.shoot=(angle,power)=>{
    if(G.moving||G.winner!==null) return false;
    const c=G.balls[0], v=0.25+Math.max(0,Math.min(1,power))*(MAXV-0.25);
    c.vx=Math.cos(angle)*v; c.vz=Math.sin(angle)*v; c.wx=c.wz=0;
    G.shot={first:null,potted:[],rail:false,cleared:G.cleared(G.turn)};
    G.moving=true; G.inHand=false; G.time=0; return true;
  };
  G.cleared=p=>!!G.groups[p]&&G.balls.every(b=>!b.on||group(b.n)!==G.groups[p]);

  function pot(b){ b.on=false; b.vx=b.vz=b.wx=b.wz=0; G.shot.potted.push(b.n); }
  G.step=()=>{
    if(!G.moving) return;
    G.time+=DT;
    for(const b of G.balls){
      if(!b.on) continue;
      const ux=b.vx+b.wz*R, uz=b.vz-b.wx*R, u=Math.hypot(ux,uz);
      if(u>1e-9){ // sliding: friction pulls the ball toward pure rolling
        const full=3.5*MU_S*g*DT, k=u>full?MU_S*g*DT/u:1/3.5, ax=-ux*k, az=-uz*k;
        b.vx+=ax; b.vz+=az; b.wx+=-az*2.5/R; b.wz+=ax*2.5/R;
      }
      if(Math.hypot(b.vx+b.wz*R,b.vz-b.wx*R)<1e-6){
        const v=Math.hypot(b.vx,b.vz), nv=Math.max(0,v-MU_R*g*DT*(v<0.08?4:1)), f=v>0?nv/v:0;
        b.vx*=f; b.vz*=f; b.wz=-b.vx/R; b.wx=b.vz/R;
      }
      b.x+=b.vx*DT; b.z+=b.vz*DT;
    }
    const bs=G.balls;
    for(let i=0;i<16;i++){ const a=bs[i]; if(!a.on) continue;
      for(let j=i+1;j<16;j++){ const b=bs[j]; if(!b.on) continue;
        const dx=b.x-a.x, dz=b.z-a.z, d2=dx*dx+dz*dz; if(d2>=4*R*R||d2===0) continue;
        const d=Math.sqrt(d2), nx=dx/d, nz=dz/d, push=(2*R-d)/2;
        a.x-=nx*push; a.z-=nz*push; b.x+=nx*push; b.z+=nz*push;
        const rv=(a.vx-b.vx)*nx+(a.vz-b.vz)*nz; if(rv<=0) continue;
        const J=rv*(1+E_BALL)/2; a.vx-=J*nx; a.vz-=J*nz; b.vx+=J*nx; b.vz+=J*nz;
        if(i===0&&G.shot.first===null) G.shot.first=b.n;
      }
    }
    for(const b of bs){
      if(!b.on) continue;
      if(PK.some(p=>Math.hypot(b.x-p.x,b.z-p.z)<p.cap)){ pot(b); continue; }
      for(const s of SEGS){
        const ax=s[0][0], az=s[0][1], ex=s[1][0]-ax, ez=s[1][1]-az;
        const t=Math.max(0,Math.min(1,((b.x-ax)*ex+(b.z-az)*ez)/(ex*ex+ez*ez)));
        const dx=b.x-ax-ex*t, dz=b.z-az-ez*t, d=Math.hypot(dx,dz); if(d>=R||d===0) continue;
        const nx=dx/d, nz=dz/d; b.x+=nx*(R-d); b.z+=nz*(R-d);
        const vn=b.vx*nx+b.vz*nz; if(vn>=0) continue;
        b.vx-=(1+E_RAIL)*vn*nx; b.vz-=(1+E_RAIL)*vn*nz; b.wx*=0.5; b.wz*=0.5;
        if(G.shot.first!==null) G.shot.rail=true;
      }
      if(Math.abs(b.x)>XI||Math.abs(b.z)>ZI) pot(b); // past the cushion line means it is in a pocket
    }
    if(G.time>30||bs.every(b=>!b.on||(Math.hypot(b.vx,b.vz)<0.004&&Math.hypot(b.vx+b.wz*R,b.vz-b.wx*R)<0.01))) finish();
  };

  function respot(b,x){ let d=0; while(d<2*L){ for(const px of [x+d,x-d]) if(Math.abs(px)<=L-R&&free(px,0,[b.n])){ b.x=px; b.z=0; b.on=true; return; } d+=0.005; } }
  function finish(){
    G.moving=false;
    for(const b of G.balls) b.vx=b.vz=b.wx=b.wz=0;
    const s=G.shot, p=G.turn, o=1-p, name=i=>'Player '+(i+1), mine=G.groups[p];
    const objects=s.potted.filter(n=>n!==0&&n!==8);
    let foul=null;
    if(s.potted.includes(0)) foul='Cue ball potted';
    else if(s.first===null) foul='No ball hit';
    else if(!G.isBreak&&mine&&group(s.first)!==(s.cleared?'eight':mine)) foul='Wrong ball hit first';
    else if(!G.isBreak&&!mine&&s.first===8) foul='8 ball hit first';
    else if(!s.potted.length&&!s.rail) foul='No cushion after contact';
    if(s.potted.includes(8)){
      if(G.isBreak) respot(G.balls[8],L/2);
      else { G.winner=(s.cleared&&!foul)?p:o; G.msg=name(G.winner)+' wins!'; return; }
    }
    let again=!foul&&(G.isBreak?s.potted.some(n=>n!==0):false);
    if(!foul&&!G.isBreak){
      if(!mine&&objects.length){ G.groups[p]=group(objects[0]); G.groups[o]=G.groups[p]==='solids'?'stripes':'solids'; }
      again=objects.some(n=>group(n)===G.groups[p]);
    }
    G.isBreak=false;
    if(!G.balls[0].on){ respot(G.balls[0],-L/2); }
    if(foul){ G.turn=o; G.inHand=true; G.msg=foul+'. '+name(o)+' has ball in hand'; }
    else { if(!again) G.turn=o; G.msg=name(G.turn)+(again?' shoots again':' to shoot'); }
  }

  /* computer player */
  const clear=(x1,z1,x2,z2,skip)=>{ const ex=x2-x1, ez=z2-z1, l=ex*ex+ez*ez||1;
    return G.balls.every(b=>{ if(!b.on||skip.includes(b.n)) return true; const t=Math.max(0,Math.min(1,((b.x-x1)*ex+(b.z-z1)*ez)/l)); return Math.hypot(b.x-x1-ex*t,b.z-z1-ez*t)>2*R*0.98; }); };
  G.targets=()=>{ const mine=G.groups[G.turn]; return G.balls.filter(b=>b.on&&b.n!==0&&(mine?group(b.n)===(G.cleared(G.turn)?'eight':mine):b.n!==8)); };
  G.think=()=>{
    const c=G.balls[0];
    if(G.isBreak) return {x:-L/2,z:0.02,angle:Math.atan2(-0.02,L)+(rand()-0.5)*0.02,power:0.95};
    let best=null;
    for(const t of G.targets()) for(let i=0;i<6;i++){
      const p=PK[i], side=i===0||i===3, px=side?0:Math.sign(p.x)*(L-0.005), pz=side?Math.sign(p.z)*(W+0.01):Math.sign(p.z)*(W-0.005);
      const d2=Math.hypot(px-t.x,pz-t.z), ux=(px-t.x)/d2, uz=(pz-t.z)/d2;
      if(side&&Math.abs(uz)<0.6) continue;
      const gx=t.x-ux*2*R, gz=t.z-uz*2*R;
      let cx=c.x, cz=c.z;
      if(G.inHand){ for(const back of [0.25,0.15,0.4]){ cx=gx-ux*back; cz=gz-uz*back; if(G.canPlace(cx,cz)) break; } if(!G.canPlace(cx,cz)) continue; }
      const d1=Math.hypot(gx-cx,gz-cz)||1e-6, cut=((gx-cx)*ux+(gz-cz)*uz)/d1;
      if(cut<0.35||!clear(cx,cz,gx,gz,[0,t.n])||!clear(t.x,t.z,px,pz,[0,t.n])) continue;
      const score=cut*cut/(0.4+d1+d2*1.5);
      if(!best||score>best.score) best={score,x:cx,z:cz,angle:Math.atan2(gz-cz,gx-cx),power:Math.min(0.9,0.12+(d1+d2/Math.max(cut,0.4))*0.13)};
    }
    if(!best){
      let list=G.targets(); const open=list.filter(t=>clear(c.x,c.z,t.x,t.z,[0,t.n])); if(open.length) list=open;
      const t=list[Math.floor(rand()*list.length)];
      let x=c.x,z=c.z; if(G.inHand){ for(let i=0;i<200&&!G.canPlace(x,z);i++){ x=(rand()-0.5)*1.6; z=(rand()-0.5)*0.8; } }
      best={x,z,angle:Math.atan2(t.z-z,t.x-x)+(rand()-0.5)*0.05,power:0.45};
    }
    best.angle+=(rand()-0.5)*0.018;
    return best;
  };
  return G;
}
const api={create,group,R,L,W,XI,ZI,DT,PK,SEGS};
if(typeof module!=='undefined') module.exports=api; else root.Pool=api;
})(this);
