'use strict';
// Xbox (XInput) controller rumble through xinput1_4.dll (Windows 8 and later; xinput9_1_0.dll as a fallback).
// XInput drives the two body motors only (left = big / low frequency, right = small / high frequency); trigger rumble needs
// Windows.Gaming.Input, which a desktop app cannot reach this way, so it is not used.
const koffi = require('koffi');

let api = null, loadError = '';
function load() {
  if (api || loadError) return api;
  for (const dll of ['xinput1_4.dll', 'xinput9_1_0.dll']) {
    try {
      const lib = koffi.load(dll);
      // type names are process-wide in koffi: keep these unique to this file
      koffi.struct('HX_XINPUT_VIBRATION', { left: 'uint16', right: 'uint16' });
      koffi.struct('HX_XINPUT_STATE', { packet: 'uint32', buttons: 'uint16', lt: 'uint8', rt: 'uint8', lx: 'int16', ly: 'int16', rx: 'int16', ry: 'int16' });
      api = {
        dll,
        SetState: lib.func('uint32 __stdcall XInputSetState(uint32 user, HX_XINPUT_VIBRATION *vib)'),
        GetState: lib.func('uint32 __stdcall XInputGetState(uint32 user, _Out_ HX_XINPUT_STATE *state)'),
      };
      return api;
    } catch (e) { loadError = e.message; }
  }
  return null;
}

// which of the four XInput slots have a controller (ERROR_SUCCESS = 0; 1167 = not connected)
function connected() {
  const a = load(); if (!a) return [];
  const out = [];
  for (let i = 0; i < 4; i++) { const st = {}; try { if (a.GetState(i, st) === 0) out.push(i); } catch (e) { /* ignore */ } }
  return out;
}

// pad: 0..3, or -1 for every connected controller. low / high 0..1. Returns how many controllers took it.
function rumble(pad, low, high) {
  const a = load(); if (!a) return 0;
  const v = { left: Math.round(Math.max(0, Math.min(1, low || 0)) * 65535), right: Math.round(Math.max(0, Math.min(1, high || 0)) * 65535) };
  let n = 0;
  for (let i = 0; i < 4; i++) {
    if (pad >= 0 && i !== pad) continue;
    try { if (a.SetState(i, v) === 0) n++; } catch (e) { /* ignore */ }
  }
  return n;
}
function stopAll() { return rumble(-1, 0, 0); }

module.exports = { load, connected, rumble, stopAll, error: () => loadError };
