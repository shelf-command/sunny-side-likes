// How kind is the table, and how often does the bank break? Plays thousands of days with careful and careless callers.
import {act,deal} from '../jack.js';const r=n=>Math.random()*n|0;
const deck=()=>{const d=Array.from({length:52},(_,i)=>i);for(let i=51;i>25;i--){const j=r(i+1);[d[i],d[j]]=[d[j],d[i]]}return d.slice(26)};
const T=c=>{let t=0,a=0;for(const x of c){const k=x%13;t+=k?Math.min(k+1,10):11;a+=!k}while(t>21&&a){t-=10;a--}return[t,a>0]};
const play=(h,cr,good)=>{while(!h.done){const[m,soft]=T(h.p),u=T([h.d[0]])[0];if(good&&h.p.length==2&&cr>=h.bet*2&&!soft&&(m==11||m==10&&u<10||m==9&&u>2&&u<7)){h=act(h,'double');break}h=act(h,(good?soft?m<18||m==18&&u>8:m<12||m<17&&u>6||m==12&&u<4:m<16)?'hit':'stand')}return h.won};
for(const g of[1,0]){let w=0;const N=300000;for(let i=0;i<N;i++)w+=play(deal(10,deck()),1e9,g);console.log(g?'careful':'careless','loses',(-w/N*10).toFixed(2)+'% of each bet')}
const[BANK=500,MORE=250,TOP=18]=process.argv.slice(2).map(Number);
for(const callers of[3,10,40]){let bank=BANK,B=[],top=[];const D=1500;for(let d=0;d<D;d++){const size=()=>BANK+MORE*Math.min(TOP,B.filter(x=>x>d-7).length);bank=Math.min(bank,size());for(let c=0;c<callers;c++){let cr=100,pk=100;const bet=[5,10,25,50,100][r(5)];for(let h=0;h<30&&cr>0;h++){const w=play(deal(Math.min(bet,cr),deck()),cr,r(2));cr+=w;bank-=w;pk=Math.max(pk,cr);if(bank<=0){B.push(d);bank=size()}}top.push(pk)}}top.sort((a,b)=>b-a);console.log(callers,'callers a day: bank breaks every',(D/B.length).toFixed(1),'days; typical best',top[top.length>>1],'top tenth',top[top.length/10|0],'record',top[0])}
