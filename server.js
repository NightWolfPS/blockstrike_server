const http=require('http'),fs=require('fs'),{WebSocketServer}=require('ws');
const PORT=+process.env.PORT||8080,MIN=+process.env.MIN||2,MAX=10,ROUNDS=10;
// [x,z,ширина,глубина,низ,высота,тип]; уровень земли 0, дно траншей -3
const walls=(h,t)=>[[-38,0,1,57,0,h,t],[38,0,1,57,0,h,t],[0,-28,77,1,0,h,t],[0,28,77,1,0,h,t]];
const tunnel=(x,z,len)=>[[x,z-2,len,.5,0,2.4,'concrete'],[x,z+2,len,.5,0,2.4,'concrete'],[x,z,len,4.5,2.4,.5,'metal']];
const stairs=(x,z,dx,dz)=>[1,2,3,4,5].map(i=>[x+dx*(5.5-i),z+dz*(5.5-i),dx?1:4,dx?4:1,0,i*.5,'concrete']);
const deck=(x,z,w,d)=>[x,z,w,d,0,2.8,'concrete'],bridge=(x,z,w,d)=>[x,z,w,d,2.5,.3,'deck'],bar=(x,z,w,d)=>[x,z,w,d,2.8,1.1,'crate'];
// подземный тоннель: лестницы на обоих концах, середина перекрыта
let holes=[];
const trench=(x,z,len)=>{holes.push([x-len/2,x+len/2,z-2,z+2]);
 return [[x,z,len-10,4,-.4,.4,'metal'],...[1,2,3,4,5].flatMap(i=>[-1,1].map(s=>[x+s*(len/2-i+.5),z,1,4,-3,3-i*.5,'concrete']))]};
// земля до самых стен с вырезами под траншеи
const ground=()=>{
 const xs=[...new Set([-38.5,38.5,...holes.flatMap(h=>[h[0],h[1]])])].sort((a,b)=>a-b),zs=[...new Set([-28.5,28.5,...holes.flatMap(h=>[h[2],h[3]])])].sort((a,b)=>a-b),out=[];
 zs.slice(1).forEach((z1,j)=>{const z0=zs[j];let start=null;
  xs.forEach((x,i)=>{const open=i===xs.length-1||holes.some(h=>x>=h[0]&&x<h[1]&&z0>=h[2]&&z0<h[3]);
   if(!open&&start===null)start=x;
   if(open&&start!==null){out.push([(start+x)/2,(z0+z1)/2,x-start,z1-z0,-3,3,'ground']);start=null}})});
 holes=[];return out;
};
const mirror=l=>[...l,...l.map(([x,...r])=>[-x,...r])],turn=l=>[...l,...l.map(([x,z,...r])=>[-x,-z,...r])];
// город: центр с мостом, север наверху, юг под землёй
const city=[...walls(6,'brick'),...mirror([
 [-20,-10,10,1,0,3.5,'brick'],[-20,10,10,1,0,3.5,'brick'],[-9,-10,4,1,0,3.5,'brick'],[-9,10,4,1,0,3.5,'brick'],
 ...stairs(-5,0,-1,0),...stairs(-4,-19,-1,0),...tunnel(-19,-24.5,12),bar(-3.25,-4.75,3.5,.5),bar(-3.25,4.75,3.5,.5),bar(-4.75,-3.5,.5,3),bar(-4.75,3.5,.5,3),
 [-26,-18,6,7,0,5,'brick'],[-26,19,6,6,0,5,'plaster'],[-29,0,1,6,0,2.2,'brick'],[-18,0,2,4,0,1.4,'crate'],[-14,-5,2,2,0,1.2,'crate'],[-14,5,2,2,0,1.2,'crate'],[-18,-16,4,2,0,1.8,'metal'],[-18,25,4,2,0,1.5,'crate'],[-18,14,2,2,0,1.3,'crate'],[-6,25,3,1,0,1.2,'concrete']]),
 deck(0,0,10,10),deck(0,-19,8,6),bridge(0,-10.5,3,11),bar(0,-21.75,8,.5),bar(0,4.75,3,.5),[0,0,2,2,2.8,1.2,'crate'],...trench(0,19,30),...ground()];
// склад: три линии между стеллажами, траншея в центре под мостком
const depot=[...walls(8,'wall'),...turn([
 [-20,-10,10,1.5,0,3,'rack'],[-20,10,10,1.5,0,3,'rack'],[-9,-10,6,1.5,0,3,'rack'],[-9,10,6,1.5,0,3,'rack'],
 ...stairs(-7,-23,-1,0),...stairs(-7,23,-1,0),bar(-4.5,-19.25,5,.5),bar(4.5,-19.25,5,.5),bar(-1,-6,1,.5),
 [-4,-5,2.5,6,0,2.4,'container'],[-19,0,1,5,0,2.2,'container'],[-18,-19,2,4,0,1.5,'crate'],[-28,-19,3,3,0,1.5,'crate'],[-19,23,4,2,0,1.2,'crate'],[-28,18,2,2,0,2.4,'crate'],[-24,5,2,2,0,1.2,'crate'],[-16,-5,2,2,0,1.3,'crate']]),
 deck(0,-23,14,8),deck(0,23,14,8),bridge(0,0,3,38),...trench(0,0,26),...ground()];
const MAPS=[{theme:'city',boxes:city},{theme:'warehouse',boxes:depot}];let mapNo=0;
const BOMB={theme:'bomb',site:[10,0,-14],boxes:[...walls(6,'brick'),
 ...[[-20,-6,12],[-4,-6,8],[18,-6,10],[-18,10,12],[0,10,10],[20,10,12]].map(([x,z,w])=>[x,z,w,1,0,4,x>8?'plaster':'concrete']),
 deck(-10,2,6,6),deck(8,2,6,6),bridge(-1,2,12,3),...stairs(-13,2,-1,0),...stairs(11,2,1,0),...[-10,8].flatMap(x=>[bar(x,-.75,6,.5),bar(x,4.75,6,.5)]),
 deck(20,-20,6,8),...stairs(20,-16,0,1),bar(17.25,-20,.5,8),
 [-24,-20,7,7,0,5,'metal'],[29,-21,6,7,0,5,'brick'],[14,-18,1,4,0,2.2,'container'],[7,-10,3,1,0,1.2,'concrete'],[28,4,2,6,0,2.6,'container'],[-26,6,2,5,0,2.6,'container'],
 ...[[7,-17],[13,-11],[-22,-12],[-30,14],[-18,16],[-4,-14],[0,-18],[26,-2],[30,-13],[24,18],[22,-1],[3,25],[-22,23],[-2,15]].map(([x,z])=>[x,z,2,2,0,1.3,'crate']),
 ...trench(-6,-24,24),...trench(2,19,28),...ground()]};
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
// бомба и набор выпадают вперёд по взгляду, но не внутрь стен
function drop(r,p){
 for(const k of ['bomb','kit']){
  if(!p[k])continue;p[k]=false;
  const under=(x,z)=>r.map.boxes.filter(([bx,bz,w,d])=>Math.abs(x-bx)<w/2&&Math.abs(z-bz)<d/2);
  let x=p.pos[0]-Math.sin(p.yaw)*1.5,z=p.pos[2]-Math.cos(p.yaw)*1.5;
  if(under(x,z).some(b=>b[4]+b[5]>p.pos[1]+.6&&b[4]<p.pos[1]+1.8)){x=p.pos[0];z=p.pos[2]}
  r.items[k]=[x,Math.max(-3,...under(x,z).map(b=>b[4]+b[5]).filter(h=>h<=p.pos[1]+.6)),z];
 }
}
function bombTick(r,now){
 for(const [k,t] of [['bomb',0],['kit',1]]){
  const q=r.items[k]&&r.players.find(q=>q.hp>0&&q.team===t&&dist(q.pos,r.items[k])<1.3);
  if(q){q[k]=true;r.items[k]=null}
 }
 for(const p of r.players){
  const act=p.hp>0&&p.use&&now-p.walk>150&&(p.team?r.planted&&dist(p.pos,r.planted)<2:p.bomb&&!r.planted&&dist(p.pos,r.map.site)<3.5);
  if(!act){p.since=0;continue}
  p.since=p.since||now;p.prog=(now-p.since)/(p.team&&!p.kit?8000:4000);
  if(p.prog<1)continue;
  if(p.team)return endRound(r,1,'Бомба разминирована');
  p.bomb=false;p.since=0;r.planted=[...p.pos];r.until=now+40000;
 }
 const alive=t=>team(r,t).some(p=>p.hp>0);
 if(!alive(1))endRound(r,0);
 else if(r.planted){if(now>r.until)endRound(r,0,'Бомба взорвалась')}
 else if(!alive(0))endRound(r,1);
 else if(now>r.until)endRound(r,1,'Время вышло');
}
const RES=()=>({rifle:60,pistol:24});
const SPREAD={rifle:[.01,.008],pistol:[.006,.02]};
// разброс: базовый, плюс отдача от очереди, плюс движение
function spread(p,now){const s=SPREAD[p.w];return s?s[0]+Math.max(0,p.bloom-(now-p.shot)*.00004)+(now-p.walk<150?.035:0):0}
const W={rifle:{dmg:24,rate:100,mag:30,reload:2000,range:100},pistol:{dmg:34,rate:300,mag:12,reload:1400,range:80},knife:{dmg:55,rate:550,range:2.5}};
const rooms=new Set();let nextId=1;
const send=(p,m)=>p.ws.readyState===1&&p.ws.send(JSON.stringify(m));
const all=(r,m)=>r.players.forEach(p=>send(p,m));
const team=(r,t)=>r.players.filter(p=>p.team===t);
const stats=r=>r.players.map(p=>({name:p.name,team:p.team,k:p.k,d:p.d,dmg:p.dmg}));
const ammo=()=>({rifle:30,pistol:12});

function join(p,mode){
 let r=[...rooms].find(r=>r.mode===mode&&r.players.length<MAX);
 if(!r){r={players:[],round:0,score:[0,0],phase:'wait',until:0,mode,items:{},planted:null,map:mode==='bomb'?BOMB:MAPS[mapNo++%MAPS.length]};rooms.add(r)}
 p.team=team(r,0).length<=team(r,1).length?0:1;
 Object.assign(p,{room:r,k:0,d:0,dmg:0,hp:0,pos:[0,0,0],yaw:0,w:'rifle',ammo:ammo(),res:RES(),next:0,rel:0,bloom:0,shot:0,walk:0});
 r.players.push(p);send(p,{t:'joined',id:p.id,team:p.team,map:r.map});
}
function startRound(r){
 // выравниваем команды
 for(const t of [0,1])while(team(r,t).length>team(r,1-t).length+1)team(r,t).pop().team=1-t;
 r.round++;r.phase='freeze';r.items={};r.planted=null;r.until=Date.now()+3000;
 const n=[0,0];
 for(const p of r.players){
  const i=n[p.team]++;
  Object.assign(p,{bomb:false,kit:false,since:0,use:false,hp:100,pos:[p.team?34:-34,0,(i-2)*3],yaw:p.team?Math.PI/2:-Math.PI/2,ammo:ammo(),res:RES(),rel:0,bloom:0,moved:Date.now()});
  send(p,{t:'spawn',pos:p.pos,yaw:p.yaw,team:p.team});
 }
 if(r.mode==='bomb')for(const [k,t] of [['bomb',0],['kit',1]]){const l=team(r,t);if(l.length)l[Math.random()*l.length|0][k]=true}
}
function endRound(r,win,why){
 if(win>=0)r.score[win]++;
 const final=r.round>=ROUNDS||!team(r,0).length||!team(r,1).length;
 all(r,{t:final?'matchEnd':'roundEnd',win,why,score:r.score,round:r.round,stats:stats(r)});
 if(final){rooms.delete(r);r.players.forEach(p=>p.room=null)}
 else{r.phase='end';r.until=Date.now()+6000}
}
// пересечение луча с коробкой
function ray(o,d,min,max){
 let a=0,b=1e9;
 for(let i=0;i<3;i++){
  let u=(min[i]-o[i])/(d[i]||1e-9),v=(max[i]-o[i])/(d[i]||1e-9);
  if(u>v)[u,v]=[v,u];a=Math.max(a,u);b=Math.min(b,v);
 }
 return a<=b?a:1e9;
}
function fire(p,d){
 const r=p.room,w=W[p.w],now=Date.now();
 if(r.phase!=='live'||p.hp<=0||now<p.next||now<p.rel||!Array.isArray(d))return;
 const len=Math.hypot(...d);if(!(len>0))return;d=d.map(v=>v/len);
 if(w.mag){if(p.ammo[p.w]<=0)return;p.ammo[p.w]--}
 p.next=now+w.rate-25;
 const s=spread(p,now);
 if(SPREAD[p.w]){p.bloom=Math.min(.05,Math.max(0,p.bloom-(now-p.shot)*.00004)+SPREAD[p.w][1]);p.shot=now}
 d=d.map(v=>v+(Math.random()*2-1)*s);const l2=Math.hypot(...d);d=d.map(v=>v/l2);
 const o=[p.pos[0],p.pos[1]+1.6,p.pos[2]];
 let best=w.range,hit=null,head=false;
 for(const [x,z,bw,bd,y,h] of r.map.boxes)best=Math.min(best,ray(o,d,[x-bw/2,y,z-bd/2],[x+bw/2,y+h,z+bd/2]));
 for(const q of r.players){
  if(q.team===p.team||q.hp<=0)continue;
  const [x,y,z]=q.pos;
  for(const [s,lo,hi,isHead] of [[.45,0,1.4,false],[.28,1.4,1.9,true]]){
   const t=ray(o,d,[x-s,y+lo,z-s],[x+s,y+hi,z+s]);
   if(t<best){best=t;hit=q;head=isHead}
  }
 }
 all(r,{t:'shot',id:p.id,w:p.w,from:o,to:o.map((v,i)=>v+d[i]*best)});
 if(!hit)return;
 const dmg=Math.min(hit.hp,w.dmg*(head?2:1));
 hit.hp-=dmg;p.dmg+=dmg;send(p,{t:'hit',head});send(hit,{t:'hurt'});
 if(!hit.hp){drop(r,hit);p.k++;hit.d++;all(r,{t:'kill',a:p.name,b:hit.name,w:p.w,head})}
}
setInterval(()=>{
 const now=Date.now();
 for(const r of rooms){
  if(!r.players.length){rooms.delete(r);continue}
  if(r.phase==='wait'){
   if(r.players.length<MIN)r.until=0;
   else if(!r.until)r.until=now+8000;
   else if(now>r.until)startRound(r);
  }else if(r.phase==='freeze'&&now>r.until){r.phase='live';r.until=now+180000}
  else if(r.phase==='live'&&r.mode==='bomb')bombTick(r,now);
  else if(r.phase==='live'){
   const alive=[0,1].map(t=>team(r,t).filter(p=>p.hp>0));
   if(!alive[0].length||!alive[1].length||now>r.until){
    // по таймеру: больше живых, затем больше здоровья
    const s=alive.map(a=>a.length*1000+a.reduce((n,p)=>n+p.hp,0));
    endRound(r,s[0]===s[1]?-1:s[0]>s[1]?0:1);
   }
  }else if(r.phase==='end'&&now>r.until)startRound(r);
  for(const p of r.players){
   if(p.rel&&now>=p.rel){const k=p.relW,n=Math.min(W[k].mag-p.ammo[k],p.res[k]);p.ammo[k]+=n;p.res[k]-=n;p.rel=0}
   send(p,{t:'state',b:{mine:p.bomb,kit:p.kit,prog:p.since?p.prog:0,items:r.items,planted:r.planted},phase:r.phase,time:r.until?Math.max(0,Math.ceil((r.until-now)/1000)):0,round:r.round,score:r.score,hp:p.hp,ammo:p.ammo,res:p.res,spread:spread(p,now),reloading:!!p.rel,
    players:r.players.map(q=>({id:q.id,name:q.name,team:q.team,pos:q.pos,yaw:q.yaw,hp:q.hp,w:q.w,quiet:q.quiet,k:q.k,d:q.d}))});
  }
 }
},50);
const server=http.createServer((q,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');fs.createReadStream(__dirname+'/public/index.html').pipe(res)});
new WebSocketServer({server,maxPayload:2048}).on('connection',ws=>{
 const p={ws,id:nextId++,room:null};
 ws.on('error',()=>{});
 ws.on('message',raw=>{
  let m;try{m=JSON.parse(raw)}catch{return}
  if(!m)return;
  if(m.t==='join'&&!p.room){p.name=String(m.name).replace(/[<>&"]/g,'').trim().slice(0,16)||'Игрок'+p.id;return join(p,m.mode==='bomb'?'bomb':'tdm')}
  const r=p.room;if(!r)return;
  if(m.t==='pos'&&p.hp>0&&Array.isArray(m.p)&&m.p.length===3&&m.p.every(Number.isFinite)){
   const now=Date.now(),lim=(now-p.moved)/1000*10+1;
   p.yaw=+m.yaw||0;p.use=!!m.use;p.quiet=!!m.q;if(W[m.w]&&m.w!==p.w){p.w=m.w;p.rel=0}
   if(r.phase==='freeze')return;
   if(Math.hypot(m.p[0]-p.pos[0],m.p[2]-p.pos[2])>lim)return send(p,{t:'fix',pos:p.pos});
   if(Math.hypot(...m.p.map((v,i)=>v-p.pos[i]))>.05)p.walk=now;
   p.pos=m.p;p.moved=now;
  }
  if(m.t==='sfx'&&p.hp>0&&(m.s==='jump'||m.s==='land')&&!(Date.now()-p.sfx<150)){
   p.sfx=Date.now();r.players.forEach(q=>q!==p&&send(q,{t:'sfx',s:m.s,pos:p.pos}));
  }
  if(m.t==='fire')fire(p,m.d);
  if(m.t==='reload'&&W[p.w].mag&&!p.rel&&p.ammo[p.w]<W[p.w].mag&&p.res[p.w]>0){p.rel=Date.now()+W[p.w].reload;p.relW=p.w}
 });
 ws.on('close',()=>{const r=p.room;if(r){drop(r,p);r.players=r.players.filter(q=>q!==p)}});
});
server.listen(PORT,()=>console.log('Сервер: http://localhost:'+PORT));
