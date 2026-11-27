import { i18n } from '../i18n.js';
import {escapeHtml} from './safeHtml.js';
const COPY={
 en:{button:'Living habitats',title:'Every body has a price',intro:'The same inherited traits shape the cell you see and change its chances of survival. Offspring inherit small mutations; successful families leave more descendants.',
 traits:[['Shell','Reduces bite damage, but slows swimming and costs energy.'],['Flagella','More propulsion and more upkeep.'],['Elongation','Changes the silhouette, propulsion and feeding surface.'],['Sensing','A wider chemical and neighbour horizon costs energy.']],
 flora:'A garden that can be eaten',plantText:'Follow a blade from its root to its growing tip. Light and nutrients guide new growth. A grazer strips the blade it touches. Slender cells slip through the gaps while wider bodies lose speed against the leaves.',
 patches:'Living groves',births:'Plant births',biomass:'Plant biomass',go:'Visit a living grove',empty:'No living groves remain. Extinction does not create replacement plants.',
 habitats:[['The inner basin','Dimmer light and stronger circulating water.'],['The meadow ring','More light supports plant growth and grazing.'],['The shallow rim','Gentler currents, farther from the food vents.'],['Twilight backwater','A dimmer, quieter inlet.'],['Outer frontier','New water beyond the former chamber edge.']],
 limits:'This is a finite evolving ecosystem powered by vents and light. Animal reseeding and scripted climate crises still exist. A long term increase in diversity remains an experiment.',close:'Close habitats',generation:'Generation',descendants:'Inherited plant bodies',height:'Height',branching:'Branching',defense:'Defense',parent:'Parent',biomassUnit:'biomass units'},
 ru:{button:'Живые местообитания',title:'У каждого тела есть цена',intro:'Одни и те же наследуемые признаки определяют вид клетки и её возможности выжить. Потомки получают небольшие мутации; успешные семьи оставляют больше потомства.',
 traits:[['Оболочка','Снижает урон от укусов, но замедляет плавание и требует энергии.'],['Жгутики','Больше тяги и больше затрат на содержание.'],['Вытянутость','Меняет силуэт, тягу и поверхность питания.'],['Чувствительность','Расширяет восприятие химии и соседей, расходуя энергию.']],
 flora:'Сад, который можно съесть',plantText:'Проследите побег от корня до кончика. Свет и питание влияют на направление роста. Пасущаяся клетка объедает лист в месте касания. Узкие клетки проскальзывают в просветы, широкие теряют скорость поперёк листа.',
 patches:'Живых зарослей',births:'Рождений растений',biomass:'Биомасса растений',go:'Посетить живую заросль',empty:'Живых зарослей больше нет. После вымирания новые растения автоматически не возникают.',
 habitats:[['Внутренняя котловина','Меньше света, сильнее круговое течение.'],['Кольцо лугов','Больше света для роста растений и выпаса.'],['Мелководный край','Слабее течение, дальше от источников пищи.'],['Сумеречная заводь','Менее освещённая и более спокойная вода.'],['Внешняя отмель','Новые воды за прежним краем чаши.']],
 limits:'Это конечная развивающаяся экосистема с притоком энергии от источников и света. Подселение животных и заданные климатические кризисы пока сохраняются. Рост разнообразия на длинном сроке остаётся экспериментом.',close:'Закрыть местообитания',generation:'Поколение',descendants:'Наследуемые формы растений',height:'Высота',branching:'Ветвление',defense:'Защита',parent:'Родитель',biomassUnit:'ед. биомассы'}
};
export class EcologyPanel {
 constructor(app) {
  this.app=app;this.data=null;this.groveIndex=0;
  this.button=document.createElement('button');this.button.className='ecology-button';
  this.app.observatory.toolbar.after(this.button);
  this.dialog=document.createElement('dialog');this.dialog.className='family-dialog ecology-dialog';this.dialog.setAttribute('aria-labelledby','ecology-title');
  document.body.append(this.dialog);
  this.button.addEventListener('click',()=>{this.render();this.dialog.showModal();});
  this.dialog.addEventListener('click',e=>{const action=e.target.closest('button')?.dataset.ecology;
    if(action==='close') this.dialog.close();if(action==='visit') this.visit(Number(e.target.closest('button')?.dataset.grove));
    if(action==='colony') {
      const id=this.colonyFocus();
      if(id!==null) {
        this.dialog.close(); this.app.inspector.select(id); this.app.inspector.startTracking();
        this.app.renderer.camera.targetZoom=3.4;
      }
    }
    if(action==='trial'){
      const t=this.data?.introductions?.trials.find(t=>t.id===Number(e.target.closest('button')?.dataset.trial));
      if(t?.focusId){this.dialog.close();const c=this.app.renderer.camera;c.targetX=t.focusPosition.x;c.targetY=t.focusPosition.y;this.app.inspector.select(t.focusId);this.app.inspector.startTracking();}
    }
    if(action==='remains') {
      const p=[...this.app.renderer.serverRemains].sort((a,b)=>b.remaining-a.remaining)[0];
      if(p){this.dialog.close();this.app.remainsPanel.select(p.id,true);}
    }
    if(action==='seabed'){
      const p=this.data?.seabed?.focusPosition;if(p){this.dialog.close();this.app.inspector.close();const c=this.app.renderer.camera;c.targetX=p.x;c.targetY=p.y;c.targetZoom=3.5;}
    }
  });
  window.addEventListener('aetheon-lang-changed',()=>this.render());this.render();
 }
 update(data) {this.data=data;if(this.dialog.open) this.render();}
 colonyFocus() {
  const {colonyBonds,currEntities}=this.app.renderer;
  const degrees=new Map();
  for(const {a,b} of colonyBonds) {
    if(!currEntities.has(a)||!currEntities.has(b)) continue;
    for(const id of [a,b]) degrees.set(id,(degrees.get(id)??0)+1);
  }
  let focus=null,max=0;
  for(const [id,n] of degrees) if(n>max) {max=n;focus=id;}
  return focus;
 }
 visit(id) {
  const patches=[...this.app.renderer.algaeIsles].sort((a,b)=>b.d-a.d);if(!patches.length) return;
  const p=patches.find(p=>p.id===id)??patches[this.groveIndex++%patches.length];this.app.inspector.close();this.dialog.close();
  const c=this.app.renderer.camera;c.trackedEntityId=null;c.targetX=p.x;c.targetY=p.y;c.targetZoom=2.8;
  this.app.observatory.toast(`${i18n.getLang()==='ru'?'Заросль':'Grove'} #${p.id} · ${i18n.getLang()==='ru'?'поколение':'generation'} ${p.generation}`);
 }
 render() {
  const t=COPY[i18n.getLang()]??COPY.en,d=this.data,scroll=this.dialog.scrollTop,ru=i18n.getLang()==='ru',rem=d?.remains;
  const focused=document.activeElement?.closest('button'),action=this.dialog.contains(focused)?focused?.dataset.ecology:null,grove=focused?.dataset.grove,trialId=focused?.dataset.trial;
  const plants=[...this.app.renderer.algaeIsles].sort((a,b)=>b.generation-a.generation||b.d-a.d).slice(0,3);
  const selection=d?.selection,introductions=d?.introductions,seabed=d?.seabed;
  this.button.textContent=`❋ ${t.button}`;
  this.dialog.innerHTML=`<div class="family-header"><div><span class="welcome-eyebrow">AETHEON · ECOLOGY</span><h2 id="ecology-title">${t.title}</h2></div><button class="close-btn" data-ecology="close" aria-label="${t.close}">×</button></div><p>${t.intro}</p>
    <p>${ru?'Дочерние клетки могут оставаться вместе. Ищите развилку, где сходятся три перемычки. Свет вдоль перемычки показывает, куда перешла энергия.':'Daughter cells can stay attached. Look for a fork where three membranes meet. A flash travels toward the cell receiving energy.'}</p>
    <button data-ecology="colony" ${this.colonyFocus()===null?'disabled':''}>${ru?'Найти колонию':'Find a colony'} →</button>
    <div class="ecology-traits">${t.traits.map(([title,text])=>`<div><strong>${title}</strong><p>${text}</p></div>`).join('')}</div>
    <p>${ru?'При полном запасе энергии клетка прекращает поглощать растворённую пищу. Более эффективная переработка пищи даёт больше энергии из каждой порции, но снижает скорость поглощения.':'A cell stops taking dissolved food when its energy reserve is full. More efficient conversion yields more energy per unit of food, but lowers maximum uptake speed.'}</p>
    <h3>${ru?'Разнообразие живого океана':'Diversity in the living ocean'}</h3>
    <div class="family-metrics selection-metrics">${[[selection?.livingSpecies,ru?'Живых морфов':'Living morphs'],[selection?.effectiveSpecies,ru?'Эффективное разнообразие':'Effective diversity'],[selection?.dominance!==undefined?selection.dominance+'%':null,ru?'Доля крупнейшего вида':'Largest species share'],[selection?.meanEnergy,ru?'Средняя энергия':'Mean energy']].map(([n,label])=>`<div><strong>${n??'—'}</strong><span>${label}</span></div>`).join('')}</div>
    <p class="family-note">${ru?'Показатель разнообразия близок к 1, если почти все особи относятся к одному виду. Большое число старых записей в кодексе не означает большое разнообразие живого океана.':'Effective diversity approaches 1 when almost all cells belong to one species. A large historical codex does not imply a diverse living ocean.'}</p>
    <h3>${ru?'Откуда берутся новые клетки':'Where new cells come from'}</h3>
    <div class="family-metrics selection-metrics">${[[introductions?.naturalBirths,ru?'Естественных рождений':'Natural births'],[introductions?.externalIntroduced,ru?'Основателей испытаний':'Trial founders'],[introductions?.rescueIntroduced,ru?'Подселений для поддержки':'Automatic reseeding'],[introductions?.nurseryIntroduced,ru?'Введено из питомника':'Nursery founders']].map(([n,label])=>`<div><strong>${n??'—'}</strong><span>${label}</span></div>`).join('')}</div>
    <p class="family-note">${ru?'Этот учёт начинается с нового этапа наблюдения. Поддержка численности учитывается отдельно. Одно внешнее испытание в сутки может выпустить до 10 основателей с обычной начальной энергией, занимая только свободные места.':'These counters begin with this observation stage. Automatic population support is counted separately. One external trial per day may release up to 10 founders with ordinary starting energy, using only vacant slots.'}</p>
    <section class="ecology-trials"><h3>${ru?'Испытания новых линий':'New lineage trials'}</h3>
    ${(introductions?.trials??[]).map(p=>`<div class="anatomy-card"><strong>${escapeHtml(ru?p.nameRu:p.nameEn)}</strong><small>${ru?'День':'Day'} ${p.day} · ${p.aiGenerated?(ru?'Предложено ИИ':'AI proposal'):(ru?'Процедурное предложение':'Procedural proposal')} · ${Math.floor(p.observedTicks/600)} ${ru?'модельных мин.':'model min'}</small><p>${ru?'Выпущено':'Introduced'}: ${p.released}/${p.requested} · ${ru?'Живых':'Living'}: ${p.living} · ${ru?'Потомков сейчас':'Living descendants'}: ${p.descendants}</p><p>${ru?'Естественных рождений':'Natural births'}: ${p.births} · ${p.pending?(ru?'Ожидает мест: ':'Waiting for slots: ')+p.pending:p.living?(ru?'Линия живёт; устойчивость ещё исследуется.':'Lineage alive; persistence remains under observation.'):p.released?(ru?'Живых потомков не осталось.':'No living descendants remain.'):(ru?'Выпуск не состоялся.':'No founders were released.')}</p><button data-ecology="trial" data-trial="${p.id}" ${p.focusId?'':'disabled'}>${ru?'Найти живую особь':'Find a living member'} →</button></div>`).join('')||`<p>${ru?'Внешних испытаний с начала учёта пока не было.':'No external trials have begun since observations started.'}</p>`}</section>
    <section class="ecology-seabed"><h3>${ru?'Океан запоминает движение':'The ocean remembers movement'}</h3>
    <p>${ru?'Двигаясь у дна, клетки со сцеплением и прочной оболочкой сдвигают конечный запас рыхлого осадка и платят за работу энергией. Повторные проходы углубляют борозды и насыпают края. Они меняют течение и свет; небольшая добыча получает частичную защиту в углублениях. Без движения следы постепенно сглаживаются.':'Cells with adhesion and strong shells move a finite stock of loose sediment and pay for the work with energy. Repeated passages deepen tracks and build banks. They alter currents and light; small prey gain partial protection in depressions. Unused tracks gradually soften.'}</p>
    <div class="family-metrics">${[[seabed?Math.round(seabed.moved):null,ru?'Перенесено осадка':'Sediment moved'],[seabed?seabed.deepest.toFixed(2):null,ru?'Глубина борозды, мкм':'Deepest track, μm'],[seabed?Math.round(seabed.energySpent):null,ru?'Потрачено энергии':'Excavation energy']].map(([n,label])=>`<div><strong>${n??'—'}</strong><span>${label}</span></div>`).join('')}</div>
    <button data-ecology="seabed" ${seabed?.focusPosition?'':'disabled'}>${ru?'Посмотреть следы жизни':'Visit a living trace'} →</button>
    <p class="family-note">${ru?'Учёт ведётся с начала этого этапа. Осадок не становится пищей. Борозды возникают из настоящего движения; подземных тоннелей пока нет. Показатель переноса учитывает повторную работу с тем же материалом.':'Accounting starts with this stage. Sediment does not become food. Tracks result from actual movement; underground tunnels are not modelled. Sediment moved includes repeated work on the same material.'}</p></section>
    <h3>${t.flora}</h3><p>${t.plantText}</p><div class="family-metrics">${[[d?.plants,t.patches],[d?.floraBirths,t.births],[d?.biomass,t.biomass]].map(([n,label])=>`<div><strong>${n??'—'}</strong><span>${label}</span></div>`).join('')}</div>
    <button class="observer-primary" data-ecology="visit" ${!this.app.renderer.algaeIsles.length?'disabled':''}>${t.go} →</button>${d?.plants===0?`<p>${t.empty}</p>`:''}
    <h3>${t.descendants}</h3><div class="grove-records">${plants.map(p=>`<button class="grove-record" data-ecology="visit" data-grove="${p.id}" style="--plant-hue:${Math.round(p.h*360)}"><strong>❋ #${p.id} · ${t.generation} ${p.generation}</strong><span>${p.biomass} ${t.biomassUnit} · ${t.parent}: ${p.parentId?'#'+p.parentId:'—'}</span><small>${t.height} ${Math.round(p.height*100)}% · ${t.branching} ${Math.round(p.branching*100)}% · ${t.defense} ${Math.round(p.defense*100)}%</small></button>`).join('')}</div>
    <section class="ecology-remains"><h3>${ru?'След жизни на дне':'Life leaves a trace'}</h3><p>${ru?'Погибшая клетка сохраняет узнаваемую оболочку на 1–5 минут модельного времени: прочные оболочки разлагаются дольше. Её конечный запас органики съедают соседние клетки или разложение возвращает его в воду. Съеденная пустая оболочка тоже постепенно исчезает.':'A dead cell keeps its recognizable membrane for 1–5 model minutes: stronger shells decay more slowly. Nearby cells can eat its finite organic reserve; decay returns the rest to the water. An eaten, empty membrane also gradually disappears.'}</p>
      <div class="family-metrics">${[[rem?.count,ru?'Останков':'Bodies'],[rem?Math.round(rem.dissolved):null,ru?'Возвращено воде':'Returned to water'],[rem?Math.round(rem.scavenged):null,ru?'Съедено клетками':'Scavenged by cells']].map(([n,label])=>`<div><strong>${n??'—'}</strong><span>${label}</span></div>`).join('')}</div>
      <button class="observer-primary" data-ecology="remains" ${!this.app.renderer.serverRemains.length?'disabled':''}>${ru?'Найти останки':'Find a body'} →</button>
      <p class="family-note">${ru?'Счётчики органики ведутся с начала этого этапа. Это условные единицы модели. Одновременно сохраняется до 96 тел; при массовой гибели остаток старейших тел сразу переходит в воду, если в ней есть место.':'Organic counters begin with this stage, in model units. Up to 96 bodies are retained; during mass death, the oldest bodies release their remaining reserve immediately, subject to water capacity.'}</p></section>
    <div class="ecology-habitats">${t.habitats.map(([title,text],i)=>`<div class="habitat-${i}"><strong>${title}</strong><p>${text}</p></div>`).join('')}</div><p class="family-note">${t.limits}</p>`;
  if(action) this.dialog.querySelector(`[data-ecology="${action}"]${trialId?`[data-trial="${trialId}"]`:grove?`[data-grove="${grove}"]`:grove===undefined?':not([data-grove])':''}`)?.focus({preventScroll:true});
  this.dialog.scrollTop=scroll;
 }
}
