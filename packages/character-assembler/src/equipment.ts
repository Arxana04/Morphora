import * as T from 'three';
import type {EquipmentDesign} from '@character-studio/shared-types';
import type {BodyForm} from '@character-studio/outfit-design';

/** Rigid pieces are siblings of skinned clothing. Keep them out of body measurements. */
export class Equipment {
  private groups:T.Group[]=[];
  dispose(){
    for(const group of this.groups){
      group.removeFromParent();
      group.traverse(node=>{
        if(node instanceof T.Mesh){node.geometry.dispose();node.material.dispose();}
      });
    }
    this.groups=[];
  }
  fit(items:EquipmentDesign[],body:BodyForm,bones:Partial<Record<string,T.Object3D>>){
    this.dispose();
    if(!items.length)return;
    const hips=body.joint('Hips'),spine=body.joint('Spine');
    const scale=body.joint('LeftUpperArm').y/1.253;
    for(const [index,item] of items.entries()){
      const {kind,side,color,trim,grip,angle,offset,size}=item;
      const sign=side==='left'?1:-1;
      const parent=bones[kind==='choker'?'Neck':kind==='wristband'?(sign===1?'LeftHand':'RightHand'):'Hips'];
      if(!parent)continue;
      const group=new T.Group();
      group.name='Equipment_'+index+'_'+kind;
      group.userData.morphoraSlot='accessories';
      group.userData.design={...item};
      parent.add(group);
      this.groups.push(group);
      const piece=(label:string,geometry:T.BufferGeometry,dye:string,x:number,y:number,z:number,metal=false)=>{
        const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({color:dye,roughness:metal?.33:.68,metalness:metal?.55:0}));
        mesh.name=group.name+'_'+label;
        mesh.position.set(x,y,z);
        group.add(mesh);
        return mesh;
      };
      const box=(label:string,w:number,h:number,d:number,dye:string,x:number,y:number,z:number,metal=false)=>
        piece(label,new T.BoxGeometry(w,h,d),dye,x,y,z,metal);
      const ring=(label:string,r:number,h:number,dye:string,y:number,metal=false)=>
        piece(label,new T.CylinderGeometry(r,r,h,32,1,true),dye,0,y,0,metal);
      const waist=spine.y-hips.y;
      const origin=new T.Vector3(0,spine.y,0);
      const reach=(x:number,z:number)=>body.trunk.reach(origin,new T.Vector3(x,0,z),.35)?.distance;
      const width=(reach(sign,0)??.14)+.022;
      group.scale.setScalar(scale*size);
      group.rotation.x=angle;
      if(kind==='sheathedSword'){
        group.position.set(sign*(width+.018+offset*.48),waist+offset*.28,.04+offset);
        // Fan the sheaths away from the thigh while keeping grips clear of each other.
        group.rotation.z=sign*(.12+offset*.7);
        const shaft=(label:string,r:number,h:number,y:number,dye:string,metal=false)=>{
          const mesh=piece(label,new T.CylinderGeometry(r,r,h,12),dye,0,y,0,metal);
          mesh.scale.x=.68;
        };
        shaft('Scabbard',.021,.585,-.298,color);
        shaft('Tip',.022,.028,-.59,trim,true);
        shaft('Guard',.05,.012,0,trim,true);
        shaft('Ferrule',.023,.024,-.026,trim,true);
        shaft('Handle',.016,.189,.1,grip);
        shaft('Pommel',.017,.019,.202,trim,true);
        for(let j=0;j<9;j++)shaft('Wrap'+j,.0168,.006,.025+j*.019,j%2?trim:color);
      }else if(kind==='belt'){
        group.position.y=waist+offset;
        const depth=(reach(0,1)??.092)+.019;
        const band=ring('Band',width/scale,.042,color,0);
        band.scale.z=depth/width;
        band.material.side=T.DoubleSide;
        box('Buckle',.068,.046,.009,trim,0,0,depth/scale,true);
        box('Inset',.048,.026,.009,color,0,0,depth/scale+.003);
      }else if(kind==='pouch'){
        group.position.set(sign*width,waist-.18+offset,.045);
        box('Strap',.026,.19,.014,grip,0,.092,0);
        box('Bag',.073,.155,.105,color,0,0,0);
        box('Flap',.079,.055,.108,grip,0,.045,0);
        box('Clasp',.016,.036,.018,trim,sign*.042,.024,0,true);
      }else{
        const neck=kind==='choker';
        group.position.y=(neck?.035:0)+offset;
        ring('Band',neck?.063:.036,neck?.022:.046,color,0).material.side=T.DoubleSide;
        box('Clasp',.019,.019,.009,trim,0,0,neck?.062:.036,true);
      }
    }
  }
}
