import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {deflateSync,inflateSync} from 'node:zlib';
import {WebSocket} from 'ws';
import {supportsCompressedStream,decodeStreamMessage,createStreamReader} from '../public/js/shared/stream.js';
import {encodeTerrainSurvey,decodeTerrainSurvey} from '../public/js/shared/terrainSurvey.js';
import {TerrainField} from '../public/js/shared/terrain.js';
const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'aetheon-stream-'));
process.env.VENICE_API_KEY='';process.env.SNAPSHOT_FILE=path.join(temporary,'world.json');
const {SimulationEngine}=await import('../server/core/engine.js');
const {NetworkManager}=await import('../server/network/socket.js');
const {getRandomState}=await import('../server/core/random.js');
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const arrayBuffer=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
test.after(()=>fs.rmSync(temporary,{recursive:true,force:true}));

test('deflate transport preserves all JSON values, exact identifiers, thumbnails and Unicode',async()=>{
 const packet={type:'tick',t:2**40,n:1,orgs:[Number.MAX_SAFE_INTEGER,1234.5,5.1,-.01,2,240,6,.45,2**35,.1,.6,.7,.8,.9,3.14],events:[{name:'Рождение 🧬'}],thumbnail:Array.from({length:9216},(_,i)=>i%256)};
 const raw=JSON.stringify(packet),packed=deflateSync(raw,{level:3});
 assert.equal(digest(await decodeStreamMessage(arrayBuffer(packed))),digest(packet));
 assert.ok(packed.length<Buffer.byteLength(raw)/2);
 assert.equal(digest(await decodeStreamMessage(raw)),digest(packet));
 const original=globalThis.DecompressionStream;
 try{globalThis.DecompressionStream=undefined;assert.equal(supportsCompressedStream(),false);assert.equal((await decodeStreamMessage('{"type":"init"}')).type,'init');}finally{globalThis.DecompressionStream=original;}
});

test('stream decoder rejects corrupt and oversized frames',async()=>{
 await assert.rejects(decodeStreamMessage(arrayBuffer(Buffer.from('not deflate'))));
 const large=deflateSync(' '.repeat(8*1024*1024+1));
 await assert.rejects(decodeStreamMessage(arrayBuffer(large)),/too large/);
});

test('asynchronous messages retain order and closed sessions cannot update the new world',async()=>{
 const seen=[],errors=[];let release;
 const reader=createStreamReader(m=>seen.push(m),e=>errors.push(e),{decode:async m=>{if(m===1)await new Promise(r=>release=r);return m;}});
 const a=reader.push(1),b=reader.push(2);await Promise.resolve();release();await Promise.all([a,b]);assert.deepEqual(seen,[1,2]);
 const old=createStreamReader(m=>seen.push(m),e=>errors.push(e),{decode:async()=>{await new Promise(r=>release=r);return 3;}});
 const pending=old.push(3);await Promise.resolve();old.close();release();await pending;assert.deepEqual(seen,[1,2]);assert.equal(errors.length,0);
});

test('decoder backlog is bounded and reports one failure',async()=>{
 const errors=[];const r=createStreamReader(()=>assert.fail('closed stream delivered data'),e=>errors.push(e),{maxPending:2});
 await Promise.all([r.push('{}'),r.push('{}'),r.push('{}')]);assert.equal(errors.length,1);
});

test('terrain survey follows living relief within declared visual precision without changing the model',()=>{
 const field=new TerrainField(),stock=new Float32Array(field.size**2).fill(.5);
 field.updateLifeFeedback(stock,[{x:1050,y:1050,radius:80}]);
 const keys=['elevation','light','permeability','currentX','currentY'],before=digest(keys.map(k=>Array.from(field[k]))),rng=getRandomState();
 const packet=encodeTerrainSurvey(field),copy=decodeTerrainSurvey(packet);
 assert.ok(packet.data.length<32000);
 for(let y=0;y<copy.size;y++)for(let x=0;x<copy.size;x++){
  const a=field.sample(x*copy.spacing,y*copy.spacing),b=copy.sample(x*copy.spacing,y*copy.spacing);
  for(const k of keys)assert.ok(Math.abs(a[k]-b[k])<1/32767,`${k} at ${x},${y}`);
 }
 assert.equal(digest(keys.map(k=>Array.from(field[k]))),before);assert.equal(getRandomState(),rng);
 assert.throws(()=>decodeTerrainSurvey({...packet,data:packet.data.slice(4)}),/length/);
 assert.throws(()=>decodeTerrainSurvey({...packet,size:1000}));
});

test('JSON and compressed clients see the same world; map subscriptions and point probes are read-only',{timeout:12000},async()=>{
 const engine=new SimulationEngine(),server=http.createServer(),network=new NetworkManager(server,engine),clients=[];
 server.listen(0,'127.0.0.1');await once(server,'listening');
 function connect(query=''){
  const ws=new WebSocket(`ws://127.0.0.1:${server.address().port}/${query}`),messages=[],waiting=[];
  ws.on('message',(data,binary)=>{const message=JSON.parse(binary?inflateSync(data):data.toString()),item={message,binary};messages.push(item);for(const task of [...waiting])if(task.type===message.type){waiting.splice(waiting.indexOf(task),1);task.resolve(item);}});
  const next=type=>new Promise((resolve,reject)=>{const old=messages.find(p=>p.message.type===type&&!p.used);if(old){old.used=true;resolve(old);return;}const timer=setTimeout(()=>reject(Error('No '+type)),2500);waiting.push({type,resolve:value=>{value.used=true;clearTimeout(timer);resolve(value);}});});
  clients.push(ws);return {ws,messages,next};
 }
 try{
  const legacy=connect(),compact=connect('?stream=deflate-v1');
  const [a,b]=await Promise.all([legacy.next('init'),compact.next('init')]);assert.equal(a.binary,false);assert.equal(b.binary,true);assert.equal(a.message.worldCreatedAt,b.message.worldCreatedAt);
  await Promise.all([legacy.next('tick'),compact.next('tick')]);
  engine.ticks=2;network.broadcastTick(engine.getBroadcastPacket());
  const [ta,tb]=await Promise.all([legacy.next('tick'),compact.next('tick')]);assert.equal(digest(ta.message),digest(tb.message));
  assert.equal(ta.message.t,2);
  const rng=getRandomState(),fields=digest(['nutrients','waste','signal','substrate'].map(k=>Array.from(engine.grid[k])));
  compact.ws.send(JSON.stringify({type:'set_map_subscription',active:true}));
  const survey=(await compact.next('terrain_survey')).message;assert.equal(survey.survey.size,48);
  compact.ws.send(JSON.stringify({type:'get_environment',requestId:1,x:1050,y:1050}));
  const probe=(await compact.next('environment')).message;assert.equal(digest(probe.environment),digest(engine.grid.terrain.sample(1050,1050)));
  assert.equal(probe.requestId,1);assert.equal(getRandomState(),rng);assert.equal(digest(['nutrients','waste','signal','substrate'].map(k=>Array.from(engine.grid[k]))),fields);
  engine.ticks=50;network.broadcastTick(engine.getBroadcastPacket());assert.equal((await compact.next('terrain_survey')).message.tick,50);
  const count=compact.messages.filter(p=>p.message.type==='terrain_survey').length;
  compact.ws.send(JSON.stringify({type:'set_map_subscription',active:false}));await new Promise(r=>setTimeout(r,20));
  engine.ticks=100;network.broadcastTick(engine.getBroadcastPacket());await new Promise(r=>setTimeout(r,30));
  assert.equal(compact.messages.filter(p=>p.message.type==='terrain_survey').length,count,'closing a map stops surveys even during cooldown');
  assert.equal(legacy.messages.some(p=>p.message.type==='terrain_survey'),false);
 }finally{
  for(const ws of clients)ws.terminate();await new Promise(resolve=>network.wss.close(resolve));clearInterval(network.heartbeat);await new Promise(resolve=>server.close(resolve));
 }
});
