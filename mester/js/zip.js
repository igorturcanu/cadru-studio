// ZIP fără compresie (store), ca să descarci tot spațiul de lucru dintr-o apăsare.
const T = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xFFFFFFFF; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
export function faZip(fisiere) { // [[cale, text]]
  const enc = new TextEncoder(); const loc = [], cen = []; let off = 0;
  for (const [cale, text] of fisiere) {
    const n = enc.encode(cale.replace(/^\//, '')), d = enc.encode(text), c = crc(d);
    const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint32(14, c, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
    loc.push(new Uint8Array(h.buffer), n, d);
    const z = new DataView(new ArrayBuffer(46)); z.setUint32(0, 0x02014b50, true); z.setUint16(4, 20, true); z.setUint16(6, 20, true); z.setUint16(8, 0x0800, true); z.setUint32(16, c, true); z.setUint32(20, d.length, true); z.setUint32(24, d.length, true); z.setUint16(28, n.length, true); z.setUint32(42, off, true);
    cen.push(new Uint8Array(z.buffer), n); off += 30 + n.length + d.length;
  }
  const marime = cen.reduce((s, x) => s + x.length, 0);
  const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, fisiere.length, true); e.setUint16(10, fisiere.length, true); e.setUint32(12, marime, true); e.setUint32(16, off, true);
  return new Blob([...loc, ...cen, new Uint8Array(e.buffer)], { type: 'application/zip' });
}
