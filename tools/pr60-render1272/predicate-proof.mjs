import assert from 'node:assert/strict';
const shown=(s,vis)=>((vis>>s)&1)!==0,cut=(s,mask)=>((mask>>s)&1)!==0;
const val=[0,0.4999999701976776,0.5,0.5000000596046448,1,NaN];
const chans=[[-1,-1,-1,-1],[0,-1,-1,-1],[0,1,-1,-1],[1,0,-1,-1],[0,1,2,3],[3,2,1,0],[1,3,0,2],[3,3,0,-1]];
let checked=0;
for(const map of chans)for(let vis=0;vis<16;vis++)for(let mask=0;mask<16;mask++)
 for(let k=0;k<val.length**4;k++){
  const q=map.map((_v,i)=>val[Math.floor(k/val.length**i)%val.length]);
  const known=s=>map[s]>=0&&shown(s,vis)&&q[map[s]]>=.5;
  let old=map.findIndex((_v,s)=>known(s));
  if(old>=0&&cut(old,mask)){
   const first=old;old=-1;
   for(let s=first+1;s<4;s++){
    const c=map[s];if(c>=0&&shown(s,vis)&&Math.fround(q[c]-.5)>=0&&!cut(s,mask)){old=s;break;}
   }
  }
  for(let t=0;t<4;t++){
   const c=map[t];
   const inside=c>=0&&q[c]>=.5;
   if(!inside)continue;
   const next=known(t)&&!cut(t,mask)&&map.every((_v,s)=>s>=t||!known(s)||cut(s,mask));
   assert.equal(next,old===t,[q,map,vis,mask,t,old].join('/'));checked++;
  }
 }
console.log(JSON.stringify({checked,threshold:val.slice(0,5),nan:true,aliases:true}));
