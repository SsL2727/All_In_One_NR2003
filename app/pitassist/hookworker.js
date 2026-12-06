'use strict';
// Keyboard hook for the Pit & Keys features (NRAssistant's keys), run on its own worker thread so a busy app never delays the keyboard.
// It installs a low-level keyboard hook only while NR2003 runs (the main thread starts and stops this worker), changes keys only
// while one of NR2003's EXEs is the window in front, and never touches keys it sent itself (they carry the "injected" flag).
// Messages in:  { type: 'config', cfg, names: ['nr2003.exe', ...] } | { type: 'stop' } | { type: 'selftest' }
// Messages out: { type: 'ready' } | { type: 'event', name } | { type: 'error', message } | { type: 'stopped' } | { type: 'seen', vk, injected }
const { parentPort, workerData } = require('worker_threads');
const { PitKeys } = require('./logic');

const WH_KEYBOARD_LL = 13, WM_KEYDOWN = 0x100, WM_KEYUP = 0x101, WM_SYSKEYDOWN = 0x104, WM_SYSKEYUP = 0x105;
const LLKHF_EXTENDED = 0x01, LLKHF_INJECTED = 0x10, LLKHF_UP = 0x80;
const KEYEVENTF_EXTENDEDKEY = 0x1, KEYEVENTF_KEYUP = 0x2;
const PM_REMOVE = 1, QS_ALLINPUT = 0x04FF, MWMO_INPUTAVAILABLE = 0x4;
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

const koffi = require('koffi');
const u32 = koffi.load('user32.dll'), k32 = koffi.load('kernel32.dll');
// type names are process-wide in koffi: keep these unique to this file
const KBD = koffi.struct('PA_KBDLLHOOKSTRUCT', { vkCode: 'uint32', scanCode: 'uint32', flags: 'uint32', time: 'uint32', dwExtraInfo: 'uintptr_t' });
const MSG = koffi.struct('PA_MSG', { hwnd: 'intptr_t', message: 'uint32', wParam: 'uintptr_t', lParam: 'intptr_t', time: 'uint32', x: 'int32', y: 'int32' });
const HookProc = koffi.proto('intptr_t __stdcall PA_HookProc(int32 code, uintptr_t wParam, void *lParam)');
const api = {
  SetWindowsHookExW: u32.func('intptr_t __stdcall SetWindowsHookExW(int32 id, PA_HookProc *proc, intptr_t hmod, uint32 tid)'),
  UnhookWindowsHookEx: u32.func('bool __stdcall UnhookWindowsHookEx(intptr_t h)'),
  CallNextHookEx: u32.func('intptr_t __stdcall CallNextHookEx(intptr_t h, int32 code, uintptr_t w, void *l)'),
  PeekMessageW: u32.func('bool __stdcall PeekMessageW(_Out_ PA_MSG *msg, intptr_t hwnd, uint32 min, uint32 max, uint32 remove)'),
  MsgWaitForMultipleObjectsEx: u32.func('uint32 __stdcall MsgWaitForMultipleObjectsEx(uint32 n, void *handles, uint32 ms, uint32 mask, uint32 flags)'),
  keybd_event: u32.func('void __stdcall keybd_event(uint8 vk, uint8 scan, uint32 flags, uintptr_t extra)'),
  GetForegroundWindow: u32.func('intptr_t __stdcall GetForegroundWindow()'),
  GetWindowThreadProcessId: u32.func('uint32 __stdcall GetWindowThreadProcessId(intptr_t h, _Out_ uint32 *pid)'),
  GetModuleHandleW: k32.func('intptr_t __stdcall GetModuleHandleW(str16 name)'),
  OpenProcess: k32.func('intptr_t __stdcall OpenProcess(uint32 access, bool inherit, uint32 pid)'),
  CloseHandle: k32.func('bool __stdcall CloseHandle(intptr_t h)'),
  QueryFullProcessImageNameW: k32.func('bool __stdcall QueryFullProcessImageNameW(intptr_t h, uint32 flags, _Out_ uint16_t *buf, _Inout_ uint32 *size)'),
};

const selftest = !!(workerData && workerData.selftest);
const keys = new PitKeys({});
let names = new Set();
let hook = 0, running = true;

// which EXE owns the window in front (cached per pid; a pid is re-read when the window changes)
let fgHwnd = 0, fgIsGame = false;
const pidName = new Map();
function exeOf(pid) {
  if (pidName.has(pid)) return pidName.get(pid);
  let name = '';
  const h = api.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
  if (h) {
    try { const buf = new Uint16Array(520), size = [520]; if (api.QueryFullProcessImageNameW(h, 0, buf, size)) name = String.fromCharCode(...buf.subarray(0, size[0])).split('\\').pop().toLowerCase(); }
    finally { api.CloseHandle(h); }
  }
  if (pidName.size > 64) pidName.clear();
  pidName.set(pid, name);
  return name;
}
function gameInFront() {
  const h = Number(api.GetForegroundWindow()) || 0;
  if (h !== fgHwnd) {
    fgHwnd = h;
    const pid = [0]; api.GetWindowThreadProcessId(h, pid);
    const was = fgIsGame;
    fgIsGame = !!pid[0] && names.has(exeOf(pid[0]));
    if (was && !fgIsGame) keys.reset();
  }
  return fgIsGame;
}

function send(k) {
  api.keybd_event(k.vk, k.scan, (k.ext ? KEYEVENTF_EXTENDEDKEY : 0) | (k.up ? KEYEVENTF_KEYUP : 0), 0);
}

const proc = koffi.register((code, wParam, lParam) => {
  try {
    const p = (code >= 0 && lParam) ? koffi.decode(lParam, KBD) : null;
    if (p) {
      const injected = !!(p.flags & LLKHF_INJECTED);
      if (selftest) { parentPort.postMessage({ type: 'seen', vk: p.vkCode, injected }); }
      else if (!injected && gameInFront()) {
        const up = wParam === WM_KEYUP || wParam === WM_SYSKEYUP || !!(p.flags & LLKHF_UP);
        const r = keys.key({ vk: p.vkCode, ext: !!(p.flags & LLKHF_EXTENDED), up });
        for (const e of r.events) parentPort.postMessage({ type: 'event', name: e });
        for (const k of r.send) send(k);
        if (r.swallow) return 1;
      }
    }
  } catch (e) { /* never let an error eat a key */ }
  return api.CallNextHookEx(0, code, wParam, lParam);
}, koffi.pointer(HookProc));

parentPort.on('message', (m) => {
  if (!m) return;
  if (m.type === 'config') {
    keys.configure(m.cfg || {});
    names = new Set((m.names || []).map((n) => String(n).toLowerCase()));
    fgHwnd = -1;   // re-check the window in front with the new names
  } else if (m.type === 'stop') running = false;
  else if (m.type === 'foreground') {   // self-test: which EXE owns the window in front, and is it the game
    fgHwnd = -1; const isGame = gameInFront();
    const pid = [0]; api.GetWindowThreadProcessId(api.GetForegroundWindow(), pid);
    parentPort.postMessage({ type: 'foreground', exe: pid[0] ? exeOf(pid[0]) : '', isGame });
  }
});

function start() {
  hook = Number(api.SetWindowsHookExW(WH_KEYBOARD_LL, proc, api.GetModuleHandleW(null), 0)) || 0;
  if (!hook) { parentPort.postMessage({ type: 'error', message: 'Windows did not accept the keyboard hook.' }); return finish(); }
  parentPort.postMessage({ type: 'ready' });
  loop();
}

// Pump this thread's messages (that is when Windows calls the hook), then give the event loop a turn for config / stop messages.
const msg = {};
function loop() {
  if (!running) return finish();
  api.MsgWaitForMultipleObjectsEx(0, null, 25, QS_ALLINPUT, MWMO_INPUTAVAILABLE);
  let n = 0;
  while (n++ < 64 && api.PeekMessageW(msg, 0, 0, 0, PM_REMOVE)) { /* nothing to dispatch: the hook runs inside PeekMessage */ }
  setImmediate(loop);
}

function finish() {
  if (hook) { try { api.UnhookWindowsHookEx(hook); } catch (e) {} hook = 0; }
  try { koffi.unregister(proc); } catch (e) {}
  parentPort.postMessage({ type: 'stopped' });
  parentPort.close();
}

start();
