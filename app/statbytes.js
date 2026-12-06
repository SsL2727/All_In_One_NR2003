'use strict';
// The AI stat bytes (engine +0x8B, chassis +0x8F / +0x93 of each car) have more than one writer inside All In One NR2003: Draft Lines
// (draftline/index.js) and the built-in AI Enhanced (aie/service.js). Each scales "the game's value". Before 1.0.81 each writer took
// any byte it had not written itself as the game's value, so when one handed over to the other (AI Enhanced's writes pause for a few
// seconds while it finds the track bounds, then Draft Lines writes, then AI Enhanced again) each took the other's boosted value as the
// game's and boosted it again: AI cars over 210 mph at Daytona. This one record per address, shared by every writer in the process,
// keeps the game's own value: a byte holding the value an AIO writer last put there still has the base that writer scaled from.
const W = new Map();   // address -> { value: what an AIO writer last wrote, base: the game's value it was scaled from }

// the game's own value of the byte at addr, given what it holds now
function base(addr, cur) {
  const w = W.get(addr);
  if (w && w.value === cur) return w.base;
  if (w) W.delete(addr);              // the game wrote its own value since
  return cur;
}
// a writer put value there, scaled from the game's base (a value equal to the base needs no record)
function wrote(addr, value, b) {
  if (value === b || !b) W.delete(addr); else W.set(addr, { value, base: b });
}
// put the game's value back if the byte still holds an AIO value; read / write are the caller's memory functions
function restore(addr, read, write) {
  const w = W.get(addr);
  if (!w) return false;
  W.delete(addr);
  const cur = read(addr);
  if (cur === w.value) { write(addr, w.base); return true; }
  return false;
}
function forget(addr) { W.delete(addr); }
function reset() { W.clear(); }
function size() { return W.size; }

module.exports = { base, wrote, restore, forget, reset, size };
