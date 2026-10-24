/** Geometry/timing from OpenHarmony LoadingProgressModifier and LoadingProgressUtill.
 * Camera convention from Rosen SkiaCamera -> Sk3DView / SkCamera3D.
 * See docs/DARK-THEME.md for source links and the CSS-pixel density adaptation.
 * Keep paths in screen space so the continuous trail remains as wide as the ball.
 */
export const loadingSizes={small:20,medium:36,large:72} as const;
export const ringRadiusRatio=10.5/40;
const orbitRadiusRatio=17/40;
// Twenty native samples, 3 degrees apart: the visible arc spans 19 intervals.
export const trailAngle=57;
const cameraDistance=576;
const radians=(angle:number)=>angle*Math.PI/180;
type Matrix=number[][];
const multiply=(a:Matrix,b:Matrix):Matrix=>a.map(row=>b[0].map((_,j)=>row.reduce((sum,v,k)=>sum+v*b[k][j],0)));
const [cx,sx]=[Math.cos(radians(-116)),Math.sin(radians(-116))];
const [cy,sy]=[Math.cos(radians(-30)),Math.sin(radians(-30))]; // Sk3DView's Y axis is (0,-1,0).
const [cz,sz]=[Math.cos(radians(22)),Math.sin(radians(22))];
// preConcat: Y(30) * X(-116) * Z(22); patch U=(1,0,0), V=(0,-1,0).
const rotation=multiply(multiply([[cy,0,sy],[0,1,0],[-sy,0,cy]],[[1,0,0],[0,cx,-sx],[0,sx,cx]]),[[cz,-sz,0],[sz,cz,0],[0,0,1]]);

/** Native 3x3 camera matrix after AdjustMatrix swaps SKEW_Y with SCALE_Y. */
export const loadingCameraMatrix=[
 rotation[0][0],-rotation[0][1],0,
 rotation[1][1],-rotation[1][0],0,
 rotation[2][0]/cameraDistance,-rotation[2][1]/cameraDistance,1,
] as const;

export function projectOrbit(angle:number,size:number){
 const r=size*orbitRadiusRatio,theta=radians(angle),x=r*Math.cos(theta),y=-r*Math.sin(theta),m=loadingCameraMatrix;
 const w=m[6]*x+m[7]*y+1;
 return {x:(size/2+(m[0]*x+m[1]*y)/w)*64/size,y:(size/2+(m[3]*x+m[4]*y)/w)*64/size};
}

/** Solve Bezier x first: using the curve's parameter as time changes its speed. */
export function bezierProgress(time:number,x1:number,y1:number,x2:number,y2:number){
 if(time<=0)return 0;if(time>=1)return 1;
 const at=(u:number,a:number,b:number)=>3*(1-u)**2*u*a+3*(1-u)*u*u*b+u**3;
 let lo=0,hi=1;
 for(let i=0;i<40;i++){const u=(lo+hi)/2;if(at(u,x1,x2)<time)lo=u;else hi=u;}
 return at((lo+hi)/2,y1,y2);
}
export const orbitProgress=(time:number)=>bezierProgress(time,.25,.30,.50,.14);
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
function staged(time:number,values:number[]){
 const times=[0,.25,.65,.75,.85,1];
 const i=Math.max(1,times.findIndex(t=>t>=time));
 return lerp(values[i-1],values[i],(time-times[i-1])/(times[i]-times[i-1]));
}
export function ringDeviation(time:number){
 if(time<=.25)return -.06*bezierProgress(time/.25,0,0,.67,1);
 if(time<=.75)return lerp(-.06,.06,bezierProgress((time-.25)/.5,.33,0,.67,1));
 return .06*(1-bezierProgress((time-.75)/.25,.33,0,1,1));
}
export function cometDiameter(size:number){
 const sizes=[16,24,32,40,48,76],radii=[1.2,1.8,2.4,3,3.36,4.18];
 if(size<=16)return size/16*radii[0]*2;
 if(size>=76)return size/76*radii[5]*2;
 const i=sizes.findIndex(s=>s>=size);
 return 2*lerp(radii[i-1],radii[i],(size-sizes[i-1])/(sizes[i]-sizes[i-1]));
}
export function loadingFrame(time:number,size:number){
 const progress=orbitProgress(time),point=projectOrbit(progress*360,size);
 return {...point,angle:progress*360,front:progress>.5,
  scale:staged(time,[.825,.65,.93,1,.93,.825]),
  alpha:staged(time,[.7,.2,1,1,1,.7]),deviation:ringDeviation(time)};
}
const number=(value:number)=>value.toFixed(5);
/** Per-sample alpha before source-over compositing, as in the native painter. */
export function cometSampleOpacity(index:number,base=1){return base*.82**Math.max(0,Math.min(19,index));}
/** Four cubic Hermite pieces approximate the projected trailing arc. */
export function orbitPath(angle:number,size:number){
 const start=angle-trailAngle,first=projectOrbit(start,size),step=trailAngle/4;
 let path=`M ${number(first.x)} ${number(first.y)}`;
 const derivative=(at:number)=>{const e=.0001,a=projectOrbit(at-e,size),b=projectOrbit(at+e,size);return {x:(b.x-a.x)/(2*e),y:(b.y-a.y)/(2*e)}};
 for(let i=0;i<4;i++){
  const a=start+i*step,b=a+step,p=projectOrbit(a,size),q=projectOrbit(b,size),dp=derivative(a),dq=derivative(b);
  path+=` C ${number(p.x+dp.x*step/3)} ${number(p.y+dp.y*step/3)} ${number(q.x-dq.x*step/3)} ${number(q.y-dq.y*step/3)} ${number(q.x)} ${number(q.y)}`;
 }
 return path;
}
