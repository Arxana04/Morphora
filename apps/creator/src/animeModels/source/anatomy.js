// Rest lengths match the episode rig in models.js. Cross sections in metres.
// Body and clothing occupy separate batches. A fitted training layer covers
// the torso and pelvis whenever the episode costume is removed.
import {joint, studio} from './sculpt.js'

export function anatomy(rig, hero) {
  const {body,hip,limbs} = rig
  const s = studio()
  const {rings,ball} = s
  const suit = 0x41405a, skin = hero.skin
  const width = {naruto:0.96,sasuke:0.98,kakashi:1.04,sakura:0.88,itachi:1,
    witness:0.92,commander:1,survivor:0.91}[hero.role || hero.id]
  const torso = [
    [-.055,.142,.089],[0,.166,.101],[.064,.155,.095],[.135,.134,.083],
    [.19,.137,.087],[.255,.153,.097],[.32,.174,.109],[.37,.183,.105],
    [.403,.193,.093],[.43,.192,.084],[.448,.165,.075],[.465,.105,.066],[.48,.066,.058]
  ]
  rings(body,suit,torso.map(([y,x,z])=>[y,x*width,z]))
  rings(body,skin,[[.461,.062,.055],[.49,.055,.052],[.54,.051,.05],[.59,.062,.058]])
  ball(hip,suit,0,-.012,-.008,.169*width,.092,.107)
  for (const {s:side,arm,elbow,thigh,shin,foot} of limbs) {
    const suffix = side>0?'-l':'-r'
    const hand = joint(elbow,0,-.286,0,'hand'+suffix)
    const toes = joint(foot,0,-.043,.105,'toes'+suffix)
    const profile=(part,color,rows)=>rings(part,color,rows.map(([y,w,d,z,x])=>
      [y,w*width,(d??w)*width,z??0,(x??0)*side]))
    ball(arm,suit,-.02*side,-.016,0,.075*width,.065,.075)
    profile(arm,suit,[[-.117,.058],[-.072,.067],[-.026,.071],[.004,.061]])
    profile(arm,skin,[[-.299,.04],[-.262,.043],[-.2,.052],[-.155,.055],[-.09,.055]])
    ball(elbow,skin,0,0,0,.043*width,.045,.044*width)
    profile(elbow,skin,[[-.296,.026,.033],[-.24,.029,.035],[-.16,.037,.042],
      [-.088,.046,.049],[-.045,.046], [.005,.04]])
    ball(hand,skin,0,-.037,.003,.03,.056,.043)
    for(let i=0;i<4;i++) ball(hand,skin,0,-.094,(i-1.5)*.02,.011,.047-Math.abs(i-2)*.006,.011)
    ball(hand,skin,-side*.024,-.053,.039,.014,.039,.015,-side*.45)
    profile(thigh,suit,[[-.207,.079,.085],[-.16,.085,.094],[-.08,.092,.099],[0,.085,.091,0,-.012]])
    profile(thigh,skin,[[-.452,.052,.058],[-.397,.055,.061],[-.31,.068,.074],[-.18,.075,.082]])
    ball(shin,skin,0,0,.006,.055*width,.06,.06*width)
    profile(shin,skin,[[-.45,.033,.04],[-.39,.034,.039],[-.32,.038,.044,-.005],
      [-.21,.053,.062,-.015],[-.14,.061,.069,-.014],[-.075,.056,.061], [.008,.05,.054]])
    ball(foot,skin,0,-.025,.024,.046,.044,.084)
    ball(foot,skin,0,-.043,.078,.052,.026,.072)
    for(let i=0;i<5;i++) ball(toes,skin,(i-2)*side*.02,0,.042-i*.004,.012,.018,.031-i*.002)
  }
  s.bake()
}
