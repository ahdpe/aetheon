import test from 'node:test';
import assert from 'node:assert/strict';
import {createColonyClass} from '../public/js/shared/colonyCore.js';

const Colony=createColonyClass({MAX_ORGANISM_ENERGY:250});
const cell=(id,x,y)=>({id,x,y,size:4,vx:0,vy:0,heading:0,energy:120,genome:{adhesion:0.8,sideBud:1,budAngle:0.5}});
const cells=(...arr)=>new Map(arr.map(o=>[o.id,o]));

test('inherited side-budding opens only a third attachment and its fork survives loading',()=>{
 const c=new Colony(),p=cell(1,0,0),a=cell(2,12,0),b=cell(3,-12,0),d=cell(4,0,12),extra=cell(5,1,11);
 c.formBond(p,a);c.formBond(p,b);p.genome.sideBud=0;c.formBond(p,d);
 assert.equal(c.getBondPairs().length,2);
 p.genome.sideBud=1;c.formBond(p,d);c.formBond(p,extra);
 const next=new Colony();next.restoreFromData(c.getSerializableData(),cells(p,a,b,d,extra));
 assert.equal(next.getBondPairs().length,3);assert.deepEqual(next.getBondPairs(),c.getBondPairs());
});

test('a crosswise connection drifts with the current and transfer direction follows actual energy',()=>{
 const run=(x,y)=>{
  const a=cell(1,0,0),b=cell(2,x,y);a.energy=75;b.energy=150;
  const c=new Colony();c.formBond(a,b);c.applyBondPhysics(cells(a,b),{sample:()=>({currentX:1,currentY:0})});
  assert.ok(a.energy>75);assert.equal(a.energy+b.energy,225);assert.ok(c.getBondPairs()[0].flow<0);
  a.energy=b.energy=100;c.applyBondPhysics(cells(a,b));assert.equal(c.getBondPairs()[0].flow,undefined);
  return a.vx+b.vx;
 };
 assert.ok(run(0,14.4)>run(14.4,0));
});

test('opening angle changes the response of a two-arm joint',()=>{
 const bend=spread=>{
  const p=cell(1,0,0),a=cell(2,14,0),b=cell(3,0,14);p.genome.budAngle=spread;
  const c=new Colony();c.formBond(p,a);c.formBond(p,b);c.applyBondPhysics(cells(p,a,b));
  return a.vy;
 };
 assert.ok(bend(1)<bend(0));
});

test('the dive draws live endpoints and flashes toward the receiving cell',async()=>{
 const {DiveCreatureManager}=await import('../public/js/dive/diveCreatureManager.js');
 const {Scene}=await import('../public/js/lib/three.module.js');
 const m=new DiveCreatureManager(new Scene()),a=cell(1,1050,1050),b=cell(2,1060,1050);
 m.creaturePool.set(b.id,{visible:true});
 const pulse=new Map([['1:2',{start:0,flow:-40}]]);
 m.updateColonyBonds([{a:1,b:2}],cells(a,b),1,90,pulse);
 const line=m.bondLines[0];
 assert.equal(line.geometry.attributes.position.getX(1),10);
 assert.equal(line.children[0].position.x,7.5);
 m.updateColonyBonds([{a:1,b:2}],cells(a,b),1,450,pulse);
 assert.equal(line.children[0].visible,false);
 m.updateColonyBonds([],cells(a,b),1,460,pulse);assert.equal(line.visible,false);
});
