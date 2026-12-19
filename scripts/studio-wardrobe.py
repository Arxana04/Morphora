"""Rebuild the V2 preview capsule from the fitted source GLBs. Requires numpy and Pillow.
Run from repo root, then node scripts/render-wardrobe.mjs and node scripts/pin-preview-assets.mjs. No bind, rig or weight changes.
"""
from pathlib import Path
import io
import json
import struct
import numpy as np
from PIL import Image

out = Path('assets/clothing/studio')
out.mkdir(exist_ok=True)
designs = [
    ('relay', 'Relay jersey', 'crew_tee'),
    ('dawn', 'Sunrise wrap print', 'crew_tee'),
    ('circuit', 'Circuit jacket', 'hoodie'),
    ('garden', 'Plum blossom hoodie', 'hoodie'),
    ('academy', 'Mariner tee', 'crew_tee'),
    ('dash', 'Track shorts', 'shorts'),
    ('summit', 'Summit utility', 'trousers'),
    ('wave', 'Indigo tide', 'shorts'),
    ('lattice', 'Academy tartan', 'trousers'),
    ('night', 'Night runner', 'trousers'),
]


def textile(style):
    # Orthographic design coordinates. Positive Y points toward the hem.
    y, x = np.mgrid[0:512, 0:512] / 511
    d = abs(x - .5)
    rgb = np.zeros((512,512,3), dtype=np.uint8)

    def ink(color, region=True):
        rgb[region] = list(bytes.fromhex(color))

    if style == 'relay':
        ink('ee6026')
        ink('182138', (d>.26) | (y<.17+d*.5) | (y>.92))
        ink('f8efce', (abs(y-.19-d*.5)<.018) | (abs(d-.24)<.012))
        ink('182138', ((d<.09)&(abs(y-.43)<.022)) | ((abs(x-.56+.38*(y-.43))<.024)&(y>.43)&(y<.69)))
    elif style == 'dawn':
        ink('252037')
        ink('a13a4f', (x+.42*y>.74))
        ink('e89176', (d**2+(y-.53)**2<.016))
        ink('fbd994', (abs(x+.42*y-.74)<.012)|(abs(x+.42*y-.79)<.005))
        ink('f2b4a5', (y>.73)&(abs(np.sin(65*y+2*np.sin(x*25)))<.22))
    elif style == 'circuit':
        ink('172438')
        ink('21858a', (y<.47-d*.53)|(d>.32))
        ink('86ffdd', (abs(y-.47+d*.53)<.014)|(d<.006)|((abs(y-.65)<.024)&(d>.29)))
        ink('121d28', (abs(y-.75+d*.75)<.025)&(d<.15))
        ink('ff9756', (x>.55)&(x<.62)&(abs(y-.39)<.024))
    elif style == 'garden':
        ink('632658')
        ink('341d43',(y>.88)|(y<.19))
        for a,b,r in [(.45,.53,.085),(.55,.6,.042),(.64,.68,.055),(.34,.44,.042),(.8,.58,.06),(.2,.64,.066)]:
            u,v=x-a,y-b
            radius=np.hypot(u,v)
            ink('ffc0c4',radius<r*(.72+.24*np.cos(5*np.arctan2(v,u))))
            ink('ffd488',radius<r*.23)
        ink('ef92ae',abs(y-.9)<.012)
    elif style == 'academy':
        ink('f7efdc')
        ink('24375b',(y<.43-1.23*d)|(d>.34)|(y>.9))
        ink('faf0d9',(abs(y-.38+1.23*d)<.012)|(abs(y-.94)<.01))
        ink('c63748',(d<.045)&(abs(y-.5)+d<.14))
    elif style == 'dash':
        ink('173d52')
        ink('14aaae',(y>.94-.37*d)|(d>.405))
        ink('fcf7dd',(abs(y-.91+.37*d)<.016)|(abs(d-.39)<.013))
        ink('ff774e',y<.13)
    elif style == 'summit':
        ink('616643')
        ink('333a30',(y<.13)|(y>.9)|((abs(y-.54)<.034)&(x<.5)))
        ink('92905f',(d>.225)&(d<.45)&(y>.22)&(y<.47))
        ink('454c33',(d>.22)&(d<.46)&(y>.22)&(y<.286))
        ink('f3b14b',(abs(d-.34)<.023)&(abs(y-.28)<.018))
    elif style == 'wave':
        ink('2f4986')
        ink('6085c5',y>.42+.15*np.sin(x*7))
        ink('ebf5ff',(y>.42+.15*np.sin(x*7))&(np.hypot(x% .19-.095,y% .17-.085)% .032<.008))
        ink('142955',(y<.15)|(y>.91))
    elif style == 'lattice':
        ink('902840')
        ink('422136',((x% .21<.07)^(y% .15<.052)))
        ink('e2ac79',(x% .21<.008)|(y% .15<.006))
        ink('251d31',(y<.1)|(y>.96))
    else:
        ink('232034')
        ink('5940a5',(y>.73-.43*d)&(x>.5))
        ink('ba91ff',(abs(y-.73+.43*d)<.017)|(abs(d-.416)<.018))
        ink('d7fc6d',((abs(y-.37)<.035)&(x<.44)) | (abs(y-.92)<.013))
    # Fine woven grain and parallel topstitching follow the projected hem.
    hem = .975 if style in ('relay','dawn','academy') else .966
    seam = (abs(y-hem)<.0025) | (abs(y-hem+.014)<.0025)
    stitch = seam & ((x*64)%1 < .7)
    fabric = rgb.astype(float)
    fabric[seam] *= .69
    fabric[stitch] = .74*fabric[stitch]+.26*np.array([255,241,215])
    grain = np.sin((x+y)*550)*np.cos((x-y)*340)
    return np.clip(fabric + (grain*5)[:,:,None],0,255).astype(np.uint8)


def pad(data, fill=b'\0'):
    return data + fill * (-len(data) % 4)


def build(source, target, style, index, female):
    data = source.read_bytes()
    end = 20 + struct.unpack_from('<I',data,12)[0]
    doc = json.loads(data[20:end])
    buf = bytearray(data[end+8:])

    def append(raw):
        view = len(doc['bufferViews'])
        doc['bufferViews'].append(dict(buffer=0,byteOffset=len(buf),byteLength=len(raw)))
        buf.extend(pad(raw))
        return view

    def read(i):
        a=doc['accessors'][i]
        v=doc['bufferViews'][a['bufferView']]
        assert 'byteStride' not in v
        fmt={5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']]
        start=v.get('byteOffset',0)+a.get('byteOffset',0)
        return np.frombuffer(buf,fmt,a['count']*(3 if a['type']=='VEC3' else 1),start).copy().reshape(a['count'],-1)

    mesh=doc['meshes'][0]
    prim=mesh['primitives'][0]
    attrs=prim['attributes']
    pos=read(attrs['POSITION'])
    x,y,z=pos.T
    v=(y.max()-y)/(y.max()-y.min())
    # Fit adjustments taper to zero at the waistband. Do not stretch across the knee.
    if index<5:
        flare=[.015,.09,.035,.07,.04][index]*v**3
        x*=1+flare
        z*=1+flare
    else:
        flare=[.04,.1,.15,.18,.025][index-5]*v**2
        x+=(x-np.sign(x)*.071)*flare
        z*=1+flare
        if female:
            y-=[0,.068,.024,.045,.082][index-5]*v**3
    a=doc['accessors'][attrs['POSITION']]
    a.update(bufferView=append(pos.tobytes()),byteOffset=0,min=pos.min(0).tolist(),max=pos.max(0).tolist())
    uv=np.stack([x/(2*abs(x).max())+.5,v],axis=-1).astype('<f4')
    attrs['TEXCOORD_0']=len(doc['accessors'])
    doc['accessors'].append(dict(bufferView=append(uv.tobytes()),componentType=5126,count=len(pos),type='VEC2'))
    attrs.pop('COLOR_0',None)
    texture=textile(style)
    png=io.BytesIO()
    Image.fromarray(texture).save(png,format='PNG')
    doc['images']=[dict(bufferView=append(png.getvalue()),mimeType='image/png')]
    doc['textures']=[dict(source=0,sampler=0)]
    doc['samplers']=[dict(wrapS=33071,wrapT=33071)]
    mat=doc['materials'][0]
    mat['pbrMetallicRoughness']=dict(baseColorTexture=dict(index=0),roughnessFactor=.84,metallicFactor=0)
    mat['name']='studio_'+source.stem+'_'+style
    doc['buffers'][0]['byteLength']=len(buf)
    js=pad(json.dumps(doc,separators=(',',':')).encode(),b' ')
    target.with_suffix('.glb').write_bytes(struct.pack('<4s4I',b'glTF',2,28+len(js)+len(buf),len(js),0x4e4f534a)+js+struct.pack('<II',len(buf),0x004e4942)+buf)
    return mesh['extras']['targetNames']


registry=Path('assets/registry.json')
text=registry.read_text()
entries=json.loads(text)['assets']
records=[]
for gender,base in [('male','alex'),('female','anya')]:
    for i,(style,title,cut) in enumerate(designs):
        female=gender=='female'
        if female and cut=='trousers':
            cut='shorts'
        source=Path('assets/clothing/female' if female else 'review/alex-v2/creator-dev' if cut=='shorts' else 'review/alex-v2/upper-r1/models')/(cut+'.glb')
        target=out/(base+'_'+style)
        morphs=build(source,target,style,i,female)
        template=next(a for a in entries if a['id']==(f'anya_{cut}_v2' if female else 'alex_'+('crew_tee' if cut=='shorts' else cut)))
        records.append(dict(template,id=base+'_studio_'+style+'_v2',name=title,version='2.0.0',
            category='upperClothing' if i<5 else 'lowerClothing',modelUrl='/'+str(target)+'.glb',
            thumbnailUrl='/'+str(target)+'.png',compatibleBodies=['body_'+gender+'_'+base+'_v2@2.0.0'],
            supportedMorphs=morphs,assetQuality='temporary_dev',limitations=['Studio preview derived from '+str(source)+'. Fit at extreme morphs and in motion is in review.']))
# Only replace a trailing block that belongs to this generator.
# Refuse to rewrite unrelated records if the registry layout has changed.
marker = '    {\n      "id": "alex_studio_relay_v2"'
if marker in text:
    if [a['id'] for a in entries[-len(records):]] != [a['id'] for a in records]:
        raise ValueError('Keep the generated wardrobe block at the end of the registry')
    prefix = text.split(marker)[0].rstrip().rstrip(',')
elif any('_studio_' in a['id'] for a in entries):
    raise ValueError('Existing wardrobe block has changed')
else:
    prefix = text[:text.rindex('  ]')].rstrip()
registry.write_text(prefix+',\n'+',\n'.join('    '+json.dumps(r,indent=2).replace('\n','\n    ') for r in records)+'\n  ]\n}\n')
