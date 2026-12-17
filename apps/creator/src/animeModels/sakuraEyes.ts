import * as T from 'three';
import type { CharacterConfig } from '@character-studio/shared-types';

type Settings = CharacterConfig['appearance']['sakuraEyes'];

// Trace in the reference's left-eye coordinates. Mirror contours, never reflections.
export function sakuraEyes() {
  const canvas = document.createElement('canvas');
  canvas.width = 1536;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.flipY = false;
  texture.anisotropy = 4;
  let previous = '';
  function draw(side: number, closed: number, options: Settings) {
    const { iris=1, pupil=1, lashes=1, lids=1, horizontal=0, vertical=0 } = options ?? {};
    const ink = '#060407';
    const open = (1-closed)*lids;
    ctx.setTransform(2*side,0,0,2,side===1?24:1512,-140);
    const fill = (path: string, color=ink) => {
      ctx.fillStyle=color;
      ctx.fill(new Path2D(path));
    };
    const stroke = (path: string, width: number, color=ink) => {
      ctx.lineWidth=width;
      ctx.strokeStyle=color;
      ctx.stroke(new Path2D(path));
    };
    const circle = (x:number,y:number,r:number,color:string) => {
      ctx.beginPath();
      ctx.arc(x,y,r,0,2*Math.PI);
      ctx.fillStyle=color;
      ctx.fill();
    };
    // Both curves converge on the same closed seam with anchored corners.
    const a=257-143*open, b=271-154*open;
    const upper='M67 173 C104 '+a+' 219 '+b+' 254 248';
    const lower=' C219 '+(271-7*open)+' 104 '+(257+35*open)+' 67 173';
    const aperture=new Path2D(upper+lower+'Z');
    ctx.save();
    ctx.clip(aperture);
    ctx.fillStyle='#faf8f7';
    ctx.fillRect(40,90,250,220);
    ctx.save();
    ctx.translate(165+side*horizontal*29,194-vertical*23);
    ctx.scale(side*iris,1.05*iris);
    circle(0,0,53,ink);
    circle(0,0,46,'#367b59');
    fill('M-46 0 A46 46 0 0 1 46 0 Q0 -24 -46 0','#21563f');
    fill('M-36 9 Q-33 -1 -21 -5 C-25 26 25 27 21 -5 Q39 -2 35 18 A40 40 0 0 1 -36 9','#77d493');
    for(let i=-4;i<=4;i++){
      ctx.save();
      ctx.rotate(i*.27);
      stroke('M0 29 L0 '+(33+Math.abs(i%3)*1.5),1,'#44925d');
      ctx.restore();
    }
    circle(0,0,11.7*pupil,'#020305');
    circle(-25,-20,10.6,'#fffffa');
    circle(24,-18,2.8,'#cdffe5');
    circle(30,20,6.4,'#fafffa');
    ctx.restore();
    stroke(upper,29,'rgba(85,46,53,.27)');
    ctx.restore();
    stroke('M254 248'+lower,2.1);
    fill(upper+' C218 '+(b-10)+' 105 '+(a-18)+' 50 161 L83 '+(173+65*open)+' Q65 '+(173+20*open)+' 67 173');
    stroke(upper,2.3);
    // Attach each lash at its own cubic parameter, including during a wink.
    for (const top of [true,false]) {
      const y1=top?a:257+35*open, y2=top?b:271-7*open;
      for (const t of top?[.07,.16,.26]:[.23,.30]) {
        const u=1-t;
        const cubic=(p:number,q:number,r:number,s:number)=>u**3*p+3*u*u*t*q+3*u*t*t*r+t**3*s;
        ctx.save();
        ctx.translate(cubic(67,104,219,254),cubic(173,y1,y2,248));
        ctx.scale(lashes,lashes);
        if(top) fill('M9 -3 Q-14 -6 -27 -23 Q-15 -5 -5 1Z');
        else fill('M5 -1 Q-6 -1 -13 6 Q-4 2 5 2Z');
        ctx.restore();
      }
    }
    const crease=closed*24;
    fill('M82 '+(119+crease)+' Q169 '+(81+crease)+' 239 '+(178+crease)+' Q168 '+(88+crease)+' 82 '+(119+crease));
  }
  return {
    texture,
    update(left:number,right:number,options:Settings) {
      const key=[left,right,options?.iris,options?.pupil,options?.lashes,options?.lids,options?.horizontal,options?.vertical].join();
      if(key===previous)return;
      previous=key;
      ctx.resetTransform();
      ctx.clearRect(0,0,canvas.width,canvas.height);
      draw(1,right,options);
      draw(-1,left,options);
      texture.needsUpdate=true;
    },
  };
}
