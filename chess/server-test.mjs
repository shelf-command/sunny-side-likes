// Plays the real chess code against a small database: finding games, moves, endings, clocks, rematches and many callers at once.
import {DatabaseSync} from 'node:sqlite';import {SHIP_SCHEMA} from '../ship.js';import {JACK_SCHEMA} from '../jack.js';import {CHESS_SCHEMA,chess,tidyChess} from '../chess.js';import {FIRST,SECOND} from '../ship/engine.js';import {START,legal,play,san} from './engine.js';
let bad=0;const ok=(c,m)=>{if(!c){bad++;console.log('FAIL',m)}};
const D=new DatabaseSync(':memory:');[...SHIP_SCHEMA,...JACK_SCHEMA,...CHESS_SCHEMA].forEach(s=>D.exec(s));const wait=()=>new Promise(r=>setImmediate(r));
const raw=(q,b)=>{const s=D.prepare(q);if(/^SELECT/.test(q))return{results:s.all(...b),meta:{changes:0}};return{results:[],meta:{changes:Number(s.run(...b).changes)}}};
const P=(q,b=[])=>({q,b,bind:(...x)=>P(q,x),async first(){await wait();return D.prepare(q).get(...b)??null},async all(){await wait();return raw(q,b)},async run(){await wait();return raw(q,b)}});
const env={DB:{prepare:q=>P(q),async batch(L){await wait();D.exec('BEGIN');try{const o=L.map(s=>raw(s.q,s.b));D.exec('COMMIT');return o}catch(e){D.exec('ROLLBACK');throw e}}}};
let now=Date.parse('2026-12-28T15:00:00Z');const A='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',key=()=>Array.from({length:12},()=>A[Math.random()*32|0]).join(''),HR=36e5;
const say=async(k,o,a,name,ip=k)=>{const q=new Request('https://x/chess',{method:'POST',headers:{'cf-connecting-ip':String(ip)},body:JSON.stringify({key:k,do:o,a,name})});Object.defineProperty(q,'cf',{value:{country:'US',regionCode:'OH'}});const r=await chess(q,env,async x=>'n'+x,now);if(r[0]==500)bad++;return r},S=async(...x)=>(await say(...x))[1];
const nm=i=>FIRST[i%FIRST.length]+' '+SECOND[(i*7)%SECOND.length];let made=0;const caller=async()=>{const k=key();const r=await say(k,'join',0,nm(made++));ok(r[0]==200,'join '+JSON.stringify(r));return k};
const run=async(W,B,id,L)=>{let s=START,n=0,v;for(const x of L.split(' ')){const m=legal(s).find(m=>san(s,m)==x);if(!m){ok(0,'bad test move '+x);return}v=await S(n%2?B:W,'move',[id,n,...m]);s=play(s,m);n++;ok(v.game&&v.game.mv.length==n&&!v.msg,'move '+x+' '+JSON.stringify(v).slice(0,200))}return v};
ok((await say(key(),'hello'))[0]==404,'stranger');ok((await say(key(),'join',0,'RUDE WORD'))[0]==400,'name');ok((await say('x','hello'))[0]==400,'key');
const a=await caller(),b=await caller(),c=await caller();
{let v=await S(a,'play');ok(v.waiting.length==1&&!v.games.length,'on the board');v=await S(a,'play');ok(v.waiting.length==1,'only one at a time');
 v=await S(b,'play');ok(v.game?.me=='w'&&v.game.foe.name==nm(0)&&v.game.foe.st=='OH','picked up');const g=v.game.id;ok((await S(a,'hello')).games[0]?.turn===false,'black waits');
 ok((await S(a,'move',[g,0,52,36])).msg,'not your move');ok((await S(b,'move',[g,0,52,28])).msg,'illegal');ok((await S(b,'move',[g,1,52,36])).msg,'wrong count');ok(!(await S(c,'move',[g,0,52,36])).game,'not in the game');ok(!(await S(c,'game',[g])).game,'nor may look');
 for(const x of[[g,0,-1,99],[g,0,'52',36],[g,0,null,{}],[{}],['x'],null,[g,0,52,36,'k']])ok((await S(b,'move',x)).msg,'nonsense');
 v=await run(b,a,g,'e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#');ok(v.game.over&&v.game.how=='mate'&&v.game.won=='w'&&v.game.counted,'mate');
 v=await S(a,'hello');ok(v.l==1&&v.over.length==1&&!v.games.length,'loser told');await S(a,'game',[g]);ok(!(await S(a,'hello')).over.length,'told once');ok((await S(b,'hello')).w==1&&!(await S(b,'hello')).over.length,'winner');
 v=await S(b,'again',[g]);ok(v.waiting[0]?.again,'offer rematch');v=await S(a,'hello');ok(v.asked[0]?.foe.name==nm(1),'asked');ok(!(await S(c,'play')).game,'a rematch is not for strangers');await S(c,'cancel',[(await S(c,'hello')).waiting[0].id]);
 v=await S(a,'again',[g]);ok(v.game?.me=='w','sides trade '+JSON.stringify(v).slice(0,200));ok((await S(b,'hello')).games.length==1,'one game only');
 // quick looks, chat, draws
 const g2=v.game.id;ok((await S(a,'look',[g2,v.game.v])).same,'same');await S(b,'say',[g2,1]);v=await S(a,'look',[g2,v.game.v]);ok(v.game.say.foe===1,'heard');ok((await say(a,'say',[g2,99]))[0]==400,'no other words');ok((await say(a,'say',[g2,'hi']))[0]==400,'no typing');
 await S(a,'draw',[g2]);ok((await S(a,'draw',[g2])).msg,'once');ok((await S(b,'hello')).games[0].off,'offer shown');await S(b,'nodraw',[g2]);ok((await S(b,'game',[g2])).game.off==null,'refused');ok((await S(a,'draw',[g2])).msg.includes('already'),'not again until a move');
 await S(b,'draw',[g2]);v=await S(a,'draw',[g2]);ok(v.game.over&&v.game.won==null&&v.game.how=='agree','agreed');ok((await S(a,'hello')).d==1,'draw counted');}
{// quitting early is called off, later it counts; the clock
 let v=await S(a,'friend');ok(/^[A-HJ-NP-Z2-9]{6}$/.test(v.code),'code');ok((await S(a,'code',v.code)).msg.includes('own'),'own code');ok(!(await S(c,'play')).game,'private');await S(c,'cancel',[(await S(c,'hello')).waiting[0].id]);ok((await S(b,'code','zzz')).msg&&(await S(b,'code','ZZZZZZ')).msg,'wrong code');
 v=await S(b,'code',v.code.toLowerCase());let g=v.game.id;ok(!(await S(c,'code',v.code||'AAAAAA')).game,'full');v=await S(b,'resign',[g]);ok(v.game.how=='off'&&v.game.won==null&&!v.game.counted&&(await S(b,'hello')).l==0,'called off');
 const L='e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7';v=await S(a,'friend');v=await S(b,'code',v.code);g=v.game.id;await run(b,a,g,L);v=await S(b,'resign',[g]);ok(v.game.how=='quit'&&v.game.won=='b'&&v.game.counted,'resign '+JSON.stringify(v.game).slice(-200));
 v=await S(a,'friend');v=await S(b,'code',v.code);g=v.game.id;await run(b,a,g,L);now+=71*HR;ok((await S(a,'hello')).games.length==1,'still time');now+=2*HR;v=await S(a,'hello');ok(!v.games.length&&v.over.at(-1).how=='late','time ran out');v=(await S(a,'game',[g])).game;ok(v.won=='b'&&!v.counted,'fourth this week does not count '+JSON.stringify(v).slice(-120));
 now+=8*24*HR;v=await S(a,'friend');v=await S(c,'code',v.code);g=v.game.id;await run(c,a,g,L+' Re1');now+=80*HR;await tidyChess(env,now);ok((await S(c,'hello')).w==1,'the hourly sweep');
 v=await S(a,'friend');v=await S(c,'code',v.code);now+=80*HR;ok((await S(a,'hello')).over.at(-1)?.how=='off','never started');now+=31*24*HR;await tidyChess(env,now);ok(D.prepare('SELECT COUNT(*) n FROM chess').get().n==0,'old games erased')}
{// five at most, waiting games lapse
 const x=await caller();for(let i=0;i<5;i++)await S(x,'friend');ok((await S(x,'friend')).msg.includes('5')&&(await S(x,'play')).msg.includes('5'),'five');now+=15*24*HR;await tidyChess(env,now);ok(!(await S(x,'hello')).waiting.length,'lapsed')}
{// a crowd dials in at once: everybody is paired once, nobody twice
 const K=[];for(let i=0;i<30;i++)K.push(await caller());await Promise.all(K.map(k=>S(k,'play')));let on=0,w=0;for(const k of K){const v=await S(k,'hello');on+=v.games.length;w+=v.waiting.length;ok(v.games.length+v.waiting.length==1,'one each')}ok(on+w==30&&on%2==0,'pairs '+on+' '+w);console.log('crowd: playing',on,'waiting',w);
 // random games to the end, each move sent three times at once
 let done=0,hows={};const G=[...new Set((await Promise.all(K.map(async k=>(await S(k,'hello')).games[0]?.id))).filter(Boolean))].slice(0,8);const by=new Map;for(const k of K){const g=(await S(k,'hello')).games[0];if(g)by.set(g.id+g.me,k)}
 for(const g of G){let s=START,n=0;for(;n<1500;n++){const L=legal(s),m=L[Math.random()*L.length|0],R=await Promise.all(n%20?[S(by.get(g+s.t),'move',[g,n,...m])]:[1,2,3].map(()=>S(by.get(g+s.t),'move',[g,n,...m])));s=play(s,m);const v=R.find(r=>r.game)?.game;if(!v||v.mv.length!=n+1||v.s.b!=s.b){ok(0,'out of step '+n);break}if(v.over){done++;hows[v.how]=(hows[v.how]||0)+1;break}}
  const r=D.prepare('SELECT LENGTH(body) l FROM chess WHERE id=?').get(g).l;ok(r<25000,'size '+r)}console.log('random games finished',done,'of',G.length,hows)}
{const T=(await S(b,'board'));ok(T.top.length&&T.top.every((r,i)=>!i||r.w<=T.top[i-1].w)&&T.st=='OH'&&T.top.some(r=>r.me),'top 10');ok((await S(b,'state',false)).hide&&!(await S(b,'board')).top.find(r=>r.me).st,'state hidden')}
const s=D.prepare('SELECT SUM(w) w,SUM(l) l,SUM(d) d FROM chessers').get();ok(s.w==s.l&&s.d%2==0,'books balance '+JSON.stringify(s));
console.log(bad?bad+' failed':'server ok');process.exitCode=+!!bad;
