// Which highlights a reel shows (All In One NR2003): the caution reel (the best of the racing since the start or the last caution) and the
// race pack after the finish. Pure functions so they can be tested; service_ext.js builds the takes and plays them.
//
// items: the CrashLog's list (crashes and highlights: { id, kind ('' = crash, 'pass' | 'multi' | 'bump' | 'finish'), t0, score, replays })
// o: { from, to: game seconds (t0 inside [from, to)), maxN, maxSecs, lenOf(x) -> seconds its takes run, onTape(x) -> true when it can
//      still be replayed, crashes: include crashes, worthy(x) -> true for a crash worth a replay, finish: put the finish last }
'use strict';

function pick(items, o) {
  const ok = (items || []).filter((x) => {
    if (!(x.t0 >= (o.from ?? -Infinity) && x.t0 < (o.to ?? Infinity))) return false;
    if (x.kind === 'finish') return !!o.finish;
    if (!x.kind) return !!o.crashes && (!o.worthy || o.worthy(x));
    return true;
  }).filter((x) => !o.onTape || o.onTape(x));
  const fin = o.finish ? ok.filter((x) => x.kind === 'finish').sort((a, b) => b.t0 - a.t0)[0] : null;
  const rest = ok.filter((x) => x !== fin).sort((a, b) => (b.score - a.score) || (a.t0 - b.t0));
  const out = [];
  let secs = fin ? (o.lenOf ? o.lenOf(fin) : 0) : 0;
  const room = (o.maxN || Infinity) - (fin ? 1 : 0);
  for (const x of rest) {
    if (out.length >= room) break;
    const len = o.lenOf ? o.lenOf(x) : 0;
    if (o.maxSecs && secs + len > o.maxSecs && out.length) continue;      // the first one always fits
    out.push(x); secs += len;
  }
  out.sort((a, b) => a.t0 - b.t0);                                         // shown in the order they happened
  if (fin) out.push(fin);
  return { items: out, secs };
}

// the caution reel: highlights (passes, multi-passes, bump and runs; no crashes, no finish) since the start or the previous caution
function cautionReel(items, o) { return pick(items, Object.assign({}, o, { crashes: false, finish: false })); }
// the race pack: the best highlights and the crashes worth a replay from the whole race, in order, the finish last
function racePack(items, o) { return pick(items, Object.assign({ crashes: true, finish: true }, o)); }

module.exports = { pick, cautionReel, racePack };
