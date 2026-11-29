// Exhibition races in a season schedule (All In One NR2003): the Clash, the All-Star Race, and an Open (a qualifier for the All-Star Race).
// They award no points and count toward no statistic: a scheduled event with `kind` is stored with the season's races (so the schedule
// moves on) marked `exhibition`, and the scoring engine leaves those out. Who makes the field comes from the event's own rules, built from
// what the season files hold; the cars that qualify are the only ones in the AI roster for that race (field/service.js, season/entry.js).
//
// Rules (event.rules): every switch adds cars; `exclude` and `maxCars` take them away.
//   winsThisSeason, polesThisSeason, stageWinsThisSeason: drivers who did it in this season's points races so far
//   topPoints: the top N in this season's points
//   winsLastSeason, polesLastSeason: in last season (lastSeason: a season id; '' = the most recent other season of the same series)
//   pastChampions: champions of the other complete seasons of the same series
//   pastEventWinners: winners of this kind of exhibition in this season and the other seasons of the same series
//   fromEvent / fromEventTop: the top N finishers of an earlier exhibition in this season, by its name (e.g. the Open)
//   include: car numbers always in (a fan vote), exclude: car numbers never in, maxCars: 0 = no limit, else the field is cut to the best
//   in this season's points (cars without points last)
// The presets are editable starting points, not official rules (the real ones change from year to year).
'use strict';
const Engine = require('./engine');
const Entry = require('./entry');

const KINDS = { clash: 'The Clash', allstar: 'All-Star Race', open: 'All-Star Open' };
const BLANK = { winsThisSeason: false, polesThisSeason: false, stageWinsThisSeason: false, topPoints: 0, winsLastSeason: false, polesLastSeason: false,
  pastChampions: false, pastEventWinners: false, fromEvent: '', fromEventTop: 0, include: [], exclude: [], maxCars: 0, lastSeason: '' };
const PRESETS = {
  clash: Object.assign({}, BLANK, { polesLastSeason: true, winsLastSeason: true, pastChampions: true, pastEventWinners: true }),
  allstar: Object.assign({}, BLANK, { winsThisSeason: true, winsLastSeason: true, pastChampions: true, pastEventWinners: true, fromEvent: 'All-Star Open', fromEventTop: 2 }),
  open: Object.assign({}, BLANK, { topPoints: 40 }),           // the Open is for the cars not already in the All-Star Race (see exceptAllStar)
};
PRESETS.open.exceptAllStar = true;

function normalize(rules, kind) {
  const r = Object.assign({}, BLANK, PRESETS[kind] || {}, rules || {});
  for (const k of ['winsThisSeason', 'polesThisSeason', 'stageWinsThisSeason', 'winsLastSeason', 'polesLastSeason', 'pastChampions', 'pastEventWinners', 'exceptAllStar']) r[k] = !!r[k];
  r.topPoints = Math.max(0, Math.min(60, parseInt(r.topPoints, 10) || 0));
  r.fromEventTop = Math.max(0, Math.min(43, parseInt(r.fromEventTop, 10) || 0));
  r.maxCars = Math.max(0, Math.min(43, parseInt(r.maxCars, 10) || 0));
  r.include = Entry.parseNums(r.include || []); r.exclude = Entry.parseNums(r.exclude || []);
  r.fromEvent = String(r.fromEvent || '').slice(0, 60); r.lastSeason = String(r.lastSeason || '');
  return r;
}

// a season's points races only (exhibitions never count)
const pointsRaces = (s) => (s.races || []).filter(r => !r.exhibition);
const winnerOf = (race) => (race.entries || []).find(e => e.finish === 1) || null;
const poleOf = (race) => (race.entries || []).find(e => e.startPos === 1) || null;
const num = (e) => Entry.normNum(e && e.number);

// the other seasons of the same series (newest first), and which one is "last season"
function related(season, others) {
  const series = String(season.series || '').toLowerCase();
  return (others || []).filter(o => o && o.id !== season.id && String(o.series || '').toLowerCase() === series)
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}

// -> { nums: [car numbers in], why: { num: [reasons] }, dropped: [nums cut by maxCars], notes: [..] }
// season: the active season (get()), event: its scheduled exhibition { kind, name, rules }, others: the other seasons (full, get()),
// standings: Engine.computeSeason(season) (optional, computed when missing)
function eligible(season, event, others, standings) {
  const kind = event && event.kind;
  const r = normalize(event && event.rules, kind);
  const why = new Map(), notes = [];
  const add = (n, reason) => { n = Entry.normNum(n); if (!n) return; if (!why.has(n)) why.set(n, []); if (!why.get(n).includes(reason)) why.get(n).push(reason); };
  const st = standings || Engine.computeSeason(season);
  const races = pointsRaces(season);
  // a driver's car number today: this season's standings, else what they ran in the race given
  const numNow = new Map((st.rows || st.standings || []).map(d => [d.key, Entry.normNum(d.number)]));
  const numOfEntry = (e) => numNow.get(e.key || Engine.keyOf(e.name)) || num(e);
  if (r.winsThisSeason) for (const race of races) { const w = winnerOf(race); if (w) add(numOfEntry(w), 'won a race this season'); }
  if (r.polesThisSeason) for (const race of races) { const p = poleOf(race); if (p) add(numOfEntry(p), 'won a pole this season'); }
  if (r.stageWinsThisSeason) for (const race of races) for (const sr of race.stages || []) { const o = (sr.order || []).find(x => x.pos === 1); const e = o && (race.entries || []).find(x => x.key === o.key); if (e) add(numOfEntry(e), 'won a stage this season'); }
  if (r.topPoints > 0) (st.rows || []).slice(0, r.topPoints).forEach((d, i) => add(d.number, `${i + 1}${['st', 'nd', 'rd'][i] || 'th'} in points`));
  const rel = related(season, others);
  const last = r.lastSeason ? rel.find(o => o.id === r.lastSeason) : rel[0];
  if ((r.winsLastSeason || r.polesLastSeason) && !last) notes.push('No last season of this series is stored, so "last season" adds nobody.');
  if (last && r.winsLastSeason) for (const race of pointsRaces(last)) { const w = winnerOf(race); if (w) add(numOfEntry(w), 'won a race last season (' + last.name + ')'); }
  if (last && r.polesLastSeason) for (const race of pointsRaces(last)) { const p = poleOf(race); if (p) add(numOfEntry(p), 'won a pole last season (' + last.name + ')'); }
  if (r.pastChampions) {
    let n = 0;
    for (const o of rel) {
      let os = null; try { os = Engine.computeSeason(o); } catch (e) { os = null; }
      if (os && os.phase === 'complete' && os.champion) { add(numNow.get(os.champion.key) || os.champion.number, 'champion (' + o.name + ')'); n++; }
    }
    if (!n) notes.push('No complete earlier season of this series is stored, so "past champions" adds nobody.');
  }
  if (r.pastEventWinners && kind) {
    for (const s of [season].concat(rel)) for (const race of s.races || []) if (race.exhibition === kind) { const w = winnerOf(race); if (w) add(numOfEntry(w), 'won the ' + (KINDS[kind] || kind) + ' (' + s.name + ')'); }
  }
  if (r.fromEvent && r.fromEventTop > 0) {
    const ev = (season.races || []).filter(x => x.exhibition && String(x.eventName || '').toLowerCase() === r.fromEvent.toLowerCase()).pop();
    if (!ev) notes.push(`"${r.fromEvent}" has not been run yet this season, so its top ${r.fromEventTop} add nobody yet.`);
    else (ev.entries || []).filter(e => e.finish >= 1 && e.finish <= r.fromEventTop).forEach(e => add(numOfEntry(e), `top ${r.fromEventTop} in ${r.fromEvent}`));
  }
  for (const n of r.include) add(n, 'added by hand');
  // the Open: every car NOT already in the season's All-Star Race
  if (r.exceptAllStar) {
    const all = (season.schedule && season.schedule.events || []).find(e => e.kind === 'allstar');
    if (all) { const a = eligible(season, Object.assign({}, all, { rules: Object.assign({}, all.rules, { fromEvent: '' }) }), others, st); for (const n of a.nums) why.delete(n); }
  }
  for (const n of r.exclude) why.delete(n);
  let nums = [...why.keys()];
  const dropped = [];
  if (r.maxCars > 0 && nums.length > r.maxCars) {
    const rank = new Map((st.rows || []).map((d, i) => [Entry.normNum(d.number), i]));
    nums.sort((a, b) => (rank.has(a) ? rank.get(a) : 999) - (rank.has(b) ? rank.get(b) : 999));
    dropped.push(...nums.slice(r.maxCars)); nums = nums.slice(0, r.maxCars);
  }
  nums.sort((a, b) => Number(a) - Number(b) || a.localeCompare(b));
  if (!nums.length) notes.push('Nobody qualifies with these rules yet.');
  return { nums, why: Object.fromEntries(nums.map(n => [n, why.get(n)])), dropped, notes, rules: r };
}

module.exports = { KINDS, PRESETS, BLANK, normalize, eligible, pointsRaces, related };
