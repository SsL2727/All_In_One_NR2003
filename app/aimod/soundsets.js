// AIMOD 2.2's sound sets (aimod/soundsets.py in the AIMOD 2.2.0 exe), in JavaScript: per-series loose NR2003 sounds.
//
// NR2003 reads loose WAVs from <game>\sound ahead of the packed sound.dat. A sound set is a folder of loose WAVs (plus an optional
// set.json naming a parent set it builds on). It is staged into the game folder before the game starts: the game loads its sounds at
// launch, so nothing here can switch sounds live. AIMOD's safety rules, kept here:
//   * Apply is refused while NR2003 runs.
//   * Every WAV of the resolved set is checked BEFORE anything is written (all or nothing): PCM, 16-bit, 22050 Hz, and the channel
//     count of the game's own file (or mono, stereo for the engine/blimp sounds when there is none).
//   * The game's loose WAVs are copied once to sound\_stock_backup; every file written is recorded in sound\_aimod_sounds.json, and
//     only files listed there are ever replaced or removed. A file changed outside since is left alone.
//   * A set never clears the folder: files it does not supply keep (or get back) the original, and a final pass puts back anything
//     from the backup that went missing, so the bank is always complete.
// Importing a folder converts 8-bit WAVs to 16-bit and folds stereo to mono where the game wants mono; other rates are refused.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ORIGINAL = 'Original sounds';
const BACKUP_DIR = '_stock_backup';
const MANIFEST = '_aimod_sounds.json';
const SET_JSON = 'set.json';
const RATE = 22050;
const STEREO = new Set(['winston_low.wav', 'win_high_off.wav', 'winston_lowmed.wav', 'win_med_off.wav', 'winston_verylow.wav', 'win_low_off.wav', 'winston_idle.wav', 'winston_high.wav', 'winston_med.wav', 'blimp_cam.wav', 'winston_start.wav']);

class SoundSetError extends Error {}
const lc = (s) => String(s).toLowerCase();

// a PCM WAV -> { channels, rate, bits, pcm (Buffer) }, as Python's wave module reads it
function readWav(file) {
  const name = path.basename(file);
  let b;
  try { b = fs.readFileSync(file); } catch (e) { throw new SoundSetError(`${name}: unreadable WAV (${e.message})`); }
  if (b.length < 12 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WAVE') throw new SoundSetError(`${name}: unreadable WAV (file does not start with RIFF id)`);
  let fmt = null, data = null;
  for (let o = 12; o + 8 <= b.length;) {
    const id = b.toString('latin1', o, o + 4), size = b.readUInt32LE(o + 4), body = o + 8;
    if (id === 'fmt ' && size >= 16 && body + 16 <= b.length) fmt = { tag: b.readUInt16LE(body), channels: b.readUInt16LE(body + 2), rate: b.readUInt32LE(body + 4), bits: b.readUInt16LE(body + 14), ext: size >= 26 && body + 26 <= b.length ? b.readUInt16LE(body + 24) : null };
    else if (id === 'data') { data = b.subarray(body, Math.min(b.length, body + size)); break; }
    o = body + size + (size & 1);
  }
  if (!fmt) throw new SoundSetError(`${name}: unreadable WAV (fmt chunk and/or data chunk missing)`);
  const pcmTag = fmt.tag === 1 || (fmt.tag === 0xfffe && fmt.ext === 1);
  if (!pcmTag) throw new SoundSetError(`${name}: not PCM`);
  if (!data) throw new SoundSetError(`${name}: unreadable WAV (fmt chunk and/or data chunk missing)`);
  const frame = fmt.channels * Math.ceil(fmt.bits / 8);
  const pcm = frame > 0 ? data.subarray(0, data.length - (data.length % frame)) : Buffer.alloc(0);
  return { channels: fmt.channels, rate: fmt.rate, bits: Math.ceil(fmt.bits / 8) * 8, pcm };
}

function writeWav(file, channels, rate, pcm) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0, 'latin1'); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8, 'latin1');
  h.write('fmt ', 12, 'latin1'); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(channels, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * channels * 2, 28); h.writeUInt16LE(channels * 2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36, 'latin1'); h.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(file, pcm.length & 1 ? Buffer.concat([h, pcm, Buffer.alloc(1)]) : Buffer.concat([h, pcm]));
}

// the channels a sound needs: those of the game's own file, else stereo for the engine and blimp sounds, mono for the rest
function expectedChannels(filename, stock) {
  if (stock) { try { return readWav(stock).channels; } catch (e) { if (!(e instanceof SoundSetError)) throw e; } }
  return STEREO.has(lc(filename)) ? 2 : 1;
}

function checkWav(file, channels) {
  const w = readWav(file), name = path.basename(file);
  if (!w.pcm.length) throw new SoundSetError(`${name}: empty (0 samples)`);
  if (w.bits !== 16) throw new SoundSetError(`${name}: ${w.bits}-bit (needs 16-bit)`);
  if (w.rate !== RATE) throw new SoundSetError(`${name}: ${w.rate} Hz (needs ${RATE} Hz)`);
  const want = channels || expectedChannels(name);
  if (w.channels !== want) throw new SoundSetError(`${name}: ${w.channels} channel(s), the game expects ${want}`);
}

// a WAV made fit for the game: 8-bit to 16-bit, stereo folded to mono where the game wants mono -> a note or null
function normalize(src, dest) {
  let { channels, rate, bits, pcm } = readWav(src);
  const name = path.basename(src);
  let note = null;
  if (!pcm.length) throw new SoundSetError(`${name}: empty (0 samples)`);
  if (bits === 8) {
    const out = Buffer.alloc(pcm.length * 2);
    for (let i = 0; i < pcm.length; i++) out.writeInt16LE((pcm[i] - 128) << 8, i * 2);
    pcm = out; note = `${name}: converted 8-bit to 16-bit`;
  } else if (bits !== 16) throw new SoundSetError(`${name}: ${bits}-bit is not supported`);
  if (rate !== RATE) throw new SoundSetError(`${name}: ${rate} Hz (needs ${RATE} Hz; resample it first)`);
  const want = expectedChannels(name);
  if (channels === 2 && want === 1) {
    const n = Math.floor(pcm.length / 4), out = Buffer.alloc(n * 2);
    for (let i = 0; i < n; i++) out.writeInt16LE(Math.floor((pcm.readInt16LE(i * 4) + pcm.readInt16LE(i * 4 + 2)) / 2), i * 2);
    pcm = out; channels = 1; note = `${name}: stereo folded to mono`;
  } else if (channels !== want) throw new SoundSetError(`${name}: ${channels} channel(s), the game expects ${want}`);
  writeWav(dest, channels, rate, pcm);
  return note;
}

const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch (e) { return false; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch (e) { return false; } };
// the WAV files of a folder, by name without case
function wavs(folder) {
  let names;
  try { names = fs.readdirSync(folder); } catch (e) { return []; }
  return names.filter(n => lc(path.extname(n)) === '.wav' && isFile(path.join(folder, n))).sort((a, b) => lc(a).localeCompare(lc(b))).map(n => path.join(folder, n));
}
function atomicCopy(source, target) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = path.join(path.dirname(target), `.${path.basename(target)}.${process.pid}.${Date.now()}.aimod-tmp`);
  try { fs.copyFileSync(source, tmp); try { fs.utimesSync(tmp, fs.statSync(source).atime, fs.statSync(source).mtime); } catch (e) { /* dates optional */ } fs.renameSync(tmp, target); }
  finally { try { fs.unlinkSync(tmp); } catch (e) { /* moved */ } }
}
function writeJson(file, data) { const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8'); fs.renameSync(tmp, file); }
function readJson(file) { try { const v = JSON.parse(fs.readFileSync(file, 'utf8')); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (e) { return {}; } }
function safeName(name) { const s = Array.from(String(name || '')).filter(c => !'<>:"/\\|?*'.includes(c) && c.charCodeAt(0) >= 32).join('').replace(/^[ .]+|[ .]+$/g, ''); return s || 'Imported sounds'; }

class SoundSetManager {
  // appDir: where sets are kept (<appDir>\sound_sets); running() -> is NR2003 running; bundledRoot: read-only sets shipped with it
  constructor(appDir, running, bundledRoot) { this.appDir = appDir; this.userRoot = path.join(appDir, 'sound_sets'); this.bundledRoot = bundledRoot || null; this.running = running || (() => false); }
  roots() { return [this.userRoot, this.bundledRoot].filter(Boolean); }
  names() {
    const found = new Map();
    for (const root of this.roots()) {
      let ents = [];
      try { ents = fs.readdirSync(root); } catch (e) { continue; }
      for (const n of ents) if (isDir(path.join(root, n)) && wavs(path.join(root, n)).length && !found.has(lc(n))) found.set(lc(n), n);
    }
    return [ORIGINAL].concat([...found.values()].sort((a, b) => lc(a).localeCompare(lc(b))));
  }
  folder(name) { for (const root of this.roots()) { const p = path.join(root, name); if (isDir(p) && wavs(p).length) return p; } return null; }
  // the set's files: its own over its parent's (and so on up), as { file name: path }
  resolve(name) {
    const chain = [], seen = new Set();
    let cur = name;
    while (cur) {
      if (seen.has(lc(cur))) throw new SoundSetError(`Sound set '${name}' has a parent loop at '${cur}'.`);
      seen.add(lc(cur));
      const p = this.folder(cur);
      if (!p) throw new SoundSetError(`Sound set '${cur}' is not installed in AIMOD.`);
      chain.push(p);
      cur = String(readJson(path.join(p, SET_JSON)).parent || '').trim();
    }
    const out = {};
    for (const p of chain.reverse()) for (const w of wavs(p)) out[path.basename(w)] = w;
    return out;
  }
  // a folder of the user's WAVs as a new set (converted where it can be) -> { name, warnings }
  importFolder(source, name = '', parent = '', notes = '') {
    const list = wavs(source);
    if (!list.length) throw new SoundSetError('The selected folder does not contain any WAV files.');
    const safe = safeName(name || path.basename(source));
    if (parent && !this.folder(parent)) throw new SoundSetError(`Base set '${parent}' is not installed.`);
    fs.mkdirSync(this.userRoot, { recursive: true });
    const staging = path.join(this.userRoot, `.${safe}.importing`);
    try {
      if (fs.existsSync(staging)) fs.rmSync(staging, { recursive: true, force: true });
      fs.mkdirSync(staging);
      const warnings = [];
      for (const w of list) {
        try { const note = normalize(w, path.join(staging, path.basename(w))); if (note) warnings.push(note); }
        catch (e) { if (e instanceof SoundSetError) warnings.push('skipped ' + e.message); else throw e; }
      }
      if (!wavs(staging).length) throw new SoundSetError('None of the WAV files could be imported: ' + warnings.join('; '));
      const meta = { name: safe, parent: parent || null, notes };
      if (warnings.length) meta.import_warnings = warnings;
      writeJson(path.join(staging, SET_JSON), meta);
      const dest = path.join(this.userRoot, safe);
      if (fs.existsSync(dest)) { for (const old of wavs(dest)) fs.unlinkSync(old); } else fs.mkdirSync(dest);
      for (const f of fs.readdirSync(staging)) fs.renameSync(path.join(staging, f), path.join(dest, f));
      return { name: safe, warnings };
    } finally { fs.rmSync(staging, { recursive: true, force: true }); }
  }
  static paths(gameDir) { const root = path.join(gameDir, 'sound'); return { root, backup: path.join(root, BACKUP_DIR), manifest: path.join(root, MANIFEST) }; }
  status(gameDir) { const m = readJson(SoundSetManager.paths(gameDir).manifest); return { active: m.active || ORIGINAL, written: Object.keys(m.written || {}).sort() }; }
  // every file of the set checked against the game's own (all or nothing) -> { file name: path }
  validate(name, gameDir) {
    const files = this.resolve(name), { root, backup } = SoundSetManager.paths(gameDir), problems = [];
    for (const [fn, src] of Object.entries(files)) {
      const stock = isFile(path.join(backup, fn)) ? path.join(backup, fn) : isFile(path.join(root, fn)) ? path.join(root, fn) : null;
      try { checkWav(src, expectedChannels(fn, stock)); } catch (e) { if (e instanceof SoundSetError) problems.push(e.message); else throw e; }
    }
    if (problems.length) throw new SoundSetError(`Sound set '${name}' was not applied:\n` + problems.join('\n'));
    return files;
  }
  apply(gameDir, name) {
    if (this.running()) throw new SoundSetError('NR2003 is running. Close it first: it loads its sounds at start-up.');
    const { root, backup, manifest: manifestPath } = SoundSetManager.paths(gameDir);
    if (!isDir(root)) throw new SoundSetError('NR2003 sound folder was not found: ' + root);
    const files = name === ORIGINAL ? {} : this.validate(name, gameDir);
    const manifest = readJson(manifestPath), written = Object.assign({}, manifest.written || {});
    const firstTime = !isDir(backup);
    fs.mkdirSync(backup, { recursive: true });
    // the game's own loose sounds kept once; a game file a set is about to cover is kept the first time too
    if (firstTime) for (const w of wavs(root)) if (!(path.basename(w) in written)) atomicCopy(w, path.join(backup, path.basename(w)));
    for (const fn of Object.keys(files)) { const tgt = path.join(root, fn), bak = path.join(backup, fn); if (isFile(tgt) && !(fn in written) && !isFile(bak)) atomicCopy(tgt, bak); }
    const pending = Object.assign({}, written);
    for (const fn of Object.keys(files)) if (!(fn in pending)) pending[fn] = '';
    writeJson(manifestPath, { active: manifest.active || ORIGINAL, written: pending, applying: name });
    // what an earlier set wrote and this one does not supply: the original back (or removed), unless it was changed outside since
    for (const [fn, digest] of Object.entries(Object.assign({}, written))) {
      if (fn in files) continue;
      const tgt = path.join(root, fn), bak = path.join(backup, fn);
      if (isFile(tgt) && digest && sha(tgt) !== digest) { this.log(`Sound set: ${fn} was changed outside AIMOD, leaving it`); delete written[fn]; continue; }
      if (isFile(bak)) atomicCopy(bak, tgt); else { try { fs.unlinkSync(tgt); } catch (e) { if (e.code !== 'ENOENT') throw e; } }
      delete written[fn];
    }
    for (const [fn, src] of Object.entries(files)) { atomicCopy(src, path.join(root, fn)); written[fn] = sha(path.join(root, fn)); }
    // the bank complete: anything of the game's own that went missing comes back
    for (const bak of wavs(backup)) if (!isFile(path.join(root, path.basename(bak)))) { this.log(`Sound set: ${path.basename(bak)} was missing, restored from backup`); atomicCopy(bak, path.join(root, path.basename(bak))); }
    writeJson(manifestPath, { active: name, written });
    return name === ORIGINAL ? 'Original sounds restored. Start NR2003 to load them.' : `'${name}' applied (${Object.keys(files).length} files). Start NR2003 to load it.`;
  }
  restore(gameDir) { return this.apply(gameDir, ORIGINAL); }
  static setFor(series, mapping) { return String((mapping || {})[series] || ORIGINAL); }
  log(t) { try { if (this.onLog) this.onLog(t); } catch (e) { /* ignore */ } }
}

module.exports = { SoundSetManager, SoundSetError, readWav, writeWav, checkWav, normalize, expectedChannels, safeName, ORIGINAL, RATE, BACKUP_DIR, MANIFEST, SET_JSON };
