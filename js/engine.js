/*
 * UtaDoodle singing engine.
 *
 * Everything inside utaEngine() runs in the AudioWorklet thread. The function is turned into
 * text and loaded from a Blob, so it must not use anything defined outside of itself.
 *
 * How a voice is made: each note is a sum of sine harmonics (k * f0). The loudness of every
 * harmonic is read from a vocal-tract curve built from 5 formants (resonances). Moving the
 * formants makes vowels and consonant transitions; filtered noise makes k/t/s/h sounds.
 */
function utaEngine() {
  'use strict';

  const SR = sampleRate;
  const ISR = 1 / SR;
  const TAU = 6.283185307179586;
  const TICK = 64;                 // control block: envelopes and harmonic levels update here
  const TDT = TICK / SR;
  const MAXH = 44;                 // most harmonics one note may use
  const MAXNOTES = 26;
  const FTOP = Math.min(0.42 * SR, 11000);

  // Vowel formants F1..F3 in Hz for a grown woman; presets scale them (smaller head = higher).
  const VOW = {
    a: [830, 1380, 2850],
    i: [300, 2550, 3300],
    u: [350, 1320, 2600],
    e: [520, 2150, 2900],
    o: [500, 880, 2750],
    N: [270, 1150, 2450],          // hummed "n"
  };
  const F4 = 3950, F5 = 4950;
  const BW = [85, 105, 150, 210, 290];

  // loc = where the formants start when the consonant opens into the vowel.
  // b = burst [centre Hz, Q, level, seconds]; n = hiss [centre Hz, Q, level, highpass?]
  const CONS = {
    '': { k: 'v' },
    m: { k: 'nas', loc: [270, 950, 2250], d: 0.075 },
    n: { k: 'nas', loc: [270, 1750, 2700], d: 0.07 },
    b: { k: 'stop', vd: 1, loc: [300, 850, 2300], bar: 0.05, b: [900, 0.7, 0.22, 0.010] },
    d: { k: 'stop', vd: 1, loc: [300, 1800, 2750], bar: 0.045, b: [3800, 1.0, 0.26, 0.010] },
    g: { k: 'stop', vd: 1, loc: [300, 2100, 2400], bar: 0.05, b: [2000, 1.5, 0.26, 0.014] },
    p: { k: 'stop', vd: 0, loc: [300, 850, 2300], b: [1000, 0.6, 0.40, 0.010], asp: 0.02 },
    t: { k: 'stop', vd: 0, loc: [300, 1800, 2750], b: [4200, 1.0, 0.48, 0.012], asp: 0.03 },
    k: { k: 'stop', vd: 0, loc: [300, 2100, 2400], b: [2100, 1.6, 0.48, 0.016], asp: 0.04 },
    s: { k: 'fric', loc: [300, 1800, 2750], n: [6800, 1.0, 0.13, 1], d: 0.11 },
    sh: { k: 'fric', loc: [300, 2100, 2700], n: [3300, 1.6, 0.34, 0], d: 0.11 },
    h: { k: 'fric', n: [0, 0.8, 0.17, 0], d: 0.075 },
    f: { k: 'fric', loc: [300, 1000, 2300], n: [2400, 0.5, 0.15, 0], d: 0.075 },
    z: { k: 'fric', vd: 1, loc: [300, 1800, 2750], n: [6500, 1.0, 0.09, 1], d: 0.075 },
    j: { k: 'fric', vd: 1, loc: [300, 2100, 2700], n: [3300, 1.6, 0.24, 0], d: 0.06, burst: 1 },
    ch: { k: 'fric', loc: [300, 2100, 2700], n: [3300, 1.6, 0.36, 0], d: 0.075, burst: 1 },
    ts: { k: 'fric', loc: [300, 1800, 2750], n: [6500, 1.0, 0.14, 1], d: 0.075, burst: 1 },
    r: { k: 'liq', loc: [380, 1500, 2300], d: 0.028, lv: 0.42, tr: 0.02 },
    l: { k: 'liq', loc: [360, 1250, 2950], d: 0.06, lv: 0.7, tr: 0.03 },
    y: { k: 'liq', loc: [290, 2450, 3200], d: 0.035, lv: 0.8, tr: 0.045, full: 1 },
    w: { k: 'liq', loc: [320, 750, 2350], d: 0.035, lv: 0.8, tr: 0.045, full: 1 },
  };
  const ALIAS = {
    c: 'k', q: 'k', x: 's', v: 'b', th: 's', ph: 'f', dz: 'z', dj: 'j', tch: 'ch', wh: 'w',
    ck: 'k', sy: 'sh', ty: 'ch', zy: 'j', jy: 'j', shy: 'sh', chy: 'ch', cy: 'ch',
  };

  const sylCache = new Map();
  function parseSyl(text) {
    const key = String(text == null ? 'a' : text);
    let hit = sylCache.get(key);
    if (hit) return hit;
    const s = key.toLowerCase().replace(/[^a-z]/g, '');
    const m = /^([^aeiou]*)([aeiou]?)/.exec(s);
    let c = m[1], v = m[2], pal = 0;
    if (!v) {
      if (c === 'n' || c === 'm' || c === 'nn' || c === 'mm' || c === 'ng') { v = 'N'; c = ''; }
      else v = 'a';
    }
    if (ALIAS[c]) c = ALIAS[c];
    if (c.length > 1 && c[c.length - 1] === 'y') { pal = 1; c = c.slice(0, -1); if (ALIAS[c]) c = ALIAS[c]; }
    if (c && !CONS[c]) {
      const two = c.slice(0, 2), one = c[0];
      c = CONS[two] ? two : (ALIAS[two] || (CONS[one] ? one : (ALIAS[one] || '')));
    }
    hit = { c, v, pal };
    if (sylCache.size > 500) sylCache.clear();
    sylCache.set(key, hit);
    return hit;
  }

  const tickCoef = (tau) => (tau <= 0 ? 1 : 1 - Math.exp(-TDT / tau));
  const sampCoef = (tau) => (tau <= 0 ? 1 : 1 - Math.exp(-ISR / tau));

  const DEFAULT_PRESET = {
    fs: 1.15, bw: 1, slope: 0.85, tiltFc: 4000, tiltN: 1, pres: 0.8, h1: 0, even: 1, breath: 0.04, whisp: 0, voiced: 1,
    vibRate: 5.6, vibDepth: 28, vibDelay: 0.28, drift: 5, scoop: 0.45, oct: 0, gain: 1,
    glideMul: 1, attack: 0.02, release: 0.05,
  };

  // One filter (Zavalishin state variable). Returns band or high output.
  class Svf {
    constructor() { this.a1 = 0; this.a2 = 0; this.a3 = 0; this.k = 1; this.s1 = 0; this.s2 = 0; this.hp = 0; }
    set(fc, q, hp) {
      const g = Math.tan(Math.PI * Math.min(fc, 0.45 * SR) * ISR);
      this.k = 1 / q;
      this.a1 = 1 / (1 + g * (g + this.k));
      this.a2 = g * this.a1;
      this.a3 = g * this.a2;
      this.hp = hp ? 1 : 0;
    }
    run(x) {
      const v3 = x - this.s2;
      const v1 = this.a1 * this.s1 + this.a2 * v3;
      const v2 = this.s2 + this.a2 * this.s1 + this.a3 * v3;
      this.s1 = 2 * v1 - this.s1;
      this.s2 = 2 * v2 - this.s2;
      return this.hp ? x - this.k * v1 - v2 : v1 * this.k;
    }
  }

  class Note {
    constructor(id, P, o) {
      this.id = id;
      this.P = P;
      this.vid = o.v;
      this.live = !!o.live;
      this.gain = o.gain == null ? 1 : o.gain;
      const pan = Math.max(-1, Math.min(1, o.pan || 0));
      this.gl = Math.cos((pan + 1) * 0.25 * Math.PI) * 1.4142;
      this.gr = Math.sin((pan + 1) * 0.25 * Math.PI) * 1.4142;
      // pitch
      this.mt = o.midi == null ? 69 : o.midi;
      this.times = o.times || null;
      this.midis = o.midis || null;
      this.ci = 0;
      if (this.midis && this.midis.length) this.mt = this.midis[0];
      this.pm = this.mt;
      this.lastMt = this.mt;
      this.speed = 0;
      this.vibT = 0;
      this.vibPh = Math.random();
      this.d1 = Math.random();
      this.d2 = Math.random();
      this.scoop = 0;
      this.ph = Math.random();
      this.f = 0;
      // timing
      this.t = 0;
      this.dur = o.dur == null ? Infinity : o.dur;
      this.syls = o.syls || null;
      this.si = 0;
      this.rel = false;
      this.dead = false;
      // articulation state
      this.fm = [500, 1500, 2800];
      this.ft = [500, 1500, 2800];
      this.fC = 1;
      this.va = 0; this.vaT = 0; this.vaC = sampCoef(0.02);
      this.nz = 0; this.nzT = 0; this.nzC = 1;
      this.na = 0; this.naT = 0; this.naC = sampCoef(0.005);
      this.steps = [];
      this.sylT = 0;
      this.A = new Float64Array(MAXH);
      this.dA = new Float64Array(MAXH);
      this.K = 0;
      this.nf = new Svf(); this.nf.set(3000, 1, 0);
      this.bf = new Svf(); this.bf.set(Math.min(3000 * P.fs, 0.4 * SR), 0.7, 0);
      this.wf = P.whisp > 0 ? [new Svf(), new Svf(), new Svf()] : null;
      this.started = false;
    }

    // Queue the moves (formants, loudness, noise) that speak one syllable.
    say(text, first) {
      const S = parseSyl(text), P = this.P, fs = P.fs;
      const C = CONS[S.c] || CONS[''];
      const V = VOW[S.v].map((x) => x * fs);
      const st = [];
      let loc = C.loc, full = C.full, tr = C.tr || 0.022;
      if (S.pal) { loc = [290, 2350, 3100]; full = 1; tr = 0.05; }
      let start = V;
      if (loc) {
        start = full
          ? loc.map((x) => x * fs)
          : [Math.min(loc[0] * fs, V[0]), V[1] + (loc[1] * fs - V[1]) * 0.6, V[2] + (loc[2] * fs - V[2]) * 0.5];
      }
      const hum = S.v === 'N';
      const top = hum ? 0.75 : 1;
      const nzEnd = hum ? 1 : 0;
      const k = C.k;
      if (k === 'v') {
        st.push({ t: 0, F: V, fT: first ? 0 : 0.035, va: top, vaT: first ? P.attack : 0.02, nz: nzEnd, nzT: first ? 0 : 0.02 });
      } else if (k === 'nas') {
        st.push({ t: 0, F: start, fT: first ? 0 : 0.015, va: 0.5, vaT: 0.012, nz: 1, nzT: first ? 0 : 0.008 });
        st.push({ t: C.d, F: V, fT: tr, va: top, vaT: 0.010, nz: nzEnd, nzT: 0.006 });
      } else if (k === 'stop' && C.vd) {
        const bar = first ? 0.03 : C.bar;
        st.push({ t: 0, va: 0.2, vaT: 0.008, nz: 1, nzT: first ? 0 : 0.006 });
        st.push({ t: bar, F: start, fT: 0, nz: 0, nzT: 0.003, na: C.b[2], naT: 0, nf: [C.b[0] * fs, C.b[1], 0] });
        st.push({ t: bar + 0.001, F: V, fT: tr, va: top, vaT: 0.012, nz: nzEnd, nzT: 0.003 });
        st.push({ t: bar + C.b[3], na: 0, naT: 0.005 });
      } else if (k === 'stop') {
        const cl = first ? 0 : 0.045;
        st.push({ t: 0, va: 0, vaT: 0.006 });
        st.push({ t: cl, F: start, fT: 0, nz: 0, nzT: 0, na: C.b[2], naT: 0, nf: [C.b[0] * fs, C.b[1], 0] });
        st.push({ t: cl + C.b[3], na: 0.1, naT: 0.004, nf: [Math.min(1900 * fs, V[1] * 1.1), 0.7, 0] });
        st.push({ t: cl + C.b[3] + C.asp, na: 0, naT: 0.012, F: V, fT: tr, va: top, vaT: 0.012, nz: nzEnd, nzT: 0.01 });
      } else if (k === 'fric') {
        const fc = C.n[0] ? C.n[0] * (C.n[3] ? 1 : fs) : V[1];
        const first0 = { t: 0, va: C.vd ? 0.32 : 0, vaT: 0.008, na: C.n[2], naT: C.burst ? 0.002 : 0.015, nf: [fc, C.n[1], C.n[3]] };
        if (!loc) { first0.F = V; first0.fT = first ? 0 : 0.03; }
        else if (C.vd) { first0.F = start; first0.fT = first ? 0 : 0.015; }
        st.push(first0);
        const rel = { t: C.d, na: 0, naT: 0.012, va: top, vaT: 0.014, nz: nzEnd, nzT: 0.01 };
        st.push(rel);
        if (loc) { st.push({ t: C.d, F: start, fT: C.vd ? 0.004 : 0 }); st.push({ t: C.d + 0.001, F: V, fT: tr }); }
      } else {                      // liquids and glides: r l y w
        st.push({ t: 0, F: start, fT: first ? 0 : 0.012, va: C.lv, vaT: first ? 0.012 : 0.01, nz: 0, nzT: first ? 0 : 0.01 });
        st.push({ t: C.d, F: V, fT: tr, va: top, vaT: 0.015, nz: nzEnd, nzT: 0.01 });
      }
      st.sort((a, b) => a.t - b.t);
      this.steps = st;
      this.sylT = 0;
      if (first) this.scoop = P.scoop;
    }

    apply(s) {
      if (s.F) {
        this.ft = s.F;
        if (!s.fT) this.fm = s.F.slice();
        this.fC = tickCoef(s.fT || 0.001);
      }
      if (s.va != null && !this.rel) { this.vaT = s.va; this.vaC = sampCoef(s.vaT); }
      if (s.nz != null) { this.nzT = s.nz; this.nzC = tickCoef(s.nzT); if (!s.nzT) this.nz = s.nz; }
      if (s.nf) this.nf.set(s.nf[0], s.nf[1], s.nf[2]);
      if (s.na != null && !this.rel) { this.naT = s.na; this.naC = sampCoef(s.naT); if (!s.naT) this.na = s.na; }
    }

    release(tau) {
      if (this.rel && tau >= this.relTau) return;
      this.rel = true;
      this.relTau = tau;
      this.vaT = 0; this.vaC = sampCoef(tau);
      this.naT = 0; this.naC = sampCoef(Math.min(tau, 0.02));
      this.steps = [];
    }

    // Render one control block into the mix. cfg = global settings.
    tick(L, R, off, cfg, kmax) {
      const P = this.P;
      // ---- timeline: scripted pitch, syllables, end of note
      if (this.times) {
        const tm = this.times, md = this.midis, last = tm.length - 1;
        let i = this.ci;
        while (i < last && tm[i + 1] <= this.t) i++;
        this.ci = i;
        if (i >= last) this.mt = md[last];
        else {
          const span = tm[i + 1] - tm[i];
          const u = span > 1e-6 ? (this.t - tm[i]) / span : 1;
          this.mt = md[i] + (md[i + 1] - md[i]) * Math.max(0, Math.min(1, u));
        }
      }
      if (this.syls) {
        while (this.si < this.syls.length && this.syls[this.si][0] <= this.t) {
          this.say(this.syls[this.si][1], this.si === 0);
          this.si++;
        }
      }
      if (!this.rel && this.t >= this.dur) this.release(P.release);
      while (this.steps.length && this.steps[0].t <= this.sylT) this.apply(this.steps.shift());

      // ---- pitch: glide, vibrato, slow drift, scoop
      if (!this.started) { this.pm = this.mt; this.lastMt = this.mt; this.started = true; }
      const sp = Math.abs(this.mt - this.lastMt) / TDT;
      this.lastMt = this.mt;
      this.speed += (sp - this.speed) * 0.08;
      this.pm += (this.mt - this.pm) * tickCoef(cfg.glide * P.glideMul);
      this.vibT = this.speed < 2.5 ? this.vibT + TDT : Math.max(0, this.vibT - 4 * TDT);
      let va = (this.vibT - P.vibDelay) / 0.35;
      va = va <= 0 ? 0 : va >= 1 ? 1 : va * va * (3 - 2 * va);
      this.vibPh += P.vibRate * TDT;
      this.d1 += 0.63 * TDT; this.d2 += 1.71 * TDT;
      const cents = Math.sin(TAU * this.vibPh) * P.vibDepth * va * cfg.vib
        + P.drift * (0.6 * Math.sin(TAU * this.d1) + 0.4 * Math.sin(TAU * this.d2));
      this.scoop *= 1 - tickCoef(0.045);
      const pitch = this.pm + P.oct * 12 + cents * 0.01 - this.scoop;
      let f0 = 440 * Math.pow(2, (pitch - 69) / 12);
      if (f0 < 40) f0 = 40; else if (f0 > 2400) f0 = 2400;
      const fPrev = this.f || f0;
      const df = (f0 - fPrev) / TICK;

      // ---- formants move toward their targets
      const fm = this.fm, ft = this.ft, fC = this.fC;
      fm[0] += (ft[0] - fm[0]) * fC; fm[1] += (ft[1] - fm[1]) * fC; fm[2] += (ft[2] - fm[2]) * fC;
      this.nz += (this.nzT - this.nz) * this.nzC;
      const nz = this.nz;

      // Sopranos open the mouth so F1 follows a high note; do the same.
      let F1 = fm[0]; if (F1 < f0 * 1.04) F1 = f0 * 1.04;
      let F2 = fm[1]; if (F2 < F1 + 220) F2 = F1 + 220;
      let F3 = fm[2]; if (F3 < F2 + 300) F3 = F2 + 300;
      const fs = P.fs;
      const F4s = Math.max(F4 * fs, F3 + 400), F5s = Math.max(F5 * fs, F4s + 500);
      const bwm = P.bw * (1 + f0 / 2400);
      const B1 = BW[0] * bwm, B2 = BW[1] * bwm, B3 = BW[2] * bwm, B4 = BW[3] * bwm, B5 = BW[4] * bwm;
      const F1q = F1 * F1, F2q = F2 * F2, F3q = F3 * F3, F4q = F4s * F4s, F5q = F5s * F5s;
      const num = F1q * F2q * F3q * F4q * F5q;

      // ---- level of every harmonic
      let K = Math.floor(FTOP / f0); if (K > kmax) K = kmax; if (K < 1) K = 1;
      const A = this.A, dA = this.dA;
      const tmp = Note.tmp, tmpN = Note.tmpN;
      const fadeLo = FTOP * 0.82, fadeSpan = FTOP * 0.18;
      const tFc2 = 1 / (P.tiltFc * P.tiltFc), tN = -0.5 * P.tiltN, slope = -P.slope, pres = P.pres;
      const NF = 270 * fs, NFq = NF * NF, NB = 130;
      let pw = 0, pwN = 0;
      for (let k = 0; k < K; k++) {
        const f = (k + 1) * f0, f2 = f * f;
        let src = Math.pow(1 + f2 * tFc2, tN) * Math.pow(k + 1, slope);
        if (pres) { const pd = (f - 3200) * 0.001; src *= 1 + pres / (1 + pd * pd); }
        if (k === 0) src *= 1 + P.h1;
        else if (k & 1) src *= P.even;
        if (f > fadeLo) src *= Math.max(0, 1 - (f - fadeLo) / fadeSpan);
        let d = F1q - f2, e = B1 * f; let den = d * d + e * e;
        d = F2q - f2; e = B2 * f; den *= d * d + e * e;
        d = F3q - f2; e = B3 * f; den *= d * d + e * e;
        d = F4q - f2; e = B4 * f; den *= d * d + e * e;
        d = F5q - f2; e = B5 * f; den *= d * d + e * e;
        const a = src * num / Math.sqrt(den);
        tmp[k] = a; pw += a * a;
        if (nz > 0.001) {
          d = NFq - f2; e = NB * f;
          const an = src * NFq / Math.sqrt(d * d + e * e) / (1 + f2 / 490000) * (1 + 0.5 / (1 + Math.pow((f - 2500) / 400, 2)));
          tmpN[k] = an; pwN += an * an;
        }
      }
      const lc = Math.max(0.5, Math.min(1.25, Math.pow(f0 / 330, -0.35)));
      const base = 0.15 * P.gain * this.gain * lc;
      const nv = base * P.voiced * Math.pow(pw + 1e-30, -0.46) * (1 - nz);
      const nn = nz > 0.001 ? base * P.voiced * 0.5 * Math.pow(pwN + 1e-30, -0.46) * nz : 0;
      const Krun = Math.max(K, this.K);
      for (let k = 0; k < Krun; k++) {
        const target = k < K ? tmp[k] * nv + (nn ? tmpN[k] * nn : 0) : 0;
        dA[k] = (target - A[k]) / TICK;
      }
      this.K = K;

      // ---- whisper filters follow the formants
      const wf = this.wf;
      if (wf) { wf[0].set(F1, 5, 0); wf[1].set(F2, 7, 0); wf[2].set(F3, 8, 0); }

      // ---- samples
      let ph = this.ph, f = fPrev, vaS = this.va, naS = this.na;
      const vaT = this.vaT, vaC = this.vaC, naT = this.naT, naC = this.naC;
      const gl = this.gl, gr = this.gr, nf = this.nf, bf = this.bf;
      const breath = P.breath * base * 6, whisp = P.whisp * base * 5;
      const noiseG = 0.42 * P.gain * this.gain;
      const useNoise = breath > 0 || whisp > 0;
      for (let i = 0; i < TICK; i++) {
        vaS += (vaT - vaS) * vaC;
        naS += (naT - naS) * naC;
        f += df;
        ph += f * ISR; if (ph >= 1) ph -= 1;
        const th = TAU * ph;
        const c2 = 2 * Math.cos(th);
        let s0 = 0, s1 = Math.sin(th), acc = 0;
        for (let k = 0; k < Krun; k++) {
          acc += A[k] * s1;
          A[k] += dA[k];
          const s2 = c2 * s1 - s0; s0 = s1; s1 = s2;
        }
        let y = acc * vaS;
        if (naS > 1e-4 || useNoise) {
          const w = Math.random() * 2 - 1;
          if (naS > 1e-4) y += nf.run(w) * naS * noiseG;
          if (breath > 0) y += bf.run(w) * breath * vaS * (0.65 + 0.175 * c2);
          if (wf) y += (wf[0].run(w) + 0.7 * wf[1].run(w) + 0.4 * wf[2].run(w)) * whisp * vaS;
        }
        L[off + i] += y * gl;
        R[off + i] += y * gr;
      }
      this.ph = ph; this.f = f0; this.va = vaS; this.na = naS;
      this.t += TDT; this.sylT += TDT;
      if (this.rel && vaS < 4e-4 && naS < 4e-4) this.dead = true;
    }
  }
  Note.tmp = new Float64Array(MAXH);
  Note.tmpN = new Float64Array(MAXH);

  class SingProcessor extends AudioWorkletProcessor {
    constructor(options) {
      super();
      this.presets = {};
      this.notes = [];
      this.pending = [];
      this.cfg = { vib: 1, glide: 0.03 };
      this.mg = 1;
      this.lvCount = 0;
      this.wasActive = false;
      this.port.onmessage = (e) => this.onMsg(e.data);
      // Messages given at creation are handled before the first sample (needed for file export).
      const init = options && options.processorOptions && options.processorOptions.init;
      if (init) for (const m of init) this.onMsg(m);
    }

    preset(id) {
      return this.presets[id] || (this.presets[id] = Object.assign({}, DEFAULT_PRESET));
    }

    find(id) {
      for (let i = this.notes.length - 1; i >= 0; i--) if (this.notes[i].id === id && !this.notes[i].rel) return this.notes[i];
      return null;
    }

    add(n) {
      if (this.notes.length >= MAXNOTES) {
        const old = this.notes.find((x) => !x.rel) || this.notes[0];
        old.release(0.008);
      }
      this.notes.push(n);
    }

    onMsg(m) {
      switch (m.t) {
        case 'presets':
          this.presets = {};
          for (const id in m.presets) this.presets[id] = Object.assign({}, DEFAULT_PRESET, m.presets[id]);
          break;
        case 'cfg':
          if (m.vib != null) this.cfg.vib = m.vib;
          if (m.glide != null) this.cfg.glide = m.glide;
          break;
        case 'on': {
          const n = new Note(m.id, this.preset(m.v), { v: m.v, live: true, midi: m.midi, gain: m.gain, pan: m.pan });
          n.say(m.syl, true);
          this.add(n);
          break;
        }
        case 'pitch': { const n = this.find(m.id); if (n) n.mt = m.midi; break; }
        case 'syl': { const n = this.find(m.id); if (n) n.say(m.syl, false); break; }
        case 'off': { const n = this.find(m.id); if (n) n.release(n.P.release); break; }
        case 'score': {
          const now = currentFrame;
          for (const s of m.notes) {
            const sf = Math.round((m.t0 + s.t0) * SR);
            if (sf + s.dur * SR < now) continue;      // already over
            this.pending.push({ sf, s });
          }
          this.pending.sort((a, b) => a.sf - b.sf);
          break;
        }
        case 'stop':
          this.pending = [];
          for (const n of this.notes) if (!n.live) n.release(0.02);
          break;
        case 'panic':
          this.pending = [];
          for (const n of this.notes) n.release(0.01);
          break;
      }
    }

    process(inputs, outputs) {
      const out = outputs[0];
      const L = out[0], R = out.length > 1 ? out[1] : new Float32Array(L.length);
      const N = L.length;
      const frame = currentFrame;
      while (this.pending.length && this.pending[0].sf < frame + N) {
        const s = this.pending.shift().s;
        this.add(new Note(-1, this.preset(s.v), s));
      }
      const notes = this.notes;
      if (!notes.length) {
        if (this.wasActive) { this.wasActive = false; this.port.postMessage({ t: 'lv', lv: {}, n: 0 }); }
        return true;
      }
      const cnt = notes.length;
      const kmax = cnt <= 8 ? MAXH : cnt <= 14 ? 34 : 26;
      for (let off = 0; off + TICK <= N; off += TICK) {
        for (let i = 0; i < cnt; i++) if (!notes[i].dead) notes[i].tick(L, R, off, this.cfg, kmax);
      }
      // keep big crowds from clipping: ease the mix down as more voices sing
      let act = 0;
      for (let i = 0; i < cnt; i++) act += notes[i].va;
      const target = Math.min(1, 1.7 / Math.sqrt(Math.max(1, act)));
      const g0 = this.mg, g1 = g0 + (target - g0) * 0.12, dg = (g1 - g0) / N;
      for (let i = 0; i < N; i++) { const g = g0 + dg * i; L[i] *= g; R[i] *= g; }
      this.mg = g1;
      // tell the page who is singing (for the mouths)
      if (++this.lvCount >= 6) {
        this.lvCount = 0;
        const lv = {};
        for (let i = 0; i < cnt; i++) {
          const n = notes[i], v = n.va * (1 - 0.6 * n.nz);
          if (!(lv[n.vid] > v)) lv[n.vid] = v;
        }
        this.port.postMessage({ t: 'lv', lv, n: cnt });
        this.wasActive = true;
      }
      for (let i = cnt - 1; i >= 0; i--) if (notes[i].dead) notes.splice(i, 1);
      return true;
    }
  }

  registerProcessor('uta-sing', SingProcessor);
}

if (typeof module !== 'undefined' && module.exports) module.exports = { utaEngine };
