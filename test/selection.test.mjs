import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createHash} from 'node:crypto';
import {dissolvedFeeding} from '../public/js/shared/metabolism.js';
const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'aetheon-selection-'));process.env.SNAPSHOT_FILE=path.join(temporary,'world.json');process.env.VENICE_API_KEY='';process.env.MAX_ORGANISMS='280';
const {SimulationEngine}=await import('../server/core/engine.js');const {Organism}=await import('../server/core/organism.js');const {IntroductionTrials,introductionGenome,TRIAL_LIMITS}=await import('../server/core/introductionTrials.js');const {getRandomState}=await import('../server/core/random.js');
const spec={nameLa:'Testus honestus',nameRu:'Проверочная линия',nameEn:'Trial lineage',size:5.3,speedMax:2.2,carnivory:.2,elongation:.83,shell:.24,flagella:.42,sensing:.73};
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const fresh=()=>{for(const suffix of ['', '.previous'])fs.rmSync(process.env.SNAPSHOT_FILE+suffix,{force:true});return new SimulationEngine();};
const queue=(e,day=2)=>e.introductions.queue(e,{day,kind:'daily',species:spec,genome:introductionGenome(spec),position:{x:1050,y:1050}});
test.after(()=>fs.rmSync(temporary,{recursive:true,force:true}));

test('efficient metabolism trades maximum uptake for yield; full reserves do not consume food',()=>{
 const a=new Organism(1050,1050,introductionGenome(spec));a.energy=30;a.genome.metabolismEfficiency=.6;
 const fast=dissolvedFeeding(a,250);a.genome.metabolismEfficiency=1.6;const slow=dissolvedFeeding(a,250);
 assert.ok(fast.intakeLimit>slow.intakeLimit);assert.ok(slow.yieldPerUnit>fast.yieldPerUnit);
 assert.ok(fast.intakeLimit*fast.yieldPerUnit>slow.intakeLimit*slow.yieldPerUnit,'rich resource favours throughput');
 assert.ok(.001*slow.yieldPerUnit>.001*fast.yieldPerUnit,'scarce resource favours yield');
 a.energy=250;assert.equal(dissolvedFeeding(a,250).intakeLimit,0);
 a.energy-=.01;const near=dissolvedFeeding(a,250);assert.ok(near.intakeLimit*near.yieldPerUnit<=.0100000001);
 const before=a.energy;dissolvedFeeding(a,250);assert.equal(a.energy,before,'a rule change never confiscates stored energy');
});

test('queuing a trial creates no organisms, species, free energy or random draws',()=>{
 const e=fresh(),rng=getRandomState(),id=Organism.getNextId(),species=e.lineage.nextSpeciesId,fields=hash(e.grid.nutrients),n=e.organisms.length;
 const t=queue(e);assert.equal(t.released,0);assert.equal(t.remaining,10);assert.equal(t.speciesId,0);
 assert.equal(e.organisms.length,n);assert.equal(Organism.getNextId(),id);assert.equal(getRandomState(),rng);assert.equal(e.lineage.nextSpeciesId,species);assert.equal(hash(e.grid.nutrients),fields);
 assert.equal(e.introductions.process(e),null);assert.equal(getRandomState(),rng);
 assert.equal(queue(e),null);assert.equal(e.introductions.canQueue(3),false,'pending founder trials do not pile up');
});

test('a real vacancy admits one ordinary founder with its proposed genome, and descendants retain trial origin',()=>{
 const e=fresh(),trial=queue(e);e.organisms.pop();const org=e.introductions.process(e);
 assert.equal(e.organisms.length,e.maxOrganisms);assert.equal(org.energy,60);assert.equal(org.genome.elongation,spec.elongation);assert.equal(org.genome.carnivory,spec.carnivory);
 assert.equal(trial.released,1);assert.equal(trial.remaining,9);assert.equal(e.lineage.getSpecies(org.speciesId).totalCount,0,'introductions are not natural births');
 org.energy=200;const child=org.reproduce(org.speciesId);assert.equal(child.introductionTrialId,trial.id);
 e.organisms.shift();e.organisms.push(child);e.introductions.recordBirth(child);
 const summary=e.introductions.summary(e);assert.equal(summary.externalIntroduced,1);assert.equal(summary.naturalBirths,1);assert.equal(summary.trials[0].living,2);assert.equal(summary.trials[0].descendants,1);assert.equal(summary.trials[0].births,1);
});

test('founder trials pause during a crisis and expire without displacing living cells',()=>{
 const e=fresh(),trial=queue(e);e.organisms.pop();e.cataclysms.phase='crisis';assert.equal(e.introductions.process(e),null);
 e.cataclysms.phase='dormant';e.ticks+=TRIAL_LIMITS.expiryTicks+1;const ids=e.organisms.map(o=>o.id);
 assert.equal(e.introductions.process(e),null);assert.equal(trial.expired,true);assert.deepEqual(e.organisms.map(o=>o.id),ids);assert.equal(e.introductions.summary(e).trials[0].released,0);
});

test('pending and released trials survive a checkpoint; corruption and future records are rejected',()=>{
 const e=fresh();queue(e);e.organisms.pop();e.introductions.process(e);assert.ok(e.persistence.saveSnapshot(e));
 const saved=e.introductions.toJSON(),restored=new SimulationEngine();assert.equal(hash(restored.introductions.toJSON()),hash(saved));
 assert.equal(restored.organisms.filter(o=>o.introductionTrialId).length,1);
 for(const state of [{...saved,startedAtTick:e.ticks+1},{...saved,naturalBirths:-1},{...saved,trials:[{...saved.trials[0],remaining:99}]}])assert.throws(()=>new IntroductionTrials().fromJSON(state,e.ticks));
});

test('legacy migration adds empty counters and does not invent past introductions',()=>{
 const e=fresh();e.persistence.saveSnapshot(e);const s=JSON.parse(fs.readFileSync(process.env.SNAPSHOT_FILE));delete s.introductionState;delete s.checksum;
 s.checksum=createHash('sha256').update(JSON.stringify(s)).digest('hex');fs.writeFileSync(process.env.SNAPSHOT_FILE,JSON.stringify(s));
 const before=hash(s.organisms),restored=new SimulationEngine();assert.equal(hash(restored.organisms.map(({playerSteer,isPiloted,...o})=>o)),before);
 assert.equal(restored.introductions.state.startedAtTick,s.ticks);assert.equal(restored.introductions.state.blockedThroughDay,restored.atlas.lastRecordedDay);
 assert.equal(restored.introductions.state.externalIntroduced,0);assert.equal(restored.introductions.canQueue(restored.atlas.lastRecordedDay),false);
});

test('delayed daily blueprints respect the current cap, create no terrain or plants, and run once per day',async()=>{
 const e=fresh();let release,calls=0;e.naturalist.engineerDailyEvolution=()=>{calls++;return new Promise(r=>release=r);};
 const count=e.organisms.length,plants=e.algae.isles.length,vents=e.grid.vents.length,fields=hash(['nutrients','substrate'].map(k=>Array.from(e.grid[k])));
 const first=e.executeDailyEvolution(2),overlap=e.executeDailyEvolution(2);await Promise.resolve();
 release({novelSpecies:spec,worldIntervention:{type:'fumarole'},aiGenerated:false});await Promise.all([first,overlap]);await e.executeDailyEvolution(2);
 assert.equal(calls,1);assert.equal(e.organisms.length,count);assert.equal(e.algae.isles.length,plants);assert.equal(e.grid.vents.length,vents);assert.equal(hash(['nutrients','substrate'].map(k=>Array.from(e.grid[k]))),fields);
 assert.equal(e.introductions.state.trials.length,1);assert.equal(e.atlas.lastRecordedDay,2);assert.equal(e.atlas.atlasEntries[0].metrics.population,count);
 assert.ok(e.naturalist.journalEntries[0].contentRu.includes('свободные места'));
});

test('the normal step reserves a real vacancy for a queued trial without breaking nursery priority',()=>{
 const e=fresh();queue(e);e.cataclysms.step=()=>{};e.cataclysms.isBiogenesisBlocked=()=>true;e.algae.update=()=>{};
 for(const o of e.organisms){o.step=()=>{};o.canReproduce=()=>false;o.attemptPredation=()=>false;}
 e.organisms[0].fatalDamage=true;e.step();assert.ok(e.organisms.length<=e.maxOrganisms);assert.equal(e.introductions.state.externalIntroduced,1);
 const e2=fresh();queue(e2);e2.cataclysms.step=()=>{};e2.cataclysms.isBiogenesisBlocked=()=>true;e2.algae.update=()=>{};
 for(const o of e2.organisms){o.step=()=>{};o.canReproduce=()=>false;o.attemptPredation=()=>false;}
 e2.nursery.ready=()=>({});e2.nursery.process=engine=>{if(engine.organisms.length<engine.maxOrganisms)engine.organisms.push(new Organism(1050,1050));};
 e2.organisms[0].fatalDamage=true;e2.step();assert.equal(e2.organisms.length,e2.maxOrganisms);assert.equal(e2.introductions.state.externalIntroduced,0);
});

test('daily and recovery observers cannot spend twice on overlapping founder plans',async()=>{
 const e=fresh();let resolve,calls=0;e.naturalist.engineerDailyEvolution=()=>{calls++;return new Promise(r=>resolve=r);};
 const daily=e.executeDailyEvolution(2);await Promise.resolve();
 assert.equal(await e.planExternalTrial(2,'recovery'),null);assert.equal(calls,1);
 resolve({novelSpecies:spec,aiGenerated:false});await daily;
 const t=e.introductions.state.trials[0];e.ticks=t.expiresAtTick;e.introductions.ready(e);
 assert.equal(e.introductions.canQueue(1),false);assert.equal(e.introductions.canQueue(2),false);assert.equal(e.introductions.canQueue(3),true);
});

test('a checkpoint continues pending founder admissions and ordinary evolution exactly',()=>{
 const clock=Date.now;Date.now=()=>2000000000000;
 try {
  const e=fresh();queue(e);e.organisms[0].fatalDamage=true;e.step();assert.equal(e.introductions.state.externalIntroduced,1);
  e.persistence.saveSnapshot(e);const saved=fs.readFileSync(process.env.SNAPSHOT_FILE);
  for(let i=0;i<100;i++)e.step();e.persistence.saveSnapshot(e);const expected=JSON.parse(fs.readFileSync(process.env.SNAPSHOT_FILE));
  fs.writeFileSync(process.env.SNAPSHOT_FILE,saved);const restored=new SimulationEngine();
  for(let i=0;i<100;i++)restored.step();restored.persistence.saveSnapshot(restored);const actual=JSON.parse(fs.readFileSync(process.env.SNAPSHOT_FILE));
  // Colony display IDs use a pre-existing module counter shared by the two
  // engines in this process; compare their actual memberships and bonds.
  const comparable=(key,value)=>key==='colonyData'?value.map(({id,...colony})=>colony):value;
  for(const k of Object.keys(expected))if(!['checksum','savedAt'].includes(k))assert.equal(hash(comparable(k,actual[k])),hash(comparable(k,expected[k])),k);
 }finally{Date.now=clock;}
});

test('nursery accounting begins with the observation epoch and never invents earlier founders',()=>{
 const e=fresh(),old=new IntroductionTrials();old.initialize(e.ticks,1,5);e.introductions=old;e.nursery.introduced=5;
 assert.equal(e.introductions.summary(e).nurseryIntroduced,0);e.nursery.introduced++;
 assert.equal(e.introductions.summary(e).nurseryIntroduced,1);assert.ok(e.persistence.saveSnapshot(e));
 const restored=new SimulationEngine();assert.equal(restored.introductions.summary(restored).nurseryIntroduced,1);
});
