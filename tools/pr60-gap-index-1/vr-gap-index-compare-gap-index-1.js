// Optional conservative R8/child-index certificate for the original section clock.
// No new dense source: both byte arrays are the immutable, already accepted sources.
// 8^3 dual-cell tiles. A directory word is 0=unknown, 1=full, or the word offset of 16 payload words.
export const GAP_INDEX_WIDTH=1024, GAP_INDEX_BYTES=4*1024*1024, GAP_INDEX_SCAN=32*1024*1024;
export function createGapIndex(distance,kids,dims,{maxScan=GAP_INDEX_SCAN,maxBytes=GAP_INDEX_BYTES,now=()=>performance.now()}={}){
 const n=dims?.[0]*dims?.[1]*dims?.[2], w=dims?.[0],h=dims?.[1],d=dims?.[2];
 if(!(distance instanceof Uint8Array)||distance.length!==n||
    !Array.isArray(dims)||dims.length!==3||!dims.every(x=>Number.isInteger(x)&&x>=2&&x<=512)||
    (kids!==null&&(!(kids instanceof Uint8Array)||kids.length!==2*n)))return null;
 const nx=Math.ceil(w/8),ny=Math.ceil(h/8),nz=Math.ceil(d/8),count=nx*ny*nz,
       words=Math.floor(Math.min(maxBytes,GAP_INDEX_BYTES)/(GAP_INDEX_WIDTH*4))*GAP_INDEX_WIDTH;
 if(!Number.isFinite(words)||words<count+16||!(maxScan>0))return null;
 const plane=w*h, offs=[0,1,w,w+1,plane,plane+1,plane+w,plane+w+1];
 const data=new Uint32Array(Math.min(words,Math.ceil(17*count/GAP_INDEX_WIDTH)*GAP_INDEX_WIDTH)),tileWords=new Uint32Array(16);
 let bytes=0,done=false,number=0,sample=0,set=0,used=count,positive=0;
 function complete(){
  if(positive===0){done=true;return true;}
  done=true;return true;
 }
 return {
  get done(){return done},
  get bytesRead(){return bytes},
  step(until){
   if(done)return true;
   // One row (8 cells) at a time, not a whole brick, to bound an overshoot of the idle time limit.
   let checks=0;
   while(now()<until){
    if(number>=count||bytes+8*8*(kids?2:1)>maxScan)return complete();
    // 251 is prime and larger than all three grid factors (each <=64).
    // Permute the tiles, so a stopped bounded scan does not describe only its lowest Z slices.
    const key=(number*251)%count,bx=key%nx,by=Math.floor(key/nx)%ny,bz=Math.floor(key/(nx*ny));
    const y=(sample>>3)&7,z=sample>>6, ay=by*8+y,az=bz*8+z;
    for(let x=0;x<8;x++,sample++){
     const ax=bx*8+x;
     if(ax>=w-1||ay>=h-1||az>=d-1)continue;
     const i=ax+w*ay+plane*az;let safe=true;
     for(const off of offs){
      bytes++;
      if(distance[i+off]>2){safe=false;break;}
      if(kids){bytes++;if(kids[(i+off)*2+1]!==0){safe=false;break;}}
     }
     if(safe){const bit=x+(y<<3)+(z<<6);tileWords[bit>>>5]|=1<<(bit&31);set++;}
    }
    if(sample===512){
     if(set===512){data[key]=1;positive++;}
     else if(set&&used+16<=data.length){data[key]=used;data.set(tileWords,used);used+=16;positive++;}
     number++;sample=0;set=0;tileWords.fill(0);
    }
    if(++checks>=32)return false;
   }
   return false;
  },
  result(){
   if(!done||!positive)return null;
   return {data:data.subarray(0,Math.ceil(used/GAP_INDEX_WIDTH)*GAP_INDEX_WIDTH),
    width:GAP_INDEX_WIDTH,height:Math.ceil(used/GAP_INDEX_WIDTH),positive,read:bytes,tiles:number};
  }
 };
}
