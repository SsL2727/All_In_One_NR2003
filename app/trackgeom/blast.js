// PKWARE Data Compression Library "implode" decoder (a port of Mark Adler's blast.c from zlib's contrib/blast, zlib licence).
// NR2003's track archives (<track>.dat) store their compressed files this way: entry type 517, data starting 00 06 (binary
// literals, 4 KB dictionary).
'use strict';

function huff(rep) {
  const lengths = [];
  for (const b of rep) { const len = b & 15, cnt = (b >> 4) + 1; for (let i = 0; i < cnt; i++) lengths.push(len); }
  const MAXBITS = 13, count = new Array(MAXBITS + 1).fill(0);
  for (const l of lengths) count[l]++;
  const offs = new Array(MAXBITS + 1).fill(0);
  for (let l = 1; l < MAXBITS; l++) offs[l + 1] = offs[l] + count[l];
  const symbol = new Array(lengths.length).fill(0);
  lengths.forEach((l, s) => { if (l) symbol[offs[l]++] = s; });
  return { count, symbol };
}
const LIT = huff([11, 124, 8, 7, 28, 7, 188, 13, 76, 4, 10, 8, 12, 10, 12, 10, 8, 23, 8, 9, 7, 6, 7, 8, 7, 6, 55, 8, 23, 24, 12, 11, 7, 9, 11, 12, 6, 7, 22, 5, 7, 24, 6, 11, 9, 6, 7, 22, 7, 11, 38, 7, 9, 8, 25, 11, 8, 11, 9, 12, 8, 12, 5, 38, 5, 38, 5, 11, 7, 5, 6, 21, 6, 10, 53, 8, 7, 24, 10, 27, 44, 253, 253, 253, 252, 252, 252, 13, 12, 45, 12, 45, 12, 61, 12, 45, 44, 173]);
const LEN = huff([2, 35, 36, 53, 38, 23]);
const DIST = huff([2, 20, 53, 230, 247, 151, 248]);
const BASE = [3, 2, 4, 5, 6, 7, 8, 9, 10, 12, 16, 24, 40, 72, 136, 264];
const EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8];

// data: Buffer of compressed bytes; size: the expected output size (from the archive), used to size the buffer
function blast(data, size) {
  let p = 0, bitbuf = 0, bitcnt = 0;
  const bits = (need) => {
    let val = bitbuf;
    while (bitcnt < need) {
      if (p >= data.length) throw new Error('blast: out of input');
      val |= data[p++] << bitcnt; bitcnt += 8;
    }
    bitbuf = val >>> need; bitcnt -= need;
    return val & ((1 << need) - 1);
  };
  const decode = (h) => {
    let code = 0, first = 0, index = 0;
    for (let len = 1; len <= 13; len++) {
      code |= bits(1) ^ 1;
      const count = h.count[len];
      if (code < first + count) return h.symbol[index + (code - first)];
      index += count; first += count; first <<= 1; code <<= 1;
    }
    throw new Error('blast: bad code');
  };
  const lit = bits(8);
  if (lit > 1) throw new Error('blast: not a PKWARE implode stream');
  const dict = bits(8);
  if (dict < 4 || dict > 6) throw new Error('blast: bad dictionary size');
  let out = Buffer.alloc(size > 0 ? size : data.length * 8), n = 0;
  const grow = () => { const o = Buffer.alloc(out.length * 2); out.copy(o, 0, 0, n); out = o; };
  for (;;) {
    if (bits(1)) {
      const sym = decode(LEN), len = BASE[sym] + bits(EXTRA[sym]);
      if (len === 519) break;                                  // end of stream
      const sb = len === 2 ? 2 : dict;
      const dist = (decode(DIST) << sb) + bits(sb) + 1;
      if (dist > n) throw new Error('blast: distance too far back');
      while (n + len > out.length) grow();
      for (let i = 0; i < len; i++) { out[n] = out[n - dist]; n++; }
    } else {
      if (n >= out.length) grow();
      out[n++] = lit ? decode(LIT) : bits(8);
    }
  }
  return out.subarray(0, n);
}

module.exports = { blast };
