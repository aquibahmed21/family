(function() {
  "use strict";
  const NATIVE_HASH_MAX = 32 * 1024 * 1024;
  const HASH_SLICE = 10 * 1024 * 1024;
  const K = Uint32Array.from([
    1116352408,
    1899447441,
    3049323471,
    3921009573,
    961987163,
    1508970993,
    2453635748,
    2870763221,
    3624381080,
    310598401,
    607225278,
    1426881987,
    1925078388,
    2162078206,
    2614888103,
    3248222580,
    3835390401,
    4022224774,
    264347078,
    604807628,
    770255983,
    1249150122,
    1555081692,
    1996064986,
    2554220882,
    2821834349,
    2952996808,
    3210313671,
    3336571891,
    3584528711,
    113926993,
    338241895,
    666307205,
    773529912,
    1294757372,
    1396182291,
    1695183700,
    1986661051,
    2177026350,
    2456956037,
    2730485921,
    2820302411,
    3259730800,
    3345764771,
    3516065817,
    3600352804,
    4094571909,
    275423344,
    430227734,
    506948616,
    659060556,
    883997877,
    958139571,
    1322822218,
    1537002063,
    1747873779,
    1955562222,
    2024104815,
    2227730452,
    2361852424,
    2428436474,
    2756734187,
    3204031479,
    3329325298
  ]);
  const H0 = [1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225];
  const rotr = (x, n) => x >>> n | x << 32 - n;
  class Sha256 {
    constructor() {
      this.h = Uint32Array.from(H0);
      this.buf = new Uint8Array(64);
      this.bufLen = 0;
      this.total = 0;
      this.W = new Uint32Array(64);
    }
    update(data) {
      this.total += data.length;
      let i = 0;
      if (this.bufLen > 0) {
        const take = Math.min(64 - this.bufLen, data.length);
        this.buf.set(data.subarray(0, take), this.bufLen);
        this.bufLen += take;
        i = take;
        if (this.bufLen === 64) {
          this.compress(this.buf, 0);
          this.bufLen = 0;
        }
      }
      while (data.length - i >= 64) {
        this.compress(data, i);
        i += 64;
      }
      if (i < data.length) {
        this.buf.set(data.subarray(i), 0);
        this.bufLen = data.length - i;
      }
      return this;
    }
    hex() {
      const bitLen = this.total * 8;
      const pad = new Uint8Array(128);
      pad[0] = 128;
      const padLen = this.bufLen < 56 ? 56 - this.bufLen : 120 - this.bufLen;
      const tail = new Uint8Array(padLen + 8);
      tail.set(pad.subarray(0, padLen), 0);
      const view = new DataView(tail.buffer);
      view.setUint32(padLen, Math.floor(bitLen / 4294967296));
      view.setUint32(padLen + 4, bitLen >>> 0);
      const saved = this.total;
      this.update(tail);
      this.total = saved;
      let out = "";
      for (const word of this.h) out += (word >>> 0).toString(16).padStart(8, "0");
      return out;
    }
    compress(b, o) {
      const W = this.W;
      for (let i = 0; i < 16; i++) {
        const p = o + i * 4;
        W[i] = (b[p] << 24 | b[p + 1] << 16 | b[p + 2] << 8 | b[p + 3]) >>> 0;
      }
      for (let i = 16; i < 64; i++) {
        const x = W[i - 15];
        const y = W[i - 2];
        const s0 = rotr(x, 7) ^ rotr(x, 18) ^ x >>> 3;
        const s1 = rotr(y, 17) ^ rotr(y, 19) ^ y >>> 10;
        W[i] = W[i - 16] + s0 + W[i - 7] + s1 >>> 0;
      }
      const h = this.h;
      let a = h[0], bb = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = e & f ^ ~e & g;
        const t1 = hh + S1 + ch + K[i] + W[i] >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = a & bb ^ a & c ^ bb & c;
        const t2 = S0 + maj >>> 0;
        hh = g;
        g = f;
        f = e;
        e = d + t1 >>> 0;
        d = c;
        c = bb;
        bb = a;
        a = t1 + t2 >>> 0;
      }
      h[0] = h[0] + a >>> 0;
      h[1] = h[1] + bb >>> 0;
      h[2] = h[2] + c >>> 0;
      h[3] = h[3] + d >>> 0;
      h[4] = h[4] + e >>> 0;
      h[5] = h[5] + f >>> 0;
      h[6] = h[6] + g >>> 0;
      h[7] = h[7] + hh >>> 0;
    }
  }
  const toHex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
  async function fileId(blob) {
    let hash;
    if (blob.size <= NATIVE_HASH_MAX) {
      hash = toHex(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()));
    } else {
      const sha = new Sha256();
      for (let off = 0; off < blob.size; off += HASH_SLICE) {
        sha.update(new Uint8Array(await blob.slice(off, off + HASH_SLICE).arrayBuffer()));
      }
      hash = sha.hex();
    }
    return `${hash}_${blob.size}`;
  }
  const scope = self;
  scope.onmessage = async (e) => {
    const { id, blob } = e.data;
    try {
      scope.postMessage({ id, ok: true, fileId: await fileId(blob) });
    } catch (err) {
      scope.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  };
})();
