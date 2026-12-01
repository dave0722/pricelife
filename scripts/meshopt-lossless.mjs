#!/usr/bin/env node
// Lossless EXT_meshopt_compression for an uncompressed .gltf (+ .bin) or .glb: every bufferView is meshopt-encoded
// byte for byte (no quantization, no filters, triangle order kept), then decoded again and compared, so the model
// renders exactly as before; only the download shrinks (Road to Riches load time, Nov 29 2026). The character files
// in public/road/models/runner/ were ~1.5 MB of raw floats on the critical path of every ride. GLTFLoader decodes
// with the MeshoptDecoder scene.ts already sets. Usage: node scripts/meshopt-lossless.mjs <file.gltf|file.glb> ...
import fs from 'node:fs'; import path from 'node:path';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const EXT = 'EXT_meshopt_compression';
const CSIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const pad4 = (n) => (n + 3) & ~3;
for (const file of process.argv.slice(2)) {
  const glb = file.endsWith('.glb'); let json, bin;
  if (glb) {
    const b = fs.readFileSync(file); const jl = b.readUInt32LE(12); json = JSON.parse(b.subarray(20, 20 + jl).toString('utf8'));
    const o = 20 + jl; bin = b.subarray(o + 8, o + 8 + b.readUInt32LE(o));
  } else { json = JSON.parse(fs.readFileSync(file, 'utf8')); if (json.buffers.length !== 1) throw new Error('one buffer expected'); bin = fs.readFileSync(path.join(path.dirname(file), json.buffers[0].uri)); }
  if ((json.extensionsUsed || []).includes(EXT)) { console.log(file, 'already compressed'); continue; }
  // animation data (one tiny view per accessor, ~1000 of them): packed into one view per element size first, so the
  // JSON does not carry ~1000 extension blocks and each codec stream is long enough to compress well
  { const imgViews = new Set((json.images || []).map((im) => im.bufferView).filter((v) => v != null));
    const one = json.bufferViews.map(() => []); json.accessors.forEach((a) => { if (a.bufferView != null) one[a.bufferView].push(a); });
    const groups = new Map(); const keep = []; const remap = new Map();
    json.bufferViews.forEach((bv, i) => {
      const acc = one[i]; const st = acc.length === 1 ? CSIZE[acc[0].componentType] * NCOMP[acc[0].type] : 0;
      if (bv.target == null && !bv.byteStride && !imgViews.has(i) && acc.length === 1 && !acc[0].byteOffset && st % 4 === 0 && acc[0].count * st === bv.byteLength) { if (!groups.has(st)) groups.set(st, []); groups.get(st).push(i); }
      else { remap.set(i, keep.length); keep.push(bv); }
    });
    const extra = []; let tail = bin.length;
    for (const [st, ids] of groups) {
      const chunks = ids.map((i) => bin.subarray(json.bufferViews[i].byteOffset || 0, (json.bufferViews[i].byteOffset || 0) + json.bufferViews[i].byteLength));
      const data = Buffer.concat(chunks); const vi = keep.length; keep.push({ buffer: 0, byteOffset: tail, byteLength: data.length }); extra.push(data); let o = 0;
      ids.forEach((i, k) => { const a = one[i][0]; a.bufferView = vi; a.byteOffset = o; o += chunks[k].length; }); tail += data.length;
    }
    if (groups.size) {
      json.accessors.forEach((a) => { if (a.bufferView != null && remap.has(a.bufferView) && !groups.has(-1)) { /* views kept */ } });
      // re-index the kept views (accessors moved into packed views already point at their new index)
      const moved = new Set(); for (const ids of groups.values()) for (const i of ids) moved.add(i);
      const packedAcc = new Set(); for (const ids of groups.values()) for (const i of ids) packedAcc.add(one[i][0]);
      json.accessors.forEach((a) => { if (a.bufferView != null && !packedAcc.has(a)) a.bufferView = remap.get(a.bufferView); });
      (json.images || []).forEach((im) => { if (im.bufferView != null) im.bufferView = remap.get(im.bufferView); });
      json.bufferViews = keep; bin = Buffer.concat([bin, ...extra]);
    } }
  const users = json.bufferViews.map(() => []); json.accessors.forEach((a) => { if (a.bufferView != null) users[a.bufferView].push(a); });
  const parts = []; let off = 0, raw = 0, fo = 0, packed = 0;
  json.bufferViews.forEach((bv, i) => {
    const src = bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength); raw += src.length;
    const acc = users[i]; let stride = bv.byteStride || (acc.length ? CSIZE[acc[0].componentType] * NCOMP[acc[0].type] : 0);
    const uniform = acc.length > 0 && acc.every((a) => (bv.byteStride || CSIZE[a.componentType] * NCOMP[a.type]) === stride);
    let mode = null;
    if (bv.target === 34963 && acc.length === 1 && (stride === 2 || stride === 4) && acc[0].count % 3 === 0 && !acc[0].byteOffset && acc[0].count * stride === src.length) mode = 'TRIANGLES';
    else if (uniform && stride % 4 === 0 && stride <= 256 && src.length % stride === 0) mode = 'ATTRIBUTES';
    let enc = null;
    if (mode) {
      const count = src.length / stride; enc = MeshoptEncoder.encodeGltfBuffer(new Uint8Array(src), count, stride, mode);
      const back = new Uint8Array(count * stride); MeshoptDecoder.decodeGltfBuffer(back, count, stride, enc, mode);
      if (mode === 'TRIANGLES') { // the index codec may rotate a triangle's corners (same winding): compare as triangles
        const A = stride === 2 ? new Uint16Array(src.buffer.slice(src.byteOffset, src.byteOffset + src.length)) : new Uint32Array(src.buffer.slice(src.byteOffset, src.byteOffset + src.length));
        const B = stride === 2 ? new Uint16Array(back.buffer) : new Uint32Array(back.buffer);
        for (let t = 0; t < A.length; t += 3) { const a = [A[t], A[t + 1], A[t + 2]], b = [B[t], B[t + 1], B[t + 2]]; const ok = [0, 1, 2].some((r) => a[0] === b[r] && a[1] === b[(r + 1) % 3] && a[2] === b[(r + 2) % 3]); if (!ok) throw new Error(`${file} view ${i}: triangle ${t / 3} differs`); }
      } else if (Buffer.compare(Buffer.from(back), Buffer.from(src)) !== 0) throw new Error(`${file} view ${i}: round trip differs`);
      if (enc.length >= src.length) enc = null; // not worth it: keep this view raw
      else bv.extensions = { ...(bv.extensions || {}), [EXT]: { buffer: 0, byteOffset: off, byteLength: enc.length, byteStride: stride, count, mode } };
    }
    const data = enc ? Buffer.from(enc) : Buffer.from(src);
    if (!enc) { bv.buffer = 0; bv.byteOffset = off; } else { bv.buffer = 1; bv.byteOffset = fo; fo += pad4(src.length); }
    parts.push(data, Buffer.alloc(pad4(data.length) - data.length)); off += pad4(data.length); packed += data.length;
  });
  // compressed views decode into buffer 1 (the fallback: no data, only its size); raw views read buffer 0 directly
  const out = Buffer.concat(parts);
  json.buffers = [{ ...(glb ? {} : { uri: json.buffers[0].uri }), byteLength: out.length }, { byteLength: Math.max(4, fo), extensions: { [EXT]: { fallback: true } } }];
  json.extensionsUsed = [...new Set([...(json.extensionsUsed || []), EXT])]; json.extensionsRequired = [...new Set([...(json.extensionsRequired || []), EXT])];
  if (glb) {
    let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc(pad4(js.length) - js.length, 0x20)]);
    const h = Buffer.alloc(12); h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + out.length, 8);
    const cj = Buffer.alloc(8); cj.writeUInt32LE(js.length, 0); cj.writeUInt32LE(0x4e4f534a, 4); const cb = Buffer.alloc(8); cb.writeUInt32LE(out.length, 0); cb.writeUInt32LE(0x004e4942, 4);
    fs.writeFileSync(file, Buffer.concat([h, cj, js, cb, out]));
  } else { fs.writeFileSync(path.join(path.dirname(file), json.buffers[0].uri), out); fs.writeFileSync(file, JSON.stringify(json)); }
  console.log(file, 'buffer', raw, '->', out.length);
}
