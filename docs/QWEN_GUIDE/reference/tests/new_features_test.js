'use strict';
// Tests for: protected rows all race, more superspeedway passing, random lane boosts.
// Run: node new_features_test.js <path to the app folder>
const assert = require('assert'), fs = require('fs'), path = require('path'), os = require('os');
const APP = process.argv[2] || 'G:/NR2003/AllInOne_NR2003/app';
const D = require(path.join(APP, 'draftline/index.js'));
const RL = require(path.join(APP, 'racelab/index.js'));
const { FakeMemory } = require(path.join(APP, 'ai/memory.js'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const near = (a, b) => Math.abs(a - b) < 1e-9;
const rngOf = (vals) => { let i = 0; return () => vals[i++ % vals.length]; };

// ---- settings
let s = D.settings({});
ok(s.pass.on === false && s.pass.pct === 2 && s.pass.maxMs === 6000, 'pass defaults');
ok(s.lanes.random.on === false && s.lanes.random.minS === 30 && s.lanes.random.maxS === 90, 'random defaults');
ok(s.maxTotalPct === 8, 'total cap default 8');
s = D.settings({ pullOutPct: 9, pass: { on: true, pct: 9 }, lanes: { random: { on: true, minS: 5, maxS: 1, minPct: 2, maxPct: 1 } } });
ok(s.pullOutPct === 5 && s.pass.pct === 5, 'pull-out and pass capped at 5');
ok(s.lanes.random.minS === 30, 'random never less than 30 s apart');
ok(s.lanes.random.maxS === 30, 'maxS never below minS');
ok(s.lanes.random.maxPct === 2, 'maxPct never below minPct');
ok(D.running(D.settings({ enabled: false, pullOutOn: false, pass: { on: true } })), 'only pass on -> running');
ok(D.running(D.settings({ enabled: false, pullOutOn: false, lanes: { enabled: true, top: { on: true, pct: 0 }, random: { on: true } } })), 'random lane with fixed 0 % -> running');

// ---- randomLanes
const o = D.settings({ lanes: { enabled: true, random: { on: true, minPct: 1, maxPct: 3, minS: 30, maxS: 90 } } });
let st = {};
let p = D.randomLanes(st, 0, o, false, rngOf([0, 0.5, 1, 0]));
ok(p.join() === '1,2,3', 'first amounts: ' + p);
ok(st.next === 30000, 'first wait 30 s (rng 0): ' + st.next);
p = D.randomLanes(st, 29999, o, false, Math.random); ok(p.join() === '1,2,3' && st.changes === 0, 'no change before 30 s');
// many changes with a real rng: every gap 30..90 s
st = {}; let t = 0, last = 0, gaps = [];
D.randomLanes(st, 0, o, false);
for (t = 25; t < 3600000; t += 25) {
  const before = st.changes; D.randomLanes(st, t, o, false);
  if (st.changes !== before) { gaps.push(t - last); last = t; }
  for (const x of st.pct) ok(x >= 1 && x <= 3, 'amount in range');
}
ok(gaps.length > 30 && gaps.every(g => g >= 30000 && g <= 90025), 'all gaps 30-90 s: min ' + Math.min(...gaps) + ' max ' + Math.max(...gaps));
// the final lap: next change within 5 s, then every 5 s
st = {}; D.randomLanes(st, 0, o, false, () => 1);          // next at 90 s
D.randomLanes(st, 10000, o, true);
ok(st.next === 15000, 'final lap starts: next change in 5 s: ' + st.next);
let ch = []; last = 10000;
for (t = 10025; t < 40000; t += 25) { const b = st.changes; D.randomLanes(st, t, o, true); if (st.changes !== b) { ch.push(t - last); last = t; } }
ok(ch.length === 5 && ch.every(g => g === 5000), 'every 5 s on the final lap: ' + ch);

// ---- passBoost
const cars = new Array(44).fill(null), op = D.settings({ pass: { on: true, pct: 2, maxMs: 6000 } });
cars[0] = { dlong: 100, dlat: 0, speed: 80.5 };   // passing: 2.5 m to the side, 5 m behind car 1, faster
cars[1] = { dlong: 105, dlat: 2.5, speed: 80 };
cars[2] = { dlong: 300, dlat: 0, speed: 81 };     // same lane as car 3 behind it: not a pass
cars[3] = { dlong: 306, dlat: 0.2, speed: 80 };
let f0 = new Array(44).fill(1), ps = {};
let k = D.passBoost(ps, cars, f0, 1000, op, 4000);
ok(near(f0[0], 1.02) && f0[1] === 1 && f0[2] === 1 && k === 1, 'only the faster car alongside gets it');
f0.fill(1); D.passBoost(ps, cars, f0, 7001, op, 4000); ok(f0[0] === 1, 'no boost after maxMs in one go');
cars[0].dlong = 112; f0.fill(1); D.passBoost(ps, cars, f0, 7100, op, 4000); ok(f0[0] === 1 && ps.since[0] === 0, 'ahead: pass over, timer reset');
cars[0].dlong = 100; f0.fill(1); D.passBoost(ps, cars, f0, 7200, op, 4000); ok(near(f0[0], 1.02), 'a new pass boosts again');

// ---- the service on fake memory: pass + random lanes + final lap from memory + total cap
const { A } = D;
const T = 'G:/NR2003/tracks/Talladega_2023', L23 = D.laneLines(T);
const m = new FakeMemory(0x400000);
m.poke(A.TrackName, Buffer.from('Talladega_2023\0', 'latin1')); m.pokeF32(A.TrackLen, 4281); m.poke(A.Flag, [7]);
m.poke(A.SimState, [2]); m.poke(A.NumSessions, [3]); m.poke(A.SessionNum, [2]); m.poke(A.RaceLength, [20, 0]); m.pokeI32(A.LapsComplete, 10);
for (let i = 0; i < 43; i++) m.poke(A.StatBase + i * A.Ocd + A.StatEng, [i < 3 ? 100 : 0]);
const put = (slot, dlong, dlat, v) => { const rc = slot + 2; m.pokeF32(A.Dlong + rc * A.Ocd, dlong); m.pokeF32(A.Dlat + rc * A.Ocd, dlat); m.pokeF32(A.CarBlock + rc * A.Ocd + A.VelX, v); m.pokeF32(A.CarBlock + rc * A.Ocd + A.VelZ, 0); };
const pt = 300, dl = (pt + 0.5) / L23.count * 4281, mid = (L23.lo[pt] + L23.hi[pt]) / 2;
put(0, dl + 1000, mid, 80);                  // alone, middle lane
const config = { draftLine: { enabled: false, pullOutOn: false, lanes: { enabled: true, middle: { on: true, pct: 0 }, random: { on: true, minPct: 3, maxPct: 3 } } } };
const svc = new D.DraftLineService({ getConfig: () => config, saveConfig: () => {}, memory: m, tracksDir: () => T });
const eng = (i) => m.readU8(A.StatBase + i * A.Ocd + A.StatEng);
svc.tick(1000);
ok(eng(0) === 103, 'random lane boost applied (3 %): ' + eng(0));
ok(svc.state().finalLap === false && svc.state().nextChangeS >= 0, 'not the final lap, a change scheduled');
m.pokeI32(A.LapsComplete, 19); svc.tick(1025);
ok(svc.state().finalLap === true, 'final lap read from memory (19 of 20 complete)');
ok(svc.rl.next - 1025 <= 5000, 'final lap: next change within 5 s');
m.pokeI32(A.LapsComplete, 20); svc.tick(1050); ok(svc.state().finalLap === false, 'race over: not the final lap');
// total cap: lane 3 % x pass 5 % = 8.15 % -> capped at 8 %
svc.set({ pass: { on: true, pct: 5 } });
ok(config.draftLine.pass.on === true && config.draftLine.pass.pct === 5, 'set() merges pass');
svc.set({ pass: { pct: 4 } }); ok(config.draftLine.pass.on === true, 'set({pass:{pct}}) keeps pass.on');
svc.set({ pass: { pct: 5 } });
put(1, dl + 1005, mid + 2.5, 79);            // car 1 just ahead in the next lane, slower: car 0 is passing it
m.poke(A.StatBase + 0 * A.Ocd + A.StatEng, [200]);
svc.tick(1100); svc.tick(1125);
ok(svc.state().passing >= 1, 'passing counted: ' + svc.state().passing);
ok(eng(0) === 216, 'combined boost capped at 8 %: 200 -> ' + eng(0));

// ---- RaceLab: protected rows all race + the max lane level
const own = Object.assign(RL.migrateOwnership({ racecraft: 'aimod', superspeedway: 'racelab', trafficYield: 'racelab', relationships: 'aimod' }), { grooves: 'racelab' });
let patch = RL.ownershipPatch(own, 'more', true, true);
ok(patch.DynamicPassing.FormationCalmFraction === '1' && patch.DynamicPassing.FormationCalmAttackSuppression === '1', 'all race -> fraction 1');
patch = RL.ownershipPatch(own, 'more', true, false);
ok(!('FormationCalmFraction' in patch.DynamicPassing), 'off -> fraction not written');
ok(RL.LANE_LEVELS.max && RL.LANE_LEVELS.max.DraftRecoveryIntervalMs === '250', 'max level');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rl-'));
fs.writeFileSync(path.join(dir, 'SpinModLauncher.exe'), '');
fs.copyFileSync('G:/NR2003/RaceLab_Nine_Series_Beta_Full_Panels_without_Cup_2026_Ultra/RaceLab/SpinMod.ini', path.join(dir, 'SpinMod.ini'));
const ini = () => RL.iniRead(fs.readFileSync(path.join(dir, 'SpinMod.ini'), 'latin1')).DynamicPassing;
const userFraction = ini().FormationCalmFraction;
const rc = { raceLab: { enabled: true, dir, ownership: own } };
const rls = new RL.RaceLabService({ getConfig: () => rc, saveConfig: () => {}, log: () => {} }); rls.log = () => {};
ok(rls.protectedAllRace() === false, 'off by default');
ok(rls.setProtectedAllRace(true).ok && rls.protectedAllRace(), 'switched on');
let r = rls.applyOwnershipProfile(); ok(r.ok, r.text);
ok(ini().FormationCalmFraction === '1' && rc.raceLab.protectedPrev === userFraction, 'INI 1, the user value kept: ' + rc.raceLab.protectedPrev);
r = rls.applyOwnershipProfile(); ok(r.ok && rc.raceLab.protectedPrev === userFraction, 'second launch keeps the first saved value');
rls.setProtectedAllRace(false); r = rls.applyOwnershipProfile(); ok(r.ok, r.text);
ok(ini().FormationCalmFraction === userFraction && rc.raceLab.protectedPrev === undefined, 'off -> user value back: ' + ini().FormationCalmFraction);
ok(rls.setLaneChanges('max').ok, 'max level accepted'); r = rls.applyOwnershipProfile(); ok(r.ok && ini().DraftRecoveryIntervalMs === '250', 'max level written');
console.log('new feature tests passed:', n);
