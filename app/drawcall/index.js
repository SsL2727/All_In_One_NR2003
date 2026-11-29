'use strict';
// Draw Call Increase (rend_dxg.dll draw budget, by ADRD (Mystical)): 13 bytes in the stock DirectX renderer raise the dynamic
// draw buffers from 8,192 vertices / 32,768 indices to 32,768 / 65,535, so a high-poly wreck or car body no longer overflows them.
// Applied in place to the game's own rend_dxg.dll: every site must hold the stock (or patched) bytes and each search pattern must
// appear exactly once, or nothing is changed. The first change keeps a copy of the file it replaced (rend_dxg.dll.drawcall-original).
//
// RaceLab checks rend_dxg.dll as a pair with its game build: NR2003_MS.exe with the stock renderer, NR2003_RaceLabV2.exe with
// exactly this patch applied to the stock renderer (the same SHA-256). So with RaceLab in use, turning this on also moves RaceLab
// to NR2003_RaceLabV2.exe (and turning it off moves it back), keeping the pair RaceLab validates.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const FILE = 'rend_dxg.dll', BACKUP = 'rend_dxg.dll.drawcall-original', SIZE = 794624;
const STOCK_SHA = '4b205eca6edee71731bf40ee023aa41621c58b92899b9ced6dcdaec0352c8729';     // stock NR2003 renderer (RaceLab: NR2003_MS.exe)
const PATCHED_SHA = '58635622e17a226ae82e4f741136c3839474d8295c01a0f44886f5cbeb754ee1';   // stock + this patch (RaceLab: NR2003_RaceLabV2.exe)
const EXE_STOCK = 'NR2003_MS.exe', EXE_PATCHED = 'NR2003_RaceLabV2.exe';
// [file offset, stock bytes, patched bytes]; each is the full search pattern from the patch's edit guide
const SITES = [
  [0x52EA0, 'B8 00 20 00 00 2B C2', 'B8 00 80 00 00 2B C2'],                               // vertex room, first walk: 8,192 -> 32,768
  [0x531CB, 'B9 00 20 00 00 56 2B CB', 'B9 00 80 00 00 56 2B CB'],                         // vertex room, second walk
  [0x52FF1, 'B9 00 80 00 00 2B CE', 'B9 FF FF 00 00 2B CE'],                               // index room, first walk: 32,768 -> 65,535
  [0x5330E, 'B9 00 80 00 00 2B CA', 'B9 FF FF 00 00 2B CA'],                               // index room, second walk
  [0x53824, '8B CB C1 E1 0D 51', '8B CB C1 E1 0F 51'],                                     // CreateVertexBuffer length: stride << 15
  [0x53870, '6A 65 68 08 02 00 00 68 00 00 01 00', '6A 65 68 08 02 00 00 68 FE FF 01 00'], // CreateIndexBuffer length: 65,535 indices
  [0x5349C, '0F BF 43 02 0F BF 13', '0F B7 43 02 0F B7 13'],                               // vertex count / base reload: movsx -> movzx
  [0x534D1, '0F BF 4F 02', '0F B7 4F 02'],                                                 // index count reload
  [0x535A8, '0F BF 17', '0F B7 17'],                                                       // index base reload
].map(([off, s, p]) => ({ off, stock: Buffer.from(s.replace(/ /g, ''), 'hex'), patched: Buffer.from(p.replace(/ /g, ''), 'hex') }));

function count(buf, pat) { let n = 0, i = -1; while ((i = buf.indexOf(pat, i + 1)) !== -1) n++; return n; }
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

// what the renderer bytes are: 'off' (all sites stock), 'on' (all patched), else 'unknown' with the reason
function inspect(buf) {
  if (!buf) return { status: 'missing', reason: FILE + ' was not found in the game folder.' };
  if (buf.length !== SIZE) return { status: 'unknown', reason: FILE + ' is ' + buf.length.toLocaleString() + ' bytes, not the 794,624-byte NR2003 DirectX renderer.' };
  let stock = 0, patched = 0;
  for (const s of SITES) {
    const cur = buf.subarray(s.off, s.off + s.stock.length);
    if (cur.equals(s.stock)) stock++; else if (cur.equals(s.patched)) patched++;
    else return { status: 'unknown', reason: FILE + ' has different code at 0x' + s.off.toString(16) + ': it is not a renderer this patch fits.' };
    // the edit guide: each pattern hits once, or this is not the file the patch was made for
    if (count(buf, s.stock) + count(buf, s.patched) !== 1) return { status: 'unknown', reason: 'A search pattern of the patch is found more than once in ' + FILE + ', so it was not changed.' };
  }
  if (stock === SITES.length) return { status: 'off' };
  if (patched === SITES.length) return { status: 'on' };
  return { status: 'unknown', reason: FILE + ' is partly patched (' + patched + ' of ' + SITES.length + ' sites).' };
}
function apply(buf, on) {
  const out = Buffer.from(buf);
  for (const s of SITES) (on ? s.patched : s.stock).copy(out, s.off);
  return out;
}

class DrawCallService {
  constructor(opts) { this.opts = opts; }
  log(m) { try { (this.opts.log || console.log)('[drawcall] ' + m); } catch (e) { /* */ } }
  cfg() {
    const c = this.opts.getConfig();
    if (!c.drawCall || typeof c.drawCall !== 'object') c.drawCall = {};
    return c.drawCall;
  }
  gameDir() { const e = (this.opts.getConfig() || {}).nr2003_exe || ''; return e ? path.dirname(e) : ''; }
  file() { const g = this.gameDir(); return g ? path.join(g, FILE) : ''; }
  _read(f) { try { return fs.readFileSync(f); } catch (e) { return null; } }
  // app.ini lastRendererDLL: OpenGL loads rend_ogl.dll and this patch is not used
  rendererDll() {
    const g = this.gameDir();
    try { const m = /^\s*lastRendererDLL\s*=\s*([^\s;]+)/mi.exec(fs.readFileSync(path.join(g, 'app.ini'), 'latin1')); return m ? m[1] : ''; } catch (e) { return ''; }
  }
  _raceLab() {
    const rl = this.opts.raceLab && this.opts.raceLab();
    if (!rl) return null;
    const c = rl.cfg();
    return { svc: rl, enabled: !!c.enabled, gameExe: c.gameExe || '', exes: rl.gameExes().map(x => x.name) };
  }
  state() {
    const f = this.file();
    if (!f) return { ok: false, status: 'missing', reason: 'Set the NR2003 game EXE in All In One NR2003 first.' };
    const buf = this._read(f), info = inspect(buf), b = path.join(this.gameDir(), BACKUP);
    const hash = buf ? sha(buf) : '', renderer = this.rendererDll(), rl = this._raceLab();
    let raceLab = null;
    if (rl && rl.enabled) {
      const pair = hash === STOCK_SHA ? EXE_STOCK : hash === PATCHED_SHA ? EXE_PATCHED : '';
      raceLab = { gameExe: rl.gameExe, pairOk: !!pair && rl.gameExe === pair, pairExe: pair, canSwitch: rl.exes.includes(EXE_PATCHED) && rl.exes.includes(EXE_STOCK) };
    }
    return { ok: true, file: f, status: info.status, reason: info.reason || '', sha: hash, stock: hash === STOCK_SHA, patchedStock: hash === PATCHED_SHA,
      renderer, opengl: /ogl/i.test(renderer), backup: fs.existsSync(b) ? b : '', raceLab, exeSwitched: this.cfg().exeSwitchedFrom || '',
      gameRunning: !!(this.opts.gameRunning && this.opts.gameRunning()) };
  }
  // write the file through a verified temp copy, so a failed write never leaves a half-patched renderer
  _write(f, out) {
    const tmp = f + '.drawcall-tmp';
    fs.writeFileSync(tmp, out);
    if (sha(fs.readFileSync(tmp)) !== sha(out)) { try { fs.unlinkSync(tmp); } catch (e) { /* */ } throw new Error('the new file did not verify'); }
    fs.renameSync(tmp, f);
    if (sha(fs.readFileSync(f)) !== sha(out)) throw new Error('the renderer did not verify after the change');
  }
  setEnabled(on) {
    on = !!on;
    if (this.opts.gameRunning && this.opts.gameRunning()) return { ok: false, text: 'Close NR2003 first: the game has rend_dxg.dll open.', state: this.state() };
    const f = this.file(), buf = f ? this._read(f) : null, info = inspect(buf);
    if (info.status === 'missing' || info.status === 'unknown') return { ok: false, text: info.reason, state: this.state() };
    const rl = this._raceLab(), c = this.cfg();
    // RaceLab: only a stock renderer becomes the exact one RaceLab pairs with NR2003_RaceLabV2.exe
    if (on && rl && rl.enabled && info.status === 'off') {
      if (sha(buf) !== STOCK_SHA) return { ok: false, text: 'RaceLab is on and your rend_dxg.dll is not the stock renderer, so the patched file would not be the renderer RaceLab pairs with NR2003_RaceLabV2.exe. Use RaceLab\'s "Switch to RaceLab\'s renderer" for NR2003_MS.exe first (it backs up your file), then turn this on.', state: this.state() };
      if (!rl.exes.includes(EXE_PATCHED)) return { ok: false, text: 'RaceLab is on but NR2003_RaceLabV2.exe was not found (game folder or RaceLab\'s Game EXEs), and RaceLab pairs this renderer only with that build.', state: this.state() };
    }
    if ((info.status === 'on') !== on) {
      const b = path.join(this.gameDir(), BACKUP);
      if (on && !fs.existsSync(b)) {
        try { fs.copyFileSync(f, b); } catch (e) { return { ok: false, text: 'Could not back up rend_dxg.dll: ' + e.message, state: this.state() }; }
        if (sha(this._read(b) || Buffer.alloc(0)) !== sha(buf)) { try { fs.unlinkSync(b); } catch (e) { /* */ } return { ok: false, text: 'The backup did not verify, so nothing was changed.', state: this.state() }; }
        this.log('backed up rend_dxg.dll to ' + BACKUP);
      }
      try { this._write(f, apply(buf, on)); } catch (e) { return { ok: false, text: 'Could not change rend_dxg.dll: ' + e.message + '. ' + (fs.existsSync(b) ? 'Your original is in ' + BACKUP + '.' : ''), state: this.state() }; }
      this.log('draw call increase ' + (on ? 'applied' : 'removed') + ' (' + sha(this._read(f)).slice(0, 12) + ')');
    }
    const extra = this._syncRaceLab(on);
    if (this.opts.saveConfig) this.opts.saveConfig();
    return { ok: true, text: (on ? 'Draw call increase is on: rend_dxg.dll now uses 32,768-vertex / 65,535-index draw buffers.' : 'Draw call increase is off: rend_dxg.dll is back to the stock draw buffers.') + extra, state: this.state() };
  }
  // keep RaceLab's exe / renderer pair: returns the sentence for the result text
  _syncRaceLab(on) {
    const rl = this._raceLab(), c = this.cfg(), f = this.file();
    let extra = '';
    if (rl && rl.enabled) {
      const now = sha(this._read(f) || Buffer.alloc(0));
      if (on && now === PATCHED_SHA && rl.gameExe !== EXE_PATCHED) {
        c.exeSwitchedFrom = rl.gameExe || EXE_STOCK;
        rl.svc.setGameExe(EXE_PATCHED);
        extra = ' RaceLab now starts NR2003_RaceLabV2.exe, the build RaceLab pairs with this renderer (it was ' + (c.exeSwitchedFrom) + ').';
        this.log('RaceLab game EXE ' + c.exeSwitchedFrom + ' -> ' + EXE_PATCHED);
      } else if (!on && c.exeSwitchedFrom && rl.gameExe === EXE_PATCHED && now === STOCK_SHA && rl.exes.includes(c.exeSwitchedFrom)) {
        rl.svc.setGameExe(c.exeSwitchedFrom);
        extra = ' RaceLab is back on ' + c.exeSwitchedFrom + '.';
        this.log('RaceLab game EXE back to ' + c.exeSwitchedFrom);
        c.exeSwitchedFrom = '';
      } else if (!on && rl.gameExe === EXE_PATCHED) {
        extra = ' RaceLab is still set to NR2003_RaceLabV2.exe, which needs this renderer for soft body: choose NR2003_MS.exe on the RaceLab page.';
      }
    }
    return extra;
  }
  // put the file from before the first change back
  restore() {
    if (this.opts.gameRunning && this.opts.gameRunning()) return { ok: false, text: 'Close NR2003 first: the game has rend_dxg.dll open.', state: this.state() };
    const f = this.file(), b = path.join(this.gameDir(), BACKUP);
    if (!f || !fs.existsSync(b)) return { ok: false, text: 'There is no ' + BACKUP + ' to restore.', state: this.state() };
    try { this._write(f, fs.readFileSync(b)); } catch (e) { return { ok: false, text: 'Could not restore: ' + e.message, state: this.state() }; }
    this.log('restored rend_dxg.dll from ' + BACKUP);
    const extra = this._syncRaceLab(false);   // brings RaceLab's exe back too when this feature moved it
    if (this.opts.saveConfig) this.opts.saveConfig();
    return { ok: true, text: 'rend_dxg.dll is back to the file from before the first change.' + extra, state: this.state() };
  }
  registerIpc({ ipcMain }) {
    ipcMain.handle('drawcall:state', () => this.state());
    ipcMain.handle('drawcall:set', (e, on) => this.setEnabled(!!on));
    ipcMain.handle('drawcall:restore', () => this.restore());
  }
}

module.exports = { DrawCallService, inspect, apply, SITES, STOCK_SHA, PATCHED_SHA, BACKUP };
