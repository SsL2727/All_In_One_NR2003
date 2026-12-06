// PlayStation controller rumble reports (DualShock 4 and DualSense), USB and Bluetooth.
// Layouts follow SDL's HIDAPI drivers (SDL_hidapi_ps4.c / SDL_hidapi_ps5.c, zlib licence): only the rumble fields and their
// "valid" flags are set, so the light bar, player lights, microphone light and adaptive triggers are left alone.
// Each builder returns { id, data } for WebHID's device.sendReport(id, data): data is the report WITHOUT the report id byte.
// low = the big (left, low-frequency) motor, high = the small (right, high-frequency) motor, both 0..1.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PSReports = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SONY = 0x054c;
  // DualShock 4 (both models, the wireless adapter) and DualSense / DualSense Edge
  const DS4 = [0x05c4, 0x09cc, 0x0ba0], DS5 = [0x0ce6, 0x0df2];

  let table = null;
  function crc32(bytes, seed) {
    if (!table) {
      table = new Uint32Array(256);
      for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
    }
    let c = (seed == null ? 0xffffffff : seed) >>> 0;
    for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return c >>> 0;
  }
  // Bluetooth output reports end in a CRC-32 over 0xA2 (the HID output header), the report id and the report body
  function sealBt(id, data) {
    const head = new Uint8Array([0xa2, id]);
    let c = crc32(head);
    c = crc32(data.subarray(0, data.length - 4), c) ^ 0xffffffff;
    c >>>= 0;
    data[data.length - 4] = c & 0xff; data[data.length - 3] = (c >>> 8) & 0xff; data[data.length - 2] = (c >>> 16) & 0xff; data[data.length - 1] = (c >>> 24) & 0xff;
    return data;
  }
  const b8 = (x) => Math.max(0, Math.min(255, Math.round((Number(x) || 0) * 255)));

  // DualShock 4 USB: report 0x05, 32 bytes with the id -> 31 bytes of data. [0] valid flags (0x01 = rumble), [3] right/high, [4] left/low
  function ds4Usb(low, high) {
    const d = new Uint8Array(31);
    d[0] = 0x01; d[3] = b8(high); d[4] = b8(low);
    return { id: 0x05, data: d };
  }
  // DualShock 4 Bluetooth: report 0x11, 78 bytes with the id -> 77 of data. [0] 0xC0 | interval, [2] valid flags, [5] right/high, [6] left/low, CRC last
  function ds4Bt(low, high) {
    const d = new Uint8Array(77);
    d[0] = 0xc0; d[2] = 0x01; d[5] = b8(high); d[6] = b8(low);
    return { id: 0x11, data: sealBt(0x11, d) };
  }
  // DualSense effects block (47 bytes): [0] enable bits 1, [1] enable bits 2 (lights, left alone), [2] right/high, [3] left/low, [38] enable bits 3
  //  improved (firmware 2.24 and newer, SDL's "enhanced rumble"): bits1 0x02 (audio haptics off), bits3 0x04, full-scale motors
  //  compatible (older firmware): bits1 0x01 | 0x02 (rumble emulation), motors at half scale like SDL
  // both motors at 0: no bits, which hands the motors back to the controller's audio haptics
  function ds5Block(low, high, mode) {
    const e = new Uint8Array(47);
    const lo = b8(low), hi = b8(high);
    if (lo || hi) {
      if (mode === 'compatible') { e[0] = 0x03; e[2] = hi >> 1; e[3] = lo >> 1; }
      else { e[0] = 0x02; e[38] = 0x04; e[2] = hi; e[3] = lo; }
    }
    return e;
  }
  // DualSense USB: report 0x02, 48 bytes with the id -> the 47-byte block
  function ds5Usb(low, high, mode) { return { id: 0x02, data: ds5Block(low, high, mode) }; }
  // DualSense Bluetooth: report 0x31, 78 bytes with the id -> 77 of data: [0] tag / sequence, [1] 0x10, the block from [2], CRC last
  function ds5Bt(low, high, mode, seq) {
    const d = new Uint8Array(77);
    d[0] = ((seq || 0) & 0x0f) << 4; d[1] = 0x10;
    d.set(ds5Block(low, high, mode), 2);
    return { id: 0x31, data: sealBt(0x31, d) };
  }

  // which kind of controller a WebHID device is, and how it is connected (USB devices list the USB output report)
  function kindOf(dev) {
    if (!dev || dev.vendorId !== SONY) return null;
    const outs = new Set();
    for (const c of dev.collections || []) for (const r of c.outputReports || []) outs.add(r.reportId);
    if (DS4.includes(dev.productId)) return { model: 'ds4', bt: !outs.has(0x05) && outs.has(0x11) };
    if (DS5.includes(dev.productId)) return { model: 'ds5', bt: !outs.has(0x02) && outs.has(0x31) };
    return null;
  }
  function report(kind, low, high, opts) {
    const o = opts || {};
    if (!kind) return null;
    if (kind.model === 'ds4') return kind.bt ? ds4Bt(low, high) : ds4Usb(low, high);
    return kind.bt ? ds5Bt(low, high, o.mode, o.seq) : ds5Usb(low, high, o.mode);
  }
  return { SONY, DS4, DS5, crc32, ds4Usb, ds4Bt, ds5Usb, ds5Bt, kindOf, report };
}));
