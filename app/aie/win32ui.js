// The few user32 calls All In One NR2003 uses to work AI Enhanced's own window from outside: tick its boxes, fill its fields, press its
// buttons (posted, never sent, so a message box AI Enhanced might show can never hold up this app) and hide or show the window.
// Window handles are plain numbers (AI Enhanced keeps them in its globals). Any failure returns false / null.
'use strict';

const WM_SETTEXT = 0x000C, WM_COMMAND = 0x0111, BM_GETCHECK = 0x00F0, BM_SETCHECK = 0x00F1, BM_CLICK = 0x00F5;
const SMTO_ABORTIFHUNG = 0x0002, GA_ROOT = 2, SW_HIDE = 0, SW_SHOWNOACTIVATE = 4;

let api = null;
function bind() {
  if (api) return api;
  const koffi = require('koffi');
  const u = koffi.load('user32.dll');
  api = {
    IsWindow: u.func('bool __stdcall IsWindow(intptr_t h)'),
    IsWindowVisible: u.func('bool __stdcall IsWindowVisible(intptr_t h)'),
    GetParent: u.func('intptr_t __stdcall GetParent(intptr_t h)'),
    GetAncestor: u.func('intptr_t __stdcall GetAncestor(intptr_t h, uint32 flags)'),
    GetDlgItem: u.func('intptr_t __stdcall GetDlgItem(intptr_t h, int32 id)'),
    ShowWindow: u.func('bool __stdcall ShowWindow(intptr_t h, int32 cmd)'),
    PostMessageW: u.func('bool __stdcall PostMessageW(intptr_t h, uint32 msg, uintptr_t w, intptr_t l)'),
    SendMessageTimeoutW: u.func('intptr_t __stdcall SendMessageTimeoutW(intptr_t h, uint32 msg, uintptr_t w, intptr_t l, uint32 flags, uint32 ms, _Out_ uintptr_t *result)'),
    SendTextTimeoutW: u.func('intptr_t __stdcall SendMessageTimeoutW(intptr_t h, uint32 msg, uintptr_t w, str16 l, uint32 flags, uint32 ms, _Out_ uintptr_t *result)'),
    FindWindowExW: u.func('intptr_t __stdcall FindWindowExW(intptr_t parent, intptr_t after, str16 cls, str16 title)'),
    GetWindowThreadProcessId: u.func('uint32 __stdcall GetWindowThreadProcessId(intptr_t h, _Out_ uint32 *pid)'),
  };
  return api;
}
const sx = (h) => (h | 0);
// message box button ids: IDOK 1, IDCANCEL 2, IDNO 7. has(id) -> whether the dialog has that button; returns the one to press (0 = none)
const DISMISS_ORDER = [2, 7, 1];
const pickDismiss = (has) => DISMISS_ORDER.find((id) => has(id)) || 0;      // a handle read as u32 from AI Enhanced: Windows handles are sign-extended 32-bit values

const win = {
  isWindow(h) { try { return !!h && bind().IsWindow(sx(h)); } catch (e) { return false; } },
  visible(h) { try { return bind().IsWindowVisible(sx(h)); } catch (e) { return false; } },
  parent(h) { try { return Number(bind().GetParent(sx(h))) || 0; } catch (e) { return 0; } },
  root(h) { try { return Number(bind().GetAncestor(sx(h), GA_ROOT)) || 0; } catch (e) { return 0; } },
  dlgItem(h, id) { try { return Number(bind().GetDlgItem(sx(h), id)) || 0; } catch (e) { return 0; } },
  show(h, on) { try { bind().ShowWindow(sx(h), on ? SW_SHOWNOACTIVATE : SW_HIDE); return true; } catch (e) { return false; } },
  check(h) {
    try { const r = [0]; return bind().SendMessageTimeoutW(sx(h), BM_GETCHECK, 0, 0, SMTO_ABORTIFHUNG, 500, r) ? Number(r[0]) : null; } catch (e) { return null; }
  },
  setCheck(h, on) {
    try { const r = [0]; return !!bind().SendMessageTimeoutW(sx(h), BM_SETCHECK, on ? 1 : 0, 0, SMTO_ABORTIFHUNG, 500, r); } catch (e) { return false; }
  },
  setText(h, text) {
    try { const r = [0]; return !!bind().SendTextTimeoutW(sx(h), WM_SETTEXT, 0, String(text), SMTO_ABORTIFHUNG, 500, r); } catch (e) { return false; }
  },
  // what a click on button `id` sends to its parent window (posted: the handler runs on AI Enhanced's own thread, later)
  pressButton(parent, id) {
    try { const b = bind(), ctl = Number(b.GetDlgItem(sx(parent), id)) || 0; return !!b.PostMessageW(sx(parent), WM_COMMAND, ((0 /* BN_CLICKED */ << 16) | id) >>> 0, ctl); } catch (e) { return false; }
  },
  // visible message boxes / dialogs (#32770) belonging to process pid
  dialogsOf(pid) {
    const out = [];
    try {
      const b = bind(); let h = 0;
      for (let n = 0; n < 64; n++) {
        h = Number(b.FindWindowExW(0, h, '#32770', null)) || 0;
        if (!h) break;
        const p = [0]; b.GetWindowThreadProcessId(h, p);
        if (p[0] === pid && b.IsWindowVisible(h)) out.push(h);
      }
    } catch (e) { /* none */ }
    return out;
  },
  // the safe answer, chosen by control id: Cancel, else No, else OK. Never "the first button": on a Yes/No box that is Yes, and AI
  // Enhanced's "Unable to load the track folder... Yes to pick it yourself" would then open a folder picker behind its hidden window.
  dismiss(dlg) {
    try {
      const b = bind(), id = pickDismiss((i) => !!(Number(b.GetDlgItem(sx(dlg), i)) || 0));
      if (!id) return false;
      return !!b.PostMessageW(Number(b.GetDlgItem(sx(dlg), id)), BM_CLICK, 0, 0);
    } catch (e) { return false; }
  },
};

module.exports = { win, pickDismiss, DISMISS_ORDER, WM_COMMAND, BM_SETCHECK, BM_GETCHECK };
