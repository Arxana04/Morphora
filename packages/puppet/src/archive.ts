const text = (s: string) => new TextEncoder().encode(s);
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (data: Uint8Array) => { let c = 0xffffffff; for (const b of data) c = TABLE[(c ^ b) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** A plain ZIP. Pictures are already packed, so nothing is packed twice. */
export function zip(files: { name: string; data: Uint8Array }[]): Blob {
  const body: Uint8Array[] = [], list: Uint8Array[] = [];
  let at = 0, listed = 0;
  for (const { name, data } of files) {
    const id = text(name), sum = crc(data), head = new Uint8Array(30 + id.length), h = new DataView(head.buffer), entry = new Uint8Array(46 + id.length), e = new DataView(entry.buffer);
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(12, 33, true); h.setUint32(14, sum, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, id.length, true); head.set(id, 30);
    e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true); e.setUint16(6, 20, true); e.setUint16(8, 0x800, true); e.setUint16(14, 33, true); e.setUint32(16, sum, true); e.setUint32(20, data.length, true); e.setUint32(24, data.length, true); e.setUint16(28, id.length, true); e.setUint32(42, at, true); entry.set(id, 46);
    body.push(head, data); list.push(entry); at += head.length + data.length; listed += entry.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, listed, true); end.setUint32(16, at, true);
  return new Blob([...body, ...list, end.buffer] as BlobPart[], { type: 'application/zip' });
}

/**
 * Bounded reader for the uncompressed ZIP format used here and by Charakuru 2.
 * Return in-memory slices only. Reject ambiguous names, descriptors, compression,
 * inconsistent local headers, broken CRCs, and entries pointing into the directory.
 */
export function storedEntries(input:Uint8Array):Map<string,Uint8Array> {
  const invalid=()=>Error('Choose a valid, uncompressed project archive.');
  const view=new DataView(input.buffer,input.byteOffset,input.byteLength);
  const u16=(p:number)=>view.getUint16(p,true),u32=(p:number)=>view.getUint32(p,true);
  const z=input.length-22;
  if (z<0 || u32(z)!==0x06054b50 || u32(z+4)!==0 || u16(z+8)!==u16(z+10) ||
      u16(z+20)!==0 || u32(z+12)+u32(z+16)!==z || u16(z+10)>4096) throw invalid();
  const decoder=new TextDecoder('utf-8',{fatal:true}), files=new Map<string,Uint8Array>();
  const from=u32(z+16);
  let next=from,total=0;
  for (let i=0;i<u16(z+10);i++) {
    const p=next;
    if (p+46>z || u32(p)!==0x02014b50 || u16(p+10)!==0 || (u16(p+8)&~0x800)!==0) throw invalid();
    const len=u16(p+28),start=u32(p+42),size=u32(p+24);
    next=p+46+len+u16(p+30)+u16(p+32);
    if (next>z || !len || len>1024 || start+30>from || u32(start)!==0x04034b50 ||
        u16(start+6)!==u16(p+8) || u16(start+8)!==0 || u16(start+26)!==len ||
        u32(start+18)!==size || u32(start+22)!==size || u32(p+20)!==size) throw invalid();
    const name=decoder.decode(input.subarray(p+46,p+46+len)), at=start+30+len+u16(start+28);
    total+=size;
    if (files.has(name) || name.includes('\\') || name.includes('\0') || name.split('/').some(s=>s==='.' || s==='..' || !s) ||
        decoder.decode(input.subarray(start+30,start+30+len))!==name || at+size>from || total>from) throw invalid();
    const bytes=input.subarray(at,at+size);
    if (u32(start+14)!==u32(p+16) || crc(bytes)!==u32(p+16)) throw invalid();
    files.set(name,bytes);
  }
  if (next!==z) throw invalid();
  return files;
}

