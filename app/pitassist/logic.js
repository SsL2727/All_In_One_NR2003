'use strict';
// NRAssistant's key features (Samuli Takala's NRAssistant 0.9.3, KeyboardHook.dll), as a pure state machine.
// Ported from the DLL's KeyboardProc (disassembled), not from its readme:
//  - F1..F9 set the current Pit Service Control page (the last one pressed). With button saving on, the page picks the remap mode:
//    F2 -> mode 2, F5 -> mode 3, any other page -> mode 1.
//  - F11 / F12 (page flipping): previous / next page among the chosen pages, wrapping 1..9; the F-key of that page is sent instead
//    (key down, repeats and key up are mirrored, the F11 / F12 key itself is swallowed).
//  - Button saving (nav-cluster keys only, i.e. extended Insert / Delete / Home / End; the numpad ones are left alone):
//      mode 1 (F1, F3, F4, F6-F9): Home -> Left arrow, End -> Right arrow
//      mode 2 (F2):                Home -> Up arrow,   End -> Down arrow
//      mode 3 (F5):                Home -> Left, End -> Right, Insert -> Up, Delete -> Down
//  - Ctrl + numpad minus pressed 5 times in a row: ask for NR2003 to be closed at once.
//    (The DLL also counted auto-repeats of the minus key; here only fresh presses count, so holding the key cannot trip it.)
// Differences from the DLL: it worked in every program; here keys are only changed while NR2003 is the window in front.

const VK = { CONTROL: 0x11, LCONTROL: 0xA2, RCONTROL: 0xA3, SUBTRACT: 0x6D, INSERT: 0x2D, DELETE: 0x2E, HOME: 0x24, END: 0x23,
  LEFT: 0x25, UP: 0x26, RIGHT: 0x27, DOWN: 0x28, F1: 0x70, F9: 0x78, F11: 0x7A, F12: 0x7B };
// arrow keys: scan codes as the DLL sent them (always with the extended flag)
const ARROW = { [VK.LEFT]: 0x4B, [VK.UP]: 0x48, [VK.RIGHT]: 0x4D, [VK.DOWN]: 0x50 };
const F_SCAN = [0, 0x3B, 0x3C, 0x3D, 0x3E, 0x3F, 0x40, 0x41, 0x42, 0x43];   // F1..F9 scan codes, index = page
const KILL_PRESSES = 5;

function modeForPage(page) { return page === 2 ? 2 : page === 5 ? 3 : 1; }

class PitKeys {
  constructor(cfg) {
    this.page = 0;               // last Pit Service Control page (1..9), 0 = none yet
    this.mode = 1;               // remap mode while button saving is on
    this.ctrl = false;           // left Ctrl held
    this.minus = 0;              // numpad-minus presses while Ctrl is held
    this.down = new Set();       // keys we have seen go down (to tell a repeat from a fresh press)
    this.flipDown = null;        // the F-key sent for the F11 / F12 press that is still held
    this.remapDown = new Map();  // original key -> arrow we sent for it (so the key-up releases the same arrow)
    this.configure(cfg || {});
  }

  configure(cfg) {
    this.flip = !!cfg.flip;
    // pages: array of page numbers (1..9) or a bit mask (bit 0 = F1)
    let mask = 0;
    if (Array.isArray(cfg.pages)) for (const p of cfg.pages) { const n = Number(p); if (n >= 1 && n <= 9) mask |= 1 << (n - 1); }
    else mask = (Number(cfg.pages) >>> 0) & 0x1FF;
    this.mask = mask;
    this.saving = !!cfg.saving;
    this.kill = cfg.kill !== false;
  }

  // NR2003 left the foreground: forget held keys so nothing stays "down"
  reset() { this.ctrl = false; this.minus = 0; this.down.clear(); this.flipDown = null; this.remapDown.clear(); }

  _step(dir) {
    if (!this.mask) return 0;
    let p = this.page;
    for (let i = 0; i < 9; i++) {
      p += dir;
      if (p > 9) p = 1; else if (p < 1) p = 9;
      if (this.mask & (1 << (p - 1))) return p;
    }
    return 0;
  }

  // One key event from the keyboard (never one we sent ourselves).
  // ev = { vk, ext (extended key), up (key up) }. Returns { swallow, send: [{ vk, scan, ext, up }], events: [...] }.
  key(ev) {
    const vk = ev.vk | 0, up = !!ev.up, ext = !!ev.ext;
    const repeat = !up && this.down.has(vk);
    if (up) this.down.delete(vk); else this.down.add(vk);
    const out = { swallow: false, send: [], events: [] };

    // ── Ctrl + numpad minus x5 ──
    if (this.kill) {
      if (vk === VK.LCONTROL || vk === VK.CONTROL) { this.ctrl = !up; if (up) this.minus = 0; }
      else if (vk === VK.SUBTRACT && this.ctrl) {
        if (!up && !repeat && ++this.minus >= KILL_PRESSES) { this.minus = 0; out.events.push('terminate'); }
      } else if (!up && vk !== VK.RCONTROL) { this.minus = 0; }
    }

    // ── F1..F9: the page the player looked at last ──
    if (vk >= VK.F1 && vk <= VK.F9) {
      if (!up) { const p = vk - VK.F1 + 1; if (p !== this.page) out.events.push('page:' + p); this.page = p; this.mode = modeForPage(p); }
      return out;
    }

    // ── F11 / F12 page flipping ──
    if ((vk === VK.F11 || vk === VK.F12) && this.flip && this.mask) {
      out.swallow = true;
      if (up) {
        if (this.flipDown) { out.send.push({ vk: this.flipDown, scan: F_SCAN[this.flipDown - VK.F1 + 1], ext: true, up: true }); this.flipDown = null; }
        return out;
      }
      if (!repeat || !this.flipDown) {
        if (this.flipDown) out.send.push({ vk: this.flipDown, scan: F_SCAN[this.flipDown - VK.F1 + 1], ext: true, up: true });
        const p = this._step(vk === VK.F11 ? -1 : 1);
        if (!p) { out.swallow = false; return out; }
        if (p !== this.page) out.events.push('page:' + p);
        this.page = p; this.mode = modeForPage(p);
        this.flipDown = VK.F1 + p - 1;
      }
      out.send.push({ vk: this.flipDown, scan: F_SCAN[this.page], ext: true, up: false });
      return out;
    }

    // ── button saving remaps (nav-cluster keys only) ──
    if (this.saving) {
      let arrow = 0;
      if (up) arrow = this.remapDown.get(vk) || 0;      // a release is only changed when its press was
      else if (ext) {
        const m = this.mode;
        if (vk === VK.HOME) arrow = m === 2 ? VK.UP : VK.LEFT;
        else if (vk === VK.END) arrow = m === 2 ? VK.DOWN : VK.RIGHT;
        else if (vk === VK.INSERT && m === 3) arrow = VK.UP;
        else if (vk === VK.DELETE && m === 3) arrow = VK.DOWN;
      }
      if (arrow) {
        if (up) this.remapDown.delete(vk); else this.remapDown.set(vk, arrow);
        out.swallow = true;
        out.send.push({ vk: arrow, scan: ARROW[arrow], ext: true, up });
      }
    }
    return out;
  }
}

module.exports = { PitKeys, VK, ARROW, F_SCAN, KILL_PRESSES, modeForPage };
