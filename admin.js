// админ-панель: доступ только аккаунтам из ADMINS, свои короткие токены, никаких хешей паролей наружу
const crypto=require('crypto'),fs=require('fs');
const fail=text=>{throw Object.assign(new Error(text),{expected:true})};
const FOREVER=253402214400000;
module.exports=({db,admins,take,ipOf,kick})=>{
 const tokens=new Map(),run=(q,...a)=>db.raw.prepare(q).run(...a),all=(q,...a)=>db.raw.prepare(q).all(...a);
 const int=v=>{const n=Number(v);if(v===''||!Number.isInteger(n)||n<0)fail('Нужно целое неотрицательное число');return n};
 const user=v=>{const id=int(v);if(!all('SELECT 1 FROM users WHERE id=?',id).length)fail('Нет игрока с id '+id);return id};
 const oneOf=list=>v=>list.includes(v)?v:fail('Допустимо: '+list.join(', '));
 const RULES={
  nick:db.nickOf,
  email:v=>{const s=String(v).trim().toLowerCase();return/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s)?s:fail('Проверьте почту')},
  code:v=>{const s=String(v).trim().toUpperCase();return/^[A-Z2-9]{6}$/.test(s)?s:fail('Код: 6 знаков, латиница и цифры')},
  seconds:v=>Number(v)>=0?Number(v):fail('Секунды: число'),user_id:user,a:user,b:user,
  mode:oneOf(['tdm','bomb']),result:oneOf(['win','loss','draw','left','stop']),k:int,d:int,dmg:int,ok:v=>int(v)?1:0
 };
 const TABLES={
  users:{key:['id'],show:'id,nick,email,code,seconds,created,banned_until,ban_reason',edit:['nick','email','code','seconds'],find:['nick LIKE ? OR email LIKE ? OR code=? OR id=?',s=>['%'+s+'%','%'+s+'%',s.toUpperCase(),Number(s)||0]]},
  matches:{key:['id'],show:'id,user_id,at,mode,result,k,d,dmg',edit:['user_id','mode','result','k','d','dmg'],find:['user_id=?',s=>[Number(s)||0]]},
  friends:{key:['a','b'],show:'a,b,ok',edit:['ok'],find:['a=? OR b=?',s=>[Number(s)||0,Number(s)||0]]}
 };
 const table=name=>Object.hasOwn(TABLES,name)?TABLES[name]:fail('Нет такой таблицы');
 const where=t=>t.key.map(k=>k+'=?').join(' AND '),keyOf=(t,row)=>t.key.map(k=>int(row?.[k]));
 const values=(cols,v)=>cols.filter(c=>v?.[c]!==undefined).map(c=>[c,RULES[c](v[c])]);
 const notSelf=(id,s)=>id===s.uid?fail('Нельзя сделать это со своим аккаунтом'):id;
 const actions={
  list(d){
   const t=table(d.table),s=String(d.search??'').trim(),page=int(d.page??0);
   return{rows:all(`SELECT ${t.show} FROM ${d.table} ${s?'WHERE '+t.find[0]:''} ORDER BY ${t.key[0]} DESC LIMIT 100 OFFSET ?`,...(s?t.find[1](s):[]),page*100),key:t.key,edit:t.edit};
  },
  update(d){
   const t=table(d.table),set=values(t.edit,d.values);
   if(set.length)run(`UPDATE ${d.table} SET ${set.map(([c])=>c+'=?').join()} WHERE ${where(t)}`,...set.map(x=>x[1]),...keyOf(t,d.key));
  },
  async insert(d){
   const v=d.values||{};
   if(d.table==='users')return void await db.register({email:v.email,nick:v.nick,pass:v.password,pass2:v.password});
   const t=table(d.table),cols=d.table==='matches'?t.edit:['a','b','ok'],set=values(cols,v);
   if(set.length!==cols.length)fail('Заполните все поля');
   if(d.table==='matches')set.push(['at',Date.now()]);
   run(`INSERT INTO ${d.table}(${set.map(x=>x[0]).join()}) VALUES(${set.map(()=>'?').join()})`,...set.map(x=>x[1]));
  },
  remove(d,s){
   const t=table(d.table),key=keyOf(t,d.key);
   if(d.table!=='users')return void run(`DELETE FROM ${d.table} WHERE ${where(t)}`,...key);
   const id=notSelf(key[0],s);kick(id,'Ваш аккаунт удалён');
   db.raw.exec('BEGIN');
   try{run('DELETE FROM matches WHERE user_id=?',id);run('DELETE FROM friends WHERE a=? OR b=?',id,id);run('DELETE FROM sessions WHERE user_id=?',id);run('DELETE FROM users WHERE id=?',id);db.raw.exec('COMMIT')}
   catch(e){db.raw.exec('ROLLBACK');throw e}
  },
  ban(d,s){
   const id=notSelf(user(d.id),s),hours=Number(d.hours),reason=String(d.reason??'').slice(0,200);
   if(!(hours>=0&&hours<=1e6))fail('Срок в часах, 0 — навсегда');
   const until=hours?Date.now()+Math.round(hours*3600000):FOREVER;
   kick(id,'Ваш аккаунт заблокирован'+(reason?': '+reason:''));
   run('UPDATE users SET banned_until=?,ban_reason=? WHERE id=?',until,reason,id);run('DELETE FROM sessions WHERE user_id=?',id);
  },
  unban(d){run("UPDATE users SET banned_until=0,ban_reason='' WHERE id=?",user(d.id))},
  async password(d){const id=user(d.id);await db.setPassword(id,d.password);run('DELETE FROM sessions WHERE user_id=?',id)},
  backup(){const name='data.db.backup-'+Date.now();run('VACUUM INTO ?',(process.env.DB?process.env.DB+'.':__dirname+'/')+name);return{name}}
 };
 async function call(d,ip){
  if(d.action==='login'){
   const failed=take('f'+ip,10,60000);if(!failed)fail('Слишком много попыток, подождите минуту');
   const u=await db.login({email:d.email,pass:d.password});
   if(!admins.includes(String(d.email).trim().toLowerCase()))fail('Этот аккаунт не администратор');
   failed();const token=crypto.randomBytes(32).toString('hex');tokens.set(token,{uid:u.id,until:Date.now()+2*3600000});return{token};
  }
  const s=tokens.get(d.token);
  if(!s||s.until<Date.now())throw Object.assign(new Error('Войдите снова'),{expected:true,code401:true});
  if(!Object.hasOwn(actions,d.action))fail('Неизвестное действие');
  if(d.action!=='list')console.log(new Date().toISOString(),'админ',s.uid,d.action,d.table||'',JSON.stringify(d.key||d.id||''));
  try{return await actions[d.action](d,s)||{}}catch(e){if(/UNIQUE/.test(e.message))fail('Такая запись, почта или код уже есть');throw e}
 }
 return(req,res)=>{
  if(req.method==='GET'&&req.url==='/admin')return fs.readFile(__dirname+'/public/admin.html',(e,html)=>{res.writeHead(e?404:200,{'Content-Type':'text/html; charset=utf-8','X-Frame-Options':'DENY'});res.end(e?'':html)});
  if(req.method!=='POST'){res.writeHead(404);return res.end()}
  const end=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
  let body='';req.on('data',c=>{body+=c;if(body.length>2e4)req.destroy()});
  req.on('end',async()=>{try{end(200,await call(JSON.parse(body),ipOf(req)))}catch(e){if(!e.expected)console.error(e.message);end(e.code401?401:400,{error:e.expected?e.message:'Ошибка сервера'})}});
 };
};
