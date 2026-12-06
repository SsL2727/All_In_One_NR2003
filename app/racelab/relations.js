// RaceLab's allies and rivals, in the shape All In One NR2003 already uses for AIMOD's racing intensity & rivals, so they reach the same places:
// the TV director (rival battles worth more, the battle label, the driver's story line), the rivals card in the graphics window, and the
// Season Tracker (the race's feuds saved with a counted race).
//
// RaceLab keeps them in RaceLabV2Relationships.ini, one section per driver pair:
//   DriverA=alex_bowman  DriverB=kyle_larson  ScoreAToB=-52.000 (how A sees B)  ScoreBToA=12.000  SameTeam=0  PositiveEvents  NegativeEvents
// A driver id is the driver's name in lower case with '_' between words ("Ricky Stenhouse Jr." -> ricky_stenhouse_jr).
// Its thresholds (SpinMod.log [RivalrySystem]): ally >= 40, trusted >= 70, rival <= -40, contact <= -60, intense <= -80; the rival ones are
// RivalThreshold / ContactRivalThreshold / IntenseRivalThreshold in SpinMod.ini [RivalrySystem].
// Live events are in SpinMod.log: [RivalryEvent] scope=AI-AI event=CONTACT|SPIN|WRECK|BLOCK|DRAFT-HELP|TEAM-BETRAYAL actor=<id> target=<id> ...
'use strict';

const fs = require('fs');
const path = require('path');

const ALLY = 40, TRUSTED = 70;
const ONSCREEN_M = 30;               // AIMOD's ONSCREEN_M: the card shows only for a car this close to the TV car, with no car between them
const NEGATIVE = new Set(['CONTACT', 'SPIN', 'WRECK', 'BLOCK', 'TEAM-BETRAYAL']);
const POSITIVE = new Set(['DRAFT-HELP', 'BUMP-DRAFT-HELP', 'LANE-HELP', 'CLEAN-RACING']);
const STORE_VERSION = 1;
const MAX_EVENT_KEYS = 15000;
const clampScore = value => Math.max(-100, Math.min(100, Number(value) || 0));
const pairKey = (a, b) => [String(a).toLowerCase(), String(b).toLowerCase()].sort().join('|');

function driverId(first, last) {
  return (String(first || '') + ' ' + String(last || '')).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

// RaceLabV2Relationships.ini -> [{ a, b, ab, ba, sameTeam, pos, neg }]
function parseRelationships(text) {
  const out = [];
  let cur = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === ';') continue;
    if (line[0] === '[') { cur = { a: '', b: '', ab: 0, ba: 0, sameTeam: false, pos: 0, neg: 0 }; out.push(cur); continue; }
    if (!cur) continue;
    const eq = line.indexOf('='); if (eq < 0) continue;
    const k = line.slice(0, eq).trim(), v = line.slice(eq + 1).trim();
    if (k === 'DriverA') cur.a = v.toLowerCase(); else if (k === 'DriverB') cur.b = v.toLowerCase();
    else if (k === 'ScoreAToB') cur.ab = Number(v) || 0; else if (k === 'ScoreBToA') cur.ba = Number(v) || 0;
    else if (k === 'SameTeam') cur.sameTeam = v === '1'; else if (k === 'PositiveEvents') cur.pos = Number(v) || 0; else if (k === 'NegativeEvents') cur.neg = Number(v) || 0;
  }
  return out.filter(p => p.a && p.b);
}

// SpinMod.log lines -> relationship events, including the score delta RaceLab logged for this event.
function parseEvents(text) {
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const marker = line.indexOf('[RivalryEvent]');
    if (marker < 0) continue;
    const body = line.slice(marker + '[RivalryEvent]'.length);
    const fields = {};
    for (const m of body.matchAll(/(?:^|\s)(scope|event|source|actor|target|severityX100|confidenceX100|instantRival|persistent)=([^\s]+)/g)) {
      fields[m[1]] = m[2].replace(/[.]$/, '');
    }
    if (!fields.event || !fields.actor || !fields.target) continue;
    const scores = {};
    for (const side of ['actor', 'target']) {
      const m = new RegExp(side + 'Score=\\[before:(-?\\d+(?:\\.\\d+)?) after:(-?\\d+(?:\\.\\d+)?)\\]').exec(body);
      if (m) {
        scores[side + 'ScoreBefore'] = Number(m[1]);
        scores[side + 'ScoreAfter'] = Number(m[2]);
        scores[side + 'ScoreDeltaLogged'] = Number(m[2]) - Number(m[1]);
      }
    }
    const num = (v) => v != null && Number.isFinite(Number(v)) ? Number(v) : null;
    out.push(Object.assign({
      t: line.slice(0, marker).trim(), event: fields.event,
      actor: fields.actor.toLowerCase(), target: fields.target.toLowerCase(),
      scope: fields.scope || '', source: fields.source || '',
      severity: num(fields.severityX100) == null ? null : num(fields.severityX100) / 100,
      confidence: num(fields.confidenceX100) == null ? null : num(fields.confidenceX100) / 100,
      instantRival: num(fields.instantRival) === 1,
      persistent: num(fields.persistent) === 1,
    }, scores));
  }
  return out;
}

// AIO-owned mirror of RaceLab's relationship ledger. This lets AIO retain the
// supported pair scores after the RaceLab folder is moved or removed. Imported
// scores and event deltas are taken only from RaceLab's own files/log fields;
// this class does not guess missing scoring rules or generate race events.
class NativeRelationshipStore {
  constructor(file, opts = {}) {
    this.file = path.resolve(String(file || ''));
    this.log = typeof opts.log === 'function' ? opts.log : () => {};
    this.data = { version: STORE_VERSION, pairs: {}, eventKeys: [], importedFrom: null, updatedAt: '' };
    this.seen = new Set();
    this.load();
  }
  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (raw && raw.version === STORE_VERSION && raw.pairs && typeof raw.pairs === 'object') {
        this.data.pairs = {};
        for (const [key, value] of Object.entries(raw.pairs)) {
          if (!value || !/^[a-z0-9_]{1,80}\|[a-z0-9_]{1,80}$/.test(key)) continue;
          const a = String(value.a || '').toLowerCase(), b = String(value.b || '').toLowerCase();
          if (!a || !b || a === b || pairKey(a, b) !== key) continue;
          this.data.pairs[key] = {
            a, b, ab: clampScore(value.ab), ba: clampScore(value.ba), sameTeam: value.sameTeam === true,
            pos: Math.max(0, Math.floor(Number(value.pos) || 0)), neg: Math.max(0, Math.floor(Number(value.neg) || 0)),
            events: value.events && typeof value.events === 'object' ? value.events : {},
          };
        }
        this.data.importedFrom = typeof raw.importedFrom === 'string' ? raw.importedFrom : null;
        this.data.updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : '';
        this.data.eventKeys = Array.isArray(raw.eventKeys) ? raw.eventKeys.filter(k => typeof k === 'string').slice(-MAX_EVENT_KEYS) : [];
        this.seen = new Set(this.data.eventKeys);
      }
    } catch (e) { if (e.code !== 'ENOENT') this.log('could not load AIO relationship copy: ' + e.message); }
  }
  _save() {
    if (!this.file) return false;
    const tmp = this.file + '.tmp-' + process.pid;
    try {
      this.data.updatedAt = new Date().toISOString();
      this.data.eventKeys = this.data.eventKeys.slice(-MAX_EVENT_KEYS);
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2) + '\n', 'utf8');
      fs.renameSync(tmp, this.file);
      return true;
    } catch (e) {
      try { fs.unlinkSync(tmp); } catch (_) { /* best effort */ }
      this.log('could not save AIO relationship copy: ' + e.message);
      return false;
    }
  }
  importSnapshot(pairs, sourceKey) {
    const source = String(sourceKey || 'RaceLab relationship file');
    if (source === this.data.importedFrom) return { imported: 0, unchanged: true };
    let imported = 0;
    for (const p of pairs || []) {
      const a = String(p && p.a || '').toLowerCase(), b = String(p && p.b || '').toLowerCase();
      if (!/^[a-z0-9_]{1,80}$/.test(a) || !/^[a-z0-9_]{1,80}$/.test(b) || a === b) continue;
      const key = pairKey(a, b), forward = a === key.split('|')[0];
      const previous = this.data.pairs[key] || { a: key.split('|')[0], b: key.split('|')[1], ab: 0, ba: 0, sameTeam: false, pos: 0, neg: 0, events: {} };
      const importedPair = {
        a: key.split('|')[0], b: key.split('|')[1],
        ab: clampScore(forward ? p.ab : p.ba), ba: clampScore(forward ? p.ba : p.ab),
        sameTeam: p.sameTeam === true, pos: Math.max(0, Math.floor(Number(p.pos) || 0)),
        neg: Math.max(0, Math.floor(Number(p.neg) || 0)), events: previous.events || {},
      };
      this.data.pairs[key] = importedPair;
      imported++;
    }
    this.data.importedFrom = source;
    this._save();
    return { imported, unchanged: false };
  }
  _eventKey(event) {
    return [event.t || '', event.scope || '', event.event || '', event.source || '', event.actor || '', event.target || '',
      event.actorScoreBefore, event.actorScoreAfter, event.targetScoreBefore, event.targetScoreAfter,
      event.severity, event.confidence, event.instantRival ? 1 : 0].join('|');
  }
  applyEvents(events, opts = {}) {
    const countEvents = opts.countEvents !== false;
    let applied = 0, changed = false;
    for (const e of events || []) {
      const actor = String(e && e.actor || '').toLowerCase(), target = String(e && e.target || '').toLowerCase();
      if (!/^[a-z0-9_]{1,80}$/.test(actor) || !/^[a-z0-9_]{1,80}$/.test(target) || actor === target) continue;
      const eventId = this._eventKey(e);
      if (this.seen.has(eventId)) continue;
      this.seen.add(eventId); this.data.eventKeys.push(eventId); applied++; changed = true;
      const key = pairKey(actor, target), first = key.split('|')[0];
      const p = this.data.pairs[key] || (this.data.pairs[key] = { a: first, b: key.split('|')[1], ab: 0, ba: 0, sameTeam: false, pos: 0, neg: 0, events: {} });
      const type = String(e.event || '').toUpperCase();
      if (countEvents) {
        p.events[type] = Math.max(0, Math.floor(Number(p.events[type]) || 0)) + 1;
        if (POSITIVE.has(type)) p.pos++;
        if (NEGATIVE.has(type)) p.neg++;
      }
      if (e.persistent === true) {
        const actorDelta = Number(e.actorScoreDeltaLogged), targetDelta = Number(e.targetScoreDeltaLogged);
        const actorAfter = Number(e.actorScoreAfter), targetAfter = Number(e.targetScoreAfter);
        if (Number.isFinite(actorDelta)) {
          if (actor === p.a) p.ab = clampScore(Number.isFinite(actorAfter) ? actorAfter : p.ab + actorDelta);
          else p.ba = clampScore(Number.isFinite(actorAfter) ? actorAfter : p.ba + actorDelta);
        }
        if (Number.isFinite(targetDelta)) {
          if (target === p.a) p.ab = clampScore(Number.isFinite(targetAfter) ? targetAfter : p.ab + targetDelta);
          else p.ba = clampScore(Number.isFinite(targetAfter) ? targetAfter : p.ba + targetDelta);
        }
      }
    }
    if (this.data.eventKeys.length > MAX_EVENT_KEYS) {
      this.data.eventKeys = this.data.eventKeys.slice(-MAX_EVENT_KEYS);
      this.seen = new Set(this.data.eventKeys);
    }
    if (changed) this._save();
    return { applied, pairs: Object.keys(this.data.pairs).length };
  }
  pairs() { return Object.values(this.data.pairs).map(p => Object.assign({}, p)); }
  summary() {
    let positive = 0, negative = 0;
    for (const p of Object.values(this.data.pairs)) { positive += p.pos; negative += p.neg; }
    return { path: this.file, pairs: Object.keys(this.data.pairs).length, positiveEvents: positive, negativeEvents: negative,
      importedFrom: this.data.importedFrom, updatedAt: this.data.updatedAt };
  }
}

// the rivalries / alliances among the cars of this race.
// cars: [{ num, first, last }]; th: { rival, contact, intense } (RaceLab's, negative)
// -> { rivals: [{ a, b, level 1-3, holder (car number holding a one-way grudge) | null, kind }], allies: [{ a, b, trusted, team }] }
function forField(pairs, cars, th) {
  const T = Object.assign({ rival: -40, contact: -60, intense: -80 }, th || {});
  const byId = new Map();
  for (const c of cars || []) { const id = driverId(c.first, c.last); if (id && c.num != null && !byId.has(id)) byId.set(id, Number(c.num)); }
  const rivals = [], allies = [];
  for (const p of pairs || []) {
    const A = byId.get(p.a), B = byId.get(p.b);
    if (A == null || B == null || A === B) continue;
    const low = Math.min(p.ab, p.ba);
    if (low <= T.rival) {
      const level = low <= T.intense ? 3 : low <= T.contact ? 2 : 1;
      const aBad = p.ab <= T.rival, bBad = p.ba <= T.rival;
      const holder = aBad && !bBad ? A : bBad && !aBad ? B : null;        // only one of them sees the other as a rival: a grudge
      rivals.push({ a: A, b: B, level, holder, kind: level >= 2 ? 'feud' : holder != null ? 'grudge' : 'rival' });
    } else if (p.ab >= ALLY && p.ba >= ALLY) {
      allies.push({ a: A, b: B, trusted: Math.min(p.ab, p.ba) >= TRUSTED, team: !!p.sameTeam });
    }
  }
  return { rivals, allies };
}

// the race's feuds for the Season Tracker, in AIMOD's race_rivals form: [{ a, b, level, runins, settled, retaliate, holder, listed }]
// events: parseEvents of this race (run-ins = negative events between the two drivers)
function raceRivals(rel, cars, events, eventRunins, eventRetaliations) {
  const idOf = new Map();
  for (const c of cars || []) idOf.set(Number(c.num), driverId(c.first, c.last));
  const runins = new Map();
  for (const e of events || []) {
    if (!NEGATIVE.has(e.event)) continue;
    const k = [e.actor, e.target].sort().join('|');
    runins.set(k, (runins.get(k) || 0) + 1);
  }
  return (rel.rivals || []).map(r => {
    const key = [idOf.get(r.a), idOf.get(r.b)].sort().join('|');
    return {
      a: r.a, b: r.b, level: r.level, holder: r.holder, settled: 0, listed: false,
      runins: eventRunins instanceof Map ? (eventRunins.get(key) || 0) : (runins.get(key) || 0),
      retaliate: eventRetaliations instanceof Set ? eventRetaliations.has(key) : false,
    };
  });
}

// AIMOD's close_enough_for_screen: within ONSCREEN_M of the TV car and no other car nearer to both of them than they are to each other
function closeEnough(me, other, cars) {
  if (!Number.isFinite(me.x) || !Number.isFinite(other.x)) return false;
  const d = Math.hypot(me.x - other.x, me.y - other.y);
  if (d > ONSCREEN_M) return false;
  for (const o of cars) {
    if (o === me || o === other || o.pace || !Number.isFinite(o.x)) continue;
    if (Math.hypot(o.x - me.x, o.y - me.y) < d && Math.hypot(o.x - other.x, o.y - other.y) < d) return false;
  }
  return true;
}

// the rivals card: the car on TV and a RaceLab rival racing right with him, else a TRUSTED ally (score >= 70 both ways; plain allies
// are left out: RaceLab makes most drafting partners allies) -> { car, rival, kind: feud|grudge|rival|ally, level } | null
function onScreen(rel, cars, tvSlot) {
  if (tvSlot == null || tvSlot < 0 || !cars) return null;
  const me = cars.find(c => c.slot === tvSlot && !c.pace);
  if (!me) return null;
  const num = Number(me.num);
  const pick = (list, kindOf) => {
    let best = null;
    for (const r of list) {
      const other = r.a === num ? r.b : r.b === num ? r.a : null;
      if (other == null) continue;
      const oc = cars.find(c => Number(c.num) === other && !c.pace);
      if (!oc || !closeEnough(me, oc, cars)) continue;
      const lvl = r.level || 0;
      if (!best || lvl > best.level) best = { car: String(num), rival: String(other), kind: kindOf(r), level: lvl };
    }
    return best;
  };
  return pick(rel.rivals || [], r => r.kind) || pick((rel.allies || []).filter(a => a.trusted), () => 'ally');
}

module.exports = { ALLY, TRUSTED, ONSCREEN_M, driverId, parseRelationships, parseEvents, NativeRelationshipStore, forField, raceRivals, onScreen, closeEnough };
