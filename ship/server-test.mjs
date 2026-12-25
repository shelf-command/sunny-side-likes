// Plays the real server code against a small database, with many callers at once and days going by.
import {DatabaseSync} from 'node:sqlite';import {ship,claim,SHIP_SCHEMA} from '../ship.js';
const D=new DatabaseSync(':memory:');SHIP_SCHEMA.forEach(s=>D.exec(s));const wait=()=>new Promise(r=>setTimeout(r,Math.random()*2));
const P=(q,b=[])=>({bind:(...x)=>P(q,x),async first(){await wait();return D.prepare(q).get(...b)??null},async run(){await wait();const o=/^SELECT/.test(q)?{results:D.prepare(q).all(...b),changes:0}:D.prepare(q).run(...b);return{results:o.results||[],meta:{changes:Number(o.changes)}}}});
const env={DB:{prepare:q=>P(q),async batch(L){const o=[];for(const s of L)o.push(await s.run());return o}}};
let now=Date.parse('2026-12-26T15:00:00Z'),ip=1,bad=0;const ok=(c,m)=>{if(!c){bad++;console.log('FAIL',m)}};
const net=async x=>'n'+x,A='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',key=()=>Array.from({length:12},()=>A[Math.random()*32|0]).join('');
const say=async(key,o,a,name,from=ip)=>ship(new Request('https://x/ship',{method:'POST',headers:{'cf-connecting-ip':String(from)},body:JSON.stringify({key,do:o,a,name})}),env,net,now);
const {FIRST,SECOND}=await import('./engine.js');ok(new Set(FIRST).size==FIRST.length&&new Set(SECOND).size==SECOND.length,'word repeats');ok(FIRST.every(w=>w.length<7)&&SECOND.every(w=>w.length<6),'word length');
const k=[],nm=i=>FIRST[i%FIRST.length]+' '+SECOND[(i*7)%SECOND.length];
ok((await say(key(),'hello'))[0]==404,'stranger');ok((await say(key(),'join',0,'RUDE WORD'))[0]==400,'name');ok((await say(key(),'join',0,'SILVER OTTER X'))[0]==400,'name3');ok((await say('__proto__','hello'))[0]==400,'key');
const j=await Promise.all(Array.from({length:23},async(_,i)=>{const x=key();k.push(x);return say(x,'join',0,nm(i),100+i)}));ok(j.every(x=>x[0]==200),'join '+j.map(x=>x[0]+(x[1].t||'')));
ok((await say(key(),'join',0,nm(3),999))[0]==409,'taken');for(let i=0;i<4;i++)await say(key(),'join',0,nm(40+i),5);ok((await say(key(),'join',0,nm(50),5))[0]==429,'network limit');
const ships=()=>D.prepare('SELECT n,body FROM ships').all().map(r=>[r.n,JSON.parse(r.body)]);console.log('ships',ships().map(([n,S])=>`#${n}: ${Object.values(S.P).filter(p=>!p.house).length} callers, ${Object.values(S.P).filter(p=>p.house).length} crew`).join(' | '));
const count=S=>Object.values(S.R).flat().length+Object.values(S.P).reduce((a,p)=>a+p.bag.length,0);
let leaks=0,kinds={},calls=0,codes={};
async function turn(x){let v=(await say(x,'hello'))[1];if(!v.S)return;const d=async(c,a)=>{calls++;const o=await say(x,c,a);codes[o[0]]=(codes[o[0]]||0)+1;if(o[0]==200){v=o[1];const me=v.S.P[v.S.me];for(const q of Object.values(v.S.P))if(q.id!=me.id&&(q.bag||q.target!==undefined||q.night||(q.room&&(q.room!=me.room||!me.in))))leaks++;ok(Object.keys(v.S.R).every(n=>n==me.room),'room leak');if(v.msg)kinds[v.msg.t.replace(/[A-Z]{3,}( [A-Z]+)?/g,'X').slice(0,28)]=1}return o};
 await d('seen');const me=()=>v.S.P[v.S.me];const T=Object.values(v.S.P).filter(q=>q.id!=me().id&&q.alive);if(T.length)await d('target',T[Math.random()*T.length|0].id);await d('enter');
 for(let i=0;i<30&&me().alive;i++){const R=(v.S.R[me().room]||[]),c=Math.random(),who=Object.values(v.S.P).find(q=>q.room&&q.id!=me().id&&q.alive);if(R.length&&c<.4)await d('take',R[0]);else if(who&&c<.6)await d('squeal',{who:who.id,room:me().room});else if(who&&c<.9)await d('attack',['machine gun','laser pistol','atomizer','cobra venom','gas grenade'][Math.random()*5|0]);else if(c>.97)await d('read');else await d('go','NSEWUD'[Math.random()*6|0])}}
for(let day=0;day<4;day++){await Promise.all(k.map(turn));for(const[n,S]of ships())ok(count(S)==92,`day ${day} ship ${n} items ${count(S)}`);now+=864e5}
console.log('calls',calls,codes,'leaks',leaks,'kinds',Object.keys(kinds).length);ok(!leaks,'leaks');
for(const[c,a]of[['go','__proto__'],['take','__proto__'],['target','__proto__'],['squeal',{who:'constructor',room:3}],['squeal',{who:'c0',room:1e9}],['squeal',null],['attack',{}],['zzz',1],['go',null]]){await say(k[0],'enter');const o=await say(k[0],c,a);ok(o[0]==200&&(c=='zzz'||o[1].msg?.bad),'odd '+c+JSON.stringify(o[1].msg))}
ok(!(await claim(env,'ABCDEFGHJKLM')),'claim stranger');ok(await claim(env,k[0].slice(0,4)+'-'+k[0].slice(4).toLowerCase()),'claim');{const o=(await say(k[0],'hello'))[1].S;ok(o.P[o.me].name=='VIDEOVILLAIN','villain')}ok((await say(key(),'join',0,'VIDEOVILLAIN',77))[0]==400,'nobody else');
// midnight Eastern, a long absence, and coming back
let v=(await say(k[1],'hello'))[1];const d0=v.S.day;now=Date.parse('2027-01-10T04:59:00Z');v=(await say(k[1],'hello'))[1];const d1=v.S.day;now+=120e3;v=(await say(k[1],'go','N'))[1];ok(v.S.day==d1+1&&v.rep,'midnight '+v.S.day+' '+d1);ok(v.S.P[v.S.me].moves==60,'new moves');
now+=40*864e5;const t=performance.now();v=(await say(k[1],'hello'))[1];const other=(await say(k[2],'hello'));console.log('after 40 days: ms',(performance.now()-t).toFixed(0),'aboard',Object.values(v.S.P).filter(q=>!q.house).length,'returning caller',other[0],other[1].moved);ok(other[1].moved,'reboard');
console.log('size of a ship',Math.max(...D.prepare('SELECT length(body) n FROM ships').all().map(r=>r.n)),'net kept',D.prepare('SELECT COUNT(*) n FROM callers WHERE net IS NOT NULL').get().n);console.log(bad?'PROBLEMS '+bad:'server ok');process.exitCode=bad?1:0
