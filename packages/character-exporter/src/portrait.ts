import * as T from 'three';

// glTF does not serialize onBeforeCompile. Paint the neutral aperture into a
// private copy of the existing portrait atlas. The live texture stays immutable.
export function bakePortrait(root:T.Object3D){
 const dispose:(()=>void)[]=[];
 if(typeof document==='undefined')return ()=>{};
 root.traverseVisible(node=>{
   if(!(node instanceof T.Mesh)||!node.userData.blinkAtlas||!node.userData.sharedEye)return;
   const mat=node.material;
   if(!(mat instanceof T.MeshStandardMaterial)||!mat.map?.image)return;
   const {iris,width,height}=node.userData.sharedEye;
   const image=mat.map.image as HTMLImageElement | ImageBitmap,canvas=document.createElement('canvas');
   canvas.width=image.width;canvas.height=image.height;
   const ctx=canvas.getContext('2d');if(!ctx)return;
   ctx.drawImage(image,0,0);
   ctx.scale(canvas.width/1024,canvas.height/1024);
   for(const mirror of [false,true]){
     ctx.save();if(mirror){ctx.translate(1024,0);ctx.scale(-1,1)}
     const wide=node.userData.blinkAtlas!=='alex';
     const skin=ctx.getImageData(Math.floor(328*canvas.width/1024),Math.floor(467*canvas.height/1024),1,1).data;
     ctx.fillStyle='rgb('+skin[0]+','+skin[1]+','+skin[2]+')';
     ctx.beginPath();ctx.ellipse(314,353,147,wide?97:82,0,0,Math.PI*2);ctx.fill();
     const upper=new Path2D(),opening=new Path2D();
     for(let i=0;i<=120;i++){
       const u=i/120,arch=4*u*(1-u),corner=(wide?315:327)*(1-u)+378*u,x=216+230*u;
       const y=corner-arch*height*62*(.8+.4*u);
       if(!i){upper.moveTo(x,y);opening.moveTo(x,y)}else{upper.lineTo(x,y);opening.lineTo(x,y)}
     }
     for(let i=120;i>=0;i--){
       const u=i/120;
       opening.lineTo(216+230*u,(wide?315:327)*(1-u)+378*u+4*u*(1-u)*height*83*(1.3-.6*u));
     }
     opening.closePath();ctx.fillStyle='#fffaf7';ctx.fill(opening);
     ctx.save();ctx.clip(opening);ctx.translate(338,359);ctx.scale(width,height);
     const disk=(x:number,y:number,rx:number,ry:number,color:string)=>{
       ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,2*Math.PI);ctx.fill();
     };
     disk(0,0,57,68,'#1a1523');disk(0,0,51,61,iris);disk(0,0,18,23,'#16131b');
     disk(mirror?21:-21,-24,9,10,'#ffffff');ctx.restore();
     ctx.strokeStyle='#281923';ctx.lineWidth=3;ctx.stroke(opening);ctx.lineWidth=10;ctx.stroke(upper);ctx.restore();
   }
   const copy=mat.clone(),map=mat.map.clone();
   map.source=new T.Source(canvas);map.needsUpdate=true;copy.map=map;node.material=copy;
   dispose.push(()=>{node.material=mat;copy.dispose();map.dispose()});
 });
 return ()=>dispose.forEach(f=>f());
}
