// Checks the rules against the published move counts, the ways a game can end, and that the house players rank as they should.
import {START,HOUSE,ending,inCheck,keyOf,legal,play,san,square,think} from './engine.js';
let bad=0;const ok=(c,m)=>{if(!c){bad++;console.log('FAIL',m)}};
export const fen=f=>{const[b,t,c,e]=f.split(' ');return{b:b.replaceAll('/','').replace(/\d/g,n=>'.'.repeat(n)),t,c:c=='-'?'':c,e:e=='-'?-1:'abcdefgh'.indexOf(e[0])+8*(8-e[1]),h:0}};
const perft=(s,d)=>{const L=legal(s);if(d==1)return L.length;let n=0;for(const m of L)n+=perft(play(s,m),d-1);return n};
const t0=Date.now();
for(const[f,d,n]of[['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -',3,8902],['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -',3,97862],['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -',4,43238],['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -',3,9467],['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ -',3,62379],['r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - -',3,89890]]){const g=perft(fen(f),d);ok(g==n,`${f} ${g} not ${n}`)}
console.log('move counts',Date.now()-t0,'ms');
const go=(L,s=START)=>{const seen=[keyOf(s)];for(const x of L.split(' ')){const m=legal(s).find(m=>san(s,m).replace(/[+#]/,'')==x.replace(/[+#]/,''));if(!m){ok(0,'no move '+x);return{}}s=play(s,m);seen.push(keyOf(s))}return{s,e:ending(s,seen)}};
ok(go('f3 e5 g4 Qh4#').e?.how=='mate'&&go('f3 e5 g4 Qh4#').e.won=='b','fools mate');ok(go('e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#').e?.won=='w','scholars');
ok(go('Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1').e==null&&go('Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8').e?.how=='three','three times');
ok(ending(fen('k7/2Q5/2K5/8/8/8/8/8 b - -'))?.how=='stale','stalemate');for(const[f,h]of[['k7/8/2K5/8/8/8/8/8','bare'],['k7/8/2K5/8/8/8/8/6N1','bare'],['k4b2/8/2K5/8/8/8/8/2B5','bare'],['k3b3/8/2K5/8/8/8/8/2B5',undefined],['k7/8/2K5/8/8/8/8/5NN1',undefined],['k7/8/2K5/8/8/8/8/6P1',undefined]])ok(ending(fen(f+' w - -'))?.how==h,'material '+f);
ok(ending({...fen('k7/8/2K5/8/8/8/8/6R1 w - -'),h:100})?.how=='fifty','fifty');ok(go('e4 a6 e5 d5 exd6').s.b[square(27)=='d5'?27:0]=='.','en passant');
{const s=fen('4k3/8/8/8/8/8/8/R3K2R w KQ -');ok(san(s,[60,62])=='O-O'&&san(s,[60,58])=='O-O-O','castle names');ok(san(fen('4k3/8/8/8/8/8/8/R4R1K w - -'),[56,59])=='Rad1','twin file');ok(san(fen('7k/P7/8/8/8/8/8/K7 w - -'),[8,0,'q'])=='a8=Q+','promote')}
if(process.argv[2]!='quick'){ // house against house, sides swapped each game
 const game=(A,B)=>{let s=START,seen=[keyOf(s)],n=0,e;while(!(e=ending(s,seen))&&n++<240){const o={...(s.t=='w'?A:B).o};if(o.ms)o.ms=60;const m=think(s,seen,o);ok(legal(s).some(x=>x.join()==m.join()),'house broke a rule');s=play(s,m);if(!s.h)seen=[];seen.push(keyOf(s))}return e?.won??'d'};
 for(const[a,b]of[[0,1],[1,2]]){let w=0,d=0,G=10;for(let i=0;i<G;i++){const r=game(HOUSE[i%2?b:a],HOUSE[i%2?a:b]);if(r=='d')d++;else if((r=='w')==!!(i%2))w++}console.log(`${HOUSE[b].name} beat ${HOUSE[a].name} ${w} of ${G}, ${d} drawn`);ok(w>=6,'ranking')}
 // mate in one and in two are found, and a won ending is won
 for(const[f,m]of[['6k1/5ppp/8/8/8/8/8/K2R4 w - -','Rd8#'],['r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq -','Qxf7#']]){const s=fen(f);for(const h of HOUSE.slice(2))ok(san(s,think(s,[],{...h.o,ms:400}))==m,h.name+' missed '+m)}
 for(const f of['8/8/8/4k3/8/8/8/K6R w - -','8/8/8/4k3/8/8/8/K6Q w - -']){let s=fen(f),seen=[keyOf(s)],e,n=0;while(!(e=ending(s,seen))&&n++<120){s=play(s,think(s,seen,{depth:6,ms:120}));seen.push(keyOf(s))}ok(e?.how=='mate',f+' ended '+e?.how+' after '+n);console.log('ending won in',Math.ceil(n/2))}}
console.log(bad?bad+' failed':'rules ok',Date.now()-t0,'ms');process.exitCode=+!!bad;
