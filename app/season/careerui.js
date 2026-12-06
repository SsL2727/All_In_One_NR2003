// NR Career UI (by Scott Boyden) compatibility: a season moves between All In One NR2003's Season mode and NR Career UI.
//   toCareerSeasonIni(season, opts)  -> NR2003 season .ini text with the [ Season ] name / numEvents / year that NR Career UI's
//                                       Begin Career reads ([ EventN ] day, month, name, numberOfLaps, trackDirectory)
//   toCareerJson(season, opts)       -> a career save like NR Career UI's Calendar > Save (meta + careerState): the calendar,
//                                       every race's finishing order (results_N rows), pole and most laps led, the points system
//   fromCareerJson(payload)          -> { name, year, driver, system, ruleset, events, races, skipped } for a new season
//   fromCareerSeasonIni(text)        -> { name, year, events } (the schedule only)
// Pure functions: no file access. NR Career UI keeps its data in the browser's localStorage; its save file is the only way in or out.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine'), require('./rules'));
  else root.PSFSeasonCareerUI = factory(root.PSFSeasonEngine, root.PSFSeasonRules);
})(typeof self !== 'undefined' ? self : this, function (Engine, Rules) {
  'use strict';

  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  // NR Career UI's own points systems (its Season Standings dropdown); positions past the end of a table score 1
  const CUI_TABLES = {
    modern: [40].concat(range(35, 1)),                       // "2011-2025": no bonus points
    modern55: [55].concat(range(35, 1)),                     // "Chase" (2026)
    latford: [175, 170, 165, 160, 155, 150, 146, 142, 138, 134, 130, 127, 124, 121, 118, 115, 112, 109, 106, 103, 100, 97, 94, 91, 88, 85, 82, 79,
      76, 73, 70, 67, 64, 61, 58, 55, 52, 49, 46, 43, 40, 37, 34, 31, 28, 25, 20, 15, 10, 8, 6, 4, 2, 1],   // +5 led a lap, +5 most led
  };
  const CUI_BONUS = { modern: [0, 0], modern55: [0, 0], latford: [5, 5] };
  // the All In One points system a NR Career UI one becomes
  const TO_AIO = { modern: 'nascar-2025', modern55: 'nascar-2026', latford: 'nascar-1975' };
  const SCALE_LEN = 60;

  function range(a, b) { const o = []; for (let i = a; i >= b; i--) o.push(i); return o; }
  const str = (v) => (v == null ? '' : String(v));
  const int = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : null; };

  // a season's year: opts.year, a 19xx/20xx in its name, or the year it was made; a schedule that runs past December spans two years
  function seasonYear(season, opts) {
    if (opts && opts.year) return String(opts.year);
    const m = /\b(19|20)\d\d\b/.exec(str(season && season.name));
    const y = m ? Number(m[0]) : (season && season.createdAt ? new Date(season.createdAt).getFullYear() : new Date().getFullYear());
    return wraps(scheduleEvents(season)) ? y + '/' + (y + 1) : String(y);
  }
  function wraps(events) { for (let i = 1; i < events.length; i++) if (events[i].month < events[i - 1].month) return true; return false; }
  function firstYear(year) { const m = /\d{4}/.exec(str(year)); return m ? Number(m[0]) : new Date().getFullYear(); }

  function scheduleEvents(season) { return (season && season.schedule && season.schedule.events) || []; }

  // ── All In One -> NR Career UI season .ini ─────────────────────────────────
  function toCareerSeasonIni(season, opts) {
    const events = scheduleEvents(season);
    if (!events.length) throw new Error('This season has no schedule.');
    const pad = (s) => String(s).padEnd(40);
    const clean = (s) => str(s).replace(/[\r\n;\[\]]/g, ' ').trim();
    const head = ['[ Season ]', pad('name = ' + clean(season.name || 'Season')) + '\t; Name of the season', pad('numEvents = ' + events.length) + '\t; Number of events in the season',
      pad('year = ' + seasonYear(season, opts)) + '\t; Year for the season', ''];
    const body = events.map((e, i) => [
      `[ Event${i + 1} ]`,
      pad('day = ' + (int(e.day) || 1)) + '\t; Day of the event [1-31]',
      pad('month = ' + (int(e.month) || 1)) + '\t; Month of the event [1-12]',
      pad('name = ' + clean(e.name || 'Race ' + (i + 1))) + '\t; Name of the event',
      pad('numberOfLaps = ' + (int(e.laps) || 1)) + '\t; Number of laps for the race session',
      pad('trackDirectory = ' + clean(e.track)) + '\t; Directory for the track data',
      pad('startingGrid = 1') + '\t; Starting grid: grid_2x2_InLinePoleOnLeft',
      '',
    ].join('\r\n'));
    return head.join('\r\n') + '\r\n' + body.join('\r\n');
  }

  // ── NR Career UI season .ini -> All In One schedule ────────────────────────
  function fromCareerSeasonIni(text) {
    const out = { name: '', year: '', events: [] };
    let sec = '', cur = null;
    for (const raw of String(text || '').split(/\r?\n/)) {
      const line = raw.split(';')[0].trim();
      const h = /^\[\s*([^\]]+?)\s*\]$/.exec(line);
      if (h) {
        sec = h[1].toLowerCase();
        cur = /^event\s*\d+$/.test(sec) ? { name: '', track: '', laps: 0, day: 1, month: 1 } : null;
        if (cur) out.events.push(cur);
        continue;
      }
      const eq = line.indexOf('=');
      if (eq < 0) continue;
      const k = line.slice(0, eq).trim().toLowerCase(), v = line.slice(eq + 1).trim().replace(/[^\x20-\x7e]/g, '');
      if (sec === 'season') { if (k === 'name') out.name = v; else if (k === 'year') out.year = v; continue; }
      if (!cur) continue;
      if (k === 'day') cur.day = int(v) || 1;
      else if (k === 'month') cur.month = int(v) || 1;
      else if (k === 'name') cur.name = v;
      else if (k === 'numberoflaps') cur.laps = int(v) || 0;
      else if (k === 'trackdirectory') cur.track = v;
    }
    out.events = out.events.filter(e => e.name || e.track);
    return out;
  }

  // ── points systems ─────────────────────────────────────────────────────────
  // the season's finish points for places 1..60, its lap-led / most-led / pole bonuses
  function aioScale(rules) { const t = []; for (let p = 1; p <= SCALE_LEN; p++) t.push(Engine.finishPoints(p, rules)); return t; }
  function cuiScale(sys) { const t = CUI_TABLES[sys]; const o = []; for (let p = 1; p <= SCALE_LEN; p++) o.push(t[p - 1] != null ? t[p - 1] : 1); return o; }
  const FIELD = 43;   // NR2003's biggest field: tables only have to agree that far
  const same = (a, b) => a.slice(0, FIELD).every((x, i) => x === b[i]);

  // { pointsSystem, customPointsScale, customPointsConfig, lost: [what NR Career UI can't score] }
  function pointsToCareer(ruleset) {
    const r = Rules.normalizeRuleset(ruleset);
    const scale = aioScale(r), led = r.lapLedBonus || 0, most = r.mostLapsLedBonus || 0, pole = r.poleBonus || 0;
    const lost = [];
    if ((r.stage || []).some(x => x > 0)) lost.push('stage points');
    if (r.fastestLapBonus) lost.push('the fastest-lap point');
    if (r.chase && r.chase.enabled) lost.push('the playoffs / Chase (set it up in NR Career UI)');
    for (const sys of Object.keys(CUI_TABLES)) {
      if (!pole && same(scale, cuiScale(sys)) && CUI_BONUS[sys][0] === led && CUI_BONUS[sys][1] === most) return { pointsSystem: sys, customPointsScale: '', customPointsConfig: '', lost };
    }
    return { pointsSystem: 'custom', customPointsScale: JSON.stringify(scale), customPointsConfig: JSON.stringify({ lapLedBonusPts: led, mostLedBonusPts: most, poleBonusPts: pole }), lost };
  }

  // NR Career UI's points -> an All In One ruleset (cup structure); custom keeps its table and bonuses
  function pointsFromCareer(cs) {
    const sys = str(cs && cs.pointsSystem) || 'modern';
    if (TO_AIO[sys]) return { system: TO_AIO[sys], ruleset: null };
    let scale = null, cfg = {};
    try { scale = JSON.parse(cs.customPointsScale || 'null'); } catch (e) { scale = null; }
    try { cfg = JSON.parse(cs.customPointsConfig || '{}') || {}; } catch (e) { cfg = {}; }
    if (!Array.isArray(scale) || !scale.length) scale = Array.from({ length: SCALE_LEN }, (_, i) => Math.max(50 - i, 1));   // its default custom scale
    const r = Rules.buildRuleset('cup', 'nascar-2025');
    r.finish = { table: scale.map(n => Number(n) || 0), beyond: 1 };
    r.stage = [];
    r.fastestLapBonus = 0;
    r.lapLedBonus = Number(cfg.lapLedBonusPts) || 0;
    r.mostLapsLedBonus = Number(cfg.mostLedBonusPts) || 0;
    r.poleBonus = Number(cfg.poleBonusPts) || 0;
    r.chase = Object.assign({}, r.chase, { enabled: false });
    r.chaseRaces = 0;
    r.name = 'NR Career UI custom points';
    return { system: 'nascar-2025', ruleset: r };
  }

  // ── All In One -> NR Career UI career save ─────────────────────────────────
  const cap = (s) => { s = str(s); return s ? s[0].toUpperCase() + s.slice(1) : 'Running'; };
  function dateText(month, day, year) { return `${MONTHS[month - 1]} ${day}, ${year}`; }

  // opts: { driver (your name in NR2003's results), year }
  function toCareerJson(season, opts) {
    opts = opts || {};
    const events = scheduleEvents(season), races = (season && season.races) || [];
    const done = (season && season.baseline && season.baseline.racesRun) || 0;
    if (!events.length && !races.length) throw new Error('This season has no schedule and no races.');
    const year = seasonYear(season, opts), y0 = firstYear(year), multi = /\//.test(year);
    const notes = [];
    if (done) notes.push(`the ${done} race(s) in the imported AutoStages totals (they have no per-race results)`);

    // the calendar: the schedule, or one event per race when there is none
    let cal;
    if (events.length) {
      let yi = 0;
      cal = events.map((e, i) => {
        if (multi && i && e.month < events[i - 1].month) yi = 1;
        const m = int(e.month) || 1, d = int(e.day) || 1;
        return { name: str(e.name) || 'Race ' + (i + 1), date: dateText(m, d, y0 + yi), dateObj: new Date(Date.UTC(y0 + yi, m - 1, d, 12)).toISOString(), isExhibition: !!e.kind };
      });
    } else {
      cal = races.map((r, i) => {
        const dt = r.date ? new Date(r.date) : new Date(Date.UTC(y0, 1, 15 + i * 7));
        return { name: str(r.eventName || r.track) || 'Race ' + (i + 1), date: dateText(dt.getUTCMonth() + 1, dt.getUTCDate(), dt.getUTCFullYear()), dateObj: dt.toISOString(), isExhibition: !!r.exhibition };
      });
    }
    // races beyond the schedule still go over, after it
    for (let i = cal.length; i < done + races.length; i++) {
      const r = races[i - done] || {};
      const dt = r.date ? new Date(r.date) : new Date();
      cal.push({ name: str(r.eventName || r.track) || 'Race ' + (i + 1), date: dateText(dt.getUTCMonth() + 1, dt.getUTCDate(), dt.getUTCFullYear()), dateObj: dt.toISOString(), isExhibition: !!r.exhibition });
    }

    const perEvent = { results: {}, race: {}, pole: {}, led: {} };
    const me = Engine.keyOf(opts.driver || '');
    races.forEach((r, ri) => {
      const n = String(done + ri);
      const rows = (r.entries || []).slice().sort((a, b) => (a.finish || 0) - (b.finish || 0)).map((e, i) => ({
        pos: String(e.finish > 0 ? e.finish : i + 1), start: e.startPos > 0 ? String(e.startPos) : '', car: str(e.number), name: Engine.normName(e.name),
        laps: e.lapsCompleted >= 0 ? String(e.lapsCompleted) : '', lapsLed: Number(e.ledLaps) || 0, status: cap(e.status), winnings: 0,
      }));
      perEvent.results[n] = rows;
      const pole = rows.find(x => x.start === '1');
      if (pole) perEvent.pole[n] = { name: pole.name, time: '' };
      const top = rows.reduce((b, x) => (x.lapsLed > (b ? b.lapsLed : 0) ? x : b), null);
      if (top) perEvent.led[n] = { name: top.name, lapsLed: top.lapsLed };
      const mine = me && rows.find(x => Engine.keyOf(x.name) === me);
      if (mine) perEvent.race[n] = { position: mine.pos, start: mine.start, name: mine.name, car: mine.car, laps: mine.laps };
    });

    const pts = pointsToCareer(season.ruleset || Rules.buildRuleset(season.series || 'cup'));
    const savedAt = new Date().toISOString();
    const driver = str(opts.driver);
    const exhibitions = cal.filter(e => e.isExhibition);
    const careerState = {
      meta: { schema: 1, savedAt, app: 'NR2003 Career UI' },
      seasonYear: year, userDriverName: driver,
      pointsSystem: pts.pointsSystem, customPointsScale: pts.customPointsScale, customPointsConfig: pts.customPointsConfig, winZeroOverrides: '',
      uiAccentBase: '', uiFontSize: '', uiFontFamily: '', uiTheme: '', uiItalic: '', uiGlow: '',
      events: cal, exhibitions, teamStats: {}, driverCareerData: {}, allTimeWinsHTML: '', winsAgeHeaderLabel_v1: '', winsFilter: '', seasonRaceLabels: '[]',
      // NR Career UI writes these raw keys back last when it loads a save: keep them in step with the data above
      legacyKV: { seasonName: str(season.name), seasonYear: year, savedEvents: JSON.stringify(cal), savedExhibitions: JSON.stringify(exhibitions), pointsSystem: pts.pointsSystem },
      overridesByKey: {},
      perEvent,
    };
    if (driver) Object.assign(careerState.legacyKV, { userDriverName: driver, savedDriver: driver });
    return {
      payload: {
        meta: { exportedAt: savedAt, app: 'NR2003 Career UI', seasonYear: year, userDriverName: driver, activeProfileId: '', source: 'All In One NR2003' },
        careerState, ratingsState: null,
      },
      lost: pts.lost.concat(notes), races: races.length, events: cal.length,
    };
  }

  // ── NR Career UI career save -> All In One season ──────────────────────────
  function parseDate(s) {
    const m = /^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/.exec(str(s).trim());
    if (m) { const mi = MONTHS.findIndex(x => x.toLowerCase() === m[1].toLowerCase()); if (mi >= 0) return { month: mi + 1, day: Number(m[2]), year: Number(m[3]) }; }
    const d = new Date(s);
    return isNaN(d) ? null : { month: d.getMonth() + 1, day: d.getDate(), year: d.getFullYear() };
  }
  const isDnfText = (s) => { const t = str(s).toLowerCase(); return t && t !== 'running' && t !== 'run' && t !== 'finished'; };

  function fromCareerJson(payload) {
    if (typeof payload === 'string') payload = JSON.parse(payload);
    let cs = payload && payload.careerState;
    if (typeof cs === 'string') cs = JSON.parse(cs);
    if (!cs && payload && payload.data && payload.data.careerState_v1) cs = JSON.parse(payload.data.careerState_v1);
    if (!cs || typeof cs !== 'object') throw new Error('That is not an NR Career UI career save (no careerState).');
    const lkv = cs.legacyKV || {};
    let cal = Array.isArray(cs.events) && cs.events.length ? cs.events : null;
    if (!cal) { try { cal = JSON.parse(lkv.savedEvents || '[]'); } catch (e) { cal = []; } }
    const per = cs.perEvent || {};
    const results = per.results || {}, poles = per.pole || {};
    const year = str(cs.seasonYear || (payload.meta && payload.meta.seasonYear));
    const name = str(lkv.seasonName) || (year ? year + ' NR Career UI' : 'NR Career UI season');
    const skipped = [];
    const events = [], races = [];
    let gap = false;
    cal.forEach((ev, i) => {
      if (!ev) return;
      const d = parseDate(ev.date || ev.dateObj) || { month: 1, day: 1, year: firstYear(year) };
      const rows = Array.isArray(results[i]) ? results[i] : null;
      if (ev.isExhibition) { if (rows && rows.length) skipped.push(`exhibition "${ev.name}" (All In One counts exhibitions by kind; add it in the schedule)`); return; }
      events.push({ name: str(ev.name) || 'Race ' + (events.length + 1), track: '', laps: 0, day: d.day, month: d.month });
      if (!rows || rows.length < 2) { gap = true; return; }
      if (gap) { skipped.push(`results of "${ev.name}" (an earlier race has none, and All In One scores races in order)`); return; }
      const seen = new Set();
      const entries = [];
      rows.slice().sort((a, b) => (int(a.pos) || 999) - (int(b.pos) || 999)).forEach(r => {
        const nm = Engine.normName(r.name), key = Engine.keyOf(nm);
        if (!key || seen.has(key)) return;
        seen.add(key);
        const e = { key, name: nm, number: str(r.car).replace(/^#/, ''), finish: entries.length + 1, status: isDnfText(r.status) ? str(r.status) : 'running', ledLaps: int(r.lapsLed) || 0 };
        if (int(r.start) > 0) e.startPos = int(r.start);
        if (int(r.laps) >= 0) e.lapsCompleted = int(r.laps);
        entries.push(e);
      });
      const pole = poles[i] && poles[i].name ? Engine.keyOf(poles[i].name) : '';
      if (pole && !entries.some(e => e.startPos > 0)) { const p = entries.find(e => e.key === pole); if (p) p.startPos = 1; }
      races.push({ track: str(ev.name), trackName: str(ev.name), date: new Date(Date.UTC(d.year, d.month - 1, d.day, 12)).toISOString(), entries, stages: [], source: 'nr-career-ui' });
    });
    const pts = pointsFromCareer(cs);
    return { name, year, driver: str(cs.userDriverName || (payload.meta && payload.meta.userDriverName)), system: pts.system, ruleset: pts.ruleset, events, races, skipped };
  }

  return { toCareerSeasonIni, toCareerJson, fromCareerJson, fromCareerSeasonIni, pointsToCareer, pointsFromCareer, seasonYear };
});
