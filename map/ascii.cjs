// Draws the USA and the world in letters. Each spot is checked against the real outlines; borders fall where two neighbors meet.
const fs=require('fs'),t=require('topojson-client'),g=require('d3-geo');const N=[78,40];
const J=f=>JSON.parse(fs.readFileSync('node_modules/'+f));
const P=g.geoAlbersUsa().scale(1300).translate([487.5,305]),Q=g.geoNaturalEarth1().scale(180).translate([487.5,265]);
const US=t.feature(...(x=>[x,x.objects.states])(J('us-atlas/states-10m.json'))).features.filter(f=>+f.id<57),W=t.feature(...(x=>[x,x.objects.countries])(J('world-atlas/countries-110m.json'))).features.filter(f=>f.id!='010');
const bb=F=>F.map(f=>[f,g.geoBounds(f)]);const who=(B,p)=>{if(!p)return -1;return B.findIndex(([f,b])=>{const inLon=b[0][0]<=b[1][0]?p[0]>=b[0][0]&&p[0]<=b[1][0]:p[0]>=b[0][0]||p[0]<=b[1][0];return p[1]>=b[0][1]&&p[1]<=b[1][1]&&inLon&&g.geoContains(f,p)})};
function draw(F,proj,box,cols,rows,ch){const B=bb(F),G=[];const [x0,y0,x1,y1]=box,cw=(x1-x0)/cols,rh=(y1-y0)/rows;for(let r=0;r<rows;r++){G[r]=[];for(let c=0;c<cols;c++){const V={};for(const[a,b]of[[.5,.5],[.2,.25],[.8,.25],[.2,.75],[.8,.75]]){const at=[x0+(c+a)*cw,y0+(r+b)*rh],ll=proj.invert(at),bk=ll&&proj(ll),k=bk&&Math.hypot(bk[0]-at[0],bk[1]-at[1])<2?who(B,ll):-1;if(k>=0)V[k]=(V[k]||0)+1}const e=Object.entries(V).sort((a,b)=>b[1]-a[1]);const n=e.reduce((s,x)=>s+x[1],0);G[r][c]=n>=2?+e[0][0]:-1}}
 const own=G.map(L=>L.map(k=>k<0?' ':String.fromCharCode(k+48+(k+48>=92?1:0))).join('').trimEnd());own.names=F.map(f=>f.properties.name);draw.own=own;return G.map((L,r)=>L.map((k,c)=>k<0?' ':ch(k,L[c+1]??-1,G[r+1]?.[c]??-1,L[c-1]??-1,G[r-1]?.[c]??-1)).join('').trimEnd())}
const edge=(k,R,D,L,U)=>{const lr=R>=0&&R!=k,ud=D>=0&&D!=k;return ud&&lr?'+':lr?'|':ud?'-':(R<0||D<0||L<0||U<0)?':':'.'};
const box={us:[0,5,975,600],w:[10,0,965,480]};
const us=draw(US,P,box.us,N[0],27,edge),uo=draw.own,w=draw(W,Q,box.w,N[0],23,(k,R,D,L,U)=>(R<0||D<0||L<0||U<0)?':':'.');
fs.writeFileSync('ascii.json',JSON.stringify({us,w,uo,un:uo.names,wo:draw.own}));console.log(us.join('\n'));console.log(w.join('\n'));
