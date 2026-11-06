import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createHash} from 'node:crypto';
import {LivingSeabed,SEABED_RULES,sedimentCover} from '../public/js/shared/seabed.js';
import {encodeSeabedSurvey,decodeSeabedSurvey,sampleSeabedSurvey} from '../public/js/shared/seabedSurvey.js';
import {encodeTerrainSurvey,decodeTerrainSurvey} from '../public/js/shared/terrainSurvey.js';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aetheon-seabed-'));process.env.SNAPSHOT_FILE=path.join(dir,'world.json');process.env.VENICE_API_KEY='';process.env.MAX_ORGANISMS='280';
const {SimulationEngine}=await import('../server/core/engine.js'),{ChemicalGrid}=await import('../server/core/chemicalGrid.js'),{Organism}=await import('../server/core/organism.js'),{getRandomState,setRandomState}=await import('../server/core/random.js');
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const fresh=()=>{for(const s of ['', '.previous'])fs.rmSync(process.env.SNAPSHOT_FILE+s,{force:true});return new SimulationEngine();};
const dig=(g,n=800)=>{const o=new Organism(1050,1050);o.genome.adhesion=.95;o.body.shell=.5;o.size=6;o.vx=1;o.vy=0;for(let i=0;i<n;i++){o.x=1050.5;o.y=1050;o.energy=200;g.seabed.traverse(o,1049.5,1050,{currentX:0,currentY:0});}return o;};
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}));

test('an untouched mobile layer changes no relief, food, water or biological randomness',()=>{
 const g=new ChemicalGrid(),rng=getRandomState(),fields=digest(['nutrients','waste','signal','substrate'].map(k=>Array.from(g[k]))),before=digest([...g.terrain.elevation]);
 g.seabed.relax();g.terrain.updateLifeFeedback(new Float32Array(g.cellCount),[],g.seabed.offsets);
 assert.equal(digest([...g.terrain.elevation]),before);assert.equal(getRandomState(),rng);assert.equal(digest(['nutrients','waste','signal','substrate'].map(k=>Array.from(g[k]))),fields);assert.equal(g.seabed.summary().moved,0);
});

test('real movement redistributes a finite stock and pays exactly for work; drift and teleportation do not dig',()=>{
 const g=new ChemicalGrid(),o=new Organism(1051,1050);o.vx=1;o.vy=0;o.energy=100;const before=o.energy,chem=digest(Array.from(g.nutrients)),rng=getRandomState();
 const moved=g.seabed.traverse(o,1050,1050,{currentX:0,currentY:0});assert.ok(moved>0);assert.ok(Math.abs(before-o.energy-moved*SEABED_RULES.workCost)<1e-12);
 assert.ok(Math.abs(g.seabed.summary().balanceError)<1e-12);assert.equal(getRandomState(),rng);assert.equal(digest(Array.from(g.nutrients)),chem);
 const state=digest(g.seabed.toJSON());g.seabed.traverse(o,o.x,o.y,{});g.seabed.traverse(o,o.x-1000,o.y,{});g.seabed.traverse(o,o.x-1,o.y,{currentX:1,currentY:0});assert.equal(digest(g.seabed.toJSON()),state);
 o.energy=25;assert.equal(g.seabed.traverse(o,o.x-1,o.y,{}),0);
});

test('repeated passages form paid depressions and banks that alter physics without creating material',()=>{
 const g=new ChemicalGrid(),i=96*g.size+96,baseline=g.terrain.sample(1050,1050),food=digest(Array.from(g.nutrients));dig(g,1200);g.updateTerrainFromLife(null,50);
 const now=g.terrain.sample(1050,1050),s=g.seabed.summary();assert.ok(now.burrowDepth>.5);assert.ok(now.elevation<baseline.elevation);assert.ok(now.light<baseline.light);assert.ok(now.permeability>baseline.permeability);assert.ok(s.moved>0&&s.energySpent>0&&s.channels>0);
 assert.ok(Math.abs(s.balanceError)<1e-10);assert.ok(g.seabed.offsets.some(v=>v>0));assert.ok(g.seabed.offsets[i]>=-g.seabed.capacity[i]-1e-12);assert.equal(digest(Array.from(g.nutrients)),food);
 for(let j=0;j<g.cellCount;j++)assert.ok(g.seabed.offsets[j]>=-g.seabed.capacity[j]-1e-12&&g.seabed.offsets[j]<=.18000000001);
});

test('unused tracks soften with conservative zero-flux transport and never regenerate food or energy',()=>{
 const g=new ChemicalGrid();dig(g);const variance=()=>g.seabed.offsets.reduce((s,v)=>s+v*v,0),before=variance(),paid=g.seabed.energySpent,nutrients=digest(Array.from(g.nutrients));
 for(let i=0;i<1000;i++)g.seabed.relax();assert.ok(variance()<before);assert.ok(Math.abs(g.seabed.summary().balanceError)<1e-10);assert.equal(g.seabed.energySpent,paid);assert.equal(digest(Array.from(g.nutrients)),nutrients);assert.ok(g.seabed.offsets.every((v,i)=>g.terrain.wet[i]||v===0));
});

test('partial shelter reduces a real bite for small prey, while all bite energy still comes from the prey',()=>{
 const g=new ChemicalGrid();g.substrate.fill(0);const hunter=new Organism(1050,1050),prey=new Organism(1051,1050);hunter.carnivory=.8;hunter.size=6;hunter.energy=20;prey.size=5;prey.energy=200;prey.carnivory=.1;prey.body.shell=.1;prey.body.damageTaken=.935;
 hunter.attackCooldown=0;const savedH=structuredClone(hunter),savedP=structuredClone(prey),rng=getRandomState();g.terrain.sample=()=>({burrowDepth:0});hunter.attemptPredation(prey,g);const exposed=200-prey.energy;
 Object.assign(hunter,savedH);Object.assign(prey,savedP);setRandomState(rng);g.terrain.sample=()=>({burrowDepth:2});const strike=hunter.attemptPredation(prey,g),protectedBite=200-prey.energy;
 assert.ok(strike&&!strike.killed&&protectedBite<exposed&&protectedBite>0);assert.ok(Math.abs(hunter.energy-20-protectedBite*.85)<1e-10);assert.ok(Math.abs(g.seabed.preventedDamage-(exposed-protectedBite))<1e-10);assert.equal(g.seabed.shelteredStrikes,1);
 assert.equal(sedimentCover({burrowDepth:3},{size:4},{size:5}),0);assert.ok(sedimentCover({burrowDepth:20},{size:8},{size:2})<=.45);
});

test('a checkpoint between terrain refreshes preserves the exact next biological and physical trajectory',()=>{
 const clock=Date.now;Date.now=()=>2000000000000;
 try{
  const e=fresh();for(let i=0;i<137;i++)e.step();assert.equal(e.grid.terrainFeedback.tick,100);assert.ok(e.grid.seabed.passages>0);e.persistence.saveSnapshot(e);const checkpoint=fs.readFileSync(process.env.SNAPSHOT_FILE);
  const capture=engine=>({organisms:engine.organisms.map(({playerSteer,isPiloted,...o})=>o),fields:['nutrients','waste','signal','substrate'].map(k=>Array.from(engine.grid[k])),seabed:engine.grid.seabed.toJSON(),feedback:engine.grid.terrainFeedbackJSON(),rng:getRandomState(),geometry:['elevation','currentX','currentY','light','permeability','mobility'].map(k=>Array.from(engine.grid.terrain[k]))});
  for(let i=0;i<150;i++)e.step();const expected=capture(e);fs.writeFileSync(process.env.SNAPSHOT_FILE,checkpoint);const restored=new SimulationEngine();assert.equal(restored.grid.terrainFeedback.tick,100);for(let i=0;i<150;i++)restored.step();
  const actual=capture(restored);for(const k of Object.keys(expected))assert.equal(digest(actual[k]),digest(expected[k]),k);
 }finally{Date.now=clock;}
});

test('legacy migration keeps all prior material sections and starts empty seabed accounting at the saved tick',()=>{
 const e=fresh();for(let i=0;i<57;i++)e.step();e.persistence.saveSnapshot(e);const old=JSON.parse(fs.readFileSync(process.env.SNAPSHOT_FILE));delete old.seabedState;delete old.terrainFeedbackState;delete old.checksum;old.checksum=digest(old);fs.writeFileSync(process.env.SNAPSHOT_FILE,JSON.stringify(old));
 const restored=new SimulationEngine();restored.persistence.saveSnapshot(restored);const after=JSON.parse(fs.readFileSync(process.env.SNAPSHOT_FILE));for(const k of Object.keys(old))if(!['savedAt','checksum','speciesList'].includes(k))assert.equal(digest(after[k]),digest(old[k]),k);
 assert.equal(after.seabedState.startedAtTick,old.ticks);assert.equal(after.seabedState.moved,0);assert.ok(after.seabedState.offsets.every(v=>v===0));
});

test('seabed and delayed terrain receipts reject future, unbalanced or corrupted physical states',()=>{
 const g=new ChemicalGrid();dig(g);g.updateTerrainFromLife(null,50);const saved=g.seabed.toJSON();
 for(const patch of [{startedAtTick:101},{version:2},{energySpent:99},{offsets:saved.offsets.map((v,i)=>i===0?.1:v)},{offsets:saved.offsets.slice(1)}])assert.throws(()=>g.seabed.fromJSON({...saved,...patch},100));
 for(const patch of [{tick:101},{plants:[{x:0,y:0,radius:NaN}]},{bedChange:[0]},{substrate:g.terrainFeedbackJSON().substrate.map((v,i)=>i===0?NaN:v)}])assert.throws(()=>g.validateTerrainFeedback({...g.terrainFeedbackJSON(),...patch},100));
});

test('the bounded survey retains native tracks, supports area means and reads older terrain surveys',()=>{
 const g=new ChemicalGrid();dig(g);g.updateTerrainFromLife(null,50);const native=decodeSeabedSurvey(encodeSeabedSurvey(g.terrain),g.terrain.worldSize);assert.equal(native.size,192);
 const center=96*g.size+96;assert.ok(Math.abs(native.changes[center]-g.terrain.bedChange[center])<.00071);
 const s=encodeSeabedSurvey(g.terrain,96),d=decodeSeabedSurvey(s,g.terrain.worldSize);assert.equal(d.size,96);assert.equal(s.data.length,12288);
 const x=48,y=48,at=(y*2)*g.size+x*2;const expected=(g.terrain.bedChange[at]+g.terrain.bedChange[at+1]+g.terrain.bedChange[at+g.size]+g.terrain.bedChange[at+g.size+1])/4;
 assert.ok(Math.abs(sampleSeabedSurvey(d,(x*2+.5)*g.terrain.spacing,(y*2+.5)*g.terrain.spacing)-expected)<.00071);
 const map=encodeTerrainSurvey(g.terrain);assert.ok(decodeTerrainSurvey(map).seabedSurvey);delete map.seabed;assert.ok(decodeTerrainSurvey(map));
 for(const invalid of [{...s,data:s.data.slice(4)},{...s,size:999},{...s,origin:-1},{...s,worldSize:1}])assert.throws(()=>decodeSeabedSurvey(invalid,g.terrain.worldSize));
});
