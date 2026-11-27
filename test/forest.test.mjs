import test from 'node:test';
import assert from 'node:assert/strict';
import { AlgaeManager } from '../server/core/algaeManager.js';
import { growShoots, tissueContact } from '../server/core/plantShoots.js';
import { getRandomState } from '../server/core/random.js';
import { bladeSections } from '../public/js/gl/forest.js';

const stem = (parent,x,y,mass=3) => ({parent,x,y,mass,reached:1,bittenAt:-1000});
function fixture() {
  const flora=new AlgaeManager(),p=flora.makePlant({
    id:73,x:1000,y:1000,baseRadius:32,biomass:100,
    genome:{height:0.4,branching:0.5,defense:0.3,flexibility:0.2},
    shoots:[stem(-1,16,0),stem(0,33,0),stem(0,17,18)]
  });
  flora.isles=[p];
  return {flora,p};
}
function swimmer(x,y,r) {
  return {x,y,vx:0,vy:2,size:r,body:{aspectY:1,feeding:1},carnivory:0,energy:40};
}

test('grazing strips only touched tissue and the gap persists through saving and regrowth delay',()=>{
  const {flora,p}=fixture(),o=swimmer(1028,1000,2), start=p.biomass;
  const sibling=p.shoots[2].mass;
  for(let i=0;i<20;i++) flora.graze(p,o,null,600);
  assert.equal(p.shoots[1].mass,0);assert.equal(p.shoots[2].mass,sibling);
  assert.ok(Math.abs(start-p.biomass-3)<1e-8);
  assert.equal(tissueContact([p],1028,1000,1),null);
  const saved=flora.toJSON(),other=new AlgaeManager(),rng=getRandomState();
  other.fromJSON(saved);assert.equal(getRandomState(),rng);
  assert.deepEqual(other.getBroadcastState(),flora.getBroadcastState());
  growShoots(p,null,630);assert.equal(p.shoots[1].mass,0);
  for(let t=800;t<3200;t+=12) growShoots(p,null,t);
  assert.ok(p.shoots[1].mass>0);
  assert.ok(p.shoots.reduce((s,n)=>s+n.mass,0)<=p.biomass);
});

test('the same gap slows a wide body more and grazing opens it for both',()=>{
  const {flora,p}=fixture();
  const narrow=swimmer(1028,994.8,1.3),wide=swimmer(1028,994.8,6);
  flora.resistMotion(narrow);flora.resistMotion(wide);
  assert.ok(wide.vy<narrow.vy-0.25);
  p.shoots[1].mass=0;
  const clear=swimmer(1028,994.8,6);flora.resistMotion(clear);assert.equal(clear.vy,2);
  const h=swimmer(1028,998,7), prey=swimmer(1028,1000,2);
  assert.equal(flora.strikeObstructed(h,prey),false);
  assert.equal(flora.pursuitScreen(h,prey),0);
  p.shoots[1].mass=4;
  assert.ok(flora.pursuitScreen(h,prey)>0);
  assert.equal(flora.pursuitScreen(prey,h),0);
  assert.ok(Array.from({length:80},()=>flora.strikeObstructed(h,prey)).some(Boolean));
  assert.equal(flora.strikeObstructed(prey,h),false);
});

test('legacy establishment conserves biomass and RNG and rendered endpoints match the feeding geometry',()=>{
  const {flora,p}=fixture();
  const {shoots,...old}=p;
  const rng=getRandomState(),a=flora.makePlant(old),b=flora.makePlant(old);
  assert.deepEqual(a.shoots,b.shoots);assert.equal(a.biomass,old.biomass);assert.equal(rng,getRandomState());
  for(const [i,n] of p.shoots.entries()){
    const views=bladeSections(flora.getBroadcastState()[0],i);
    assert.equal(views.at(-1).cx,n.x);assert.equal(views.at(-1).cy,n.y);
  }
  const saved=flora.toJSON();
  saved.isles[0].shoots[1].parent=1;
  assert.throws(()=>flora.fromJSON(saved),/Invalid plant shoot/);
});
