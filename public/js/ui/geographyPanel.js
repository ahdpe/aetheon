import {i18n} from '../i18n.js';
import {HABITATS,OCEAN_GEOMETRY,RESOURCE_OASES,sampleHabitat} from '../shared/habitats.js';
import {makeTerrainCanvas,drawCurrentArrows} from '../gl/terrainDrawing.js';
import {decodeTerrainSurvey} from '../shared/terrainSurvey.js';

const COPY={
 en:{button:'Ocean map',title:'An ocean worth exploring',intro:'Diverse interconnected habitats across a living ocean. Choose a place, look at who lives there, and build a body for its conditions.',
  visit:'Explore this place',design:'Build a body for this place',cells:'Cells',hunters:'Hunters',plants:'Groves',light:'Light at the selected point',food:'Dissolved food',waste:'Waste',flow:'Current at the selected point',
  basin:'Dimmer central waters with stronger circular currents.',meadow:'Light supports plants, grazing and competition on the reef meadows.',shadow:'A twilight inlet with less light and slower currents. It provides no automatic protection.',shoal:'Gentler water away from the central vents.',frontier:'Open waters beyond the continental shelf. Fertile reef oases are separated by open waters. Living cells and plant descendants can gradually colonise it.',
  close:'Close ocean map',visited:'Places explored in this browser',legend:'Dots are living cells; green rings are plants; diamonds are thermal rift vents; glowing halos are recharge oases. Shading and bathymetric contours show depth relief; arrows show current direction. Click the map or choose a habitat.',
  trend:'Population over model time',empty:'There are no cells here right now. This is real empty space, not a new scene.',sync:'Connecting to the shared ocean…',offline:'Connection interrupted. These are the last received observations.',
  limits:'Food recharge is shared between inner meadows and outer reef oases. The number of animals and plants remains capped. The chart keeps the last 96 minute observations.',ago:'model minutes ago',now:'now',expansion:'Dashed chart line: water expansion; earlier counts cover the old area.',units:'Food and waste: regional mean concentration. Light, current and seabed: the selected point.',trail:'Life-made track',hollow:'Life-made hollow',depth:'Excavated depth, μm',seabed:'Seabed',channel:'Curved trough',ridge:'Mineral ridge',slope:'Gentle slope',retention:'Food dispersal',basinFloor:'Depression',slow:'Slow',moderate:'Moderate',swift:'Stronger',retained:'Slower exchange',openWater:'Open exchange',terrainNote:'Ridges redirect currents; depressions slow food dispersal. Seabed depth changes the light available to plants. Geological relief is shared. Cell-made tracks and banks change it over time.'},
 ru:{button:'Карта океана',title:'Океан, который хочется исследовать',intro:'Взаимосвязанные местообитания единого живого океана. Выберите место, узнайте, кто там живёт, и соберите тело для его условий.',
  visit:'Исследовать это место',design:'Создать тело для этого места',cells:'Клеток',hunters:'Хищников',plants:'Зарослей',light:'Свет в выбранной точке',food:'Растворённая пища',waste:'Отходы',flow:'Течение в выбранной точке',
  basin:'Глубоководная котловина с мощными круговыми течениями.',meadow:'Светлые рифовые луга поддерживают фотосинтез, выпас и межвидовую конкуренцию.',shadow:'Сумеречная заводь с рассеянным светом и спокойной водой. Автоматической защиты здесь нет.',shoal:'Пологие отмели в стороне от гидротермальных разломов.',frontier:'Открытые шельфовые воды. Плодородные рифовые оазисы чередуются с глубоководьем, позволяя популяциям постепенно осваивать пространство.',
  close:'Закрыть карту океана',visited:'Исследовано мест в этом браузере',legend:'Точки — живые клетки, зелёные кольца — растения, ромбы — термальные разломы, мягкое свечение — шельфовые оазисы. Батиметрические контуры показывают рельеф глубин, стрелки — придонные течения.',
  trend:'Популяция во времени модели',empty:'Сейчас здесь нет клеток. Это настоящее пустое пространство, а не новая сцена.',sync:'Подключаемся к общему океану…',offline:'Связь прервана. Показаны последние полученные наблюдения.',
  limits:'Приток пищи распределён между рифовыми лугами и внешними оазисами. Число животных и растений сбалансировано. График хранит наблюдения за последние 96 минут.',ago:'минут модели назад',now:'сейчас',expansion:'Пунктир на графике: расширение воды; прежние подсчёты охватывают старую площадь.',units:'Пища и отходы: средняя концентрация по участку. Свет, течение и дно: выбранная точка.',trail:'Борозда от движения',hollow:'Живое углубление',depth:'Углубление, мкм',seabed:'Дно',channel:'Извилистая ложбина',ridge:'Минеральная гряда',slope:'Пологий склон',retention:'Рассеивание пищи',basinFloor:'Впадина',slow:'Слабое',moderate:'Умеренное',swift:'Более сильное',retained:'Замедленный обмен',openWater:'Свободный обмен',terrainNote:'Гряды направляют течение, а впадины замедляют рассеивание пищи. Глубина дна меняет доступный растениям свет. Это общий рельеф: движение клеток постепенно добавляет борозды и насыпи.'}
};

export const makeHabitatCanvas=makeTerrainCanvas;

export class GeographyPanel {
 constructor(app){
  this.app=app;this.data=null;this.selected='meadow';this.visited=new Set();this.field=null;this.environment=null;this.requestId=0;
  this.button=document.createElement('button');this.button.className='hud-btn hud-btn-map';this.button.id='btn-ocean-map';document.getElementById('btn-codex').before(this.button);
  this.dialog=document.createElement('dialog');this.dialog.className='family-dialog geography-dialog';this.dialog.setAttribute('aria-labelledby','geography-title');document.body.append(this.dialog);
  this.terrain=makeTerrainCanvas(384,this.app.renderer.terrain,{atlas:true});
  this.button.addEventListener('click',()=>this.open());
  this.dialog.addEventListener('click',e=>{
   const button=e.target.closest('button');if(!button)return;
   if(button.dataset.region){this.selected=button.dataset.region;this.selectedPoint=null;this.render();this.requestEnvironment();}
   const action=button.dataset.geography;
   if(action==='close')this.dialog.close();
   if(action==='visit')this.visit();
   if(action==='design'){this.dialog.close();const n=this.app.nurseryPanel;if(n.habitat!==this.selected){n.habitat=this.selected;n.resetTrial();}n.persist();n.open();}
  });
  this.dialog.addEventListener('pointerup',e=>{
   if(!e.target.matches('.geography-map'))return;
   const rect=e.target.getBoundingClientRect(),x=(e.clientX-rect.left)/rect.width*OCEAN_GEOMETRY.worldSize,y=(e.clientY-rect.top)/rect.height*OCEAN_GEOMETRY.worldSize;
   if(Math.hypot(x-OCEAN_GEOMETRY.cx,y-OCEAN_GEOMETRY.cy)>OCEAN_GEOMETRY.radius)return;
   this.selected=sampleHabitat(x,y).id;this.selectedPoint={x,y};this.render();this.requestEnvironment();
  });
  this.dialog.addEventListener('close',()=>{clearTimeout(this.environmentTimer);this.subscribe(false);});
  window.addEventListener('aetheon-lang-changed',()=>this.render());this.render();
 }
 t(key){return (COPY[i18n.getLang()]??COPY.en)[key];}
 name(id){return HABITATS.find(h=>h.id===id)?.[i18n.getLang()==='ru'?'ru':'en']??id;}
 storageKey(){return `aetheon_explored_${this.app.observatory.worldId}`;}
 open(){
  try{const saved=JSON.parse(localStorage.getItem(this.storageKey())??'[]');this.visited=new Set(Array.isArray(saved)?saved.filter(id=>HABITATS.some(h=>h.id===id)):[]);}catch{this.visited=new Set();}
  this.app.observatory.dismissWelcome();this.render();this.dialog.showModal();this.subscribe(true);this.requestEnvironment();
 }
 update(data){this.data=data;if(this.dialog.open){this.render();this.requestEnvironment();}}
 point(){return this.selectedPoint??HABITATS.find(h=>h.id===this.selected);}
 pointKey(point=this.point()){return `${point.x},${point.y}`;}
 send(message){if(this.app.isConnected&&this.app.socket?.readyState===1)this.app.socket.send(JSON.stringify(message));}
 subscribe(active){this.send({type:'set_map_subscription',active});}
 onConnected(){this.environment=null;if(this.dialog.open){this.subscribe(true);this.requestEnvironment();}}
 requestEnvironment(){
  clearTimeout(this.environmentTimer);
  if(!this.dialog.open||!this.app.isConnected)return;
  this.environmentTimer=setTimeout(()=>{
   if(!this.dialog.open)return;
   this.lastEnvironmentRequest=performance.now();
   const point=this.point();this.requestId++;
   this.send({type:'get_environment',requestId:this.requestId,x:point.x,y:point.y});
  },Math.max(25,300-(performance.now()-(this.lastEnvironmentRequest??0))));
 }
 onMessage(message){
  if(!this.dialog.open)return;
  if(message.type==='terrain_survey'){
   this.field=decodeTerrainSurvey(message.survey);this.surveyTick=message.tick;
   this.terrain=makeTerrainCanvas(384,this.field,{atlas:true});this.render();this.requestEnvironment();
  }else if(message.type==='environment'&&message.requestId===this.requestId&&message.point&&this.pointKey(message.point)===this.pointKey()){
   this.environment=message.environment;this.environmentKey=this.pointKey();this.environmentTick=message.tick;this.render();
  }
 }
 visit(){
  const h=this.selectedPoint??HABITATS.find(h=>h.id===this.selected);this.app.inspector.close();this.dialog.close();
  const c=this.app.renderer.camera;c.targetX=h.x;c.targetY=h.y;c.targetZoom=this.selected==='frontier'?2.4:2.1;
  this.visited.add(this.selected);try{localStorage.setItem(this.storageKey(),JSON.stringify([...this.visited]));}catch{}
  this.app.observatory.toast(this.name(this.selected));
 }
 render(){
  this.button.innerHTML=`<span class="btn-icon">🗺</span><span class="btn-label">${this.t('button')}</span>`;this.button.title=this.t('button');this.button.setAttribute('aria-label',this.t('button'));
  const scroll=this.dialog.scrollTop,focus=document.activeElement,region=focus?.dataset.region,action=focus?.dataset.geography;
  const row=this.data?.regions.find(r=>r.id===this.selected),h=HABITATS.find(h=>h.id===this.selected);
  const env=this.environmentKey===this.pointKey()?this.environment:null,speed=env?Math.hypot(env.currentX,env.currentY):null;
  this.dialog.innerHTML=`<div class="family-header"><div><span class="welcome-eyebrow">AETHEON · ATLAS</span><h2 id="geography-title">${this.t('title')}</h2></div><button class="close-btn" data-geography="close" aria-label="${this.t('close')}">×</button></div>
   <p>${this.t('intro')}</p><div class="geography-layout"><section class="geography-overview"><canvas class="geography-map" width="840" height="840" aria-label="${this.t('button')}"></canvas><p class="family-note">${this.t('legend')}</p><div class="geography-visited">${this.t('visited')} <strong>${this.visited.size} / 5</strong></div></section>
   <section class="geography-detail"><div class="geography-places">${HABITATS.map(h=>`<button data-region="${h.id}" aria-pressed="${this.selected===h.id}" style="--habitat-color:${h.color}"><span>${this.name(h.id)}</span><small>${this.data?.regions.find(r=>r.id===h.id)?.cells??'—'} · ${this.t('cells')}</small></button>`).join('')}</div>
   <h3 style="color:${h.color}">${this.name(this.selected)}</h3><p class="geography-description">${this.t(this.selected)}</p>
   <div class="family-metrics geography-counts">${['cells','hunters','plants'].map(k=>`<div><strong>${row?.[k]??'—'}</strong><span>${this.t(k)}</span></div>`).join('')}</div>
   <p class="family-note geography-terrain-note">${this.t('terrainNote')}</p><dl class="geography-conditions"><div><dt>${this.t('seabed')}</dt><dd>${env?this.t(env.landform==='basin'?'basinFloor':env.landform):'…'}</dd></div><div><dt>${this.t('retention')}</dt><dd>${env?this.t(env.permeability<.5?'retained':'openWater'):'…'}</dd></div><div><dt>${this.t('depth')}</dt><dd>${env?env.burrowDepth?.toFixed(2)??'0.00':'…'}</dd></div><div><dt>${this.t('light')}</dt><dd>${env?Math.round(env.light*100)+'%':'…'}</dd></div><div><dt>${this.t('flow')}</dt><dd>${env?this.t(speed<.04?'slow':speed<.10?'moderate':'swift'):'…'}</dd></div><div><dt>${this.t('food')}</dt><dd>${row?.nutrients??'—'}</dd></div><div><dt>${this.t('waste')}</dt><dd>${row?.waste??'—'}</dd></div></dl><p class="family-note">${this.t('units')}</p>
   <h4>${this.t('trend')}</h4><canvas class="geography-chart" width="800" height="220" aria-label="${this.t('trend')}"></canvas><p class="geography-trend-range family-note"></p>
   <div class="geography-actions"><button class="observer-primary" data-geography="visit">${this.t('visit')} →</button><button data-geography="design">${this.t('design')}</button></div>
   <p class="geography-status" role="status">${!this.app.isConnected?this.t('offline'):!row||!this.field?this.t('sync'):row.cells===0?this.t('empty'):''}</p></section></div><p class="family-note">${this.t('limits')}</p>`;
  this.drawMap();this.drawChart();
  if(region)this.dialog.querySelector(`[data-region="${region}"]`)?.focus({preventScroll:true});else if(action)this.dialog.querySelector(`[data-geography="${action}"]`)?.focus({preventScroll:true});
  this.dialog.scrollTop=scroll;
 }
 drawMap(){
  const canvas=this.dialog.querySelector('.geography-map'),ctx=canvas.getContext('2d'),scale=canvas.width/OCEAN_GEOMETRY.worldSize;
  ctx.fillStyle='#04161f';ctx.fillRect(0,0,840,840);ctx.drawImage(this.terrain,0,0,840,840);
  drawCurrentArrows(ctx,this.field??this.app.renderer.terrain,scale);
  for(const p of RESOURCE_OASES){
   const grad=ctx.createRadialGradient(p.x*scale,p.y*scale,1,p.x*scale,p.y*scale,p.radius*scale*.85);
   grad.addColorStop(0,'rgba(107,221,184,0.22)');
   grad.addColorStop(0.6,'rgba(107,221,184,0.07)');
   grad.addColorStop(1,'rgba(107,221,184,0)');
   ctx.fillStyle=grad;ctx.beginPath();ctx.arc(p.x*scale,p.y*scale,p.radius*scale*.85,0,Math.PI*2);ctx.fill();
  }
  for(const p of this.app.renderer.algaeIsles){ctx.strokeStyle='#a0ffcc';ctx.beginPath();ctx.arc(p.x*scale,p.y*scale,Math.max(4,p.r*scale*.4),0,Math.PI*2);ctx.stroke();}
  for(const o of this.app.renderer.currEntities.values()){ctx.fillStyle=o.carnivory>.35?'#ffc38f':'#e3fff5';ctx.beginPath();ctx.arc(o.x*scale,o.y*scale,3,0,Math.PI*2);ctx.fill();}
  for(const v of this.app.renderer.vents){const x=v.x*this.app.renderer.worldSize/this.app.renderer.gridSize*scale,y=v.y*this.app.renderer.worldSize/this.app.renderer.gridSize*scale;ctx.fillStyle='#ffe8a5';ctx.beginPath();ctx.moveTo(x,y-6);ctx.lineTo(x+6,y);ctx.lineTo(x,y+6);ctx.lineTo(x-6,y);ctx.closePath();ctx.fill();}
  if(this.selectedPoint){
   const sx=this.selectedPoint.x*scale,sy=this.selectedPoint.y*scale;
   ctx.save();
   ctx.strokeStyle='rgba(255,255,255,0.45)';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(sx,sy,18,0,Math.PI*2);ctx.stroke();
   ctx.strokeStyle='#ffffff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(sx,sy,8,0,Math.PI*2);ctx.stroke();
   ctx.beginPath();ctx.moveTo(sx-14,sy);ctx.lineTo(sx-4,sy);ctx.moveTo(sx+4,sy);ctx.lineTo(sx+14,sy);ctx.moveTo(sx,sy-14);ctx.lineTo(sx,sy-4);ctx.moveTo(sx,sy+4);ctx.lineTo(sx,sy+14);ctx.stroke();
   ctx.restore();
  }else{
   const h=HABITATS.find(h=>h.id===this.selected);
   if(h){
    const sx=h.x*scale,sy=h.y*scale,color=h.color||'#58ba96';
    ctx.save();
    const auraR=h.id==='basin'?80:h.id==='frontier'?70:55;
    const grad=ctx.createRadialGradient(sx,sy,2,sx,sy,auraR);
    grad.addColorStop(0,color+'44');grad.addColorStop(0.6,color+'18');grad.addColorStop(1,color+'00');
    ctx.fillStyle=grad;ctx.beginPath();ctx.arc(sx,sy,auraR,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle=color;ctx.lineWidth=2.5;ctx.beginPath();ctx.arc(sx,sy,12,0,Math.PI*2);ctx.stroke();
    ctx.fillStyle='#04161f';ctx.beginPath();ctx.arc(sx,sy,9.5,0,Math.PI*2);ctx.fill();
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(sx,sy,3.5,0,Math.PI*2);ctx.fill();
    const label=this.name(h.id);
    ctx.font='600 12px Inter, sans-serif';
    const tw=ctx.measureText(label).width,bw=tw+16,bh=20,bx=sx-bw*.5,by=sy-28;
    ctx.fillStyle='rgba(4,22,31,0.92)';ctx.strokeStyle=color+'aa';ctx.lineWidth=1;
    ctx.beginPath();
    ctx.moveTo(bx+10,by);ctx.lineTo(bx+bw-10,by);ctx.arcTo(bx+bw,by,bx+bw,by+10,10);ctx.lineTo(bx+bw,by+bh-10);ctx.arcTo(bx+bw,by+bh,bx+bw-10,by+bh,10);ctx.lineTo(bx+10,by+bh);ctx.arcTo(bx,by+bh,bx,by+bh-10,10);ctx.lineTo(bx,by+10);ctx.arcTo(bx,by,bx+10,by,10);ctx.closePath();
    ctx.fill();ctx.stroke();
    ctx.fillStyle='#ffffff';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(label,sx,by+bh*.5+1);
    ctx.restore();
   }
  }
 }
 drawChart(){
  const canvas=this.dialog.querySelector('.geography-chart'),ctx=canvas.getContext('2d'),index=HABITATS.findIndex(h=>h.id===this.selected);
  const points=(this.data?.history??[]).map(s=>({tick:s.tick,n:s.counts[index]}));
  const current=this.data?.regions[index];if(current&&points.at(-1)?.tick!==this.data.tick)points.push({tick:this.data.tick,n:current.cells});
  ctx.fillStyle='#091f29';ctx.fillRect(0,0,800,220);if(!points.length)return;
  const minTick=points[0].tick,maxTick=this.data.tick,max=Math.max(1,...points.map(p=>p.n));ctx.strokeStyle='#91d9c1';ctx.lineWidth=3;ctx.beginPath();
  points.forEach((p,i)=>{const x=30+(p.tick-minTick)/Math.max(1,maxTick-minTick)*740,y=185-p.n/max*150;if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});ctx.stroke();
  const expansion=this.data.expandedAtTick;
  if(expansion>=minTick&&expansion<=maxTick){const x=30+(expansion-minTick)/Math.max(1,maxTick-minTick)*740;ctx.strokeStyle='#efd39b';ctx.setLineDash([5,7]);ctx.beginPath();ctx.moveTo(x,20);ctx.lineTo(x,190);ctx.stroke();ctx.setLineDash([]);}
  ctx.fillStyle='#a8c9c8';ctx.font='20px monospace';ctx.fillText(String(max),4,27);ctx.fillText('0',4,190);
  this.dialog.querySelector('.geography-trend-range').textContent=`${Math.round((maxTick-minTick)/600)} ${this.t('ago')} → ${this.t('now')}${expansion>=minTick&&expansion<=maxTick?' · '+this.t('expansion'):''}`;
 }
}
