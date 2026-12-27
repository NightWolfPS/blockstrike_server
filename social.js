// друзья, пати до 5 человек и рейтинг
const PARTY=5;
module.exports=({db,online,send,join})=>{
 const invites=new Map();
 const error=(p,text)=>{send(p,{t:'err',text});return true};
 function view(p){
  if(!p.uid)return;
  send(p,{t:'social',me:p.uid,
   friends:db.friends(p.uid).map(f=>{const o=f.ok?online.get(f.id):null;return{id:f.id,nick:f.nick,code:f.code,ok:!!f.ok,mine:!!f.mine,online:!!o,busy:!!o?.room}}),
   party:p.party?{leader:p.party.members[0].uid,members:p.party.members.map(m=>({id:m.uid,nick:m.name,code:m.code}))}:null});
 }
 const refresh=id=>{const o=online.get(id);if(o)view(o)};
 const tellFriends=p=>db.friends(p.uid).forEach(f=>refresh(f.id));
 function leaveParty(p){
  const party=p.party;if(!party)return;
  p.party=null;party.members=party.members.filter(m=>m!==p);
  if(party.members.length<2){for(const m of party.members){m.party=null;view(m)}}else party.members.forEach(view);
  view(p);
 }
 const ranking=()=>db.rating().map((x,i)=>({...x,place:i+1}));
 const actions={
  join(p,m){
   if(p.room)return;
   const group=p.party?p.party.members:[p];
   if(group[0]!==p)return error(p,'Матч запускает лидер пати');
   if(group.some(q=>q.room))return error(p,'Не все участники пати вышли из матча');
   join(group,m.mode==='bomb'?'bomb':'tdm');
  },
  social:view,
  rating(p){const all=ranking();send(p,{t:'rating',me:p.uid,top:all.slice(0,50),mine:all.find(x=>x.id===p.uid)})},
  friend(p,m){const id=db.friendAdd(p.uid,m.code);view(p);refresh(id)},
  accept(p,m){db.friendAccept(p.uid,Number(m.id));view(p);refresh(Number(m.id))},
  unfriend(p,m){db.friendRemove(p.uid,Number(m.id));view(p);refresh(Number(m.id))},
  invite(p,m){
   const o=online.get(Number(m.id));
   if(!db.areFriends(p.uid,Number(m.id))||!o)return error(p,'Друг не в сети');
   if(p.party&&p.party.members[0]!==p)return error(p,'Приглашает только лидер пати');
   if(p.party?.members.length>=PARTY)return error(p,'В пати уже 5 игроков');
   if(o.room||o.party)return error(p,'Игрок в матче или уже в пати');
   if(!invites.has(o.uid))invites.set(o.uid,new Set());
   invites.get(o.uid).add(p.uid);send(o,{t:'invite',id:p.uid,nick:p.name,code:p.code});error(p,'Приглашение отправлено');
  },
  answer(p,m){
   if(!invites.get(p.uid)?.delete(Number(m.id))||!m.yes)return;
   const host=online.get(Number(m.id));
   if(!host||p.room||(host.party&&host.party.members[0]!==host)||host.party?.members.length>=PARTY)return error(p,'Приглашение больше не действует');
   leaveParty(p);
   host.party??={members:[host]};host.party.members.push(p);p.party=host.party;
   p.party.members.forEach(view);
  },
  unparty:leaveParty
 };
 return{
  handle(p,m){if(!Object.hasOwn(actions,m.t))return false;try{actions[m.t](p,m)}catch(e){if(!e.expected)console.error(e);error(p,e.expected?e.message:'Ошибка сервера')}return true},
  entered(p){view(p);tellFriends(p)},
  gone(p){if(!p.uid)return;leaveParty(p);if(online.get(p.uid)===p){online.delete(p.uid);invites.delete(p.uid);tellFriends(p)}},
  place:id=>ranking().find(x=>x.id===id)
 };
};
