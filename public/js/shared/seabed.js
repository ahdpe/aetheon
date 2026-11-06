// A finite, non-edible mobile layer on the existing geological bed. Offsets
// begin at zero: migration changes neither the relief nor the chemical stock.
export const SEABED_RULES=Object.freeze({version:1,bankLimit:.18,workCost:50,excavationRate:.0025,relaxation:.00012});
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const directions=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];

export class LivingSeabed {
 constructor(size,worldSize,wet,permeability){
  this.size=size;this.worldSize=worldSize;this.spacing=worldSize/size;this.wet=wet;
  this.capacity=Float64Array.from(permeability,v=>.06+.10*v);
  this.offsets=new Float64Array(size*size);this.scratch=new Float64Array(size*size);this.agitation=new Float32Array(size*size);
  this.startedAtTick=0;this.moved=0;this.energySpent=0;this.passages=0;this.preventedDamage=0;this.shelteredStrikes=0;
 }
 traverse(org,fromX,fromY,habitat){
  const dx=org.x-fromX,dy=org.y-fromY,distance=Math.hypot(dx,dy);
  if(!Number.isFinite(distance)||distance<.0001||distance>this.spacing*2||org.energy<=25||org.isDead?.())return 0;
  const x=Math.round((fromX+org.x)*.5/this.spacing),y=Math.round((fromY+org.y)*.5/this.spacing),i=y*this.size+x;
  if(x<1||x>=this.size-1||y<1||y>=this.size-1||!this.wet[i])return 0;
  const contact=clamp((org.genome.adhesion*.7+org.body.shell*.3)*org.size/6,0,1.5);
  // Passive current drift does not count as active excavation work.
  const thrust=Math.min(distance,Math.hypot(org.vx-(habitat.currentX??0),org.vy-(habitat.currentY??0)));
  const demand=SEABED_RULES.excavationRate*thrust/this.spacing*contact*(org.size/5.5);
  if(demand<=0)return 0;
  // Recently disturbed water resists deposition. This local, fading wake
  // lets repeated passages maintain a channel instead of filling each other.
  this.agitation[i]=Math.min(8,this.agitation[i]+thrust/this.spacing*contact*.25);
  let target=-1,best=Infinity;
  for(const [sx,sy]of directions){
   const j=(y+sy)*this.size+x+sx;if(!this.wet[j])continue;
   // A moving body pushes grains aside, towards the least raised neighbour.
   const score=this.offsets[j]+.018*this.agitation[j]+.025*Math.abs((dx*sx+dy*sy)/(distance*Math.hypot(sx,sy)));
   if(score<best){best=score;target=j;}
  }
  if(target<0)return 0;
  const amount=Math.max(0,Math.min(demand,this.capacity[i]+this.offsets[i],SEABED_RULES.bankLimit-this.offsets[target],(org.energy-25)/SEABED_RULES.workCost));
  if(amount<=1e-12)return 0;
  this.offsets[i]-=amount;this.offsets[target]+=amount;
  const paid=amount*SEABED_RULES.workCost;org.energy-=paid;
  this.moved+=amount;this.energySpent+=paid;this.passages++;return amount;
 }
 relax(){
  const a=this.offsets,b=this.scratch,N=this.size;b.set(a);
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
   const i=y*N+x;if(!this.wet[i])continue;this.agitation[i]*=.994459848;
   for(let axis=0;axis<2;axis++){
    if(axis===0?x===N-1:y===N-1)continue;
    const j=i+(axis===0?1:N);if(!this.wet[j])continue;
    const flux=(a[i]-a[j])*SEABED_RULES.relaxation;
    const source=flux>0?i:j,destination=flux>0?j:i;
    const amount=Math.max(0,Math.min(Math.abs(flux),this.capacity[source]+b[source],SEABED_RULES.bankLimit-b[destination]));
    b[source]-=amount;b[destination]+=amount;
   }
  }
  a.set(b);
 }
 recordShelter(damage){if(damage>0){this.preventedDamage+=damage;this.shelteredStrikes++;}}
 summary(){
  let balance=0,displaced=0,deepest=0,channels=0,focus=-1;
  for(let i=0;i<this.offsets.length;i++){const v=this.offsets[i];balance+=v;if(v<0){displaced-=v;if(-v*24>deepest){deepest=-v*24;focus=i;}if(v<-.025)channels++;}}
  return {startedAtTick:this.startedAtTick,moved:this.moved,displaced,energySpent:this.energySpent,passages:this.passages,deepest,channels,area:channels*this.spacing**2,balanceError:balance,preventedDamage:this.preventedDamage,shelteredStrikes:this.shelteredStrikes,focusPosition:deepest>.1?{x:focus%this.size*this.spacing,y:Math.floor(focus/this.size)*this.spacing}:null};
 }
 toJSON(){return {version:1,size:this.size,worldSize:this.worldSize,startedAtTick:this.startedAtTick,offsets:Array.from(this.offsets),agitation:Array.from(this.agitation),moved:this.moved,energySpent:this.energySpent,passages:this.passages,preventedDamage:this.preventedDamage,shelteredStrikes:this.shelteredStrikes};}
 fromJSON(data,tick){
  if(data===undefined){this.offsets.fill(0);this.agitation.fill(0);this.startedAtTick=tick;this.moved=this.energySpent=this.passages=this.preventedDamage=this.shelteredStrikes=0;return;}
  const finite=n=>Number.isFinite(n)&&n>=0,integer=n=>Number.isSafeInteger(n)&&n>=0;
  if(!data||data.version!==1||data.size!==this.size||data.worldSize!==this.worldSize||!integer(data.startedAtTick)||data.startedAtTick>tick||!integer(data.passages)||!integer(data.shelteredStrikes)||!['moved','energySpent','preventedDamage'].every(k=>finite(data[k]))||Math.abs(data.energySpent-data.moved*SEABED_RULES.workCost)>Math.max(1e-7,data.energySpent*1e-10)||!Array.isArray(data.offsets)||data.offsets.length!==this.offsets.length||!data.offsets.every((v,i)=>Number.isFinite(v)&&(this.wet[i]?v>=-this.capacity[i]-1e-12&&v<=SEABED_RULES.bankLimit+1e-12:v===0)))throw Error('Invalid living seabed');
  if(!Array.isArray(data.agitation)||data.agitation.length!==this.offsets.length||!data.agitation.every((v,i)=>Number.isFinite(v)&&v>=0&&v<=8&&(this.wet[i]||v===0)))throw Error('Invalid seabed agitation');
  const balance=data.offsets.reduce((s,v)=>s+v,0);if(Math.abs(balance)>1e-7)throw Error('Unbalanced living seabed');
  this.offsets.set(data.offsets);this.agitation.set(data.agitation);for(const k of ['startedAtTick','moved','energySpent','passages','preventedDamage','shelteredStrikes'])this[k]=data[k];
 }
}

export function sedimentCover(habitat,hunter,prey){
 const advantage=Math.max(0,1-prey.size/Math.max(1,hunter.size));
 return clamp((habitat?.burrowDepth??0)/Math.max(1,prey.size)*advantage,0,.45);
}
