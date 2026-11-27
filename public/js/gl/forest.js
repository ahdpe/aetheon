const root = [-1,0,0,0];
const cache = new WeakMap();

// Build each blade along the actual server-grown segment. A central fold and
// unequal, scalloped margins give the tissue depth at microscope scale.
export function bladeSections(plant,index) {
  const [parent,x,y,percent]=plant.shoots[index];
  const [,ax,ay]=plant.shoots[parent]??root;
  const dx=x-ax, dy=y-ay, length=Math.hypot(dx,dy)||1;
  const nx=-dy/length, ny=dx/length, leaf=percent/100;
  const width=leaf*(1.8+2.9*(1-plant.flexibility)+1.9*plant.height);
  const phase=plant.id*0.62+index*2.37;
  const lobes=1+Math.round(3*plant.branching);
  const count=lobes*6, rows=[];
  for(let i=0;i<=count;i++) {
    const t=i/count, envelope=i===0||i===count?0:Math.sin(Math.PI*t);
    const bend=envelope*Math.min(length*0.16,1.9)*Math.sin(phase);
    const cx=ax+dx*t+nx*bend, cy=ay+dy*t+ny*bend;
    const crest=1-plant.branching*0.46*(0.5+0.5*Math.cos(t*lobes*Math.PI*2));
    const right=width*envelope*(0.66+0.42*t)*crest+0.20;
    const left=width*envelope*(0.66+0.42*t)*(0.78+0.22*Math.sin(phase+4*t))*
      (1-plant.branching*0.35*(0.5+0.5*Math.cos(t*lobes*Math.PI*2+1.7)))+0.20;
    rows.push({cx,cy,lx:cx+nx*left,ly:cy+ny*left,rx:cx-nx*right,ry:cy-ny*right,t});
  }
  return rows;
}

function bladePath(path,rows,half) {
  path.moveTo(rows[0].cx,rows[0].cy);
  for(const v of rows) path.lineTo(v.lx,v.ly);
  for(let i=rows.length-1;i>=0;i--) {
    const v=rows[i];path.lineTo(half?v.cx:v.rx,half?v.cy:v.ry);
  }
  path.closePath();
}

function microscopePaths(p) {
  let result=cache.get(p);
  if(result) return result;
  const skin=new Path2D(),fold=new Path2D(),ribs=new Path2D(),veins=new Path2D();
  for(let i=0;i<p.shoots.length;i++) {
    const rows=bladeSections(p,i);
    bladePath(skin,rows,false);bladePath(fold,rows,true);
    ribs.moveTo(rows[0].cx,rows[0].cy);
    for(const v of rows) ribs.lineTo(v.cx,v.cy);
    if(p.shoots[i][3]<15) continue;
    for(let j=5;j<rows.length-1;j+=6) {
      const v=rows[j],base=rows[j-3];
      veins.moveTo(v.lx,v.ly);veins.lineTo(base.cx,base.cy);veins.lineTo(v.rx,v.ry);
    }
  }
  result={skin,fold,ribs,veins};cache.set(p,result);return result;
}

export function drawForest(ctx,plants,toX,toY,zoom,time,detailedAt) {
  ctx.save();
  ctx.lineJoin='round';ctx.lineCap='round';
  for(const p of plants) {
    if(!p.shoots?.length) continue;
    const x=toX(p.x),y=toY(p.y),bound=108*zoom;
    if(x+bound<0||y+bound<0||x-bound>ctx.canvas.width||y-bound>ctx.canvas.height) continue;
    const paths=microscopePaths(p), detail=detailedAt(x,y,bound*0.45),h=p.h*360;
    ctx.save();ctx.translate(x,y);ctx.scale(zoom,zoom);
    const sway=0.015*p.flexibility*Math.sin(time*0.0013+p.id);
    ctx.transform(1,sway,sway*0.65,1,0,0);
    ctx.globalAlpha=detail?1:0.55;
    ctx.fillStyle=`hsl(${h+9} 48% 17%)`;
    ctx.save();ctx.translate(1.4,1.9);ctx.fill(paths.skin);ctx.restore();
    const grad=ctx.createLinearGradient(-22,-20,27,26);
    grad.addColorStop(0,`hsl(${h+21} 61% 76%)`);
    grad.addColorStop(0.52,`hsl(${h} 54% 49%)`);
    grad.addColorStop(1,`hsl(${h-17} 61% 32%)`);
    ctx.fillStyle=grad;ctx.fill(paths.skin);
    ctx.fillStyle=`hsla(${h+28} 75% 78% / .36)`;ctx.fill(paths.fold);
    ctx.strokeStyle=`hsla(${h+31} 80% 86% / .72)`;ctx.lineWidth=0.44;ctx.stroke(paths.ribs);
    if(detail && zoom>=1.15) {
      ctx.strokeStyle=`hsla(${h+24} 89% 87% / .46)`;ctx.lineWidth=0.26;ctx.stroke(paths.veins);
    }
    ctx.restore();
  }
  ctx.restore();
}
