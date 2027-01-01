// пользовательские карты: проверка, хранение и добавление в ротацию
const fs=require('fs'),crypto=require('crypto');
const ROW=/^[.#oOhPB<>{}HK_mM()=AQ:ZRVS\/\\|-]+$/;
const THEMES=['city','warehouse','bomb','port','snow','town','dusk'],WALLS=['brick','plaster','wall','container','concrete'];
const fail=text=>{throw Object.assign(new Error(text),{expected:true})};
const F=5; // высота этажа равна высоте зданий
module.exports=({build,MAPS,BOMBS})=>{
 const root=__dirname+'/maps';fs.mkdirSync(root+'/pending',{recursive:true});
 function parse(d){
  // старые карты без слоёв считаются одним слоем
  const layers=Array.isArray(d?.layers)?d.layers:[{rows:d?.rows,rot:d?.rot}];
  const W=layers[0]?.rows?.[0]?.length,H=layers[0]?.rows?.length;
  if(layers.length<1||layers.length>4||!(H>=8&&H<=36&&W>=10&&W<=48))fail('Размер карты: от 10×8 до 48×36 клеток, не больше 4 слоёв');
  const grid=(g,re)=>Array.isArray(g)&&g.length===H&&g.every(r=>typeof r==='string'&&r.length===W&&re.test(r));
  layers.forEach((l,k)=>{
   if(!grid(l?.rows,ROW)||(l.rot!==undefined&&!grid(l.rot,/^[0-3]+$/)))fail('Слой '+(k+1)+' записан неверно');
  });
  if(!['tdm','bomb'].includes(d.mode)||!THEMES.includes(d.theme)||!WALLS.includes(d.wall))fail('Неизвестный режим или стиль');
  const boxes=build(layers[0].rows,d.wall,layers[0].rot),gates=boxes.gates,n=layers.length;
  // внешние стены растут вместе с числом слоёв
  for(let i=0;i<4;i++)boxes[i][5]=6+(n>1?F*(n-1)+1:0);
  // под клеткой верхнего пола уже есть опора или лестничный проём
  const open=(k,c,r)=>'#RZS'.includes(layers[k-1].rows[r][c]); // там уже есть крыша на этой высоте или проём лестницы
  const floored=(k,c,r)=>layers[k].floor&&!open(k,c,r)&&!'V:mM()A=Q'.includes(layers[k].rows[r][c]);
  const trench=ch=>'()A=Q'.includes(ch),road=ch=>':mM'.includes(ch),DIR=[[1,0],[0,1],[-1,0],[0,-1]];
  for(let k=1;k<n;k++){
   const up=build(layers[k].rows,d.wall,layers[k].rot,F*k);boxes.push(...up);gates.push(...up.gates);
   for(let r=0;r<H;r++)for(let c=0;c<W;c++){
    const ch=layers[k].rows[r][c],under=layers[k-1].rows[r][c],x=4*c+2-2*W,z=4*r+2-2*H,y=F*k;
    // дорога сама служит полом, чуть выше опоры под ней, чтобы поверхности не мерцали
    if(road(ch)&&under!=='S')boxes.push([x,z,4,4,y-.3,.305,'road']);
    if(!trench(ch))continue;
    // тоннель: стены по бокам (кроме выхода с лестницы) и дно, если этажом ниже его нет
    let exit={')':0,'(':2,A:3}[ch];if(exit!==undefined)exit=(exit+ +(layers[k].rot?.[r]?.[c]||0))%4;
    DIR.forEach(([dx,dz],side)=>{const next=layers[k].rows[r+dz]?.[c+dx];if(side===exit||next===undefined||trench(next))return;
     boxes.push([x+dx*1.85,z+dz*1.85,dx?.3:4,dz?.3:4,y-F,F-.3,'concrete'])});
    if(k>1&&!floored(k-1,c,r)&&!trench(under)&&!road(under)&&!'#RZ'.includes(layers[k-2].rows[r][c]))boxes.push([x,z,4,4,y-F-.3,.3,'slab']);
   }
   for(let r=0;r<H;r++)for(let c=0,start=-1;c<=W;c++){
    const on=c<W&&floored(k,c,r);
    if(on&&start<0)start=c;
    if(!on&&start>=0){boxes.push([2*(start+c)-2*W,4*r+2-2*H,4*(c-start),4,F*k-.3,.3,'slab']);start=-1}
   }
  }
  const world=(list,min,max,what)=>{
   if(!Array.isArray(list)||list.length<min||list.length>max)fail(`${what}: от ${min} до ${max}`);
   return list.map(([c,r,k=0])=>{
    const cell=layers[k]?.rows[r]?.[c];
    const stands=cell===':'||(k===0?cell==='.':cell==='.'&&(floored(k,c,r)||'#RZ'.includes(layers[k-1].rows[r][c])));
    if(!stands)fail(`${what}: ставьте только на свободную клетку, под которой есть пол`);
    return[4*c+2-2*W,4*r+2-2*H,F*k];
   });
  };
  return{mode:d.mode,map:{theme:d.theme,size:[2*W,2*H],boxes,gates,
   spawns:[world(d.red,5,16,'Спавны красных'),world(d.blue,5,16,'Спавны синих')],
   sites:d.mode==='bomb'?world(d.sites,1,2,'Точки закладки').map(([x,z,y])=>[x,y,z]):undefined}};
 }
 function add(file,{mode,map}){
  for(const list of [MAPS,BOMBS]){const i=list.findIndex(m=>m.file===file);if(i>=0)list.splice(i,1)}
  map.file=file;(mode==='bomb'?BOMBS:MAPS).unshift(map);
 }
 for(const f of fs.readdirSync(root).filter(f=>f.endsWith('.json')))
  try{add(f,parse(JSON.parse(fs.readFileSync(root+'/'+f,'utf8'))))}catch(e){console.error('Карта '+f+' пропущена:',e.message)}
 return{
  save(data,uid,admin){
   const parsed=parse(data),name=String(data.name??'').slice(0,40);
   const file=uid+'-'+crypto.createHash('sha1').update(name).digest('hex').slice(0,8)+'.json',dir=admin?root:root+'/pending';
   if(!admin&&!fs.existsSync(dir+'/'+file)&&fs.readdirSync(dir).filter(f=>f.startsWith(uid+'-')).length>=10)fail('На проверке уже 10 ваших карт');
   fs.writeFileSync(dir+'/'+file,JSON.stringify(data));
   if(admin)add(file,parsed);
   return admin?'Карта добавлена в ротацию':'Карта отправлена на проверку администратору';
  }
 };
};
