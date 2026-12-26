// Plays the real blackjack code against a small database: the rules, many callers at once, days going by, and double taps.
import {DatabaseSync} from 'node:sqlite';import {SHIP_SCHEMA,claim} from '../ship.js';import {JACK_SCHEMA,act,deal,jack,natural,shuffled,stateOf,total} from '../jack.js';import {FIRST,SECOND} from '../ship/engine.js';
let bad=0;const ok=(c,m)=>{if(!c){bad++;console.log('FAIL',m)}};
// ---- rules. 0-12 are one suit, ace to king.
ok(total([0,12])==21&&total([0,13,26])==13&&total([0,8,9])==20&&total([0,0,9,9])==22&&total([4,5,9])==21,'totals');ok(natural([0,9])&&!natural([6,6,6]),'natural');
const D4=(p1,d1,p2,d2,...k)=>[p1,d1,p2,d2,...k,1,1,1,1,1,1];
for(const[deck,moves,how,won]of[[D4(0,5,12,9),[],'blackjack',15],[D4(0,0,12,9),[],'push',0],[D4(8,0,9,9),[],'dealer',-10],[D4(9,9,9,6),['stand'],'win',10],[D4(9,9,6,7),['stand'],'lose',-10],[D4(9,9,7,7),['stand'],'push',0],
 [D4(9,9,5,6,9),['hit'],'bust',-10],[D4(9,9,5,5,4,9),['hit'],'over',10],[D4(4,9,5,6,9),['double'],'win',20],[D4(4,9,5,6,1),['double'],'lose',-20],[D4(9,0,9,5),['stand'],'win',10],[D4(0,9,4,9,2),['hit'],'open'],[D4(9,9,0+6,5,3,9),['hit'],'over',10]]){
 let h=deal(10,deck);for(const m of moves)h=act(h,m);ok(how=='open'?!h.done:h.how==how&&h.won==won,`${how} got ${h.how} ${h.won}`)}
{const n=Array(52).fill(0);for(let i=0;i<20000;i++){const s=shuffled();n[s[0]]++;if(new Set(s).size!=26)bad++}ok(Math.min(...n)>300&&Math.max(...n)<470,'shuffle '+Math.min(...n)+' '+Math.max(...n))}
// ---- server
const D=new DatabaseSync(':memory:');[...SHIP_SCHEMA,...JACK_SCHEMA].forEach(s=>D.exec(s));const wait=()=>new Promise(r=>setImmediate(r));
const raw=(q,b)=>{const s=D.prepare(q);if(/^SELECT|RETURNING/.test(q)){const r=s.all(...b);return{results:r,meta:{changes:0}}}return{results:[],meta:{changes:Number(s.run(...b).changes)}}};
const P=(q,b=[])=>({q,b,bind:(...x)=>P(q,x),async first(){await wait();return D.prepare(q).get(...b)??null},async all(){await wait();return raw(q,b)},async run(){await wait();return raw(q,b)}});
const env={DB:{prepare:q=>P(q),async batch(L){await wait();D.exec('BEGIN');try{const o=L.map(s=>raw(s.q,s.b));D.exec('COMMIT');return o}catch(e){D.exec('ROLLBACK');throw e}}}};
let now=Date.parse('2026-12-26T15:00:00Z'),calls=0;const A='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',key=()=>Array.from({length:12},()=>A[Math.random()*32|0]).join('');
const say=async(key,o,a,name,ip=1)=>{calls++;return jack(new Request('https://x/jack',{method:'POST',headers:{'cf-connecting-ip':String(ip)},body:JSON.stringify({key,do:o,a,name})}),env,async x=>'n'+x,now)};
const nm=i=>FIRST[i%FIRST.length]+' '+SECOND[(i*7)%SECOND.length],K=[],house=()=>D.prepare('SELECT n FROM house').get()?.n;
ok((await say(key(),'hello'))[0]==404,'stranger');ok((await say(key(),'join',0,'RUDE WORD'))[0]==400,'name');ok((await say('x','hello'))[0]==400,'key');
const J=await Promise.all(Array.from({length:40},(_,i)=>{const x=key();K.push(x);return say(x,'join',0,nm(i),100+i)}));ok(J.every(x=>x[0]==200&&x[1].credits==100&&x[1].hands==30&&x[1].bank==500&&!x[1].news),'join');
for(const a of[0,-5,101,1.5,'10',null,1e9])ok((await say(K[0],'bet',a))[1].msg,'bad bet '+a);ok((await say(K[0],'hit'))[1].msg,'hit with no hand');
let leaks=0,seen=0;
async function day(x,size){let v=(await say(x,'hello'))[1];for(let g=0;g<200&&v.credits>0&&v.hands>0;g++){const b4=v.credits;v=(await say(x,'bet',Math.min(size,100,v.credits)))[1];while(v.hand&&!v.hand.done){seen++;if(v.hand.d.length!=1||v.hand.k||JSON.stringify(v).includes('"k"'))leaks++;const up=v.hand.theirs,m=v.hand.mine;v=(await say(x,m==11&&v.credits>=v.hand.bet*2&&v.hand.p.length==2?'double':m<12||m<17&&up>=7?'hit':'stand'))[1]}ok(v.credits==b4+v.hand.won,'credits')}return v}
let sum=()=>D.prepare('SELECT SUM(credits-100) s FROM jacks').get().s,had=()=>D.prepare('SELECT COALESCE(SUM(had),0) h, COALESCE(SUM(won),0) w, COUNT(*) c FROM broke').get();
const last=await Promise.all(K.map((x,i)=>day(x,[5,10,25,50,100][i%5])));ok(!leaks&&seen>300,'leaks '+leaks);
{// every credit is accounted for: start + refills - winnings = what is left
 const L=D.prepare('SELECT * FROM broke ORDER BY n').all();let b=500-sum();L.forEach((r,i)=>{b+=(500+250*Math.min(18,i+1))-(r.had-r.won)});ok(b==house(),`bank ${house()} expected ${b}, broken ${L.length}`)}
ok(last.every(v=>v.credits>=0&&v.hands>=0),'below zero');ok((await say(K[0],'bet',1))[1].msg,'no more today');
// double taps: only one counts
now+=864e5;await say(K[1],'hello');{const h0=(await say(K[1],'hello'))[1].hands,T=await Promise.all([1,2,3,4,5].map(()=>say(K[1],'bet',10)));const v=(await say(K[1],'hello'))[1];ok(T.every(t=>t[0]==200)&&h0-v.hands>=1&&h0-v.hands<=5,'taps');
 const w=D.prepare('SELECT hand,hands FROM jacks j JOIN callers c ON c.id=j.id WHERE c.name=?').get(nm(1));ok(w,'row')}
// a hand left open is still there on the next call, and gone the next day
{let v;for(let i=0;i<20;i++){v=(await say(K[2],i?'bet':'hello',5))[1];if(v.hand&&!v.hand.done)break}const w=(await say(K[2],'hello'))[1];ok(w.hand&&!w.hand.done&&w.hand.p.join()==v.hand.p.join(),'resume');now+=864e5;const z=(await say(K[2],'hello'))[1];ok(!z.hand&&z.credits==100&&z.hands==30,'fresh day');ok((await say(K[2],'stand'))[1].msg,'old hand')}
// breaking the bank, the news for others, and a low bank left alone overnight
D.prepare('UPDATE house SET n=3').run();let hero,o;for(const x of K.slice(5)){for(let i=0;i<9&&!o?.broke;i++){D.prepare('UPDATE house SET n=MIN(n,3)').run();o=(await say(x,'bet',5))[1];while(o.hand&&!o.hand.done)o=(await say(x,'stand'))[1]}if(o.broke){hero=x;break}}
ok(o.broke?.had<=3+15&&o.bank==o.broke.now&&o.bank>=750,'broke '+JSON.stringify(o.broke));{const n=(await say(K[2],'hello'))[1].news;ok(n.broke[0]?.name==o.name,'news '+JSON.stringify(n));const n2=(await say(K[2],'hello'))[1].news;ok(!n2.broke.length&&n2.was==o.bank,'news once')}
D.prepare('UPDATE house SET n=140').run();now+=864e5;ok((await say(K[3],'hello'))[1].bank==140,'left low');D.prepare('UPDATE house SET n=99999').run();now+=864e5;const big=(await say(K[3],'hello'))[1].bank;ok(big>=500&&big<=5000,'overnight '+big);
const B=(await say(hero,'board'))[1];ok(B.top.length==10&&B.top.every((r,i)=>!i||r.best<=B.top[i-1].best)&&B.wall[0].me,'board');{const f=K.find((x,i)=>nm(i)==B.top[2].name),v=(await say(f,'hello'))[1];ok(v.place==3&&(await say(f,'board'))[1].top[2].me,'place '+v.place)}
ok(await claim(env,hero)&&(await say(hero,'hello'))[1].name=='VIDEOVILLAIN','villain');
// states: shown, never a city, hidden on request, and it stays hidden
{const go=async(key,o,a,cf)=>{const r=new Request('https://x/jack',{method:'POST',body:JSON.stringify({key,do:o,a})});Object.defineProperty(r,'cf',{value:cf});return(await jack(r,env,async()=>'n',now))[1]},oh={country:'US',regionCode:'OH',city:'Troy'};
 await go(hero,'hello',0,oh);let b=await go(hero,'board');ok(b.st=='OH'&&b.wall[0].st=='OH'&&!JSON.stringify(b).includes('Troy'),'state');b=await go(hero,'state',false,oh);ok(b.hide&&!b.st&&!b.wall[0].st,'hide');await go(hero,'hello',0,oh);b=await go(hero,'board');ok(b.hide&&!b.st,'still hidden');b=await go(hero,'state',true,oh);ok(b.st=='OH'&&!b.hide,'show');
 await go(hero,'hello',0,{country:'CA',regionCode:'ON'});ok((await go(hero,'board')).st=='Canada','canada');for(const cf of[undefined,{},{country:'XX'},{country:'US'},{country:'T1'}])ok(!stateOf(cf),'odd place')}
console.log('calls',calls,'top',B.top.map(r=>r.best).join(' '),'broken',B.wall.length);console.log(bad?'PROBLEMS '+bad:'server ok');process.exitCode=bad?1:0
