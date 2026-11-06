import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {TerrainField} from '../public/js/shared/terrain.js';
import {AI_DAILY_CAP_MICRO_USD,dailyBudgetLimit} from '../server/ai/limits.js';
process.env.VENICE_API_KEY='';
const {VeniceBudget}=await import('../server/ai/budget.js');
const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'aetheon-maintenance-'));
test.after(()=>fs.rmSync(temporary,{recursive:true,force:true}));

test('AI ceiling cannot exceed $0.08; zero and malformed settings cannot enable spending',async()=>{
 assert.equal(AI_DAILY_CAP_MICRO_USD,80000);
 assert.equal(dailyBudgetLimit(),80000);
 for(const limit of [300000,100000,80000])assert.equal(dailyBudgetLimit(limit),80000);
 assert.equal(dailyBudgetLimit('25000'),25000);
 let calls=0;
 for(const [i,limit] of [0,-1,'not-a-number',Infinity,1.5].entries()){
  const b=new VeniceBudget({file:path.join(temporary,`disabled-${i}.json`),key:'test',bootstrap:false,limit,fetcher:async()=>{calls++;throw Error('must not fetch');}});
  assert.equal(b.limit,0);assert.equal(await b.request('text','https://unused.invalid',{}),null);
 }
 assert.equal(calls,0);
 const b=new VeniceBudget({file:path.join(temporary,'old-ledger.json'),key:'test',limit:300000,fetcher:async()=>{calls++;}});
 b.save({day:b.day(),spent:90000,calls:{text:8,decision:4,image:0}});
 assert.equal(await b.request('text','https://unused.invalid',{}),null);
 assert.equal(b.load().spent,90000,'lowering the ceiling retains already spent money');assert.equal(calls,0);
});

test('empty biology preserves every base physical coefficient and repeat updates do not accumulate',()=>{
 const t=new TerrainField(64),keys=['elevation','gradientX','gradientY','light','mobility','permeability','currentX','currentY','eastFlow','southFlow','eastConductance','southConductance'];
 const before=Object.fromEntries(keys.map(k=>[k,new Float32Array(t[k])]));
 const zero=new Float32Array(t.size*t.size);
 for(let n=0;n<3;n++)t.updateLifeFeedback(zero,[]);
 for(const k of keys)for(let i=0;i<t[k].length;i++)assert.equal(t[k][i],before[k][i],`${k} at ${i}`);
});

test('unverified Venice prices fail closed and decision reservation covers repeated state bytes',async()=>{
 let paid=0;
 const catalog=[{id:'known',model_spec:{availableContextTokens:8192,pricing:{input:{usd:1},output:{usd:0}}}},{id:'unpriced',model_spec:{availableContextTokens:8192}}];
 let b;
 const fetcher=async(url)=>{
  if(url.includes('/models'))return {ok:true,json:async()=>({data:catalog})};
  paid++;assert.ok(b.load().spent>5000,'reservation includes each question and framing');
  return {ok:true,json:async()=>({usage:{prompt_tokens:10,completion_tokens:0}})};
 };
 b=new VeniceBudget({file:path.join(temporary,'verified-prices.json'),key:'test',bootstrap:false,fetcher});
 for(const model of ['missing','unpriced'])assert.equal(await b.request('text','https://unused.invalid',{model,messages:[],max_tokens:20}),null);
 assert.equal(paid,0);
 const body={model:'known',state:'x'.repeat(1000),questions:{one:{},two:{}}};
 assert.ok(await b.request('decision','https://unused.invalid',body));assert.equal(paid,1);assert.equal(b.load().spent,10);
 assert.equal(await b.request('decision','https://unused.invalid',{...body,state:'x'.repeat(10000)}),null);assert.equal(paid,1);
});

test('reef gradient is in world units at different mesh resolutions; canopy shadows only once',()=>{
 for(const size of [64,128,192]){
  const t=new TerrainField(size),stock=new Float32Array(size*size),slope=.00005;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++)stock[y*size+x]=(x*t.spacing*slope)/.25;
  const i=Math.floor(size/2)*size+Math.floor(size/2),base=t.baseGradientX[i];
  t.updateLifeFeedback(stock,[]);
  assert.ok(Math.abs((t.gradientX[i]-base)-slope)<1e-8,`gradient uses ${t.spacing} world units per node`);
  const expected=t.baseLight[i]*(.64+.62*t.elevation[i])/(.64+.62*t.baseElevation[i]);
  assert.ok(Math.abs(t.light[i]-expected)<1e-7);
  const light=t.light[i];t.updateLifeFeedback(stock,[{x:1050,y:1050,radius:65}]);assert.ok(t.light[i]<light);
  const shaded=t.light[i];t.updateLifeFeedback(stock,[{x:1050,y:1050,radius:65}]);assert.equal(t.light[i],shaded);
 }
});

test('real HTTP server rejects all former manual evolution routes while health, atlas and websocket remain usable',{timeout:15000},async()=>{
 const root=fileURLToPath(new URL('../',import.meta.url));
 const reserve=net.createServer();reserve.listen(0,'127.0.0.1');await once(reserve,'listening');const port=reserve.address().port;await new Promise(r=>reserve.close(r));
 const child=spawn(process.execPath,['--max-old-space-size=192','server/server.js'],{cwd:root,env:{...process.env,HOST:'127.0.0.1',PORT:String(port),VENICE_API_KEY:'',SNAPSHOT_FILE:path.join(temporary,'http-world.json')},stdio:['ignore','pipe','pipe']});
 let log='';for(const stream of [child.stdout,child.stderr])stream.on('data',b=>{log=(log+b).slice(-5000);});
 const base=`http://127.0.0.1:${port}`;
 try{
  let response;for(let i=0;i<60;i++){try{response=await fetch(base+'/health');if(response.ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
  assert.ok(response?.ok,log.slice(-1000));
  for(const route of ['/api/daily-leap','/api/daily-leap?day=100','/aetheon/api/daily-leap','/aetheon/api/%64aily-leap'])for(const method of ['GET','POST','HEAD']){
   const r=await fetch(base+route,{method});assert.equal(r.status,404,`${method} ${route}`);await r.arrayBuffer();
  }
  assert.equal((await fetch(base+'/health')).status,200);assert.equal((await fetch(base+'/api/atlas')).status,200);
  const {WebSocket}=await import('ws');const ws=new WebSocket(`ws://127.0.0.1:${port}/aetheon/`);
  try{const [raw]=await once(ws,'message');assert.equal(JSON.parse(raw).type,'init');}finally{ws.close();}
  assert.ok(!log.includes('Initiating Daily AI Evolutionary Leap'));
 }finally{
  if(child.exitCode===null){const exited=once(child,'exit');child.kill('SIGTERM');await exited;}
 }
});
