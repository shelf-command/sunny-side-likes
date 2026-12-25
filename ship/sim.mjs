import fs from 'fs';const src=fs.readFileSync(new URL('./engine.js',import.meta.url),'utf8');
const G=new Function(src+';return{MAP,NOOKS,newShip,addPlayer,night,seeded,path,THING,RULE,go,take,leave,attack,squeal,enter,wake,readSqueals,ARMS}')();const{MAP,NOOKS}=G;
const ok=(c,t)=>{if(!c){console.log('FAIL',t);process.exitCode=1}};
ok(MAP.length==106,'105 rooms, got '+(MAP.length-1));ok(new Set(MAP.slice(1).map(m=>m.name)).size==105,'names unique');ok(MAP.slice(1).every(m=>m.name&&m.say),'all named');
for(const m of MAP.slice(1)){ok(G.path(1,m.id),'reach');for(const k in m.out)ok(Object.values(MAP[m.out[k]].out).includes(m.id),'two-way '+m.name);ok(m.name.length<=24,'long '+m.name)}
console.log('decks',[0,1,2,3].map(d=>MAP.filter(m=>m&&m.deck==d).length),'dead ends',NOOKS.length,'farthest',Math.max(...MAP.slice(1).map(m=>G.path(1,m.id).length)));
const crew=['RUSTY','BOLTS','SPROCKET','DIZZY','TINKER','PATCH','WIDGET','FIDGET'];
for(const [label,rooms] of [['hallway',MAP.filter(m=>m&&m.hall).map(m=>m.id)],['dead end',NOOKS]]){let nights=0,out=0,steps=0,sq=0,kills=0,rounds=0;
 for(let s=0;s<60;s++){const r=G.seeded(s+1);let S=G.newShip(r);crew.forEach((n,i)=>G.addPlayer(S,'c'+i,n,1,r));G.addPlayer(S,'me','ME',0,r);for(let d=0;d<25;d++){const me=S.P.me;G.wake(S,me,r);me.room=rooms[r()*rooms.length|0];me.night={steps:0,notes:[]};const rd=S.round;S=G.night(S,r);if(S.round!=rd){rounds++;continue}nights++;out+=!S.P.me.alive;steps+=S.P.me.night.steps;sq+=S.P.me.night.notes.some(x=>/squealed/.test(x));
   const items=Object.values(S.R).flat().length+Object.values(S.P).reduce((a,p)=>a+p.bag.length,0);ok(items==92,'items '+items);ok(Object.values(S.P).every(p=>p.bag.length<=4&&p.moves>=0),'limits');kills=S.news.length}}
 console.log(label,'got',(100*out/nights).toFixed(0)+'%','footsteps/night',(steps/nights).toFixed(1),'squealed',(100*sq/nights).toFixed(0)+'%','rounds',rounds)}
