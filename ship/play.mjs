// Lets one more crew-minded player stand in for a caller, to see how the game treats a steady player.
import fs from 'fs';const G=new Function(fs.readFileSync(new URL('./engine.js',import.meta.url),'utf8')+';return{newShip,addPlayer,night,seeded,crewDay}')();
let k=0,d=0,x=0,w=0;for(let s=0;s<80;s++){const r=G.seeded(s+500);let S=G.newShip(r);for(let i=0;i<8;i++)G.addPlayer(S,'c'+i,'C'+i,1,r);G.addPlayer(S,'me','ME',0,r);for(let n=0;n<30;n++){const c=S.round,b=S.P.me.kills;G.crewDay(S,S.P.me,r);k+=S.P.me.kills-b;S=G.night(S,r);d++;x+=!S.P.me.alive;w+=S.round!=c}}
console.log('steady player: kills a day',(k/d).toFixed(2),'caught',(100*x/d).toFixed(0)+'%','days per ship',(d/Math.max(1,w)).toFixed(0));
