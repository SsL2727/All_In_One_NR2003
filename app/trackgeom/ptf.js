// The walls of a track, read from the track's own geometry: no lap needs driving to map them. (Brought back from 1.0.42's grooves for the
// lap file editor, which draws both walls: bothWalls / editorWalls.)
//
// A track's <name>.dat archive (entries: u16 type (5 stored, 517 packed), u32 size, u32 packed size, u32 offset, u8 name length,
// name, NUL, from byte 10) holds <name>.ptf, packed with PKWARE implode (grooves/blast.js). The .ptf is Papyrus' compiled track:
// serialized objects, each u32 id, u32 class id (a class's first object also carries u32 name length + its name, e.g.
// "SegmentDescriptor"). The track is a chain of SegmentDescriptor objects; each holds its X_SectionDescriptor (lateral lines),
// F_SectionDescriptor (surfaces between them) and W_SectionDescriptor objects. A wall: id, class, 1, 0, 7, then f32 lateral at the
// segment's start and at its end, in the same lateral coordinate as the lap files (dlat). Each segment ends with its start and end
// point in the world (6 doubles; its start is the last segment's end), so the segments' lengths give each one's place round the lap
// (Charlotte: 160 segments, 2360.3 m, its lap files 787 points * 3 m).
// The outside wall at a point = the wall closest to the track that is further out than minrace there (several walls stand at the
// outside: the barrier face, the concrete behind it, the fence; the cars meet the first).
'use strict';
const fs = require('fs');
const path = require('path');
const { blast } = require('./blast');

function datEntries(buf) {
  const ents = new Map();
  let i = 10;
  while (i < buf.length - 20) {
    const type = buf.readUInt16LE(i), size = buf.readUInt32LE(i + 2), packed = buf.readUInt32LE(i + 6), off = buf.readUInt32LE(i + 10), len = buf[i + 14];
    if (!len || i + 15 + len > buf.length) break;
    const name = buf.subarray(i + 15, i + 15 + len);
    if (!name.every(c => c >= 32 && c < 127)) break;
    ents.set(name.toString('latin1').toLowerCase(), { type, size, packed, off });
    i += 15 + len + 1;
  }
  return ents;
}

// the track's .dat files, the one named after the folder first (a folder can also hold shared.dat)
function datFiles(trackDir) {
  let files = [];
  try { files = fs.readdirSync(trackDir).filter(f => /\.dat$/i.test(f)); } catch (e) { return []; }
  const base = path.basename(trackDir).toLowerCase();
  return files.sort((a, b) => (b.toLowerCase() === base + '.dat') - (a.toLowerCase() === base + '.dat'));
}
// the .ptf of a track folder (Buffer), or null (the archive's first word differs between NR2003's 2003 tracks and later ones,
// the entry table is the same)
function readPtf(trackDir) {
  try {
    const base = path.basename(trackDir).toLowerCase();
    const loose = fs.readdirSync(trackDir).find(f => f.toLowerCase() === base + '.ptf');
    if (loose) {
      const raw = fs.readFileSync(path.join(trackDir, loose));
      if (raw.length > 2 && raw[0] === 0 && raw[1] >= 4 && raw[1] <= 6) { try { return blast(raw, 0); } catch (e) { /* not packed after all */ } }
      return raw;
    }
  } catch (e) { /* no loose file */ }
  for (const dat of datFiles(trackDir)) {
    const fd = fs.openSync(path.join(trackDir, dat), 'r');
    try {
      const head = Buffer.alloc(Math.min(0x400000, fs.fstatSync(fd).size));
      fs.readSync(fd, head, 0, head.length, 0);
      const ents = datEntries(head);
      const key = [...ents.keys()].find(k => k.endsWith('.ptf'));
      if (!key) continue;
      const e = ents.get(key), raw = Buffer.alloc(e.packed);
      fs.readSync(fd, raw, 0, e.packed, e.off);
      return e.packed === e.size ? raw : blast(raw, e.size);
    } catch (err) { /* the next .dat */ } finally { fs.closeSync(fd); }
  }
  return null;
}

function classIds(b) {
  const out = {};
  for (const name of ['SegmentDescriptor', 'W_SectionDescriptor', 'X_SectionDescriptor']) {
    const at = b.indexOf(Buffer.from(name + '\0', 'latin1'));
    if (at >= 12 && b.readUInt32LE(at - 4) === name.length + 1) out[name] = b.readUInt32LE(at - 8);
  }
  return out;
}
function allOf(b, u32, from = 0, to = b.length) {
  const pat = Buffer.alloc(4); pat.writeUInt32LE(u32 >>> 0, 0);
  const out = [];
  for (let i = b.indexOf(pat, from); i >= 0 && i < to; i = b.indexOf(pat, i + 1)) out.push(i);
  return out;
}

// -> { segments: [{ start, end, len, walls: [[lat0, lat1]] }], length } or null
function parsePtf(b) {
  const ids = classIds(b);
  if (!ids.SegmentDescriptor || !ids.W_SectionDescriptor) return null;
  const segs = allOf(b, ids.SegmentDescriptor).map(p => p - 4).filter(s => s >= 0 && ((b.readUInt32LE(s + 8) === 1 && b.readUInt32LE(s + 12) === 0) || b.readUInt32LE(s + 8) === 0x12));
  if (segs.length < 3) return null;
  segs.push(b.length);
  const out = [];
  let prevEnd = null, total = 0;
  const d3 = (o) => [b.readDoubleLE(o), b.readDoubleLE(o + 8), b.readDoubleLE(o + 16)];
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  for (let i = 0; i < segs.length - 1; i++) {
    const a = segs[i], e = segs[i + 1];
    const walls = [];
    for (const m of allOf(b, ids.W_SectionDescriptor, a + 8, e)) {
      let p = m + 4;
      if (b.readUInt32LE(p) === 0x14) p += 4 + 0x14;            // the class's first object: its name follows
      if (p + 20 <= e && b.readUInt32LE(p) === 1 && b.readUInt32LE(p + 4) === 0 && b.readUInt32LE(p + 8) === 7) walls.push([b.readFloatLE(p + 12), b.readFloatLE(p + 16)]);
    }
    let start = null, end = null;
    const good = (q, from, max) => q.every(x => Number.isFinite(x) && Math.abs(x) < 20000) && q.some(x => Math.abs(x) > 0.5) && Math.abs(q[2] - from[2]) < 30 && dist(from, q) > 0.05 && dist(from, q) < max;
    if (prevEnd) {
      // the start is the last segment's end; its own end follows (straight after it, or after a point or two more on a curve)
      const pat = Buffer.alloc(24); pat.writeDoubleLE(prevEnd[0], 0); pat.writeDoubleLE(prevEnd[1], 8); pat.writeDoubleLE(prevEnd[2], 16);
      for (let j = b.lastIndexOf(pat, e - 24); j >= a && !end; j = j > a ? b.lastIndexOf(pat, j - 1) : -1) {
        for (const step of [24, 48, 72]) { if (j + step + 24 > e) break; const q = d3(j + step); if (good(q, prevEnd, 2500)) { start = prevEnd; end = q; break; } }   // chained: a long straight is fine
      }
    }
    if (!end) {
      for (let k = e - 48; k > Math.max(a, e - 400); k--) {
        const s0 = d3(k), s1 = d3(k + 24);
        if (s0.every(x => Number.isFinite(x) && Math.abs(x) < 20000) && s0.some(x => Math.abs(x) > 0.5) && good(s1, s0, 400)) { start = s0; end = s1; break; }   // unchained guess: kept short
      }
    }
    const len = start && end ? dist(start, end) : 0;
    prevEnd = end;
    out.push({ start, end, len, walls });
    total += len;
  }
  // a curved segment is longer than the straight line between its ends: its turn is taken from the directions of the segments
  // before and after it (the tangent at each end is about the average of the two chords meeting there), length = chord * (t/2) / sin(t/2)
  const n = out.length, hd = out.map(s => (s.start && s.end && s.len > 0.05 ? Math.atan2(s.end[1] - s.start[1], s.end[0] - s.start[0]) : NaN));
  const wrap = (x) => { while (x > Math.PI) x -= 2 * Math.PI; while (x < -Math.PI) x += 2 * Math.PI; return x; };
  total = 0;
  for (let i = 0; i < n; i++) {
    const th = Math.abs(wrap(hd[(i + 1) % n] - hd[(i - 1 + n) % n]) / 2);
    if (Number.isFinite(th) && th > 1e-4 && th < 1) out[i].len = out[i].len * (th / 2) / Math.sin(th / 2);   // (a half turn: a segment read end to start)
    total += out[i].len;
  }
  return { segments: out, length: total };
}

const SANITY = 25;      // m: a wall further than this outside minrace is not the track's wall (open run-off); minrace is used there

// the outside wall face per lap-line point (Float32Array, NaN where none), from the parsed track; minLat: minrace lateral per point
function wallPerPoint(parsed, minLat) {
  const n = minLat.length, out = new Float32Array(n).fill(NaN);
  if (!parsed || !(parsed.length > 0)) return { wall: out, found: 0, scale: 0 };
  const scale = (n * 3) / parsed.length;                   // the segments' chords against the lap files' 3 m points
  let k = 0, from = 0, found = 0;
  const S = parsed.segments;
  for (let i = 0; i < n; i++) {
    const x = (i * 3) / scale;
    while (k < S.length - 1 && from + S[k].len <= x) { from += S[k].len; k++; }
    const seg = S[k], t = seg.len > 0 ? Math.max(0, Math.min(1, (x - from) / seg.len)) : 0;
    let best = NaN;
    for (const [l0, l1] of seg.walls) {
      const l = l0 + (l1 - l0) * t;
      if (l < minLat[i] && l > minLat[i] - SANITY && !(l <= best)) best = l;
    }
    out[i] = best;
    if (Number.isFinite(best)) found++;
  }
  return { wall: out, found, scale };
}

// the wall per point for a track folder, cached next to the wall maps (by the .dat's size and date)
function trackWall(trackDir, minLat, cacheDir) {
  let stamp = '';
  try { stamp = 'v2|' + datFiles(trackDir).concat(fs.readdirSync(trackDir).filter(f => /\.ptf$/i.test(f) && f.toLowerCase() === path.basename(trackDir).toLowerCase() + '.ptf')).map(f => { const st = fs.statSync(path.join(trackDir, f)); return f + ':' + st.size + ':' + st.mtimeMs; }).join('|'); } catch (e) { /* no .dat */ }
  const name = path.basename(trackDir), file = cacheDir ? path.join(cacheDir, String(name).replace(/[^\w.-]+/g, '_') + '.geometry.json') : '';
  if (file && stamp) {
    try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); if (j.stamp === stamp && j.count === minLat.length) return { wall: Float32Array.from(j.wall, v => (v === null ? NaN : v)), found: j.found, segments: j.segments, length: j.length, cached: true }; } catch (e) { /* not cached */ }
  }
  const ptf = readPtf(trackDir);
  if (!ptf) return null;
  const parsed = parsePtf(ptf);
  if (!parsed) return null;
  const r = wallPerPoint(parsed, minLat);
  const res = { wall: r.wall, found: r.found, segments: parsed.segments.length, length: parsed.length, cached: false };
  if (file && stamp) { try { fs.mkdirSync(cacheDir, { recursive: true }); fs.writeFileSync(file, JSON.stringify({ stamp, count: minLat.length, found: r.found, segments: res.segments, length: Math.round(parsed.length * 10) / 10, wall: Array.from(r.wall, v => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null)) })); } catch (e) { /* cache optional */ } }
  return res;
}

// do the track's turns all go one way (an oval)? from the geometry: the direction change across each segment
function turnsOneWay(parsed) {
  const S = parsed.segments, n = S.length, hd = S.map(x => (x.start && x.end && x.len > 0.05 ? Math.atan2(x.end[1] - x.start[1], x.end[0] - x.start[0]) : NaN));
  const wrap = (x) => { while (x > Math.PI) x -= 2 * Math.PI; while (x < -Math.PI) x += 2 * Math.PI; return x; };
  let left = 0, right = 0;
  for (let i = 0; i < n; i++) {
    const t = wrap(hd[(i + 1) % n] - hd[i]);
    if (!Number.isFinite(t) || Math.abs(t) < 0.02 || Math.abs(t) > 2) continue;   // straight (or a kink of about a degree); a half turn is a segment read end to start, not a corner
    if (t > 0) left += t; else right -= t;
  }
  const total = left + right;
  return { oneWay: total > 0 && Math.min(left, right) / total < 0.05, left, right };
}

// every track in a tracks folder: its wall from the geometry, saved in the cache folder, and a line on how it went.
// -> [{ track, points, wallPoints, lengthOff (%), oval, used, why }]; onProgress(done, total, track)
async function scanAll(tracksDir, cacheDir, onProgress) {
  const { parseLapFile } = require('../aie/lines');
  let dirs = [];
  try { dirs = fs.readdirSync(tracksDir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort((a, b) => a.localeCompare(b)); } catch (e) { return []; }
  const out = [];
  for (let k = 0; k < dirs.length; k++) {
    const track = dirs[k], dir = path.join(tracksDir, track);
    if (onProgress) { try { onProgress(k, dirs.length, track); } catch (e) { /* ignore */ } }
    await new Promise(r => setImmediate(r));
    let mn = null;
    try { mn = parseLapFile(fs.readFileSync(path.join(dir, 'minrace.lp'))); } catch (e) { continue; }       // not a track with AI lines
    if (!mn) continue;
    const row = { track, points: mn.count, wallPoints: 0, lengthOff: null, oval: null, used: false, why: '' };
    try {
      const g = trackWall(dir, mn.lat, cacheDir);
      if (!g) row.why = 'no track geometry found';
      else {
        row.wallPoints = g.found; row.lengthOff = Math.round((g.length / (mn.count * 3) - 1) * 1000) / 10;
        const ptf = readPtf(dir), parsed = ptf && parsePtf(ptf);
        if (parsed) row.oval = turnsOneWay(parsed).oneWay;
        row.used = g.found >= mn.count * 0.95 && Math.abs(row.lengthOff) <= 8;
        row.why = row.used ? (row.oval === false ? 'wall found, but the turns go both ways (grooves are for ovals)' : 'wall found all the way round')
          : g.found < mn.count * 0.95 ? `a wall at only ${Math.round(100 * g.found / mn.count)}% of the lap (open run-off elsewhere)` : `its geometry is ${Math.abs(row.lengthOff)}% ${row.lengthOff < 0 ? 'shorter' : 'longer'} than its lap files`;
      }
    } catch (e) { row.why = 'could not be read: ' + e.message; }
    out.push(row);
  }
  if (onProgress) { try { onProgress(dirs.length, dirs.length, ''); } catch (e) { /* ignore */ } }
  if (cacheDir) { try { fs.mkdirSync(cacheDir, { recursive: true }); fs.writeFileSync(path.join(cacheDir, 'scan.json'), JSON.stringify({ at: new Date().toISOString(), tracksDir, rows: out })); } catch (e) { /* optional */ } }
  return out;
}
function lastScan(cacheDir) { try { return JSON.parse(fs.readFileSync(path.join(cacheDir, 'scan.json'), 'utf8')); } catch (e) { return null; } }

// both walls per lap-line point: the closest wall below the lower of minrace / maxrace and the closest above the higher one (within SANITY
// metres; NaN where there is none, e.g. open run-off), so it works whichever way the track turns. -> { lo, hi, foundLo, foundHi, scale }
function bothWalls(parsed, minLat, maxLat) {
  const n = Math.min(minLat.length, maxLat.length), lo = new Float32Array(n).fill(NaN), hi = new Float32Array(n).fill(NaN);
  if (!parsed || !(parsed.length > 0)) return { lo, hi, foundLo: 0, foundHi: 0, scale: 0 };
  const scale = (n * 3) / parsed.length, S = parsed.segments;
  let k = 0, from = 0, foundLo = 0, foundHi = 0;
  for (let i = 0; i < n; i++) {
    const x = (i * 3) / scale;
    while (k < S.length - 1 && from + S[k].len <= x) { from += S[k].len; k++; }
    const seg = S[k], t = seg.len > 0 ? Math.max(0, Math.min(1, (x - from) / seg.len)) : 0;
    const a = Math.min(minLat[i], maxLat[i]), b = Math.max(minLat[i], maxLat[i]);
    let bl = NaN, bh = NaN;
    for (const [l0, l1] of seg.walls) {
      const l = l0 + (l1 - l0) * t;
      if (l < a && l > a - SANITY && !(l <= bl)) bl = l;
      if (l > b && l < b + SANITY && !(l >= bh)) bh = l;
    }
    lo[i] = bl; hi[i] = bh;
    if (Number.isFinite(bl)) foundLo++;
    if (Number.isFinite(bh)) foundHi++;
  }
  return { lo, hi, foundLo, foundHi, scale };
}
// the walls for the lap file editor, cached in cacheDir by the .dat's size and date. Trusted only when the geometry's length is within 8 % of
// the lap files' (n x 3 m), so the walls line up with the points. -> { lo, hi, foundLo, foundHi, n, length, trusted, note } or null
function editorWalls(trackDir, minLat, maxLat, cacheDir) {
  const n = Math.min(minLat.length, maxLat.length);
  let stamp = '';
  try { stamp = 'v3|' + datFiles(trackDir).concat(fs.readdirSync(trackDir).filter(f => /\.ptf$/i.test(f))).map(f => { const st = fs.statSync(path.join(trackDir, f)); return f + ':' + st.size + ':' + st.mtimeMs; }).join('|'); } catch (e) { /* no .dat */ }
  const file = cacheDir && stamp ? path.join(cacheDir, String(path.basename(trackDir)).replace(/[^\w.-]+/g, '_') + '.walls.json') : '';
  const arr = (a) => Float32Array.from(a, v => (v === null ? NaN : v));
  if (file) { try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); if (j.stamp === stamp && j.n === n) return Object.assign(j, { lo: arr(j.lo), hi: arr(j.hi), cached: true }); } catch (e) { /* not cached */ } }
  const ptf = readPtf(trackDir);
  if (!ptf) return null;
  const parsed = parsePtf(ptf);
  if (!parsed) return null;
  const r = bothWalls(parsed, minLat, maxLat);
  const off = parsed.length > 0 ? parsed.length / (n * 3) - 1 : 1, trusted = Math.abs(off) <= 0.08;
  const note = trusted ? `walls from the track's geometry (${parsed.segments.length} segments, ${Math.round(parsed.length)} m against the lap files' ${n * 3} m)`
    : `the track's geometry does not match its lap files (${Math.round(parsed.length)} m against ${n * 3} m), so its walls are not shown`;
  const res = { stamp, n, length: Math.round(parsed.length * 10) / 10, trusted, note, foundLo: r.foundLo, foundHi: r.foundHi,
    lo: Array.from(r.lo, v => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null)), hi: Array.from(r.hi, v => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null)) };
  if (file) { try { fs.mkdirSync(cacheDir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(res)); } catch (e) { /* cache optional */ } }
  return Object.assign(res, { lo: arr(res.lo), hi: arr(res.hi), cached: false });
}

module.exports = { readPtf, parsePtf, wallPerPoint, trackWall, bothWalls, editorWalls, datEntries, turnsOneWay, scanAll, lastScan };
