const {DatabaseSync}=require('node:sqlite'),crypto=require('crypto');
const db=new DatabaseSync(process.env.DB||__dirname+'/data.db');
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT NOT NULL UNIQUE,nick TEXT NOT NULL,salt BLOB NOT NULL,hash BLOB NOT NULL,seconds REAL NOT NULL DEFAULT 0,created INTEGER NOT NULL,code TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS matches(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),at INTEGER,mode TEXT,result TEXT,k INTEGER,d INTEGER,dmg INTEGER);
CREATE INDEX IF NOT EXISTS matches_user ON matches(user_id,id);
CREATE TABLE IF NOT EXISTS friends(a INTEGER NOT NULL REFERENCES users(id),b INTEGER NOT NULL REFERENCES users(id),ok INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(a,b));
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),expires INTEGER NOT NULL);`);
// в базе лежит только хеш токена сессии; срок 30 дней с последнего входа
// код игрока: 6 знаков без похожих друг на друга 0/O и 1/I
const CHARS='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function freshCode(){let c;do c=Array.from({length:6},()=>CHARS[crypto.randomInt(CHARS.length)]).join('');while(db.prepare('SELECT 1 FROM users WHERE code=?').get(c));return c}
// перенос старой базы: никнейм больше не уникален, каждый получает код; перед переносом делается копия
if(!db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='code')){
 db.prepare('VACUUM INTO ?').run((process.env.DB||__dirname+'/data.db')+'.backup-'+Date.now());
 db.exec(`PRAGMA foreign_keys=OFF;BEGIN;
 CREATE TABLE users_new(id INTEGER PRIMARY KEY,email TEXT NOT NULL UNIQUE,nick TEXT NOT NULL,salt BLOB NOT NULL,hash BLOB NOT NULL,seconds REAL NOT NULL DEFAULT 0,created INTEGER NOT NULL,code TEXT UNIQUE);
 INSERT INTO users_new(id,email,nick,salt,hash,seconds,created) SELECT id,email,nick,salt,hash,seconds,created FROM users;
 DROP TABLE users;ALTER TABLE users_new RENAME TO users;`);
 for(const {id} of db.prepare('SELECT id FROM users').all())db.prepare('UPDATE users SET code=? WHERE id=?').run(freshCode(),id);
 db.exec('COMMIT;PRAGMA foreign_keys=ON');
}
// блокировки
if(!db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='banned_until'))
 db.exec("ALTER TABLE users ADD COLUMN banned_until INTEGER NOT NULL DEFAULT 0;ALTER TABLE users ADD COLUMN ban_reason TEXT NOT NULL DEFAULT ''");
const sha=t=>crypto.createHash('sha256').update(String(t)).digest('hex'),TTL=30*24*3600*1000;
const fail=text=>{throw Object.assign(new Error(text),{expected:true})};
const hashOf=(pass,salt)=>new Promise((ok,no)=>crypto.scrypt(pass,salt,64,(e,k)=>e?no(e):ok(k)));
const mail=s=>String(s??'').trim().toLowerCase();
function nickOf(s){const n=String(s??'').replace(/[<>&"'`]/g,'').trim();if(n.length<3||n.length>16)fail('Никнейм: от 3 до 16 символов');return n}
const passOf=s=>typeof s==='string'&&s.length>=8&&s.length<=72?s:fail('Пароль: от 8 до 72 символов');
module.exports={
 raw:db,nickOf,
 async setPassword(id,value){const pass=passOf(value),salt=crypto.randomBytes(16);db.prepare('UPDATE users SET salt=?,hash=? WHERE id=?').run(salt,await hashOf(pass,salt),id)},
 async register(m){
  const email=mail(m.email),nick=nickOf(m.nick),pass=passOf(m.pass);
  if(email.length>100||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email))fail('Проверьте адрес почты');
  if(pass!==m.pass2)fail('Пароли не совпадают');
  const salt=crypto.randomBytes(16),hash=await hashOf(pass,salt);
  const code=freshCode();
  try{const x=db.prepare('INSERT INTO users(email,nick,salt,hash,created,code) VALUES(?,?,?,?,?,?)').run(email,nick,salt,hash,Date.now(),code);return{id:Number(x.lastInsertRowid),nick,code}}
  catch(e){if(/UNIQUE/.test(e.message))fail('Эта почта уже занята');throw e}
 },
 async login(m){
  const u=db.prepare('SELECT * FROM users WHERE email=?').get(mail(m.email));
  const hash=await hashOf(String(m.pass??'').slice(0,72),u?u.salt:'нет');
  if(!u||!crypto.timingSafeEqual(hash,u.hash))fail('Неверная почта или пароль');
  if(u.banned_until>Date.now())fail('Аккаунт заблокирован '+(u.banned_until>1e14?'навсегда':'до '+new Date(u.banned_until).toLocaleString('ru'))+(u.ban_reason?'. Причина: '+u.ban_reason:''));
  return{id:u.id,nick:u.nick,code:u.code};
 },
 rename(id,s){const nick=nickOf(s);db.prepare('UPDATE users SET nick=? WHERE id=?').run(nick,id);return nick},
 createSession(id){
  const token=crypto.randomBytes(32).toString('hex');
  db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(token),id,Date.now()+TTL);
  return token;
 },
 resume(token){
  const u=db.prepare('SELECT u.id,u.nick,u.code FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.expires>? AND u.banned_until<?').get(sha(token),Date.now(),Date.now());
  if(u)db.prepare('UPDATE sessions SET expires=? WHERE hash=?').run(Date.now()+TTL,sha(token));
  return u;
 },
 endSession(token){db.prepare('DELETE FROM sessions WHERE hash=?').run(sha(token))},
 friendAdd(id,s){
  const u=db.prepare('SELECT id FROM users WHERE code=?').get(String(s??'').toUpperCase().replace(/[^A-Z0-9]/g,''));
  if(!u)fail('Игрок с таким кодом не найден');
  if(u.id===id)fail('Это ваш код');
  // встречная заявка сразу делает друзьями
  if(db.prepare('SELECT 1 FROM friends WHERE a=? AND b=?').get(u.id,id))this.friendAccept(id,u.id);
  else db.prepare('INSERT OR IGNORE INTO friends(a,b) VALUES(?,?)').run(id,u.id);
  return u.id;
 },
 friendAccept(id,from){db.prepare('UPDATE friends SET ok=1 WHERE a=? AND b=?').run(from,id)},
 friendRemove(id,other){db.prepare('DELETE FROM friends WHERE (a=? AND b=?) OR (a=? AND b=?)').run(id,other,other,id)},
 areFriends(x,y){return!!db.prepare('SELECT 1 FROM friends WHERE ok=1 AND ((a=? AND b=?) OR (a=? AND b=?))').get(x,y,y,x)},
 friends(id){return db.prepare('SELECT u.id,u.nick,u.code,f.ok,f.a=? mine FROM friends f JOIN users u ON u.id=CASE WHEN f.a=? THEN f.b ELSE f.a END WHERE f.a=? OR f.b=? ORDER BY u.nick').all(id,id,id,id)},
 // средние показатели за 30 дней, нужно минимум 3 матча
 rating(){
  return db.prepare('SELECT u.id,u.nick,u.code,COUNT(*) n,1.0*SUM(m.k)/MAX(SUM(m.d),1) kd,AVG(m.k) k,AVG(m.dmg) dmg FROM matches m JOIN users u ON u.id=m.user_id WHERE m.at>? AND u.banned_until<? GROUP BY u.id HAVING COUNT(*)>=3').all(Date.now()-30*86400000,Date.now())
   .map(x=>({...x,score:Math.round(Math.min(x.kd,5)*400+x.k*20+x.dmg*.2)})).sort((a,b)=>b.score-a.score);
 },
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
