const {DatabaseSync}=require('node:sqlite'),crypto=require('crypto');
const db=new DatabaseSync(process.env.DB||__dirname+'/data.db');
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT NOT NULL UNIQUE,nick TEXT NOT NULL UNIQUE COLLATE NOCASE,salt BLOB NOT NULL,hash BLOB NOT NULL,seconds REAL NOT NULL DEFAULT 0,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS matches(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),at INTEGER,mode TEXT,result TEXT,k INTEGER,d INTEGER,dmg INTEGER);
CREATE INDEX IF NOT EXISTS matches_user ON matches(user_id,id);
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),expires INTEGER NOT NULL);`);
// в базе лежит только хеш токена сессии; срок 30 дней с последнего входа
const sha=t=>crypto.createHash('sha256').update(String(t)).digest('hex'),TTL=30*24*3600*1000;
const fail=text=>{throw Object.assign(new Error(text),{expected:true})};
const hashOf=(pass,salt)=>new Promise((ok,no)=>crypto.scrypt(pass,salt,64,(e,k)=>e?no(e):ok(k)));
const mail=s=>String(s??'').trim().toLowerCase();
function nickOf(s){const n=String(s??'').replace(/[<>&"'`]/g,'').trim();if(n.length<3||n.length>16)fail('Никнейм: от 3 до 16 символов');return n}
const passOf=s=>typeof s==='string'&&s.length>=8&&s.length<=72?s:fail('Пароль: от 8 до 72 символов');
module.exports={
 async register(m){
  const email=mail(m.email),nick=nickOf(m.nick),pass=passOf(m.pass);
  if(email.length>100||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email))fail('Проверьте адрес почты');
  if(pass!==m.pass2)fail('Пароли не совпадают');
  const salt=crypto.randomBytes(16),hash=await hashOf(pass,salt);
  try{const x=db.prepare('INSERT INTO users(email,nick,salt,hash,created) VALUES(?,?,?,?,?)').run(email,nick,salt,hash,Date.now());return{id:Number(x.lastInsertRowid),nick}}
  catch(e){if(/UNIQUE/.test(e.message))fail('Почта или никнейм уже заняты');throw e}
 },
 async login(m){
  const u=db.prepare('SELECT * FROM users WHERE email=?').get(mail(m.email));
  const hash=await hashOf(String(m.pass??'').slice(0,72),u?u.salt:'нет');
  if(!u||!crypto.timingSafeEqual(hash,u.hash))fail('Неверная почта или пароль');
  return{id:u.id,nick:u.nick};
 },
 rename(id,s){const nick=nickOf(s);try{db.prepare('UPDATE users SET nick=? WHERE id=?').run(nick,id)}catch(e){if(/UNIQUE/.test(e.message))fail('Этот никнейм занят');throw e}return nick},
 createSession(id){
  const token=crypto.randomBytes(32).toString('hex');
  db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(token),id,Date.now()+TTL);
  return token;
 },
 resume(token){
  const u=db.prepare('SELECT u.id,u.nick FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.expires>?').get(sha(token),Date.now());
  if(u)db.prepare('UPDATE sessions SET expires=? WHERE hash=?').run(Date.now()+TTL,sha(token));
  return u;
 },
 endSession(token){db.prepare('DELETE FROM sessions WHERE hash=?').run(sha(token))},
 addTime(id,sec){db.prepare('UPDATE users SET seconds=seconds+? WHERE id=?').run(sec,id)},
 addMatch(id,mode,result,k,d,dmg){db.prepare('INSERT INTO matches(user_id,at,mode,result,k,d,dmg) VALUES(?,?,?,?,?,?,?)').run(id,Date.now(),mode,result,k,d,dmg)},
 profile(id){
  return{
   ...db.prepare('SELECT COUNT(*) n,COALESCE(SUM(k),0) k,COALESCE(SUM(d),0) d,COALESCE(SUM(dmg),0) dmg FROM matches WHERE user_id=?').get(id),
   seconds:db.prepare('SELECT seconds FROM users WHERE id=?').get(id).seconds,
   fav:db.prepare('SELECT mode FROM matches WHERE user_id=? GROUP BY mode ORDER BY COUNT(*) DESC,MAX(id) DESC LIMIT 1').get(id)?.mode,
   last:db.prepare('SELECT at,mode,result,k,d,dmg FROM matches WHERE user_id=? ORDER BY id DESC LIMIT 10').all(id)};
 }
};
