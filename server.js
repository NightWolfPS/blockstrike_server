const db=require('./db'),http=require('http'),fs=require('fs'),{WebSocketServer}=require('ws');
const PORT=+process.env.PORT||8080,MIN=+process.env.MIN||2,MAX=10,ROUNDS=10;
// [x,z,ширина,глубина,низ,высота,тип]; клетка сетки 4x4
// # здание, o O ящики, h барьер, P платформа, B платформа с баррикадой, > < лестницы, ( = ) тоннель под землёй
function build(rows,wall){
 const out=[[-38,0,1,57,0,6,wall],[38,0,1,57,0,6,wall],[0,-28,77,1,0,6,wall],[0,28,77,1,0,6,wall]];
 rows.forEach((row,j)=>{const z=-26+4*j;
  for(const [re,y,h,t] of [[/[^()=AQ]+/g,-3,3,'ground'],[/#+/g,0,5,wall]])for(const m of row.matchAll(re))out.push([-38+4*m.index+2*m[0].length,z,4*m[0].length,4,y,h,t]);
  [...row].forEach((c,i)=>{const x=-36+4*i,add=(...b)=>out.push(b);
   if(c==='o')add(x,z,2,2,0,1.3,'crate');
   if(c==='O')add(x,z,3,3,0,2.4,'crate');
   if(c==='h')add(x,z,4,1,0,1.1,'concrete');
   if(c==='P'||c==='B')add(x,z,4,4,0,1.5,'concrete');
   if(c==='B')add(x,z-1.75,4,.5,1.5,1.1,'crate');
   if(c==='>'||c==='<')for(let k=0;k<3;k++)add(x+(c==='>'?1:-1)*((k+.5)*4/3-2),z,4/3,4,0,.5*(k+1),'concrete');
   if(c==='('||c===')')for(let k=0;k<5;k++)add(x+(c===')'?1:-1)*((k+.5)*.8-2),z,.8,4,-3,.5*(k+1),'concrete');
   if(c==='=')add(x,z,4,4,-.4,.4,'metal');
   if(c==='Q'){add(x,z,4,4,-.4,.4,'metal');add(x+1.1,z+1.1,1.4,1.4,-3,1.2,'crate')}
   if(c==='A')for(let k=0;k<5;k++)add(x,z+2-(k+.5)*.8,4,.8,-3,.5*(k+1),'concrete');
   if(c==='}'||c==='{')for(let k=0;k<3;k++)add(x+(c==='}'?1:-1)*((k+.5)*4/3-2),z,4/3,4,0,1.5+1.3*(k+1)/3,'concrete');
   if(c==='H'||c==='K')add(x,z,4,4,0,2.8,'concrete');
   if(c==='K')add(x,z-1.75,4,.5,2.8,1.1,'crate');
   if(c==='_')add(x,z,4,4,2.5,.3,'deck');
  });
 });
 return out;
}
const quarter=['..o......#......o..','...>BB<..#..###....','.............o..o..','..##..h..O..#......','####..###.###..####','......#.....o......','....o...>P<...#....','....#...>P<...o....','......o.....#......','####..###.###..####','......#..A..h..##..','..o..o...=..Q......','..(============)...','..o..Q...#..Q...o..'];
const half=['......o....o.......','..##..(=====)..##..','..##..oQ...Q..o##..','....O...h.#.h...O..','##..####...####..##','......#.Q=..#......','....o..(===)..o....'];
const oasis=['....o....##..o>BB<.','..........#....o...','..O...h.....o....h.','......o..#...o..o..','###..#####..####..#','....o.....#....#...','......>P<...o......','.......h...#....o..','....#.....o....#...','##..####..###..#.##','...A..##.....o.....','..(========)..o....','.....Q..#....h...o.','..o.............O..'];
// асимметричная карта: мостки сверху, извилистые тоннели с закутками снизу
const catacombs=['....o.....#....o...','..##...>}H__H{<....','..##..o...##....o..','......#...#...h....','###..##A.###..##..#','....o..=....#......','...o..Q=..>}K{<.o..','.......=..#....#...','.....#.=====Q......','##..###..#.=.##..##','....o.....Q=...o...','..(=========)..o...','...Q...Q...#..h....','..o.....#.....O..o.'];
const MAPS=[{theme:'city',boxes:build(quarter,'brick')},{theme:'warehouse',boxes:build([...half,...[...half].reverse()],'container')}];let mapNo=0,bombNo=0;
const BOMBS=[{theme:'bomb',sites:[[16,0,-14],[16,0,18]],boxes:build(catacombs,'brick')},{theme:'bomb',sites:[[12,0,-14],[12,0,18]],boxes:build(oasis,'plaster')}];
const SPAWNS=[-36,-32].flatMap(x=>[-6,-2,2,6].map(z=>[x,z]));
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
// бомба и набор выпадают вперёд по взгляду, но не внутрь стен
function spot(r,p){
 const under=(x,z)=>r.map.boxes.filter(([bx,bz,w,d])=>Math.abs(x-bx)<w/2&&Math.abs(z-bz)<d/2);
 let x=p.pos[0]-Math.sin(p.yaw)*1.5,z=p.pos[2]-Math.cos(p.yaw)*1.5;
 if(under(x,z).some(b=>b[4]+b[5]>p.pos[1]+.6&&b[4]<p.pos[1]+1.8)){x=p.pos[0];z=p.pos[2]}
 return [x,Math.max(-3,...under(x,z).map(b=>b[4]+b[5]).filter(h=>h<=p.pos[1]+.6)),z];
}
function drop(r,p){for(const k of ['bomb','kit'])if(p[k]){p[k]=false;r.items[k]=spot(r,p)}}
function bombTick(r,now){
 for(const [k,t] of [['bomb',0],['kit',1]]){
  const q=r.items[k]&&r.players.find(q=>q.hp>0&&q.team===t&&dist(q.pos,r.items[k])<1.3);
  if(q){q[k]=true;r.items[k]=null}
 }
 for(const p of r.players){
  const act=p.hp>0&&p.use&&now-p.walk>150&&(p.team?r.planted&&dist(p.pos,r.planted)<2:p.bomb&&!r.planted&&r.map.sites.some(s=>dist(p.pos,s)<3.5));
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
const W={nade:{rate:800},rifle:{dmg:24,rate:100,mag:30,reload:2000,range:100},pistol:{dmg:34,rate:300,mag:12,reload:1400,range:80},knife:{dmg:55,rate:550,range:2.5}};
const rooms=new Set();let nextId=1;
const send=(p,m)=>p.ws.readyState===1&&p.ws.send(JSON.stringify(m));
const all=(r,m)=>r.players.forEach(p=>send(p,m));
const team=(r,t)=>r.players.filter(p=>p.team===t);
const total=r=>r.mode==='bomb'?13:ROUNDS;
const stats=r=>r.players.map(p=>({name:p.name,team:p.team,k:p.k,d:p.d,dmg:p.dmg}));
const ammo=()=>({rifle:30,pistol:12});

function join(p,mode){
 let r=[...rooms].find(r=>r.mode===mode&&r.players.length<MAX);
 if(!r){r={players:[],round:0,score:[0,0],phase:'wait',until:0,mode,items:{},nades:[],drops:[],planted:null,map:mode==='bomb'?BOMBS[bombNo++%2]:MAPS[mapNo++%MAPS.length]};rooms.add(r)}
 p.team=team(r,0).length<=team(r,1).length?0:1;
 Object.assign(p,{room:r,k:0,d:0,dmg:0,hp:0,pos:[0,0,0],yaw:0,w:'rifle',ammo:ammo(),res:RES(),next:0,rel:0,bloom:0,shot:0,walk:0,nades:{}});
 r.players.push(p);send(p,{t:'joined',id:p.id,team:p.team,map:r.map});
}
function startRound(r){
 // смена сторон после 6-го раунда: счёт переезжает вместе с игроками
 if(r.mode==='bomb'&&r.round===6){r.players.forEach(p=>p.team^=1);r.score.reverse()}
 // выравниваем команды
 for(const t of [0,1])while(team(r,t).length>team(r,1-t).length+1)team(r,t).pop().team=1-t;
 r.round++;r.phase='freeze';r.items={};r.planted=null;r.nades=[];r.drops=[];r.until=Date.now()+3000;
 const free=[0,1].map(t=>SPAWNS.map(([x,z])=>[t?-x:x,0,z]).sort(()=>Math.random()-.5));
 for(const p of r.players){
  Object.assign(p,{bomb:false,kit:false,duck:false,nades:{frag:1,smoke:1,flash:1},since:0,use:false,hp:100,pos:free[p.team].pop(),yaw:p.team?Math.PI/2:-Math.PI/2,ammo:ammo(),res:RES(),rel:0,bloom:0,moved:Date.now()});
  send(p,{t:'spawn',pos:p.pos,yaw:p.yaw,team:p.team});
 }
 if(r.mode==='bomb')for(const [k,t] of [['bomb',0],['kit',1]]){const l=team(r,t);if(l.length)l[Math.random()*l.length|0][k]=true}
}
const online=new Map(),tries=new Map();
function save(p,result){
 db.addTime(p.uid,(Date.now()-p.joined)/1000);
 if(p.room.round>0)db.addMatch(p.uid,p.room.mode,result,p.k,p.d,p.dmg);
}
function leave(p){const r=p.room;if(!r)return;save(p,'left');drop(r,p);r.players=r.players.filter(q=>q!==p);p.room=null}
function report(p,e){if(!e.expected)console.error(e);send(p,{t:'err',text:e.expected?e.message:'Ошибка сервера'})}
async function auth(p,m){
 if(p.busy||p.uid)return;
 const now=Date.now(),t=tries.get(p.ip)||{n:0,until:0};
 if(now>t.until){t.n=0;t.until=now+60000}
 tries.set(p.ip,t);
 if(++t.n>10)return send(p,{t:'err',text:'Слишком много попыток, подождите минуту'});
 p.busy=true;
 try{
  const u=await db[m.t](m);
  if(p.ws.readyState===1){
   const old=online.get(u.id);if(old){leave(old);old.ws.close()}
   online.set(u.id,p);p.uid=u.id;p.name=u.nick;send(p,{t:'user',nick:u.nick});
  }
 }catch(e){report(p,e)}
 p.busy=false;
}
function endRound(r,win,why){
 if(win>=0)r.score[win]++;
 if(r.mode==='bomb'&&r.round===6)why=(why?why+'. ':'')+'Дальше смена сторон';
 const final=r.round>=total(r)||!team(r,0).length||!team(r,1).length;
 all(r,{t:final?'matchEnd':'roundEnd',win,why,score:r.score,round:r.round,stats:stats(r)});
 if(final){rooms.delete(r);const [a,b]=r.score;for(const p of r.players){save(p,a===b?'draw':(a>b?0:1)===p.team?'win':'loss');p.room=null}r.players=[]}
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
 const eye=[p.pos[0],p.pos[1]+(p.duck?1.05:1.6),p.pos[2]];
 if(p.w==='nade'){
  if(p.nades[p.gk]>0){p.nades[p.gk]--;r.nades.push({k:p.gk,p:[...eye],v:[d[0]*18,d[1]*18+3,d[2]*18],t:now+(p.gk==='flash'?1500:2000),by:p})}
  return;
 }
 const s=spread(p,now);
 if(SPREAD[p.w]){p.bloom=Math.min(.05,Math.max(0,p.bloom-(now-p.shot)*.00004)+SPREAD[p.w][1]);p.shot=now}
 d=d.map(v=>v+(Math.random()*2-1)*s);const l2=Math.hypot(...d);d=d.map(v=>v/l2);
 const o=eye;
 let best=w.range,hit=null,head=false;
 for(const [x,z,bw,bd,y,h] of r.map.boxes)best=Math.min(best,ray(o,d,[x-bw/2,y,z-bd/2],[x+bw/2,y+h,z+bd/2]));
 for(const q of r.players){
  if(q.team===p.team||q.hp<=0)continue;
  const [x,y,z]=q.pos;
  for(const [s,lo,hi,isHead] of q.duck?[[.45,0,.95,false],[.28,.95,1.45,true]]:[[.45,0,1.4,false],[.28,1.4,1.9,true]]){
   const t=ray(o,d,[x-s,y+lo,z-s],[x+s,y+hi,z+s]);
   if(t<best){best=t;hit=q;head=isHead}
  }
 }
 all(r,{t:'shot',id:p.id,w:p.w,from:o,to:o.map((v,i)=>v+d[i]*best)});
 if(hit)damage(r,p,hit,w.dmg*(head?2:1),p.w,head);
}
function damage(r,p,q,n,w,head){
 const dmg=Math.min(q.hp,Math.round(n));if(dmg<=0)return;
 q.hp-=dmg;send(q,{t:'hurt'});if(p!==q){p.dmg+=dmg;send(p,{t:'hit',head})}
 if(q.hp)return;
 const have=Object.keys(q.nades).filter(k=>q.nades[k]);
 if(have.length)r.drops.push({k:have[Math.random()*have.length|0],pos:spot(r,q)});
 drop(r,q);if(p!==q)p.k++;q.d++;all(r,{t:'kill',a:p.name,b:q.name,w,head});
}
function nadeTick(r,now){
 const inside=a=>a[1]<-2.9||r.map.boxes.some(([x,z,w,d,y,h])=>Math.abs(a[0]-x)<w/2+.1&&Math.abs(a[2]-z)<d/2+.1&&a[1]>y-.1&&a[1]<y+h+.1);
 r.nades=r.nades.filter(g=>{
  for(let s=0;s<5&&!g.land;s++){g.v[1]-=.14;
   for(let i=0;i<3;i++){const old=g.p[i];g.p[i]+=g.v[i]*.01;
    if(inside(g.p)){if(i===1&&g.v[1]<0&&g.k==='smoke'&&now>=g.t)g.land=true;g.p[i]=old;g.v[i]*=-.45;if(i===1){g.v[0]*=.8;g.v[2]*=.8}}}}
  if(now<g.t||(g.k==='smoke'&&!g.land))return true;
  all(r,{t:'boom',k:g.k,pos:g.p});
  if(g.k==='frag')for(const q of r.players){
   if(q.hp<=0||(q!==g.by&&q.team===g.by.team))continue;
   const v=[q.pos[0]-g.p[0],q.pos[1]+.8-g.p[1],q.pos[2]-g.p[2]],len=Math.hypot(...v)||1;
   if(len<7&&!r.map.boxes.some(([x,z,w,d,y,h])=>ray(g.p,v.map(a=>a/len),[x-w/2,y,z-d/2],[x+w/2,y+h,z+d/2])<len))damage(r,g.by,q,100*(1-len/7),'frag');
  }
  return false;
 });
 r.drops=r.drops.filter(o=>{const q=r.players.find(q=>q.hp>0&&!q.nades[o.k]&&dist(q.pos,o.pos)<1.3);if(q)q.nades[o.k]=1;return!q});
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
  if(r.phase==='live')nadeTick(r,now);
  for(const p of r.players){
   if(p.rel&&now>=p.rel){const k=p.relW,n=Math.min(W[k].mag-p.ammo[k],p.res[k]);p.ammo[k]+=n;p.res[k]-=n;p.rel=0}
   send(p,{t:'state',nades:p.nades,fly:r.nades.map(g=>g.p),drops:r.drops,total:total(r),b:{mine:p.bomb,kit:p.kit,prog:p.since?p.prog:0,items:r.items,planted:r.planted},phase:r.phase,time:r.until?Math.max(0,Math.ceil((r.until-now)/1000)):0,round:r.round,score:r.score,hp:p.hp,ammo:p.ammo,res:p.res,spread:spread(p,now),reloading:!!p.rel,
    players:r.players.map(q=>({id:q.id,name:q.name,team:q.team,pos:q.pos,yaw:q.yaw,hp:q.hp,w:q.w,quiet:q.quiet,duck:q.duck,k:q.k,dmg:q.dmg,d:q.d}))});
  }
 }
},50);
const server=http.createServer((q,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');fs.createReadStream(__dirname+'/public/index.html').pipe(res)});
new WebSocketServer({server,maxPayload:2048}).on('connection',(ws,req)=>{
 const p={ws,id:nextId++,room:null,ip:req.socket.remoteAddress};
 ws.on('error',()=>{});
 ws.on('message',raw=>{
  let m;try{m=JSON.parse(raw)}catch{return}
  if(!m)return;
  if(m.t==='login'||m.t==='register')return auth(p,m);
  if(!p.uid)return;
  if(m.t==='join'){if(!p.room){p.joined=Date.now();join(p,m.mode==='bomb'?'bomb':'tdm')}return}
  if(m.t==='leave')return leave(p);
  if(m.t==='profile')return send(p,{t:'profile',...db.profile(p.uid)});
  if(m.t==='rename'&&!p.room){
   try{p.name=db.rename(p.uid,m.nick);send(p,{t:'renamed',nick:p.name})}catch(e){report(p,e)}
   return;
  }
  const r=p.room;if(!r)return;
  if(m.t==='pos'&&p.hp>0&&Array.isArray(m.p)&&m.p.length===3&&m.p.every(Number.isFinite)){
   const now=Date.now(),lim=(now-p.moved)/1000*10+1;
   p.yaw=+m.yaw||0;p.use=!!m.use;p.quiet=!!m.q;p.duck=!!m.c;if(['frag','smoke','flash'].includes(m.g))p.gk=m.g;if(W[m.w]&&m.w!==p.w){p.w=m.w;p.rel=0}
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
 ws.on('close',()=>{leave(p);if(online.get(p.uid)===p)online.delete(p.uid)});
});
server.listen(PORT,()=>console.log('Сервер: http://localhost:'+PORT));
