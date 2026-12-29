/** Small deterministic calibration chart, in straight RGBA. */
export function livePose() {
  const width=512, height=512, data=new Uint8ClampedArray(width*height*4);
  const fill=(x:number,y:number,w:number,h:number,color:number[])=>{
    for(let j=y;j<y+h;j++) for(let i=x;i<x+w;i++) data.set([...color,255],4*(j*width+i));
  };
  const skin=[250,215,195], fabric=[38,55,90], hair=[215,151,61];
  fill(224,12,65,165,hair);
  fill(233,32,47,47,skin);
  fill(245,74,23,42,skin);
  fill(228,103,57,167,fabric);
  for(const x of [235,267]) fill(x,254,18,245,fabric);
  fill(28,102,457,11,skin);
  fill(68,97,377,21,fabric);
  for(const x of [245,267]){
    fill(x-5,52,11,7,[255,255,255]);
    fill(x-3,52,7,7,[29,66,126]);
    fill(x-5,52,11,2,[29,13,24]);
  }
  fill(253,71,7,1,[123,36,29]);
  return {data,width,height};
}
