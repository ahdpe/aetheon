const FORMAT='seabed-i8-v1',RANGE=.18;
export function encodeSeabedSurvey(terrain,size=Math.min(192,terrain.size)){
 if(!Number.isInteger(size)||size<2||size>Math.min(192,terrain.size))throw Error('Invalid seabed survey resolution');
 const bytes=new Uint8Array(size*size),view=new DataView(bytes.buffer),ratio=terrain.size/size;
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  let sum=0,n=0;
  // The ordinary view keeps native cell resolution. Optional smaller surveys
  // use area means, never an invented deepest point.
  for(let yy=Math.floor(y*ratio);yy<Math.floor((y+1)*ratio);yy++)for(let xx=Math.floor(x*ratio);xx<Math.floor((x+1)*ratio);xx++){sum+=terrain.bedChange[yy*terrain.size+xx];n++;}
  const value=n?sum/n:terrain.sample(x*terrain.worldSize/size,y*terrain.worldSize/size).bedChange;
  view.setInt8(y*size+x,Math.round(Math.max(-RANGE,Math.min(RANGE,value))/RANGE*127));
 }
 return {format:FORMAT,size,worldSize:terrain.worldSize,origin:terrain.spacing*(ratio-1)/2,data:btoa(String.fromCharCode(...bytes))};
}
export function decodeSeabedSurvey(survey,worldSize){
 if(!survey||survey.format!==FORMAT||!Number.isInteger(survey.size)||survey.size<2||survey.size>192||survey.worldSize!==worldSize||!Number.isFinite(survey.origin)||survey.origin<0||survey.origin>worldSize/survey.size*.5||typeof survey.data!=='string'||survey.data.length>50000)throw Error('Invalid seabed survey');
 const bytes=Uint8Array.from(atob(survey.data),c=>c.charCodeAt(0));if(bytes.length!==survey.size**2)throw Error('Invalid seabed survey size');
 const view=new DataView(bytes.buffer),changes=new Float32Array(survey.size**2);
 for(let i=0;i<changes.length;i++){const value=view.getInt8(i);if(value===-128)throw Error('Invalid seabed survey value');changes[i]=value/127*RANGE;}
 return {size:survey.size,worldSize,origin:survey.origin,changes};
}
export function sampleSeabedSurvey(field,x,y){
 const gx=Math.max(0,Math.min(field.size-1,(x-field.origin)*field.size/field.worldSize)),gy=Math.max(0,Math.min(field.size-1,(y-field.origin)*field.size/field.worldSize));
 const ix=Math.floor(gx),iy=Math.floor(gy),fx=gx-ix,fy=gy-iy,a=iy*field.size+ix,b=iy*field.size+Math.min(ix+1,field.size-1),c=Math.min(iy+1,field.size-1)*field.size+ix,d=Math.min(iy+1,field.size-1)*field.size+Math.min(ix+1,field.size-1),v=field.changes;
 return (v[a]*(1-fx)+v[b]*fx)*(1-fy)+(v[c]*(1-fx)+v[d]*fx)*fy;
}
