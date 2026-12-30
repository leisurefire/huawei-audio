import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {projectOrbit,loadingFrame,ringDeviation,ringRadiusRatio,cometDiameter,trailAngle,cometSampleOpacity,orbitPath} from '../src/ui/loading-geometry.ts';

test('camera reference points include the Skia Y convention and native matrix swap',()=>{
 // 40 CSS-pixel reference, camera at z=-576; coordinates normalized to 64.
 const expected=[[58.2862385978,21.0003826842],[34.5785083818,27.4101681394],[5.4455116262,43.1118678711],[29.5562304019,36.3499922827]];
 for(let i=0;i<4;i++){const actual=projectOrbit(i*90,40);assert.ok(Math.abs(actual.x-expected[i][0])<1e-8);assert.ok(Math.abs(actual.y-expected[i][1])<1e-8);}
 assert.equal(ringRadiusRatio,10.5/40);
 assert.ok(projectOrbit(0,20).x>projectOrbit(0,72).x,'camera distance stays fixed as the element grows');
});

test('native movement is phase-based, continuous at wrap and bounded across sizes',()=>{
 assert.equal(loadingFrame(.5,72).front,false,'half-time is still behind the ring');
 assert.equal(loadingFrame(.7,72).front,true);
 assert.equal(ringDeviation(.25),-.06);assert.equal(ringDeviation(.75),.06);
 for(const size of [20,36,72]){
  const start=loadingFrame(0,size),end=loadingFrame(1,size);
  for(const key of ['x','y','alpha','scale','deviation'] as const)assert.ok(Math.abs(start[key]-end[key])<1e-9);
  for(let i=0;i<=120;i++){
   const f=loadingFrame(i/120,size),radius=cometDiameter(size)/size*64*f.scale/2;
   assert.ok(f.x-radius>0&&f.x+radius<64&&f.y-radius>0&&f.y+radius<64,'no clipping');
   const path=orbitPath(f.angle,size).match(/-?\d+\.\d+/g)!.map(Number);
   assert.ok(Math.abs(path.at(-2)!-f.x)<.00001&&Math.abs(path.at(-1)!-f.y)<.00001,'head and tail meet');
  }
 }
});

test('tail alpha is composited per projected sample rather than faded as a group',()=>{
 assert.equal(trailAngle,57);assert.equal(cometSampleOpacity(0),1);
 for(const base of [.2,.7,1]){
  for(const steps of [1,2,10,19])assert.ok(Math.abs(cometSampleOpacity(steps,base)-base*.82**steps)<1e-12);
  const overlap=1-(1-cometSampleOpacity(0,base))*(1-cometSampleOpacity(1,base));
  assert.ok(overlap>=base&&overlap<=1);
 }
 // At quarter-cycle two overlapping samples are brighter than either sample.
 assert.ok(1-(1-cometSampleOpacity(0,.2))*(1-cometSampleOpacity(1,.2))>.3);
});

test('generated mask positions and interpolated curve follow the camera within 0.05 CSS px',()=>{
 const motion=(file:string)=>readFileSync(new URL('../src/ui/'+file,import.meta.url),'utf8');
 const app=motion('loading-motion.css');
 assert.doesNotMatch(app,/star-ring-curve-large/);
 for(const [name,size] of Object.entries({small:20,medium:36,large:72})){
  const css=name==='large'?motion('loading-motion-large.css'):app;
  const frames=(key:string)=>css.split('@keyframes '+key+'{')[1].split('\n}')[0].trim().split('\n')
   .map(row=>row.match(/-?\d+(?:\.\d+)?/g)!.map(Number));
  const curve=frames('star-ring-curve-'+name);
  const mask=Array.from({length:20},(_,i)=>frames('star-ring-sample-'+name+'-'+i));
  assert.equal(curve[0][0],0);assert.equal(curve.at(-1)![0],100);
  let worst=0;
  for(let i=1;i<curve.length;i++){
   for(const t of [0,.25,.5,.75,1]){
    const lerp=(a:number,b:number)=>a+(b-a)*t;
    const angle=loadingFrame(lerp(curve[i-1][0],curve[i][0])/100,size).angle;
    const check=(rows:number[][],target:number[])=>{
     for(let j=0;j<target.length;j+=2){
      const error=(k:number)=>lerp(rows[i-1][k+1],rows[i][k+1])-target[k];
      worst=Math.max(worst,Math.hypot(error(j),error(j+1))*size/64);
     }
    };
    check(curve,orbitPath(angle,size).match(/-?\d+\.\d+/g)!.map(Number));
    mask.forEach((rows,index)=>{
     const {x,y}=projectOrbit(angle-3*index,size);check(rows,[x,y]);
    });
   }
  }
  assert.ok(worst<.05,`${name}: ${worst} px`);
 }
});
