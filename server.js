const db=require('./db'),http=require('http'),fs=require('fs'),{WebSocketServer}=require('ws');
const PORT=+process.env.PORT||8080,MIN=+process.env.MIN||2,MAX=10;
// [x,z,ширина,глубина,низ,высота,тип]; клетка сетки 4x4
// # здание, o O ящики, h барьер, P платформа, B платформа с баррикадой, > < лестницы, ( = ) тоннель под землёй
function build(rows,wall,rot,base=0){
 const D=base?5:3,steps=D*2-1; // ступени по 0,5 м // глубина тоннеля: на верхних слоях ровно до этажа ниже
 const hx=2*rows[0].length,hz=2*rows.length,out=[];out.gates=[];
 // стены по краям; нижняя часть не даёт уйти за карту из тоннеля
 if(!base)for(const [y,h] of [[0,6],[-3,3]])out.push([-hx,0,1,2*hz+1,y,h,wall],[hx,0,1,2*hz+1,y,h,wall],[0,-hz,2*hx+1,1,y,h,wall],[0,hz,2*hx+1,1,y,h,wall]);
 rows.forEach((row,j)=>{const z=-hz+2+4*j;
  for(const [re,y,h,t] of [[/[^()=AQ:mM]+/g,-3,3,'ground'],[/[:mM]+/g,-3,3,'road'],[/#+/g,0,5,wall]])if(!base||y>=0)for(const m of row.matchAll(re))out.push([-hx+4*m.index+2*m[0].length,z,4*m[0].length,4,y,h,t]);
  [...row].forEach((c,i)=>{const x=-hx+2+4*i,q=+(rot?.[j]?.[i]||0);
   // любой блок поворачивается вокруг центра клетки: q четвертей по часовой стрелке
   const turn=(px,pz)=>{for(let n=0;n<q;n++)[px,pz]=[x-(pz-z),z+(px-x)];return[px,pz]};
   const add=(bx,bz,w,d,...rest)=>out.push([...turn(bx,bz),...(q%2?[d,w]:[w,d]),...rest]);
   if(c==='|')add(x,z,.8,4,0,3,'concrete');
   if(c==='-')add(x,z,4,.8,0,3,'concrete');
   if(c==='/'||c==='\\'){
    const s=c==='/'?-1:1;out.gates.push([...turn(x-2,z-2*s),...turn(x+2,z+2*s),base]);
    for(let k=0;k<=14;k++)add(x-2+k*2/7,z-2*s+k*2*s/7,.6,.6,0,2.5,'gate');
   }
   // лестница сразу на этаж (5 м)
   if(c==='S')for(let k=0;k<9;k++)add(x+(k+.5)*4/9-2,z,4/9,4,0,.5*(k+1),'concrete');
   if(c==='o')add(x,z,2,2,0,1.3,'crate');
   if(c==='O')add(x,z,3,3,0,2.4,'crate');
   if(c==='h')add(x,z,4,1,0,1.1,'concrete');
   if(c==='P'||c==='B')add(x,z,4,4,0,1.5,'concrete');
   if(c==='B')add(x,z-1.75,4,.5,1.5,1.1,'crate');
   if(c==='>'||c==='<')for(let k=0;k<3;k++)add(x+(c==='>'?1:-1)*((k+.5)*4/3-2),z,4/3,4,0,.5*(k+1),'concrete');
   if(c==='('||c===')')for(let k=0;k<steps;k++)add(x+(c===')'?1:-1)*((k+.5)*4/steps-2),z,4/steps,4,-D,.5*(k+1),'concrete');
   if(c==='=')add(x,z,4,4,-.4,.4,'metal');
   if(c==='Q'){add(x,z,4,4,-.4,.4,'metal');add(x+1.1,z+1.1,1.4,1.4,-D,1.2,'crate')}
   if(c==='A')for(let k=0;k<steps;k++)add(x,z+2-(k+.5)*4/steps,4,4/steps,-D,.5*(k+1),'concrete');
   if(c==='}'||c==='{')for(let k=0;k<3;k++)add(x+(c==='}'?1:-1)*((k+.5)*4/3-2),z,4/3,4,0,1.5+1.3*(k+1)/3,'concrete');
   if(c==='H'||c==='K')add(x,z,4,4,0,2.8,'concrete');
   if(c==='K')add(x,z-1.75,4,.5,2.8,1.1,'crate');
   if(c==='_'||c==='m'||c==='M')add(x,z,4,4,2.5,.3,'deck');
   if(c==='M')add(x+1.2,z,1,1.2,2.8,1.1,'crate');
   // проход сквозь здание
   if(c==='Z'){for(const s of [-1,1])add(x+s*1.75,z,.5,4,0,2.6,wall);add(x,z,4,4,2.6,2.4,wall)}
   // второй этаж с окнами, под ним можно пройти
   if(c==='R'){add(x,z,4,4,2.5,.3,'deck');add(x,z,4,4,4.7,.3,wall);for(const s of [-1,1]){add(x,z+s*1.75,4,.5,2.8,1.1,wall);for(const t of [-1,1])add(x+t*1.75,z+s*1.75,.5,.5,0,2.5,wall)}}
  });
 });
 if(base)for(const b of out)b[4]+=base;
 return out;
}
const quarter=['..o......#......o..','...>BB<..#..###....','.............o..o..','..##..h..O..#......','####..###.###..####','......#.....o......','....o...>P<...#....','....#...>P<...o....','......o.....#......','####..###.###..####','......#..A..h..##..','..o..o...=..Q......','..(============)...','..o..Q...#..Q...o..'];
const half=['......o....o.......','..##..(=====)..##..','..##..oQ...Q..o##..','....O...h.#.h...O..','##..####...####..##','......#.Q=..#......','....o..(===)..o....'];
const oasis=['....o....##..o>BB<.','..........#....o...','..O...h.....o....h.','......o..#...o..o..','###..#####..####..#','....o.....#....#...','......>P<...o......','.......h...#....o..','....#.....o....#...','##..####..###..#.##','...A..##.....o.....','..(========)..o....','.....Q..#....h...o.','..o.............O..'];
// асимметричная карта: мостки сверху, извилистые тоннели с закутками снизу
const catacombs=['....o.....#....o...','..##...>}H__H{<....','..##..o...##....o..','......#...#...h....','###..##A.###..##..#','....o..=....#......','...o..Q=..>}K{<.o..','.......=..#....#...','.....#.=====Q......','##..###..#.=.##..##','....o.....Q=...o...','..(=========)..o...','...Q...Q...#..h....','..o.....#.....O..o.'];
const port=['..o.....O.O.....o..','...##....h....##...','......>}H__H{<.....','..O...##...##...O..','#..####..#..####..#','....o....O....o....','......##.>P<.##....'];
const snow=['...o......##....o..','.....##......O.....','..h..##..>BB<...o..','......o....#.......','##..####.####..####','....o.....o...#....','.......##...>P<....','....#..##.......o..','....#......o..#....','###..##.####..#..##','.......A...o.......','..(========)..O....','.....Q.....#..h....','..o......#......o..'];
const town=['...o.....#.....o...','..>}RR{<.#.>}RR{<..','...(===========)...','##Z##.Q##Z##Q.##Z##','..h.....:::.....h..','....o...:::...o....','....>}H_mMm_H{<....'];
const dusk=['...o.....#.....o...','..##..>}RRR{<..##..','..##....o.....Z##..','..#Z#...##.....h...','###Z##.##.###..##.#','....o...:::....o...','..>}HMH{<.:::......','..::::::::::::::...','....o.....>}MH{<...','##.##Z###.:::.##Z##','..A.....o.......h..','..====Q====)...O...','.....Q..>}RR{<..h..','..o......#......o..'];
const MAPS=[{theme:'town',boxes:build([...town,...[...town].reverse()],'brick')},{theme:'port',boxes:build([...port,...[...port].reverse()],'container')},{theme:'city',boxes:build(quarter,'brick')},{theme:'warehouse',boxes:build([...half,...[...half].reverse()],'container')}];let mapNo=0,bombNo=0;
const BOMBS=[{theme:'dusk',sites:[[16,0,-14],[16,0,18]],boxes:build(dusk,'plaster')},{theme:'snow',sites:[[16,0,-14],[16,0,18]],boxes:build(snow,'wall')},{theme:'bomb',sites:[[16,0,-14],[16,0,18]],boxes:build(catacombs,'brick')},{theme:'bomb',sites:[[12,0,-14],[12,0,18]],boxes:build(oasis,'plaster')}];
const SPAWNS=[-36,-32].flatMap(x=>[-6,-2,2,6].map(z=>[x,z]));
// вечерний квартал: красные у юго-западного закутка, синие на точке B, между ними стенки
BOMBS[0].spawns=[[-36,-32].flatMap(x=>[14,18,22,26].map(z=>[x,z])),[[14,14],[18,14],[22,14],[14,18],[18,18],[22,18],[12,16],[20,16]]];
BOMBS[0].boxes.push([-18,15,1,6,0,3.5,'plaster'],[-10,22,1,8,0,3.5,'plaster'],[0,17,1,6,0,3.5,'plaster']);
// ворота на миду: две створки под углом в разные стороны, между ними проход
BOMBS[0].at=[0,2];
const LEAVES=[[-3.5,-6,-1,1.5],[3.5,-1.5,1,6]];
function fortify(m){
 if(!m.spawns)for(const x of [-28,28])m.boxes.push([x,0,.8,12,0,3,'concrete']);
 const pts=([a,b,c,d])=>Array.from({length:21},(_,i)=>[a+(c-a)*i/20,b+(d-b)*i/20]);
 const free=([x,z])=>m.boxes.some(([bx,bz,w,d,,,t])=>(t==='ground'||t==='road')&&Math.abs(x-bx)<=w/2&&Math.abs(z-bz)<=d/2)&&!m.boxes.some(([bx,bz,w,d,y,h])=>y<2.4&&y+h>.1&&Math.abs(x-bx)<w/2+.3&&Math.abs(z-bz)<d/2+.3);
 // ближайшее к центру свободное место; если тесно, ворота берутся поменьше
 const [tx,tz]=m.at||[0,0],spots=[];
 for(const k of [1,.75,.55])for(let x=-14;x<=14;x++)for(let z=-12;z<=12;z++)spots.push([k,x,z,Math.hypot(x-tx,z-tz)+(1-k)*12]);
 m.gates=[];
 for(const [k,x,z] of spots.sort((a,b)=>a[3]-b[3])){const g=LEAVES.map(([a,b,c,d])=>[a*k+x,b*k+z,c*k+x,d*k+z]);if(g.every(l=>pts(l).every(free))){m.gates=g;break}}
 for(const l of m.gates)for(const [x,z] of pts(l))m.boxes.push([x,z,.6,.6,0,2.5,'gate']);
}
[...MAPS,...BOMBS].forEach(fortify);
const custom=require('./maps')({build,MAPS,BOMBS});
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
// id категория цена урон темп(мс) обойма запас перезарядка разброс отдача разброс_в_движении авто скорость название
const G=Object.fromEntries(`glock p 200 28 150 20 60 2000 .008 .012 .02 0 1 Glock-18
usp p 200 34 170 12 36 1900 .004 .016 .025 0 1 USP-S
p250 p 300 39 170 13 39 2000 .007 .018 .025 0 1 P250
deagle p 700 60 300 7 35 2200 .005 .045 .05 0 .95 Desert Eagle
mp9 s 1250 24 70 30 90 2100 .013 .005 .01 1 1 MP9
p90 s 2350 22 66 50 100 3300 .015 .004 .012 1 .96 P90
nova s 1050 14 900 8 32 3500 .075 0 .02 0 .93 Nova
xm1014 s 2000 12 350 7 32 3200 .085 .004 .02 1 .91 XM1014
galil r 1800 28 90 35 90 2600 .01 .007 .04 1 .92 Galil AR
ak47 r 2700 36 100 30 90 2400 .008 .01 .045 1 .9 AK-47
m4a4 r 2900 32 90 30 90 3000 .006 .007 .04 1 .92 M4A4
ssg08 x 1700 88 1250 10 40 3000 .07 0 .03 0 .95 SSG 08
awp x 4750 115 1450 5 20 3600 .09 0 .08 0 .82 AWP`.split('\n').map(l=>{const [id,cat,...a]=l.split(' '),k='price dmg rate mag res reload spread bloom move auto speed'.split(' ');return[id,{cat,slot:cat==='p'?2:1,name:a.slice(11).join(' '),...Object.fromEntries(k.map((n,i)=>[n,+a[i]]))}]}));
G.nova.pellets=9;G.xm1014.pellets=6;
const PRICE={frag:300,smoke:300,flash:200,vest:650,helmet:1000};
const newGun=id=>({id,mag:G[id].mag,res:G[id].res});
function spread(p,now){const g=G[p.inv?.[p.w]?.id];return g?(g.cat==='x'&&p.scoped?.0004:g.spread)+Math.max(0,p.bloom-(now-p.shot)*.00004)+(now-p.walk<150?g.move:0):0}
// точный первый выстрел: стоя, раз в 2 секунды; кроме этих стволов
const NO_SURE=['p90','awp','ssg08','deagle','nova','xm1014'];
const ready=(p,now)=>{const id=p.inv?.[p.w]?.id;return!!id&&!NO_SURE.includes(id)&&now-p.walk>=150&&now-p.sure>=2000};
function loadout(r,p){
 const fresh=r.mode==='bomb'&&(r.round===1||r.round===13),base=p.team?'usp':'glock';
 if(fresh)p.money=800;
 if(fresh||p.hp<=0){p.inv={1:null,2:null};p.nades={frag:0,smoke:0,flash:0};p.armor=0}
 else for(const s of [1,2])if(p.inv[s])p.inv[s]=newGun(p.inv[s].id);
 p.inv[2]??=newGun(base);p.rk=0;
}
let nextUid=1;
function toss(r,p,item){r.drops.push({...item,uid:nextUid++,born:Date.now(),from:[p.pos[0],p.pos[1]+1.2,p.pos[2]],pos:spot(r,p),by:p,until:Date.now()+1000})}
function dropGun(r,p,s){if(p.inv[s]){toss(r,p,p.inv[s]);p.inv[s]=null;p.rel=0}}
const canBuy=(p,r,now)=>p.hp>0&&(r.mode!=='bomb'?r.phase!=='wait':r.phase==='freeze'||r.phase==='live'&&now<r.liveAt+20000);
function buy(p,item){
 const r=p.room,g=Object.hasOwn(G,item)&&G[item];
 if(!canBuy(p,r,Date.now())||!(g||Object.hasOwn(PRICE,item)))return;
 const armor=item==='vest'?1:item==='helmet'?2:0;
 if(g?p.inv[g.slot]?.id===item:armor?p.armor>=armor:p.nades[item])return;
 const cost=r.mode!=='bomb'?0:g?g.price:armor===2&&p.armor===1?350:PRICE[item];
 if(p.money<cost)return;
 p.money-=cost;
 if(g){if(r.mode==='bomb')dropGun(r,p,g.slot);p.inv[g.slot]=newGun(item);p.rel=0}
 else if(armor)p.armor=armor;else p.nades[item]=1;
}
function pickup(p){
 const r=p.room,i=r.drops.findIndex(o=>o.id&&dist(p.pos,o.pos)<1.8);
 if(p.hp<=0||i<0)return;
 const [o]=r.drops.splice(i,1),s=G[o.id].slot;dropGun(r,p,s);p.inv[s]={id:o.id,mag:o.mag,res:o.res};
}
const rooms=new Set();let nextId=1;
const send=(p,m)=>p.ws.readyState===1&&p.ws.send(JSON.stringify(m));
const all=(r,m)=>r.players.forEach(p=>send(p,m));
const team=(r,t)=>r.players.filter(p=>p.team===t);
const total=r=>r.mode==='bomb'?24:20,toWin=r=>r.mode==='bomb'?13:10;
const stats=r=>r.players.map(p=>({name:p.name,ping:p.ping,team:p.team,k:p.k,d:p.d,dmg:p.dmg}));

// group: один игрок или вся пати, она всегда попадает в одну команду
function join(group,mode){
 // боты не занимают мест: считаются только люди
 const n=group.length,humans=(r,t)=>r.players.filter(p=>!p.bot&&(t===undefined||p.team===t)).length;
 const side=r=>[0,1].filter(t=>humans(r,t)+n<=MAX/2).sort((a,b)=>humans(r,a)-humans(r,b))[0];
 let r=[...rooms].find(r=>r.mode===mode&&humans(r)+n<=MAX&&side(r)!==undefined);
 if(!r){r={players:[],bench:[],round:0,score:[0,0],phase:'wait',until:0,mode,items:{},nades:[],drops:[],planted:null,smokes:[],intel:[null,null],map:mode==='bomb'?BOMBS[bombNo++%BOMBS.length]:MAPS[mapNo++%MAPS.length]};rooms.add(r)}
 const t=side(r);
 for(const p of group){
  Object.assign(p,{joined:Date.now(),team:t,room:r,k:0,d:0,dmg:0,hp:0,pos:[0,0,0],yaw:0,w:'2',inv:{1:null,2:null},money:800,armor:0,rk:0,next:0,rel:0,bloom:0,shot:0,walk:0,sure:0,nades:{}});
  r.players.push(p);send(p,{t:'joined',id:p.id,team:p.team,map:r.map,guns:G,mode});
 }
}
// выравниваем людей по командам, не разрывая пати; недостающие места займут боты
function balance(r){
 const people=t=>team(r,t).filter(p=>!p.bot);
 for(const t of [0,1])while(people(t).length>people(1-t).length+1){const p=people(t).filter(p=>!p.party).pop();if(!p)break;p.team=1-t}
}
function startRound(r){
 // смена сторон после 12-го раунда: счёт переезжает вместе с игроками
 if(r.mode==='bomb'&&r.round===12){r.players.forEach(p=>p.team^=1);r.score.reverse()}
 balance(r);bots.staff(r);
 r.round++;r.phase='freeze';r.items={};r.planted=null;r.nades=[];r.drops=[];r.until=Date.now()+(r.mode==='bomb'?10000:6000);
 const free=[0,1].map(t=>(r.map.spawns?.[t]||SPAWNS.map(([x,z])=>[t?-x:x,z])).map(([x,z,y=0])=>[x,y,z]).sort(()=>Math.random()-.5));
 for(const p of r.players){
  loadout(r,p);
  Object.assign(p,{bomb:false,kit:false,duck:false,since:0,use:false,hp:100,pos:free[p.team].pop(),yaw:p.team?Math.PI/2:-Math.PI/2,rel:0,bloom:0,moved:Date.now(),budget:1});
  send(p,{t:'spawn',pos:p.pos,yaw:p.yaw,team:p.team});
 }
 if(r.mode==='bomb')for(const [k,t] of [['bomb',0],['kit',1]]){const l=team(r,t);if(l.length)l[Math.random()*l.length|0][k]=true}
 bots.spawned(r);
}
const online=new Map(),tries=new Map();
const social=require('./social')({db,online,send,join});
function save(p,result){
 if(!p.uid)return;
 db.addTime(p.uid,(Date.now()-p.joined)/1000);
 if(p.room.round>0)db.addMatch(p.uid,p.room.mode,result,p.k,p.d,p.dmg);
}
function leave(p){
 const r=p.room;if(!r)return;
 save(p,'left');p.room=null;r.players=r.players.filter(q=>q!==p);
 // без людей матч отменяется
 if(!r.players.some(q=>!q.bot)){rooms.delete(r);r.players=[];return}
 // за вышедшего доигрывает бот: с его места и снаряжением, но со своими деньгами и статистикой
 if(r.round>0&&team(r,p.team).length<MAX/2){
  const b=bots.take(r,p.team);
  if(p.hp>0)Object.assign(b,{hp:p.hp,pos:[...p.pos],yaw:p.yaw,inv:p.inv,nades:p.nades,armor:p.armor,bomb:p.bomb,kit:p.kit,w:'2',rel:0,next:0,since:0,use:false,duck:false,bloom:0,shot:0,walk:0,sure:0});
  else b.hp=0;
  r.players.push(b);
 }else drop(r,p);
}
function report(p,e){if(!e.expected)console.error(e);send(p,{t:'err',text:e.expected?e.message:'Ошибка сервера'})}
function enter(p,u,token){
 const old=online.get(u.id);if(old){leave(old);old.ws.close()}
 online.set(u.id,p);p.uid=u.id;p.name=u.nick;p.code=u.code;p.session=token;send(p,{t:'user',nick:u.nick,code:u.code,token});social.entered(p);
}
// лимиты по IP: 10 неудачных попыток в минуту и 10 новых аккаунтов в час; удачный вход лимит не расходует
// место занимается заранее, чтобы пачка одновременных запросов не обошла лимит
function take(key,max,ms){
 const now=Date.now();let t=tries.get(key);
 if(!t||now>t.until)tries.set(key,t={n:0,until:now+ms});
 if(t.n>=max)return null;
 t.n++;return()=>{t.n--};
}
setInterval(()=>{for(const [key,t] of tries)if(Date.now()>t.until)tries.delete(key)},60000);
// за прокси настоящий адрес игрока: последняя запись X-Forwarded-For, её дописывает сам прокси
const ipOf=req=>(process.env.TRUST_PROXY==='1'&&String(req.headers['x-forwarded-for']||'').split(',').pop().trim())||req.socket.remoteAddress;
async function auth(p,m){
 if(p.busy||p.uid)return;
 const failed=take('f'+p.ip,10,60000);
 if(!failed)return send(p,{t:'err',text:'Слишком много неудачных попыток, подождите минуту'});
 const created=m.t==='register'&&take('r'+p.ip,10,3600000);
 if(m.t==='register'&&!created){failed();return send(p,{t:'err',text:'С вашего адреса создано слишком много аккаунтов, попробуйте через час'})}
 p.busy=true;
 try{
  const u=await db[m.t](m);
  failed();
  if(p.ws.readyState===1)enter(p,u,db.createSession(u.id));
 }catch(e){if(created)created();report(p,e)}
 p.busy=false;
}
function endRound(r,win,why){
 if(win>=0)r.score[win]++;
 if(r.mode==='bomb'&&r.round===12&&Math.max(...r.score)<13)why=(why?why+'. ':'')+'Дальше смена сторон';
 if(r.mode==='bomb'){
  // красные, засейвившие без заложенной бомбы, не получают ничего, их павшие 1200
  const saved=win===1&&!r.planted&&team(r,0).some(p=>p.hp>0);
  for(const p of r.players)p.money+=p.rk*150+(p.team===win?2500:saved?(p.hp>0?0:1200):1500);
 }
 const final=r.round>=total(r)||Math.max(...r.score)>=toWin(r)||!team(r,0).length||!team(r,1).length;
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
 const r=p.room,now=Date.now(),it=p.inv[p.w],g=it&&G[it.id];
 const w=p.w==='knife'?{dmg:55,rate:550,range:2.5}:p.w==='nade'?{rate:800}:g;
 if(!w||r.phase!=='live'||p.hp<=0||now<p.next||now<p.rel||!Array.isArray(d)||d.length!==3||!d.every(Number.isFinite))return;
 const len=Math.hypot(...d);if(!(len>0))return;d=d.map(v=>v/len);
 if(g){if(it.mag<=0)return;it.mag--}
 p.next=now+w.rate-25;
 const o=[p.pos[0],p.pos[1]+(p.duck?1.05:1.6),p.pos[2]];
 if(p.w==='nade'){
  if(p.nades[p.gk]>0){p.nades[p.gk]--;r.nades.push({uid:nextUid++,k:p.gk,p:[...o],v:[d[0]*18,d[1]*18+3,d[2]*18],t:now+(p.gk==='flash'?1500:2000),by:p})}
  return;
 }
 const sure=ready(p,now),s=sure?0:spread(p,now);
 if(sure)p.sure=now;
 if(g){p.bloom=Math.min(.06,Math.max(0,p.bloom-(now-p.shot)*.00004)+g.bloom);p.shot=now}
 const ends=[],hurt=new Map();
 // у дробовика за выстрел летит несколько дробин
 for(let k=0;k<(g?.pellets||1);k++){
  let aim=d.map(v=>v+(Math.random()*2-1)*s);const l=Math.hypot(...aim);aim=aim.map(v=>v/l);
  let best=w.range||100,hit=null,head=false;
  for(const [x,z,bw,bd,y,h] of r.map.boxes)best=Math.min(best,ray(o,aim,[x-bw/2,y,z-bd/2],[x+bw/2,y+h,z+bd/2]));
  for(const q of r.players){
   if(q.team===p.team||q.hp<=0)continue;
   const [x,y,z]=q.pos;
   for(const [rad,lo,hi,isHead] of q.duck?[[.45,0,.95,false],[.28,.95,1.45,true]]:[[.45,0,1.4,false],[.28,1.4,1.9,true]]){
    const t=ray(o,aim,[x-rad,y+lo,z-rad],[x+rad,y+hi,z+rad]);
    if(t<best){best=t;hit=q;head=isHead}
   }
  }
  ends.push(o.map((v,i)=>v+aim[i]*best));
  if(!hit)continue;
  const sum=hurt.get(hit)||{n:0,head:false};
  // урон дроби падает дальше 7 метров
  sum.n+=w.dmg*(head?(g?(g.pellets?1.5:3):2):1)*(g?.pellets?Math.max(.2,1-Math.max(0,best-7)/25):1);
  sum.head||=head;hurt.set(hit,sum);
 }
 const id=g?it.id:'knife';
 all(r,{t:'shot',id:p.id,w:id,from:o,to:ends[0],more:ends.slice(1)});
 bots.heard(r,p,id==='usp'?12:id==='knife'?5:45);
 for(const [q,sum] of hurt)damage(r,p,q,sum.n,id,sum.head);
}
function damage(r,p,q,n,w,head){
 if(q.armor&&(!head||q.armor===2))n*=.65;
 const dmg=Math.min(q.hp,Math.round(n));if(dmg<=0)return;
 q.hp-=dmg;send(q,{t:'hurt'});bots.hurt(q,p);if(p!==q){p.dmg+=dmg;send(p,{t:'hit',head})}
 if(q.hp)return;
 const have=Object.keys(q.nades).filter(k=>q.nades[k]);
 if(have.length)toss(r,q,{k:have[Math.random()*have.length|0]});
 dropGun(r,q,q.inv[1]?1:2);
 q.inv={1:null,2:null};q.nades={frag:0,smoke:0,flash:0};q.armor=0;
 if(p!==q){p.money+=w==='knife'?1500:300;p.rk++}
 drop(r,q);if(p!==q)p.k++;q.d++;bots.death(r,q);all(r,{t:'kill',a:p.name,b:q.name,w,head});
}
function nadeTick(r,now){
 const inside=a=>a[1]<-2.9||r.map.boxes.some(([x,z,w,d,y,h])=>Math.abs(a[0]-x)<w/2+.1&&Math.abs(a[2]-z)<d/2+.1&&a[1]>y-.1&&a[1]<y+h+.1);
 r.nades=r.nades.filter(g=>{
  for(let s=0;s<5&&!g.land;s++){g.v[1]-=.14;
   for(let i=0;i<3;i++){const old=g.p[i];g.p[i]+=g.v[i]*.01;
    if(inside(g.p)){if(i===1&&g.v[1]<0&&g.k==='smoke'&&now>=g.t)g.land=true;g.p[i]=old;g.v[i]*=-.45;if(i===1){g.v[0]*=.8;g.v[2]*=.8}}}}
  if(now<g.t||(g.k==='smoke'&&!g.land))return true;
  all(r,{t:'boom',k:g.k,pos:g.p});bots.boom(r,g.k,g.p);
  if(g.k==='frag')for(const q of r.players){
   if(q.hp<=0||(q!==g.by&&q.team===g.by.team))continue;
   const v=[q.pos[0]-g.p[0],q.pos[1]+.8-g.p[1],q.pos[2]-g.p[2]],len=Math.hypot(...v)||1;
   if(len<7&&!r.map.boxes.some(([x,z,w,d,y,h])=>ray(g.p,v.map(a=>a/len),[x-w/2,y,z-d/2],[x+w/2,y+h,z+d/2])<len))damage(r,g.by,q,100*(1-len/7),'frag');
  }
  return false;
 });
 r.drops=r.drops.filter(o=>{
  const q=r.players.find(q=>q.hp>0&&!(q===o.by&&now<o.until)&&dist(q.pos,o.pos)<1.3&&(o.k?!q.nades[o.k]:!q.inv[G[o.id].slot]));
  if(q){if(o.k)q.nades[o.k]=1;else q.inv[G[o.id].slot]={id:o.id,mag:o.mag,res:o.res}}
  return!q;
 });
}
const bots=require('./bots')({G,ray,fire,buy,pickup,team,newId:()=>nextId++});
setInterval(()=>{
 const now=Date.now();
 for(const r of rooms){
  if(!r.players.some(p=>!p.bot)){rooms.delete(r);continue}
  if(r.phase==='wait'){
   // 10 секунд ждём других игроков, потом свободные места занимают боты
   if(!r.until)r.until=now+10000;else if(now>r.until)startRound(r);
  }else if(r.phase==='freeze'&&now>r.until){r.phase='live';r.liveAt=now;r.until=now+120000}
  else if(r.phase==='live'&&r.mode==='bomb')bombTick(r,now);
  else if(r.phase==='live'){
   const alive=[0,1].map(t=>team(r,t).filter(p=>p.hp>0));
   if(!alive[0].length||!alive[1].length||now>r.until){
    // по таймеру: больше живых, затем больше здоровья
    const s=alive.map(a=>a.length*1000+a.reduce((n,p)=>n+p.hp,0));
    endRound(r,s[0]===s[1]?-1:s[0]>s[1]?0:1);
   }
  }else if(r.phase==='end'&&now>r.until)startRound(r);
  if(r.phase!=='wait')bots.tick(r,now);
  if(r.phase==='live')nadeTick(r,now);
  for(const p of r.players){
   if(p.rel&&now>=p.rel){const it=p.inv[p.relW];if(it){const n=Math.min(G[it.id].mag-it.mag,it.res);it.mag+=n;it.res-=n}p.rel=0}
   if(p.bot)continue;
   send(p,{t:'state',nades:p.nades,fly:r.nades.map(({uid,k,p})=>({uid,k,p})),drops:r.drops.map(({uid,k,id,pos,from,born})=>({uid,k,id,pos,from,fresh:now-born<600})),inv:p.inv,money:p.money,armor:p.armor,canBuy:canBuy(p,r,now),total:total(r),b:{mine:p.bomb,kit:p.kit,prog:p.since?p.prog:0,items:r.items,planted:r.planted},phase:r.phase,time:r.until?Math.max(0,Math.ceil((r.until-now)/1000)):0,round:r.round,score:r.score,hp:p.hp,spread:ready(p,now)?0:spread(p,now),reloading:!!p.rel,
    players:r.players.map(q=>({id:q.id,name:q.name,team:q.team,pos:q.pos,yaw:q.yaw,pitch:q.pitch,hp:q.hp,w:q.w==='knife'||q.w==='nade'?q.w:q.inv[q.w]?.id,quiet:q.quiet,rel:!!q.rel,duck:q.duck,k:q.k,ping:q.ping,dmg:q.dmg,d:q.d}))});
  }
 }
},50);
// приём карт из редактора: вход по почте и паролю; карты админов (ADMINS=почта,почта) сразу идут в игру
const admins=String(process.env.ADMINS||'').toLowerCase().split(',').map(s=>s.trim()).filter(Boolean);
function upload(req,res){
 const end=(code,text)=>{res.writeHead(code,{'Content-Type':'text/plain; charset=utf-8','Access-Control-Allow-Origin':'*'});res.end(text)};
 let body='';req.on('data',c=>{body+=c;if(body.length>1e5)req.destroy()});
 req.on('end',async()=>{
  const failed=take('f'+ipOf(req),10,60000);if(!failed)return end(429,'Слишком много попыток, подождите минуту');
  try{
   const d=JSON.parse(body),u=await db.login({email:d.email,pass:d.password});failed();
   end(200,custom.save(d.map,u.id,admins.includes(String(d.email).trim().toLowerCase())));
  }catch(e){if(!e.expected)console.error(e.message);end(400,e.expected?e.message:'Не удалось сохранить карту')}
 });
}
// отключить игрока перед баном или удалением: сначала сохраняется матч, потом рвётся связь
function kick(id,text){
 const p=online.get(id);if(!p)return;
 send(p,{t:'kicked',text});leave(p);social.gone(p);p.uid=null;p.ws.close();
}
const admin=require('./admin')({db,admins,take,ipOf,kick});
const server=http.createServer((q,res)=>{
 if(q.url==='/admin'||q.url==='/admin/api')return admin(q,res);
 if(q.method==='POST'&&q.url==='/maps')return upload(q,res);
 if(q.url==='/online')return res.end(String(online.size));
 const asset=q.url.match(/^\/(sounds|textures)\/(.*)$/);
 if(asset){
  // отдаются только файлы, которые реально лежат в public/sounds и public/textures
  const [,kind,name]=asset,dir=__dirname+'/public/'+kind+'/',ok=kind==='sounds'?/^\w+\.(ogg|mp3|wav)$/:/^\w+\.(png|jpe?g|webp)$/;
  return fs.readdir(dir,(e,all)=>{
   const list=(all||[]).filter(f=>ok.test(f));
   if(name==='list')return res.end(JSON.stringify(list));
   if(!list.includes(name)){res.writeHead(404);return res.end()}
   fs.readFile(dir+name,(err,data)=>{res.writeHead(err?500:200);res.end(err?'':data)});
  });
 }
 fs.readFile(__dirname+'/public/index.html',(e,html)=>{res.writeHead(e?500:200,{'Content-Type':'text/html; charset=utf-8'});res.end(e?'Не найден public/index.html':html)});
});
new WebSocketServer({server,maxPayload:2048}).on('connection',(ws,req)=>{
 const p={ws,id:nextId++,room:null,ip:ipOf(req),ping:0};
 const timer=setInterval(()=>ws.readyState===1&&ws.ping(String(Date.now())),2000);
 ws.on('pong',data=>p.ping=Date.now()-Number(data.toString()));
 ws.on('close',()=>clearInterval(timer));
 ws.on('error',()=>{});
 ws.on('message',raw=>{try{
  let m;try{m=JSON.parse(raw)}catch{return}
  if(!m)return;
  if(m.t==='login'||m.t==='register')return auth(p,m);
  if(m.t==='resume'){
   if(!p.uid&&!p.busy){const u=db.resume(m.token);if(u)enter(p,u,m.token);else send(p,{t:'expired'})}
   return;
  }
  if(!p.uid)return;
  if(m.t==='logout'){db.endSession(p.session);leave(p);return ws.close()}
  if(social.handle(p,m))return;
  if(m.t==='leave')return leave(p);
  if(m.t==='profile')return send(p,{t:'profile',...db.profile(p.uid),rating:social.place(p.uid)});
  if(m.t==='rename'&&!p.room){
   try{p.name=db.rename(p.uid,m.nick);send(p,{t:'renamed',nick:p.name})}catch(e){report(p,e)}
   return;
  }
  const r=p.room;if(!r)return;
  if(m.t==='pos'&&p.hp>0&&Array.isArray(m.p)&&m.p.length===3&&m.p.every(Number.isFinite)){
   const now=Date.now(),lim=Math.min(8,p.budget+(now-p.moved)/1000*10);
   p.yaw=+m.yaw||0;p.pitch=Math.max(-1.5,Math.min(1.5,+m.pitch||0));p.use=!!m.use;p.quiet=!!m.q;p.duck=!!m.c;if(['frag','smoke','flash'].includes(m.g))p.gk=m.g;p.scoped=!!m.z;if(['knife','nade','1','2'].includes(m.w)&&m.w!==p.w){p.w=m.w;p.rel=0}
   if(r.phase==='freeze')return;
   if(Math.hypot(m.p[0]-p.pos[0],m.p[2]-p.pos[2])>lim)return send(p,{t:'fix',pos:p.pos});
   if(Math.hypot(...m.p.map((v,i)=>v-p.pos[i]))>.05)p.walk=now;
   p.budget=lim-Math.hypot(m.p[0]-p.pos[0],m.p[2]-p.pos[2]);p.pos=m.p;p.moved=now;
  }
  if(m.t==='sfx'&&p.hp>0&&(m.s==='jump'||m.s==='land')&&!(Date.now()-p.sfx<150)){
   p.sfx=Date.now();r.players.forEach(q=>q!==p&&send(q,{t:'sfx',s:m.s,pos:p.pos}));
  }
  if(m.t==='chat'){
   const text=String(m.text??'').trim().slice(0,120),now=Date.now();
   if(!text||now-p.said<600)return;p.said=now;
   r.players.forEach(q=>(!m.team||q.team===p.team)&&send(q,{t:'chat',name:p.name,team:p.team,only:!!m.team,dead:p.hp<=0&&r.phase==='live',text}));
  }
  if(m.t==='fire'){p.scoped=!!m.z;fire(p,m.d)}
  if(m.t==='buy')buy(p,String(m.item));
  if(m.t==='pickup')pickup(p);
  if(m.t==='drop'&&p.hp>0){
   if(p.w==='nade'){if(p.nades[p.gk]){p.nades[p.gk]=0;toss(r,p,{k:p.gk})}}else if(p.inv[p.w])dropGun(r,p,p.w);
  }
  const it=p.inv?.[p.w];
  if(m.t==='reload'&&it&&!p.rel&&it.mag<G[it.id].mag&&it.res>0){p.rel=Date.now()+G[it.id].reload;p.relW=p.w}
 }catch(e){console.error('Плохое сообщение:',e.message)}});
 ws.on('close',()=>{leave(p);social.gone(p)});
});
server.listen(PORT,process.env.HOST||undefined,()=>console.log('Сервер: http://localhost:'+PORT));
// при остановке сервера записываем время и статистику идущих матчей
for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>{
 for(const r of rooms)for(const p of r.players)try{save(p,'stop')}catch(e){console.error(e)}
 process.exit(0);
});
