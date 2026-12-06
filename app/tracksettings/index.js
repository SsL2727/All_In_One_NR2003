// Settings for each track. A set is saved under the track's folder name (tracks\<folder>, e.g. daytona_bbmc_2020), so two versions of one
// track keep their own settings. When NR2003 loads a track folder that has a set, the general settings are put aside (kept in the config,
// so a crash cannot lose them) and the track's set is loaded through each part's own setter, the same way the pages change them. When the
// game leaves that track or closes, the general settings come back. Changes made while a track's set is loaded are kept in that set unless
// "keep changes" is switched off.
//
// Sections are given by main.js: { key: { label, get() -> plain object, apply(obj), live?: bool, note? } }. get() returns only the values
// that belong in a per-track set (no master switches, paths, ports or window positions).
'use strict';

const clone = (v) => JSON.parse(JSON.stringify(v === undefined ? null : v));
// the track folder name as NR2003 holds it (tracks\<name>); compared without case
const FORMAT = 'aio-track-settings';
const keyOf = (name) => String(name || '').trim().toLowerCase();
const NAME_OK = /^[^\\/:*?"<>|\x00-\x1f]{1,64}$/;

class TrackSettings {
  // opts: getConfig, saveConfig, sections, trackName() -> folder name or '' (no game / no track), log
  constructor(opts) {
    this.opts = opts;
    this.sections = opts.sections || {};
    // the folder NR2003 has loaded now ('' = none). null = not checked yet: the first tick always reconciles, so a set left active by a
    // crash or by quitting at a track is put back to the general settings when All In One NR2003 starts again without that track loaded
    this.track = null;
    this.note = '';
    this.entry = null;        // the settings as they were when the loaded track came in (general ones, unless its own set loaded)
  }
  log(t) { try { if (this.opts.log) this.opts.log('[track settings] ' + t); } catch (e) { /* ignore */ } }
  cfg() {
    const c = this.opts.getConfig();
    if (!c.trackSettings || typeof c.trackSettings !== 'object') c.trackSettings = {};
    const t = c.trackSettings;
    if (typeof t.auto !== 'boolean') t.auto = true;
    if (typeof t.keepChanges !== 'boolean') t.keepChanges = true;
    if (!t.tracks || typeof t.tracks !== 'object') t.tracks = {};
    if (!('active' in t)) t.active = '';      // the track whose set is loaded now ('' = the general settings)
    if (!('base' in t)) t.base = null;        // the general settings, while a track's set is loaded
    return t;
  }
  _save() { try { this.opts.saveConfig(); } catch (e) { /* the next save */ } }
  // every section's setter saves the config: inside a batch those saves become one write
  _batch(fn) { return this.opts.batch ? this.opts.batch(fn) : fn(); }
  snapshot() {
    const out = {};
    for (const [k, s] of Object.entries(this.sections)) { try { out[k] = clone(s.get()); } catch (e) { this.log('could not read ' + k + ': ' + e.message); } }
    return out;
  }
  _apply(data, why) {
    const done = [], failed = [];
    for (const [k, s] of Object.entries(this.sections)) {
      if (!data || !(k in data) || data[k] == null) continue;
      try { s.apply(clone(data[k])); done.push(k); } catch (e) { failed.push(k); this.log('could not load ' + k + ': ' + e.message); }
    }
    this.log(why + ': ' + (done.length ? done.join(', ') : 'nothing') + (failed.length ? ' (failed: ' + failed.join(', ') + ')' : ''));
    return { done, failed };
  }
  // the track's set is loaded: put the general settings aside first (once)
  // `prior` (1.0.89): the settings as they were on the track being left, taken before the track changed. On a track change the
  // other apps react first (AI Enhanced loads the new track's preset at once), so a snapshot taken now would save the new track's
  // values as the old track's set or as the general settings.
  _enter(key, prior) {
    const t = this.cfg(), set = t.tracks[key];
    if (!set) return;
    this._batch(() => {
      if (!t.active) t.base = clone(prior || this.snapshot());
      else if (t.active !== key && t.keepChanges && t.tracks[t.active]) t.tracks[t.active].data = clone(prior || this.snapshot());
      this._apply(set.data, 'loaded the settings saved for ' + set.name);
      t.active = key; this._save();
    });
  }
  // back to the general settings
  _leave(why, prior) {
    const t = this.cfg();
    if (!t.active) return;
    if (t.keepChanges && t.tracks[t.active]) { t.tracks[t.active].data = clone(prior || this.snapshot()); t.tracks[t.active].savedAt = new Date().toISOString(); }
    const name = (t.tracks[t.active] && t.tracks[t.active].name) || t.active;
    this._batch(() => {
      if (t.base) this._apply(t.base, 'general settings back (' + why + ', left ' + name + ')');
      t.active = ''; t.base = null; this._save();
    });
  }
  tick() {
    let name = '';
    try { name = this.opts.trackName() || ''; } catch (e) { name = ''; }
    const key = keyOf(name), t = this.cfg();
    if (this.track !== null && key === keyOf(this.track)) {
      // Keep the live track set current as settings are changed. Previously a
      // track's snapshot was refreshed only when leaving it, so closing AIO
      // or restarting NR2003 at the same track restored the older saved values.
      if (key && t.auto && t.keepChanges && t.active === key && t.tracks[key]) {
        const current = this.snapshot();
        this._live = current;
        if (JSON.stringify(current) !== JSON.stringify(t.tracks[key].data)) {
          t.tracks[key].data = current;
          t.tracks[key].savedAt = new Date().toISOString();
          this._save();
          this.log('kept setting changes for ' + t.tracks[key].name);
        }
      } else if (t.auto) this._live = this.snapshot();
      return this.state();
    }
    // the settings from before the change (null at the first look, when nothing has reacted to a change yet)
    const prior = this.track !== null && this._live ? this._live : null;
    this._live = null;
    this.track = name;
    if (key && t.lastTrack !== name) { t.lastTrack = name; this._save(); }   // offered first on the page while NR2003 is closed
    if (key) this.log('track loaded: ' + name + (t.tracks[key] ? ' (has saved settings)' : ''));
    if (!t.auto) { this.entry = key ? this.snapshot() : null; return this.state(); }
    if (key && t.tracks[key]) this._enter(key, prior);
    else if (t.active) this._leave(key ? 'a track without its own settings' : 'no track loaded', prior);
    this.entry = key && !t.active ? this.snapshot() : null;
    return this.state();
  }
  // ── what the page does ──
  // save the current settings for a track (the loaded one when name is empty)
  saveFor(name) {
    const n = String(name || this.track || '').trim();
    if (!n || !NAME_OK.test(n)) return { ok: false, message: 'No track is loaded. Load the track in NR2003 first, or type its folder name.' };
    const key = keyOf(n), t = this.cfg(), had = !!t.tracks[key];
    t.tracks[key] = { name: (t.tracks[key] && t.tracks[key].name) || n, savedAt: new Date().toISOString(), data: this.snapshot() };
    // saved while at that track with the general settings showing: from now on they are that track's, and the general settings are the
    // ones in use when the track loaded (so what was tuned here stays with this track)
    if (t.auto && !t.active && key === keyOf(this.track)) { t.base = clone(this.entry || t.tracks[key].data); t.active = key; }
    this._save();
    this.log((had ? 'updated' : 'saved') + ' the settings for ' + t.tracks[key].name);
    return { ok: true, message: (had ? 'Updated' : 'Saved') + ' the settings for ' + t.tracks[key].name + '.', state: this.state() };
  }
  // load a track's set now (also without NR2003 running), or go back to the general settings with name ''
  load(name) {
    const key = keyOf(name), t = this.cfg();
    if (!key) { if (!t.active) return { ok: true, message: 'The general settings are already loaded.', state: this.state() }; this._leave('chosen on the page'); return { ok: true, message: 'The general settings are back.', state: this.state() }; }
    if (!t.tracks[key]) return { ok: false, message: 'No settings are saved for ' + name + '.', state: this.state() };
    this._enter(key);
    return { ok: true, message: 'Loaded the settings for ' + t.tracks[key].name + '.', state: this.state() };
  }
  // copy a saved set to another folder (a new version of a track starts from an older one's settings); the copy is not loaded
  copy(from, to) {
    const src = keyOf(from), n = String(to || '').trim(), dst = keyOf(n), t = this.cfg();
    if (!t.tracks[src]) return { ok: false, message: 'Nothing saved for ' + from + '.', state: this.state() };
    if (!n || !NAME_OK.test(n)) return { ok: false, message: 'Type the folder name to copy to in the box first.', state: this.state() };
    if (dst === src) return { ok: false, message: 'That is the same track folder.', state: this.state() };
    const had = !!t.tracks[dst];
    // the set in use is copied as it is now (its saved copy may be older when changes go into it)
    const data = t.active === src && t.keepChanges ? this.snapshot() : clone(t.tracks[src].data);
    t.tracks[dst] = { name: had ? t.tracks[dst].name : n, savedAt: new Date().toISOString(), data, copiedFrom: t.tracks[src].name };
    // copied onto the set in use: load it now
    if (t.active === dst) this._batch(() => { this._apply(data, 'loaded the settings copied from ' + t.tracks[src].name); this._save(); });
    else this._save();
    this.log('copied the settings for ' + t.tracks[src].name + ' to ' + t.tracks[dst].name);
    return { ok: true, message: (had ? 'Replaced the settings for ' : 'Copied to ') + t.tracks[dst].name + '.', state: this.state() };
  }
  remove(name) {
    const key = keyOf(name), t = this.cfg();
    if (!t.tracks[key]) return { ok: false, message: 'Nothing saved for ' + name + '.', state: this.state() };
    const n = t.tracks[key].name;
    if (t.active === key) { const keep = t.keepChanges; t.keepChanges = false; this._leave('its settings were deleted'); t.keepChanges = keep; }
    delete t.tracks[key]; this._save();
    this.log('deleted the settings for ' + n);
    return { ok: true, message: 'Deleted the settings for ' + n + '.', state: this.state() };
  }
  // a saved set as a file to share: only the per-track values the sections give (no paths, ports or window positions)
  exportSet(name) {
    const key = keyOf(name), t = this.cfg(), v = t.tracks[key];
    if (!v) return { ok: false, message: 'Nothing saved for ' + name + '.' };
    // the set in use is exported as it is now (its saved copy may be older when changes go into it)
    const data = t.active === key && t.keepChanges ? this.snapshot() : clone(v.data);
    return { ok: true, file: { format: FORMAT, version: 1, track: v.name || key, savedAt: v.savedAt || '', exportedAt: new Date().toISOString(), sections: Object.keys(data || {}), data } };
  }
  // a shared file saved as a track's set (under the folder name in it, or `as`); loaded at once when that track's set is in use
  importSet(file, as) {
    if (!file || typeof file !== 'object' || file.format !== FORMAT || !file.data || typeof file.data !== 'object') return { ok: false, message: 'That is not an All In One NR2003 track settings file.' };
    const n = String(as || file.track || '').trim();
    if (!n || !NAME_OK.test(n)) return { ok: false, message: 'The file has no usable track folder name.' };
    const data = {}, skipped = [];
    for (const [k, v] of Object.entries(file.data)) { if (k in this.sections && v != null && typeof v === 'object') data[k] = clone(v); else skipped.push(k); }
    if (!Object.keys(data).length) return { ok: false, message: 'Nothing in that file is a setting this version of All In One NR2003 knows.' };
    const key = keyOf(n), t = this.cfg(), had = !!t.tracks[key];
    t.tracks[key] = { name: had ? t.tracks[key].name : n, savedAt: new Date().toISOString(), data, importedFrom: file.exportedAt || '' };
    if (t.active === key) this._batch(() => { this._apply(data, 'loaded the imported settings for ' + n); this._save(); });
    else this._save();
    this.log((had ? 'replaced' : 'imported') + ' the settings for ' + n + ' from a shared file' + (skipped.length ? ' (not known here: ' + skipped.join(', ') + ')' : ''));
    return { ok: true, message: (had ? 'Replaced the settings for ' : 'Imported the settings for ') + n + '.' + (skipped.length ? ' Not known in this version, left out: ' + skipped.join(', ') + '.' : ''), state: this.state() };
  }
  set(p) {
    const t = this.cfg();
    if (p && typeof p.auto === 'boolean') { t.auto = p.auto; if (!p.auto && t.active) this._leave('switched off'); }
    if (p && typeof p.keepChanges === 'boolean') t.keepChanges = p.keepChanges;
    this._save();
    if (t.auto) { this.track = null; this.tick(); }   // switched on at a track that has a set: load it now
    return this.state();
  }
  // the track folders in NR2003's tracks folder (opts.listTracks), looked up again at most once a minute
  folders() {
    const now = Date.now();
    if (!this._folders || now - this._foldersAt > 60000) {
      this._foldersAt = now;
      try { this._folders = (this.opts.listTracks ? this.opts.listTracks() : []).filter((n) => NAME_OK.test(n)).sort((a, b) => a.localeCompare(b)); } catch (e) { this._folders = []; }
    }
    return this._folders;
  }
  state() {
    const t = this.cfg();
    const sections = Object.entries(this.sections).map(([k, s]) => ({ key: k, label: s.label, live: s.live !== false, note: s.note || '' }));
    const tracks = Object.entries(t.tracks).map(([key, v]) => ({ key, name: v.name || key, savedAt: v.savedAt || '', sections: Object.keys(v.data || {}) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return { auto: t.auto, keepChanges: t.keepChanges, track: this.track || '', lastTrack: t.lastTrack || '', folders: this.folders(), trackKey: keyOf(this.track), active: t.active, activeName: t.active && t.tracks[t.active] ? t.tracks[t.active].name : '', tracks, sections };
  }
}

module.exports = { TrackSettings, keyOf };
