import {TerrainField} from './terrain.js';
import {OCEAN_GEOMETRY} from './habitats.js';
import {encodeSeabedSurvey,decodeSeabedSurvey} from './seabedSurvey.js';

const FORMAT='terrain-u16-v1',STRIDE=10;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

// A bounded visual survey. Point measurements are sent separately at full precision.
export function encodeTerrainSurvey(terrain,size=48) {
  if(!Number.isInteger(size)||size<2||size>64)throw new Error('Invalid survey resolution');
  const bytes=new Uint8Array(size*size*STRIDE),view=new DataView(bytes.buffer);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const s=terrain.sample(x*terrain.worldSize/size,y*terrain.worldSize/size),p=(y*size+x)*STRIDE;
    for(const [i,key]of ['elevation','light','permeability'].entries())view.setUint16(p+i*2,Math.round(clamp(s[key],0,1)*65535),true);
    view.setInt16(p+6,Math.round(clamp(s.currentX,-1,1)*32767),true);
    view.setInt16(p+8,Math.round(clamp(s.currentY,-1,1)*32767),true);
  }
  return {format:FORMAT,size,worldSize:terrain.worldSize,data:btoa(String.fromCharCode(...bytes)),seabed:encodeSeabedSurvey(terrain)};
}

export function decodeTerrainSurvey(survey) {
  if(!survey||survey.format!==FORMAT||!Number.isInteger(survey.size)||survey.size<2||survey.size>64||survey.worldSize!==OCEAN_GEOMETRY.worldSize||typeof survey.data!=='string'||survey.data.length>55000)throw new Error('Invalid terrain survey');
  const bytes=Uint8Array.from(atob(survey.data),c=>c.charCodeAt(0));
  if(bytes.length!==survey.size*survey.size*STRIDE)throw new Error('Invalid terrain survey length');
  const field=new TerrainField(survey.size,survey.worldSize),view=new DataView(bytes.buffer);
  if(survey.seabed)field.seabedSurvey=decodeSeabedSurvey(survey.seabed,survey.worldSize);
  for(let i=0;i<field.size*field.size;i++){
    for(const [j,key]of ['elevation','light','permeability'].entries())field[key][i]=view.getUint16(i*STRIDE+j*2,true)/65535;
    field.currentX[i]=view.getInt16(i*STRIDE+6,true)/32767;
    field.currentY[i]=view.getInt16(i*STRIDE+8,true)/32767;
  }
  for(let y=0;y<field.size;y++)for(let x=0;x<field.size;x++){
    const i=y*field.size+x,left=x>0?i-1:i,right=x<field.size-1?i+1:i,up=y>0?i-field.size:i,down=y<field.size-1?i+field.size:i;
    field.gradientX[i]=(field.elevation[right]-field.elevation[left])/((right-left)*field.spacing);
    field.gradientY[i]=(field.elevation[down]-field.elevation[up])/(((down-up)/field.size)*field.spacing);
  }
  return field;
}
