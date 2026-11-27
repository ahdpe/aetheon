import { CONFIG } from '../config.js';

const clamp = value => Math.max(0, Math.min(1, value));
const TAU = Math.PI * 2;
export const MAX_SHOOTS = 24;
const origin = { x: 0, y: 0 };
const tipCapacity = p => p.capacity * 0.70 / shootLimit(p);
const shootLimit = p => 9 + Math.round(15 * p.genome.branching);

function noise(id, index) {
  const n = Math.sin(id * 1.763 + index * 8.473) * 43758.5453;
  return n - Math.floor(n);
}

export function shootGenes(g) {
  return {
    spread: g.spread ?? 0.18 + 0.68 * g.branching,
    flexibility: g.flexibility ?? 0.15 + 0.7 * g.height,
    allocation: g.allocation ?? 0.24 + 0.54 * (1 - g.defense)
  };
}

// Coordinates are offsets from the rooted holdfast. A bare stipe stays attached;
// grazing strips only its local blade. The old growing tip can resprout.
function addBud(p, grid, attempt=0) {
  const nodes = p.shoots, index = nodes.length;
  if (index >= shootLimit(p)) return null;
  const g = p.genome, cap = tipCapacity(p);
  let parent = -1, best = -Infinity;
  const children = Array(index).fill(0);
  for (const n of nodes) if (n.parent >= 0) children[n.parent]++;
  for (let i = 0; i < index; i++) {
    const n = nodes[i];
    if (n.mass < 0.64 * cap || children[i] >= 2) continue;
    const distance = Math.hypot(n.x, n.y) / p.baseRadius;
    const score = noise(p.id, index * 41 + i + attempt) * 0.55 - distance * 0.63
      + (children[i] ? 1.2 * g.branching - 0.78 : 0.22);
    if (score > best) { best = score; parent = i; }
  }
  if (index && parent < 0) return null;
  const start = nodes[parent] ?? origin;
  const prev = nodes[start.parent] ?? origin;
  const heading = parent < 0 ? noise(p.id, 0) * TAU : Math.atan2(start.y - prev.y, start.x - prev.x);
  let side = noise(p.id, index + 69) > 0.5 ? 1 : -1;
  const fork = parent >= 0 && children[parent] > 0;
  if (fork) {
    const sibling=nodes.find(n=>n.parent===parent);
    const cross=(start.x-prev.x)*(sibling.y-start.y)-(start.y-prev.y)*(sibling.x-start.x);
    side=cross>=0?-1:1;
  }
  const turn = fork ? (0.36 + 1.3 * g.spread) * side : (noise(p.id, index + 11) - 0.5) * (0.65 + g.spread);
  const length = p.baseRadius * (0.24 + 0.18 * g.height) * (0.82 + 0.36 * noise(p.id, index + 88));
  const env = grid?.terrain.sample(p.x + start.x, p.y + start.y);
  let selected = null;
  best = -Infinity;
  for (const bend of [0, -0.63, 0.63, -1.35, 1.35]) {
    const angle = heading + turn + bend;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const x = start.x + dx * length, y = start.y + dy * length;
    if (Math.hypot(x, y) > p.baseRadius * 1.48 ||
        Math.hypot(p.x+x-CONFIG.CHAMBER_CENTER_X,p.y+y-CONFIG.CHAMBER_CENTER_Y) > CONFIG.CHAMBER_RADIUS-2) continue;
    let separation = 1;
    for (const n of nodes) if (n !== start) {
      separation = Math.min(separation, Math.hypot(x - n.x, y - n.y) / length);
    }
    if (separation < 0.30) continue;
    let score = separation * 0.75 - Math.abs(bend) * 0.18;
    if (env) {
      const at = grid.terrain.sample(p.x + x, p.y + y);
      const food = grid.sampleVal(p.x + x, p.y + y, 'nutrients');
      score += at.light * 2 + Math.min(food, 5) * 0.25 + g.flexibility * (env.currentX*dx + env.currentY*dy)*3;
    }
    if (score > best) { best = score; selected = { parent, x, y, mass: 0, reached: 0, bittenAt: -1000 }; }
  }
  if (selected) nodes.push(selected);
  return selected;
}

function fill(node, amount, cap) {
  node.mass += amount;
  node.reached = Math.max(node.reached, Math.min(1, node.mass / (cap * 0.62)));
}

export function establishShoots(p, sprout) {
  p.shoots = [];
  const cap = tipCapacity(p);
  let stock = p.biomass * (sprout ? 0.14 : 0.64);
  while (stock > 0 && p.shoots.length < shootLimit(p)) {
    const n = addBud(p, null);
    if (!n) break;
    const amount = Math.min(stock, cap);
    fill(n, amount, cap);
    stock -= amount;
  }
}

export function validateForestSnapshot(data) {
  if (data?.version !== 2) return;
  if (!Array.isArray(data.isles) || data.isles.length>32) throw Error('Invalid forest');
  for (const p of data.isles) {
    validateShoots(p.shoots);
    if (!Number.isFinite(p.biomass) || p.shoots.reduce((sum,n)=>sum+n.mass,0)>p.biomass+1e-7 ||
        !['height','branching','defense','spread','flexibility','allocation'].every(k=>
          Number.isFinite(p.genome?.[k]) && p.genome[k]>=0 && p.genome[k]<=1)) throw Error('Invalid plant biomass or genome');
  }
}

function validateShoots(nodes) {
  if (!Array.isArray(nodes) || nodes.length > MAX_SHOOTS) throw Error('Invalid plant shoot count');
  for (const [i, n] of nodes.entries()) {
    if (!n || !Number.isInteger(n.parent) || n.parent < (i ? 0 : -1) || n.parent >= i ||
        ![n.x,n.y,n.mass,n.reached,n.bittenAt].every(Number.isFinite) || Math.hypot(n.x,n.y)>110 ||
        n.mass < 0 || n.reached<0 || n.reached>1) throw Error('Invalid plant shoot');
  }
}

export function growShoots(p, grid, ticks) {
  const cap = tipCapacity(p);
  const stock = p.shoots.reduce((sum,n)=>sum+n.mass,0);
  const available = Math.min(p.biomass * (0.51 + 0.30*p.genome.allocation) - stock,
    cap * (0.06 + 0.08*p.genome.allocation));
  if (available <= 0) return;
  const start = Math.floor(ticks / 12) + p.id;
  let bud;
  for (let i=0; i<p.shoots.length; i++) {
    const n = p.shoots[(start+i)%p.shoots.length];
    if (n.mass < cap*0.99 && ticks-n.bittenAt>180) { bud=n; break; }
  }
  bud ??= addBud(p, grid, start);
  if (bud) fill(bud, Math.min(available,cap-bud.mass),cap);
}

export function reconcileTissue(p) {
  const stock = p.shoots.reduce((sum,n)=>sum+n.mass,0);
  if (stock > p.biomass && stock > 0) {
    const fraction = p.biomass / stock;
    for (const n of p.shoots) n.mass *= fraction;
  }
}

export function leafFraction(p,n) { return clamp(n.mass/tipCapacity(p)); }
export function bladeWidth(p,n) {
  return leafFraction(p,n) * (1.8 + 2.9*(1-p.genome.flexibility) + 1.9*p.genome.height);
}

// Nearest point on actual leafy tissue, including body radius. Gaps and grazed
// branches are open water even when a cell is within the old patch envelope.
export function tissueContact(plants,x,y,bodyRadius) {
  let hit = null, best = 0;
  for (const p of plants) {
    const px=x-p.x, py=y-p.y, bound=p.baseRadius*1.5+8+bodyRadius;
    if (Math.abs(px)>bound || Math.abs(py)>bound) continue;
    for (const n of p.shoots) {
      const width=bladeWidth(p,n);
      if (width<=0) continue;
      const a=p.shoots[n.parent] ?? origin;
      const dx=(n.x-a.x)*n.reached, dy=(n.y-a.y)*n.reached;
      const t=clamp(((px-a.x)*dx+(py-a.y)*dy)/(dx*dx+dy*dy||1));
      const ex=px-a.x-t*dx, ey=py-a.y-t*dy;
      const range=width+bodyRadius, dist2=ex*ex+ey*ey;
      if (dist2>=range*range) continue;
      const distance=Math.sqrt(dist2), overlap=range-distance;
      if (overlap<=best) continue;
      best=overlap;
      const len=Math.hypot(dx,dy)||1;
      hit={plant:p,node:n,width,overlap,normalX:distance>0.001?ex/distance:-dy/len,
        normalY:distance>0.001?ey/distance:dx/len};
    }
  }
  return hit;
}

export function shootPacket(p) {
  return p.shoots.map(n=>{
    const a=p.shoots[n.parent]??origin;
    return [n.parent, Math.round((a.x+(n.x-a.x)*n.reached)*10)/10,
      Math.round((a.y+(n.y-a.y)*n.reached)*10)/10, Math.round(leafFraction(p,n)*100)];
  });
}
