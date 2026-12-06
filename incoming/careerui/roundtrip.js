// Round trip for season/careerui.js (NR Career UI compatibility). Run: node incoming\careerui\roundtrip.js
// 1. a real All In One season (the schedule) + generated races -> NR Career UI career save -> All In One: same schedule, order, points
// 2. NR Career UI's own points code (copied from its computeSeasonRacePointDeltas) scores the exported results like All In One did
// 3. season .ini -> NR Career UI's own .ini reading rules (copied from parseIniFile) -> back: same name, year, races
'use strict';
const path = require('path');
const fs = require('fs');
const app = path.join(__dirname, '..', '..', 'app', 'season');
const CUI = require(path.join(app, 'careerui'));
const Engine = require(path.join(app, 'engine'));
const Rules = require(path.join(app, 'rules'));

let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log('FAIL', m); } };

const real = path.join(process.env.APPDATA || '', 'All In One NR2003', 'seasons', 'nascar-cup-series-2026.json');
const base = fs.existsSync(real) ? JSON.parse(fs.readFileSync(real, 'utf8')) : { name: 'Test 2026', series: 'cup', createdAt: '2026-01-01T00:00:00Z', ruleset: Rules.buildRuleset('cup', 'nascar-2026'),
  schedule: { events: Array.from({ length: 12 }, (_, i) => ({ name: 'Race ' + (i + 1), track: 't' + i, laps: 100 + i, day: 1 + i, month: 2 + (i >> 2) })) } };
console.log('season:', fs.existsSync(real) ? real : '(built-in sample)', '-', base.schedule.events.length, 'events');

// generated races: 40 cars, random order / starts / laps led / a few DNFs
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const drivers = Array.from({ length: 40 }, (_, i) => ({ name: ['J Smith', 'Dale Earnhardt Jr.', 'K Busch', 'A Driver', 'Bo Jones'][i % 5] + (i >= 5 ? ' ' + i : ''), number: String(i + 1) }));
function makeRace(i) {
  const order = drivers.slice().sort(() => rnd() - 0.5);
  const grid = drivers.slice().sort(() => rnd() - 0.5);
  let led = 200;
  return { track: base.schedule.events[i].track, date: new Date(Date.UTC(2026, 1, 15 + 7 * i)).toISOString(), stages: [],
    entries: order.map((d, k) => { const l = k < 6 ? Math.min(led, Math.floor(rnd() * 80)) : 0; led -= l; return { key: Engine.keyOf(d.name), name: d.name, number: d.number, finish: k + 1,
      status: k > 35 ? 'Accident' : 'running', ledLaps: l, startPos: grid.indexOf(d) + 1, lapsCompleted: 200 - (k > 35 ? 50 : Math.floor(k / 10)) }; }) };
}
const RACES = 6;

// NR Career UI's points (computeSeasonRacePointDeltas + _getSeasonPointsScale), for a careerState
function cuiPoints(cs) {
  const sys = cs.pointsSystem;
  const T = { modern: [40].concat(r(35)), modern55: [55].concat(r(35)), latford: [175, 170, 165, 160, 155, 150, 146, 142, 138, 134, 130, 127, 124, 121, 118, 115, 112, 109, 106, 103, 100, 97, 94, 91, 88, 85, 82, 79, 76, 73, 70, 67, 64, 61, 58, 55, 52, 49, 46, 43, 40, 37, 34, 31, 28, 25, 20, 15, 10, 8, 6, 4, 2, 1] };
  function r(a) { const o = []; for (let i = a; i >= 1; i--) o.push(i); return o; }
  const scale = T[sys] || JSON.parse(cs.customPointsScale);
  const cfg = sys === 'custom' ? JSON.parse(cs.customPointsConfig || '{}') : {};
  const tot = {};
  for (const n of Object.keys(cs.perEvent.results)) {
    const st = cs.perEvent.results[n], pole = cs.perEvent.pole[n];
    let maxL = 0; const most = sys === 'latford' ? 5 : (sys === 'custom' && cfg.mostLedBonusPts > 0 ? cfg.mostLedBonusPts : 0);
    for (const x of st) {
      const p = parseInt(x.pos, 10), nm = x.name.trim();
      tot[nm] = (tot[nm] || 0) + (scale[p - 1] != null ? scale[p - 1] : 1);
      const l = parseInt(x.lapsLed || 0, 10) || 0;
      if (sys === 'latford' && l > 0) tot[nm] += 5; else if (sys === 'custom' && cfg.lapLedBonusPts > 0 && l > 0) tot[nm] += cfg.lapLedBonusPts;
      if (most && l > maxL) maxL = l;
    }
    if (most && maxL > 0) { const t = st.filter(x => (parseInt(x.lapsLed || 0, 10) || 0) === maxL).sort((a, b) => (parseInt(a.pos, 10) || 999) - (parseInt(b.pos, 10) || 999)); tot[t[0].name.trim()] += most; }
    if (sys === 'custom' && cfg.poleBonusPts > 0 && pole && pole.name) tot[pole.name.trim()] += cfg.poleBonusPts;
  }
  return tot;
}
// All In One's points with stage / fastest-lap / chase switched off (NR Career UI has none of them)
function aioPoints(season) {
  const rs = Rules.normalizeRuleset(JSON.parse(JSON.stringify(season.ruleset)));
  rs.stage = []; rs.fastestLapBonus = 0; rs.chase = Object.assign({}, rs.chase, { enabled: false }); rs.chaseRaces = 0;
  const st = Engine.computeSeason(Object.assign({}, season, { ruleset: rs }), { noDelta: true });
  const o = {}; for (const r of st.rows) o[r.name] = r.points; return o;
}
const samePts = (a, b) => { const k = new Set(Object.keys(a).concat(Object.keys(b))); for (const x of k) if ((a[x] || 0) !== (b[x] || 0)) return x + ': ' + a[x] + ' vs ' + b[x]; return ''; };

for (const system of ['nascar-2026', 'nascar-2025', 'nascar-1975', 'nascar-2011', 'f1-2010']) {
  const season = JSON.parse(JSON.stringify(base));
  season.ruleset = Rules.buildRuleset('cup', system);
  season.races = Array.from({ length: RACES }, (_, i) => makeRace(i));
  season.baseline = null;
  const out = CUI.toCareerJson(season, { driver: 'A Driver' });
  const cs = JSON.parse(JSON.stringify(out.payload)).careerState;           // through JSON, like the file
  console.log(`${system}: -> NR Career UI "${cs.pointsSystem}", ${out.events} events, ${out.races} races; lost: ${out.lost.join(', ') || 'nothing'}`);
  ok(cs.events.length === season.schedule.events.length, system + ' event count');
  ok(Object.keys(cs.perEvent.results).length === RACES, system + ' result count');
  ok(cs.perEvent.race['0'] && cs.perEvent.race['0'].name === 'A Driver', system + ' your result');
  const d = samePts(cuiPoints(cs), aioPoints(season));
  ok(!d, system + ' NR Career UI scores the export like All In One: ' + d);

  const back = CUI.fromCareerJson(JSON.stringify(out.payload));
  ok(back.events.length === season.schedule.events.length, system + ' events back');
  back.events.forEach((e, i) => { const o = season.schedule.events[i]; ok(e.name === o.name && e.day === o.day && e.month === o.month, `${system} event ${i + 1}: ${e.name} ${e.month}/${e.day} vs ${o.name} ${o.month}/${o.day}`); });
  ok(back.races.length === RACES, system + ' races back');
  back.races.forEach((r, i) => {
    const want = season.races[i].entries.map(e => Engine.keyOf(e.name)).join('|'), got = r.entries.map(e => e.key).join('|');
    ok(want === got, system + ' finishing order race ' + (i + 1));
    ok(r.entries.every((e, k) => e.startPos === season.races[i].entries[k].startPos && e.ledLaps === season.races[i].entries[k].ledLaps && e.lapsCompleted === season.races[i].entries[k].lapsCompleted), system + ' starts / led / laps race ' + (i + 1));
  });
  // back in All In One with the points system it maps to: the same points as NR Career UI gives
  const rs = back.ruleset || Rules.buildRuleset('cup', back.system);
  const again = { name: back.name, series: 'cup', ruleset: rs, races: back.races.map(r => Object.assign({}, r)), baseline: null, schedule: { events: back.events } };
  const d2 = samePts(aioPoints(again), cuiPoints(cs));
  ok(!d2, system + ' points back in All In One (' + (back.ruleset ? 'custom' : back.system) + '): ' + d2);
}

// season .ini both ways, read the way NR Career UI's Begin Career reads it
{
  const season = JSON.parse(JSON.stringify(base));
  const text = CUI.toCareerSeasonIni(season);
  const lines = text.split(/\r?\n/);
  let inSeason = false, year = '', name = '';
  for (const l of lines) { const t = l.trim(), lo = t.toLowerCase(); if (lo.match(/^\[\s*season\s*\]$/)) { inSeason = true; continue; } if (inSeason) { if (/^\[.*\]$/.test(t)) break; if (/^name\s*=/.test(lo)) name = t.split('=')[1].split(';')[0].trim(); if (/^year\s*=/.test(lo)) year = t.split('=')[1].split(';')[0].trim(); } }
  const evs = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/^\[\s*Event(\d+)\s*\]$/i.test(lines[i].trim())) continue;
    let n = null, d = null, m = null;
    for (let j = i + 1; j < lines.length; j++) { const t = lines[j].trim(); if (/^name\s*=/.test(t)) n = t.split('=')[1].split(';')[0].trim(); if (/^day\s*=/.test(t)) d = t.split('=')[1].split(';')[0].trim(); if (/^month\s*=/.test(t)) m = t.split('=')[1].split(';')[0].trim(); if (/^\[.*\]$/.test(t)) break; }
    if (n && m && d) evs.push({ n, d: +d, m: +m });
  }
  console.log(`season .ini: NR Career UI reads "${name}", year ${year}, ${evs.length} races`);
  ok(year && /^\d{4}(\/\d{4})?$/.test(year), 'ini year ' + year);
  ok(name === season.name, 'ini name');
  ok(evs.length === season.schedule.events.length && evs.every((e, i) => e.n === season.schedule.events[i].name && e.d === season.schedule.events[i].day && e.m === season.schedule.events[i].month), 'ini races as NR Career UI reads them');
  const back = CUI.fromCareerSeasonIni(text);
  ok(back.name === season.name && back.year === year, 'ini back: name / year');
  ok(back.events.every((e, i) => { const o = season.schedule.events[i]; return e.name === o.name && e.track === o.track && e.laps === o.laps && e.day === o.day && e.month === o.month; }), 'ini back: name, track, laps, date of every race');
}

console.log(`${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
