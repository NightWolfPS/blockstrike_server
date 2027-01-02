// боты: навигация по столкновениям карты, зрение и слух, закупка и тактика
const TIER={glock:1,usp:1,p250:2,deagle:3,mp9:3,nova:3,ssg08:4,p90:4,xm1014:4,galil:5,m4a4:6,ak47:6,awp:7};
const NAMES=['Гром','Лис','Вепрь','Сокол','Барс','Шторм','Кедр','Клык','Ворон','Тайга','Беркут','Штиль','Рысь','Филин'];
const flat=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]),dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const pick=a=>a[Math.random()*a.length|0],rnd=(a,b)=>a+Math.random()*(b-a);
const nearest=(list,pos)=>list.reduce((best,p)=>!best||flat(p.pos,pos)<flat(best.pos,pos)?p:best,null);
const angle=a=>Math.atan2(Math.sin(a),Math.cos(a));
const facing=(from,to)=>Math.atan2(from[0]-to[0],from[2]-to[2]);

// движение по тем же правилам, что и у клиента
const cellOf=(x,z)=>Math.floor(x/4)*1000+Math.floor(z/4);
const over=(b,x,z)=>Math.abs(x-b[0])<b[2]/2+.35&&Math.abs(z-b[1])<b[3]/2+.35;
const near=(map,x,z)=>map.grid.get(cellOf(x,z))||[];
const hit=(map,x,y,z)=>near(map,x,z).find(b=>over(b,x,z)&&y<b[4]+b[5]-.001&&y+1.8>b[4]);
function walk(map,pos,dx,dz){
 for(const [i,d] of [[0,dx],[2,dz]]){
  if(!d)continue;const p=[...pos];p[i]+=d;const b=hit(map,p[0],p[1],p[2]);
  if(!b){pos[i]=p[i];continue}
  const top=b[4]+b[5];if(top-pos[1]<=.6&&!hit(map,p[0],top,p[2])){pos[i]=p[i];pos[1]=top}
 }
}
// падение; true, пока под ногами пусто
function settle(map,pos,step){
 const y=pos[1]-step,b=hit(map,pos[0],y,pos[2]);
 if(!b){pos[1]=Math.max(-3,y);return pos[1]>-3}
 if(b[4]+b[5]<=pos[1]+.001)pos[1]=b[4]+b[5];
 return false;
}
// сетка точек с шагом 1 м; связь есть, только если до соседней точки действительно можно дойти
function nav(map){
 if(map.nav)return map.nav;
 map.grid=new Map();let X0=0,X1=0,Z0=0,Z1=0;
 for(const b of map.boxes){
  const [x,z,w,d]=b;X0=Math.min(X0,x);X1=Math.max(X1,x);Z0=Math.min(Z0,z);Z1=Math.max(Z1,z);
  for(let i=Math.floor((x-w/2-.4)/4);i<=Math.floor((x+w/2+.4)/4);i++)for(let j=Math.floor((z-d/2-.4)/4);j<=Math.floor((z+d/2+.4)/4);j++){const k=i*1000+j;if(!map.grid.has(k))map.grid.set(k,[]);map.grid.get(k).push(b)}
 }
 const nodes=[],cells=new Map(),key=(i,j)=>i*1000+j;
 for(let i=0;X0+i+.5<X1;i++)for(let j=0;Z0+j+.5<Z1;j++){
  const x=X0+i+.5,z=Z0+j+.5,list=[];
  for(const b of near(map,x,z)){const y=b[4]+b[5];if(over(b,x,z)&&!hit(map,x,y,z)&&!list.some(n=>Math.abs(nodes[n].p[1]-y)<.05)){list.push(nodes.length);nodes.push({p:[x,y,z],i,j,to:[]})}}
  if(list.length)cells.set(key(i,j),list);
 }
 for(const n of nodes)for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
  const list=cells.get(key(n.i+di,n.j+dj));if(!list)continue;
  const p=[...n.p];for(let s=0;s<4;s++){walk(map,p,di/4,dj/4);for(let f=0;f<24&&settle(map,p,.25);f++);}
  if(Math.abs(p[0]-n.p[0]-di)>.05||Math.abs(p[2]-n.p[2]-dj)>.05)continue;
  const t=list.find(m=>Math.abs(nodes[m].p[1]-p[1])<.15);if(t!==undefined)n.to.push(t);
 }
 return map.nav={nodes,cells,X0,Z0,key};
}
function closest(N,p){
 const i=Math.floor(p[0]-N.X0),j=Math.floor(p[2]-N.Z0);let best=-1,score=1e9;
 for(const R of [2,7]){
  for(let a=-R;a<=R;a++)for(let b=-R;b<=R;b++)for(const n of N.cells.get(N.key(i+a,j+b))||[]){const q=N.nodes[n].p,d=Math.hypot(q[0]-p[0],(q[1]-p[1])*3,q[2]-p[2]);if(d<score){score=d;best=n}}
  if(best>=0)break;
 }
 return best;
}
function path(map,from,to){
 const N=nav(map),s=closest(N,from),g=closest(N,to);if(s<0||g<0)return[];
 const cost=new Map([[s,0]]),came=new Map(),heap=[[0,s]],h=n=>dist(N.nodes[n].p,N.nodes[g].p);let best=s,left=h(s);
 const push=v=>{let i=heap.push(v)-1;while(i){const u=(i-1)>>1;if(heap[u][0]<=v[0])break;heap[i]=heap[u];i=u}heap[i]=v};
 const pop=()=>{const top=heap[0],v=heap.pop();if(heap.length){let i=0;for(;;){let c=2*i+1;if(c>=heap.length)break;if(c+1<heap.length&&heap[c+1][0]<heap[c][0])c++;if(heap[c][0]>=v[0])break;heap[i]=heap[c];i=c}heap[i]=v}return top};
 for(let it=0;heap.length&&it<20000;it++){
  const n=pop()[1];if(n===g){best=g;break}
  const rest=h(n);if(rest<left){left=rest;best=n}
  for(const m of N.nodes[n].to){const c=cost.get(n)+dist(N.nodes[n].p,N.nodes[m].p)*(N.nodes[m].to.length<8?1.5:1);if(!(c>=cost.get(m))){cost.set(m,c);came.set(m,n);push([c+h(m),m])}}
 }
 const out=[];for(let n=best;n!==undefined&&n!==s;n=came.get(n))out.unshift(N.nodes[n].p);
 return out;
}

module.exports=({G,ray,fire,buy,pickup,team,newId})=>{
 const alive=(r,t)=>team(r,t).filter(p=>p.hp>0);
 const fresh=()=>({want:null,wantPitch:0,vx:0,vz:0,moved:false,smoothAt:0,nudge:null,scanAt:0,path:[],goal:null,repath:0,look:0,target:null,contact:0,mem:null,react:0,aim:0,blind:0,nadeAt:0,strafeAt:0,strafe:1,checkAt:0,last:[0,0,0]});
 const eye=p=>[p.pos[0],p.pos[1]+(p.duck?1.05:1.6),p.pos[2]];
 // видно ли точку b из точки a: стены и дым
 function clear(r,a,b){
  const d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],len=Math.hypot(...d)||1,u=d.map(v=>v/len);
  for(const {p} of r.smokes){const t=Math.max(0,Math.min(len,(p[0]-a[0])*u[0]+(p[1]+1-a[1])*u[1]+(p[2]-a[2])*u[2]));if(Math.hypot(a[0]+u[0]*t-p[0],a[1]+u[1]*t-p[1]-1,a[2]+u[2]*t-p[2])<3.5)return false}
  return!r.map.boxes.some(([x,z,w,dp,y,h])=>ray(a,u,[x-w/2,y,z-dp/2],[x+w/2,y+h,z+dp/2])<len);
 }
 function look(r,p,now){
  const ai=p.ai,fx=-Math.sin(p.yaw),fz=-Math.cos(p.yaw),foes=alive(r,1-p.team);let found=null,best=60;
  if(now>ai.blind)for(const e of foes){
   const d=dist(p.pos,e.pos);if(d>=best||(d>7&&((e.pos[0]-p.pos[0])*fx+(e.pos[2]-p.pos[2])*fz)/d<.4))continue;
   const o=eye(p);if(clear(r,o,[e.pos[0],e.pos[1]+(e.duck?1.15:1.6),e.pos[2]])||clear(r,o,[e.pos[0],e.pos[1]+(e.duck?.6:1),e.pos[2]])){found=e;best=d}
  }
  if(found){if(found!==ai.target){ai.react=now+rnd(280,600);ai.aim=now}ai.contact=now;ai.mem={pos:[...found.pos],t:now};r.intel[p.team]=ai.mem}
  // шаги: слышно только тех, кто бежит рядом
  else for(const e of foes)if(now-e.walk<200&&!e.quiet&&!e.duck&&dist(p.pos,e.pos)<14)ai.mem={pos:[...e.pos],t:now};
  ai.target=found;
 }
 function arm(p,now){
  const usable=s=>p.inv[s]&&(p.inv[s].mag>0||p.inv[s].res>0),w=usable(1)?'1':usable(2)?'2':'knife';
  if(p.w!==w){p.w=w;p.rel=0}
  const it=p.inv[w];
  if(it&&!p.rel&&it.res>0&&(!it.mag||(!p.ai.target&&now-p.ai.contact>2500&&it.mag<G[it.id].mag/2))){p.rel=now+G[it.id].reload;p.relW=w}
 }
 function shoot(p,now){
  const ai=p.ai,e=ai.target,d=dist(p.pos,e.pos),it=p.inv[p.w],o=eye(p);
  ai.want=facing(p.pos,e.pos);ai.wantPitch=Math.atan2(e.pos[1]+1.1-o[1],flat(p.pos,e.pos)||1);
  // стрелять только довернувшись к противнику
  if(now<ai.react||(!it&&d>2.3)||Math.abs(angle(ai.want-p.yaw))>.4)return;
  const sniper=it&&G[it.id].cat==='x';p.scoped=!!sniper;
  // прицел сходится, пока противник на виду
  const err=(Math.max(.014,.085-(now-ai.aim)*.000045)+(now-p.walk<150?.015:0))*(sniper?.45:1);
  const y=e.pos[1]+(e.duck?.75:now-ai.aim>1100&&d<25?1.55:1.1);
  fire(p,[e.pos[0]-o[0]+rnd(-err,err)*d,y-o[1]+rnd(-err,err)*d,e.pos[2]-o[2]+rnd(-err,err)*d]);
 }
 function throwNade(r,p,kind,at,now){
  const o=eye(p),dx=at[0]-o[0],dz=at[2]-o[2],L=Math.hypot(dx,dz);if(L<9||L>28)return false;
  let best=0,miss=1e9;
  for(let a=-.2;a<=.8;a+=.05){const t=L/(18*Math.cos(a)),m=Math.abs(o[1]+(18*Math.sin(a)+3)*t-7*t*t-at[1]);if(m<miss){miss=m;best=a}}
  const dir=[dx/L*Math.cos(best),Math.sin(best),dz/L*Math.cos(best)];
  if(!clear(r,o,[o[0]+dir[0]*4,o[1]+dir[1]*4,o[2]+dir[2]*4]))return false;
  p.w='nade';p.gk=kind;p.next=0;p.rel=0;p.ai.want=facing(p.pos,at);fire(p,dir);p.ai.nadeAt=now+8000;
  return true;
 }
 function grenades(r,p,now){
  const ai=p.ai,m=ai.mem;if(now<ai.nadeAt)return;
  // по позиции, где противник спрятался
  if(m&&now-m.t>500&&now-m.t<3500){const kind=p.nades.frag?'frag':p.nades.flash?'flash':null;if(kind){throwNade(r,p,kind,[m.pos[0],m.pos[1]+.3,m.pos[2]],now);return}}
  if(r.mode!=='bomb')return;
  // перед заходом на точку
  const site=p.team===0?(r.planted?null:r.map.sites[r.target%r.map.sites.length]):r.planted;
  if(!site||flat(p.pos,site)>24)return;
  const kind=p.nades.smoke?'smoke':p.nades.flash?'flash':null;
  if(kind)throwNade(r,p,kind,site,now);
 }
 // случайная достижимая точка рядом с center; cover: ближе к стенам, away: подальше от этого места
 function around(r,center,min,max,cover,away){
  const N=r.map.nav;let best=center,score=-1e9;
  for(let k=0;k<70;k++){
   const list=N.cells.get(N.key(Math.floor(center[0]+rnd(-max,max)-N.X0),Math.floor(center[2]+rnd(-max,max)-N.Z0)));if(!list)continue;
   const n=N.nodes[pick(list)],d=flat(n.p,center);if(!n.main||Math.abs(n.p[1]-center[1])>5.5||d<min||d>max)continue;
   const s=(cover?(8-n.to.length)*2:0)+(away?flat(n.p,away)*.4:0)+Math.random()*5;if(s>score){score=s;best=n.p}
  }
  return best;
 }
 // куда бот хочет и что там делать
 function plan(r,p,now){
  const ai=p.ai,foes=alive(r,1-p.team),mates=alive(r,p.team),friends=mates.filter(m=>m.bot),left=(r.until-now)/1000;
  const intel=r.intel[p.team],news=intel&&now-intel.t<9000?intel:null,home=r.homes[p.team],enemy=r.homes[1-p.team];
  const have=p.inv[1]?TIER[p.inv[1].id]:TIER[p.inv[2]?.id]||0;
  const loot=!ai.target&&r.drops.find(o=>o.id&&flat(o.pos,p.pos)<12&&Math.abs(o.pos[1]-p.pos[1])<1.5&&TIER[o.id]>have&&(G[o.id].slot===1||!p.inv[1]));
  if(r.mode==='tdm'){
   if(loot)return{pos:loot.pos,r:1,loot:true};
   if(ai.mem&&now-ai.mem.t<7000)return{pos:ai.mem.pos,r:2.5};
   if(news&&flat(news.pos,p.pos)<50)return{pos:news.pos,r:4};
   if(!ai.spot||flat(p.pos,ai.spot)<3||now>ai.spotUntil){ai.spot=around(r,Math.random()<.65?enemy:[0,0,0],0,16);ai.spotUntil=now+18000}
   return{pos:ai.spot,r:2};
  }
  const sites=r.map.sites;
  if(p.team===0){
   if(r.planted){ai.guard??=around(r,r.planted,4,11,true);return{pos:ai.guard,r:1.5,face:enemy}}
   if(r.items.bomb&&nearest(friends,r.items.bomb)===p)return{pos:r.items.bomb,r:.4,urgent:true};
   const site=sites[r.target%sites.length];
   if(left<15){
    if(p.bomb)return{pos:site,r:2,use:true,urgent:true};
    if(mates.length<foes.length-1)return{pos:home,r:5};
    return{pos:site,r:6,urgent:true};
   }
   if(p.bomb){
    // носитель бомбы держится там, где больше союзников
    let hub=null,most=0;for(const m of mates){if(m===p)continue;const n=mates.filter(x=>x!==p&&flat(x.pos,m.pos)<10).length;if(n>most){most=n;hub=m}}
    if(most>1&&left>45&&flat(hub.pos,p.pos)>12)return{pos:hub.pos,r:4};
    return{pos:site,r:2,use:true};
   }
   if(loot)return{pos:loot.pos,r:1,loot:true};
   if(news&&flat(news.pos,site)<25&&flat(news.pos,p.pos)<30)return{pos:news.pos,r:4};
   ai.spot??=around(r,site,1,8);return{pos:ai.spot,r:2};
  }
  const post=sites[(ai.site??0)%sites.length];
  if(r.planted){
   const defuser=nearest(friends.filter(m=>m.kit),r.planted)||nearest(friends,r.planted);
   if(!p.since&&left<(p.kit?4:8)+flat(p.pos,r.planted)/9)return{pos:home,r:5,urgent:true};
   if(defuser===p)return{pos:r.planted,r:1.4,use:true,urgent:true};
   ai.guard??=around(r,r.planted,3,9,true);return{pos:ai.guard,r:2,urgent:true,face:enemy};
  }
  if(!p.kit&&r.items.kit&&nearest(friends,r.items.kit)===p)return{pos:r.items.kit,r:.4};
  if(loot)return{pos:loot.pos,r:1,loot:true};
  // на события стягиваются все, кроме держащего точку и бота с набором сапёра
  if(news&&!p.kit&&!ai.anchor&&flat(news.pos,p.pos)<55)return{pos:news.pos,r:6};
  ai.post??=around(r,post,p.kit?2:3,11,true,p.kit?enemy:null);
  return{pos:ai.post,r:1.2,face:enemy};
 }
 // разгон и торможение вместо мгновенной смены направления
 function step(r,p,dx,dz,now){
  const ai=p.ai;ai.vx+=(dx-ai.vx)*.45;ai.vz+=(dz-ai.vz)*.45;ai.moved=true;
  const pos=[...p.pos];walk(r.map,pos,ai.vx,ai.vz);if(flat(pos,p.pos)>.02)p.walk=now;p.pos=pos;
 }
 // можно ли дойти по прямой: тогда не нужно петлять по точкам сетки
 function straight(map,from,to){
  const q=[...from],n=Math.ceil(flat(from,to)/.3)||1,dx=(to[0]-from[0])/n,dz=(to[2]-from[2])/n;
  for(let i=0;i<n;i++){walk(map,q,dx,dz);for(let f=0;f<8&&settle(map,q,.25);f++);}
  return flat(q,to)<.15&&Math.abs(q[1]-to[1])<.2;
 }
 const pace=p=>(p.w==='knife'?7.5:6*(G[p.inv[p.w]?.id]?.speed||1))*.05;
 function move(r,p,goal,now,quiet){
  const ai=p.ai;
  if(!ai.goal||flat(ai.goal,goal)>2.5||Math.abs(ai.goal[1]-goal[1])>1.5||now>ai.repath){ai.goal=[...goal];ai.path=path(r.map,p.pos,goal);ai.repath=now+rnd(2500,4000)}
  while(ai.path.length&&flat(p.pos,ai.path[0])<.35&&Math.abs(p.pos[1]-ai.path[0][1])<1.2)ai.path.shift();
  if(now>ai.smoothAt){ai.smoothAt=now+200;for(let i=Math.min(5,ai.path.length-1);i>0;i--)if(straight(r.map,p.pos,ai.path[i])){ai.path.splice(0,i);break}}
  const next=ai.nudge&&now<ai.nudge.until?ai.nudge.to:ai.path[0]||goal,dx=next[0]-p.pos[0],dz=next[2]-p.pos[2],d=Math.hypot(dx,dz);if(d<.05)return;
  const s=Math.min(pace(p)*(quiet?.5:1),d)/d;step(r,p,dx*s,dz*s,now);
  // застрял: плавно отойти в сторону и проложить путь заново
  if(now>ai.checkAt){if(flat(p.pos,ai.last)<.3&&now-ai.checkAt<300){ai.nudge={to:[p.pos[0]+rnd(-2,2),p.pos[1],p.pos[2]+rnd(-2,2)],until:now+350};ai.repath=0}ai.last=[...p.pos];ai.checkAt=now+1000}
 }
 // поворот с конечной скоростью и замедлением у цели
 function turn(p){
  const ai=p.ai,max=(ai.target?9:5)*.05;
  if(ai.want!==null)p.yaw+=Math.max(-max,Math.min(max,angle(ai.want-p.yaw)*.35));
  p.pitch=(p.pitch||0)+(ai.wantPitch-(p.pitch||0))*.25;
 }
 function think(r,p,now){
  const ai=p.ai;settle(r.map,p.pos,.3);
  if(now>ai.look){ai.look=now+200;look(r,p,now)}
  if(ai.target&&ai.target.hp<=0)ai.target=null;
  arm(p,now);
  const goal=plan(r,p,now),there=flat(p.pos,goal.pos)<=goal.r&&Math.abs(p.pos[1]-goal.pos[1])<1.5,ms=r.until-now;
  p.use=false;p.duck=false;p.scoped=false;
  // когда времени в обрез, бомбу ставят и разминируют даже под огнём
  const busy=goal.use&&there&&(!ai.target||(p.team?ms<(p.kit?7000:11000):ms<15000));
  if(busy){p.use=true;p.quiet=true;return}
  if(ai.target){
   p.quiet=false;shoot(p,now);
   const t=ai.target.pos,d=dist(p.pos,t),g=G[p.inv[p.w]?.id],ux=(t[0]-p.pos[0])/(d||1),uz=(t[2]-p.pos[2])/(d||1),v=pace(p)*.7;
   if((!g||g.pellets)&&d>3)move(r,p,t,now,false);
   else if(p.hp<25||(p.kit&&p.hp<60))step(r,p,-ux*v,-uz*v,now);
   else if(g&&(g.cat==='s'||d<9)){if(now>ai.strafeAt){ai.strafe=pick([-1,1]);ai.strafeAt=now+rnd(400,1000)}step(r,p,-uz*v*ai.strafe,ux*v*ai.strafe,now)}
   else p.duck=d>18&&g?.cat!=='x'&&p.id%2===0;
   return;
  }
  grenades(r,p,now);
  if(goal.loot&&there)pickup(p);
  // на шифте, когда противник, по сведениям бота, где-то рядом и после контакта прошло 4 секунды
  const threat=[ai.mem,r.intel[p.team]].find(m=>m&&now-m.t<20000);
  p.quiet=!goal.urgent&&now-ai.contact>4000&&!!threat&&flat(p.pos,threat.pos)<25;
  const recent=ai.mem&&now-ai.mem.t<4000?ai.mem.pos:null;
  if(there){
   const face=recent||goal.face;
   if(face)ai.want=facing(p.pos,face)+Math.sin(now/1300+p.id)*.45;else if(now>ai.scanAt){ai.want=p.yaw+rnd(-1.8,1.8);ai.scanAt=now+rnd(1500,3500)}
   return;
  }
  move(r,p,goal.pos,now,p.quiet);
  // смотрим чуть вперёд по маршруту, а не на каждый шаг
  const ahead=ai.path[Math.min(2,ai.path.length-1)]||goal.pos;
  if(recent)ai.want=facing(p.pos,recent);else if(flat(p.pos,ahead)>.6)ai.want=facing(p.pos,ahead);
 }
 function shop(r,p){
  const get=item=>buy(p,item);
  if(r.mode==='tdm'){if(!p.inv[1])get(pick(['ak47','m4a4','ak47','m4a4','galil','mp9','p90','awp','ssg08','nova','xm1014']));get('helmet');get('frag');get(pick(['smoke','flash']));return}
  if(r.round===1||r.round===13){get(Math.random()<.6?'vest':'p250');get('flash');return}
  const crew=team(r,p.team),avg=crew.reduce((n,q)=>n+q.money,0)/crew.length;
  if(!p.inv[1]){
   // экономия, если у команды мало денег
   if(p.money<2300||(avg<2500&&p.money<3900)){if(p.money>=1800&&Math.random()<.5)get('p250');return}
   get(p.money>=5750&&Math.random()<.35?'awp':p.money>=3900?(p.team?'m4a4':'ak47'):p.money>=3000?'galil':pick(['mp9','xm1014']));
  }
  get('helmet');if(p.armor<1)get('vest');
  for(const kind of ['smoke','flash','frag'])if(p.money>=500)get(kind);
 }
 function create(r){
  const used=[...r.players,...r.bench].map(p=>p.name),name=NAMES.find(n=>!used.includes(n+' (бот)'))||'Бот '+used.length;
  return{bot:true,ws:{},name:name+' (бот)',id:newId(),room:r,k:0,d:0,dmg:0,hp:0,pos:[0,0,0],yaw:0,w:'2',inv:{1:null,2:null},money:800,armor:0,rk:0,next:0,rel:0,bloom:0,shot:0,walk:0,sure:0,nades:{frag:0,smoke:0,flash:0},ping:0};
 }
 // бот из запаса или новый; запас живёт, пока идёт матч
 function take(r,t){r.bench??=[];const b=r.bench.pop()||create(r);b.team=t;b.ai=fresh();return b}
 return{
  take,
  staff(r){
   r.bench??=[];
   for(const t of [0,1]){
    while(team(r,t).length>5){const b=team(r,t).find(p=>p.bot);if(!b)break;r.players.splice(r.players.indexOf(b),1);b.hp=0;r.bench.push(b)}
    while(team(r,t).length<5)r.players.push(take(r,t));
   }
  },
  spawned(r){
   const N=nav(r.map);r.smokes=[];r.intel=[null,null];r.target=Math.random()*2|0;
   r.homes=[0,1].map(t=>[...(team(r,t)[0]?.pos||[0,0,0])]);
   if(!N.marked){N.marked=true;const queue=r.homes.map(h=>closest(N,h)).filter(n=>n>=0);for(const n of queue)N.nodes[n].main=true;for(let i=0;i<queue.length;i++)for(const m of N.nodes[queue[i]].to)if(!N.nodes[m].main){N.nodes[m].main=true;queue.push(m)}}
   let defender=0;const count=r.map.sites?.length||1;
   for(const p of r.players)if(p.bot){p.ai=fresh();if(p.team===1){p.ai.site=defender%count;p.ai.anchor=defender<count;defender++}}
  },
  tick(r,now){
   r.smokes=(r.smokes||[]).filter(s=>now<s.until);
   for(const p of r.players){
    if(!p.bot||p.hp<=0)continue;
    if(r.phase==='freeze'&&!p.ai.bought){shop(r,p);p.ai.bought=true}
    if(r.phase==='live'){p.ai.wantPitch=0;p.ai.moved=false;think(r,p,now);if(!p.ai.moved)p.ai.vx=p.ai.vz=0;turn(p)}
   }
  },
  // события, на которые боты реагируют
  heard(r,by,range){for(const p of r.players)if(p.bot&&p.hp>0&&p.team!==by.team&&dist(p.pos,by.pos)<range){p.ai.mem={pos:[...by.pos],t:Date.now()};r.intel[p.team]=p.ai.mem}},
  death(r,victim){const news={pos:[...victim.pos],t:Date.now()};r.intel=[news,news]},
  hurt(p,by){if(p.bot&&p!==by){p.ai.mem={pos:[...by.pos],t:Date.now()};p.ai.want=facing(p.pos,by.pos);p.ai.look=0}},
  boom(r,kind,pos){
   const now=Date.now();
   if(kind==='smoke')r.smokes.push({p:[...pos],until:now+15000});
   if(kind==='flash')for(const p of r.players)if(p.bot&&p.hp>0&&dist(p.pos,pos)<25&&clear(r,eye(p),pos)){p.ai.blind=now+2200;p.ai.target=null}
  }
 };
};
