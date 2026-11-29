// AI Ownership for the original AI Enhanced v0_2_2b.exe (the copy All In One NR2003 ships). AI Enhanced keeps no settings file: its modules are
// switched by one byte each, set from its own window or a preset and only ever read by its 25 ms loop (tick, 0x430xxx-0x432xxx: no writes).
// When the AI Ownership window gives an aspect to another app or to NR2003 itself, this holds AI Enhanced's matching module at 0 while it
// runs, so two AI controllers never drive the same thing. When the system goes back to AI Enhanced, a module this switched off is switched on again.
// Every flag is checked first against the instruction that reads it in the exe (cmp byte ptr [flag], 0), so another AI Enhanced build is left alone.
'use strict';

// each module flag, the instruction in AI Enhanced's 25 ms tick that reads it, and the AI Ownership aspect it belongs to
const FLAGS = {
  tandem:       { addr: 0x4e1b60, site: 0x4307e0, name: 'Tandem drafting',       aspect: 'bumpDraft' },
  // v0_2_2b put Single Pack at 0x4e1b61 (its tick calls 0x44f0b0 there); side drafting and pit adjustments moved up one byte. Until 1.0.35
  // this held 0x4e1b61 / 0x4e1b62 as side drafting / pit adjustments, so it switched off the wrong modules.
  singlePack:   { addr: 0x4e1b61, site: 0x431a17, name: 'Single pack',           aspect: 'packStrategy' },
  sideDraft:    { addr: 0x4e1b62, site: 0x431a59, name: 'Side drafting',         aspect: 'sideDraft' },
  pitAdjust:    { addr: 0x4e1b63, site: 0x431a7f, name: 'Pit adjustments',       aspect: 'pitVariation' },
  longRun:      { addr: 0x4e1b64, site: 0x431aac, name: 'Long run spread',       aspect: 'longRun' },
  grip:         { addr: 0x4e1b65, site: 0x431bf2, name: 'Environment grip',      aspect: 'trackGrip' },
  multiGroove:  { addr: 0x4e1b66, site: 0x430b6f, name: 'MultiGroove',           aspect: 'grooves' },
  awareness:    { addr: 0x4e1b67, site: 0x430b78, name: 'Awareness',             aspect: 'awareness' },
  selfSpins:    { addr: 0x4e1b68, site: 0x430b81, name: 'Self spins',            aspect: 'selfSpins' },
  rubber:       { addr: 0x4e1b69, site: 0x431067, name: 'Rubber build-up',       aspect: 'rubber' },
};
const SYSTEMS = {};
for (const [k, f] of Object.entries(FLAGS)) (SYSTEMS[f.aspect] = SYSTEMS[f.aspect] || []).push(k);
const IMAGE_BASE = 0x400000;

class AieOwnership {
  // opts: mem (an ai/memory backend for the AI Enhanced process), ownership() -> { aspect: owner, ... } (racelab/index.js OWNERS), log(text)
  constructor(opts) {
    this.opts = opts;
    this.mem = opts.mem;
    this.pid = 0; this.ok = false;
    this.cleared = new Set();        // modules this switched off in the running AI Enhanced (switched on again when AIE owns them again)
    this.held = [];                  // names of the modules held off on the last tick
    this.note = '';
  }
  log(t) { try { if (this.opts.log) this.opts.log(t); } catch (e) { /* ignore */ } }
  _va(a) { return (this.mem.base || IMAGE_BASE) + (a - IMAGE_BASE); }
  // the exe is the build these addresses come from: each flag's reading instruction holds that flag's address
  _verify() {
    for (const f of Object.values(FLAGS)) {
      const b = this.mem.readBytes(this._va(f.site), 6);
      if (!b || b[0] !== 0x80 || b[1] !== 0x3d || b.readUInt32LE(2) !== this._va(f.addr)) return false;
    }
    return true;
  }
  tick() {
    if (!this.mem.attach()) {
      if (this.pid) { this.pid = 0; this.cleared.clear(); }
      this.held = []; this.note = ''; return this.state();
    }
    if (this.mem.pid !== this.pid) {                   // a new AI Enhanced
      this.pid = this.mem.pid; this.cleared.clear();
      this.ok = this._verify();
      if (!this.ok) { this.note = 'This AI Enhanced build is not the one All In One NR2003 knows, so AI Ownership leaves it alone.'; this.log('[aie-ownership] unknown AI Enhanced build (pid ' + this.pid + '): not touched'); }
      else { this.note = ''; this.log('[aie-ownership] attached to AI Enhanced (pid ' + this.pid + ')'); }
    }
    if (!this.ok) { this.held = []; return this.state(); }
    let own = {};
    try { own = this.opts.ownership() || {}; } catch (e) { own = {}; }
    const held = [];
    for (const [system, keys] of Object.entries(SYSTEMS)) {
      const aieOwns = own[system] === 'aie';
      for (const k of keys) {
        const f = FLAGS[k], a = this._va(f.addr), v = this.mem.readU8(a);
        if (v === null) continue;
        if (!aieOwns) {
          if (v !== 0 && this.mem.writeU8(a, 0)) { this.cleared.add(k); this.log('[aie-ownership] ' + f.name + ' switched off: ' + system + ' belongs to ' + (own[system] || 'NR2003')); }
          if (this.cleared.has(k)) held.push(f.name);
        } else if (this.cleared.has(k)) {
          if (v === 0 && this.mem.writeU8(a, 1)) this.log('[aie-ownership] ' + f.name + ' switched back on: ' + system + ' belongs to AI Enhanced again');
          this.cleared.delete(k);
        }
      }
    }
    this.held = held;
    return this.state();
  }
  state() { return { running: !!this.pid, known: this.ok, held: this.held.slice(), note: this.note }; }
}

module.exports = { AieOwnership, FLAGS, SYSTEMS };
