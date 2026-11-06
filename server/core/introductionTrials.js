import {Organism} from './organism.js';
import {random} from './random.js';
import {completeGenome} from '../../public/js/shared/anatomy.js';
import {CONFIG} from '../config.js';

export const TRIAL_LIMITS={founders:10,history:32,expiryTicks:36000};
const defaults=()=>({version:1,startedAtTick:null,blockedThroughDay:0,nurseryBaseline:0,nextId:1,naturalBirths:0,rescueIntroduced:0,externalIntroduced:0,trials:[]});
const bounded=(v,fallback,min,max)=>Math.max(min,Math.min(max,Number.isFinite(v)?v:fallback));
export function introductionGenome(spec){
 const carnivory=bounded(spec.carnivory,.1,0,1);
 return completeGenome({size:bounded(spec.size,5.5,2,8.5),hue:bounded(spec.hue,.6,0,1),speedMax:bounded(spec.speedMax,2.5,.8,4.5),carnivory,
  adhesion:bounded(spec.adhesion,.2,0,1),elongation:bounded(spec.elongation,.5,0,1),shell:bounded(spec.shell,.3,0,1),flagella:bounded(spec.flagella,.6,0,1),sensing:bounded(spec.sensing,.6,0,1),
  chemotaxisNutrient:carnivory>.35?.2:1.2,chemotaxisWaste:-.6,ciliaryFrequency:.25,phaseCoupling:.4,splitThreshold:carnivory>.35?170:90,metabolismEfficiency:1.15,mutationRate:.05});
}

export class IntroductionTrials{
 constructor(){this.state=defaults();}
 initialize(tick,legacyDay=0,nurseryIntroduced=0){if(this.state.startedAtTick===null){this.state.startedAtTick=tick;this.state.blockedThroughDay=legacyDay;this.state.nurseryBaseline=nurseryIntroduced;}}
 canQueue(day){return Number.isSafeInteger(day)&&day>Math.max(this.state.blockedThroughDay,this.state.trials.at(-1)?.day??0)&&!this.state.trials.some(t=>!t.expired&&t.remaining>0);}
 queue(engine,{day,kind,species,genome,position,count=TRIAL_LIMITS.founders,aiGenerated=false}){
  if(!this.canQueue(day))return null;
  if(!['daily','recovery'].includes(kind)||!species||!genome||!Object.values(genome).every(Number.isFinite)||!Number.isFinite(genome.size)||!Number.isFinite(genome.splitThreshold)||!Number.isFinite(position.x)||!Number.isFinite(position.y))throw Error('Invalid introduction trial');
  const requested=Math.max(1,Math.min(TRIAL_LIMITS.founders,Math.floor(count)));
  if(!Number.isFinite(requested))throw Error('Invalid founder count');
  const prototype=Object.fromEntries(['nameLa','nameEn','nameRu','descriptionEn','descriptionRu'].map(k=>[k,String(species[k]??'').slice(0,k.startsWith('description')?2000:80)]));
  const trial={id:this.state.nextId++,day,kind,speciesId:0,prototype,aiGenerated:Boolean(aiGenerated),genome:{...genome},position:{...position},queuedAtTick:engine.ticks,expiresAtTick:engine.ticks+TRIAL_LIMITS.expiryTicks,requested,remaining:requested,released:0,births:0,roots:[],expired:false};
  this.state.trials.push(trial);this.state.trials=this.state.trials.slice(-TRIAL_LIMITS.history);return trial;
 }
 ready(engine){
  for(const t of this.state.trials)if(t.remaining>0&&engine.ticks>=t.expiresAtTick)t.expired=true;
  if(engine.cataclysms?.phase!=='dormant')return null;
  return this.state.trials.find(t=>t.remaining>0&&!t.expired)??null;
 }
 process(engine){
  const trial=this.ready(engine);if(!trial||engine.organisms.length>=engine.maxOrganisms)return null;
  const angle=random()*Math.PI*2,dist=30+random()*60;
  let x=trial.position.x+Math.cos(angle)*dist,y=trial.position.y+Math.sin(angle)*dist;
  const dx=x-CONFIG.CHAMBER_CENTER_X,dy=y-CONFIG.CHAMBER_CENTER_Y,d=Math.hypot(dx,dy),r=CONFIG.CHAMBER_RADIUS-50;
  if(d>r){x=CONFIG.CHAMBER_CENTER_X+dx/d*r;y=CONFIG.CHAMBER_CENTER_Y+dy/d*r;}
  if(!trial.speciesId){
   const species=engine.lineage.createSpecies({...trial.prototype,...trial.genome},0);
   species.aiChronicle=true;species.genesisDay=trial.day;species.introductionTrialId=trial.id;trial.speciesId=species.id;
  }
  const org=new Organism(x,y,trial.genome,1,0,trial.speciesId);
  org.introductionTrialId=trial.id;org.introducedAtTick=engine.ticks;
  engine.organisms.push(org);engine.history.addRoot(org,engine.ticks,trial.kind==='daily'?'ai_daily_genesis':'ai_genesis');
  trial.roots.push(org.id);trial.released++;trial.remaining--;trial.firstReleasedAtTick??=engine.ticks;this.state.externalIntroduced++;
  engine.lineage.updatePopulations(engine.organisms);
  engine.eventsBuffer.push({type:'introduction',id:org.id,x:org.x,y:org.y});return org;
 }
 recordBirth(child){this.state.naturalBirths++;const t=this.state.trials.find(t=>t.id===child.introductionTrialId);if(t)t.births++;}
 recordRescue(){this.state.rescueIntroduced++;}
 summary(engine){
  const living=new Map();for(const o of engine.organisms){if(o.introductionTrialId&&!o.isDead()){const a=living.get(o.introductionTrialId)??[];a.push(o);living.set(o.introductionTrialId,a);}}
  return {startedAtTick:this.state.startedAtTick,naturalBirths:this.state.naturalBirths,rescueIntroduced:this.state.rescueIntroduced,externalIntroduced:this.state.externalIntroduced,nurseryIntroduced:Math.max(0,engine.nursery.introduced-this.state.nurseryBaseline),
   trials:this.state.trials.slice(-4).reverse().map(t=>{const members=living.get(t.id)??[],species=engine.lineage.getSpecies(t.speciesId),focus=members.find(o=>!t.roots.includes(o.id))??members[0];return{id:t.id,day:t.day,aiGenerated:t.aiGenerated,nameRu:species?.nameRu??t.prototype.nameRu,nameEn:species?.nameEn??t.prototype.nameEn,requested:t.requested,released:t.released,pending:t.expired?0:t.remaining,expired:t.expired,births:t.births,living:members.length,descendants:members.filter(o=>!t.roots.includes(o.id)).length,observedTicks:engine.ticks-t.queuedAtTick,focusId:focus?.id,focusPosition:focus?{x:focus.x,y:focus.y}:null};})};
 }
 toJSON(){return structuredClone(this.state);}
 fromJSON(state,tick){
  if(state===undefined){this.state=defaults();return;}
  const integer=n=>Number.isSafeInteger(n)&&n>=0;
  if(!state||state.version!==1||!integer(state.startedAtTick)||state.startedAtTick>tick||!integer(state.blockedThroughDay)||!integer(state.nurseryBaseline)||!integer(state.nextId)||state.nextId<1||!['naturalBirths','rescueIntroduced','externalIntroduced'].every(k=>integer(state[k]))||!Array.isArray(state.trials)||state.trials.length>TRIAL_LIMITS.history||new Set(state.trials.map(t=>t.id)).size!==state.trials.length||new Set(state.trials.map(t=>t.day)).size!==state.trials.length||!state.trials.every(t=>
   integer(t.id)&&t.id>0&&t.id<state.nextId&&integer(t.day)&&t.day>0&&['daily','recovery'].includes(t.kind)&&integer(t.speciesId)&&typeof t.aiGenerated==='boolean'&&t.prototype&&['nameLa','nameEn','nameRu','descriptionEn','descriptionRu'].every(k=>typeof t.prototype[k]==='string'&&t.prototype[k].length<=(k.startsWith('description')?2000:80))&&
   integer(t.queuedAtTick)&&t.queuedAtTick>=state.startedAtTick&&t.queuedAtTick<=tick&&t.expiresAtTick===t.queuedAtTick+TRIAL_LIMITS.expiryTicks&&
   integer(t.requested)&&t.requested>0&&t.requested<=TRIAL_LIMITS.founders&&integer(t.remaining)&&integer(t.released)&&t.remaining+t.released===t.requested&&integer(t.births)&&(t.released>0?t.speciesId>0:t.speciesId===0&&t.births===0)&&
   typeof t.expired==='boolean'&&Array.isArray(t.roots)&&t.roots.length===t.released&&t.roots.every(id=>integer(id)&&id>0)&&new Set(t.roots).size===t.roots.length&&
   t.genome&&Object.values(t.genome).every(Number.isFinite)&&Number.isFinite(t.genome.size)&&Number.isFinite(t.genome.splitThreshold)&&t.position&&Number.isFinite(t.position.x)&&Number.isFinite(t.position.y)&&
   (t.firstReleasedAtTick===undefined||(integer(t.firstReleasedAtTick)&&t.firstReleasedAtTick>=t.queuedAtTick&&t.firstReleasedAtTick<=tick))))throw Error('Invalid introduction trial state');
  const totals=state.trials.reduce((sum,t)=>({released:sum.released+t.released,births:sum.births+t.births}),{released:0,births:0});
  if(totals.released>state.externalIntroduced||totals.births>state.naturalBirths||state.trials.some((t,i)=>t.day<=state.blockedThroughDay||(i>0&&(t.id<=state.trials[i-1].id||t.day<=state.trials[i-1].day||t.queuedAtTick<state.trials[i-1].queuedAtTick))))throw Error('Inconsistent introduction trial history');
  this.state=structuredClone(state);
 }
}
