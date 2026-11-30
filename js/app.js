/* UtaDoodle - page logic: boards, drawing, turning lines into notes, playback, band, save and share. */
(function () {
  'use strict';

  var VOICES = UTA_VOICES;
  var VMAP = {};
  VOICES.forEach(function (v) { VMAP[v.id] = v; });

  var $ = function (s) { return document.querySelector(s); };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var FONT = '"Fredoka", ui-rounded, "Segoe UI", system-ui, sans-serif';

  // A board covers a bit more than two octaves: G3 at the bottom, A5 at the top.
  var LO = 54.5, HI = 81.5;
  var NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var SCALES = [
    { id: 'free', name: 'Free', pcs: null },
    { id: 'penta', name: 'Easy', pcs: [0, 2, 4, 7, 9] },
    { id: 'major', name: 'Major', pcs: [0, 2, 4, 5, 7, 9, 11] },
    { id: 'minor', name: 'Minor', pcs: [0, 2, 3, 5, 7, 8, 10] },
    { id: 'japan', name: 'Japan', pcs: [0, 2, 3, 7, 8] },
    { id: 'blues', name: 'Blues', pcs: [0, 3, 5, 6, 7, 10] },
    { id: 'chroma', name: 'All notes', pcs: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  ];
  var SMAP = {};
  SCALES.forEach(function (s) { SMAP[s.id] = s; });
  var WORD_CHIPS = ['la', 'la li lu le lo', 'a i u e o', 'do re mi fa so la ti', 'mi ku', 'te to', 'nya', 'pa pi pu pe po', 'sa ku ra', 'n'];
  var MIN_NOTE = 0.16;          // shortest sung note in seconds (a dot or a straight up line)
  var STORE_KEY = 'utadoodle.v1';

  // ------------------------------------------------------------------ state
  var S = {
    strokes: [],                // each: { v: singer, w: [words], p: [[x, y]...], b: board 0 or 1 }
    duet: true,                 // two boards side by side
    boards: ['miku', 'teto'],   // the singer of each board
    wordMode: 'rows',
    words: {},
    scale: 'penta',
    key: 0,
    band: 'off',
    bars: 4,
    bpm: 110,
    loop: true,
    fx: { vib: 1, echo: 0.12, hall: 0.3, vol: 0.85 },
  };
  VOICES.forEach(function (v) { S.words[v.id] = v.rows; });
  var orderPos = {};            // "one per line" mode: which word comes next, per singer
  var wordTarget = 'miku';      // the singer whose words the quick chips fill in
  var undoStack = [], redoStack = [];
  var boards = [];

  // ------------------------------------------------------------------ small helpers
  function hexA(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function yToMidi(y) { return HI - y * (HI - LO); }
  function midiToY(m) { return (HI - m) / (HI - LO); }
  function noteName(m) { m = Math.round(m); return NOTE[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1); }
  function loopLen() { return S.bars * 4 * 60 / S.bpm; }
  function visibleBoards() { return S.duet ? boards : boards.slice(0, 1); }
  // With one board everything is shown on it; with two, each board shows its own lines.
  function strokesOf(B) {
    if (!S.duet) return B.i === 0 ? S.strokes : [];
    return S.strokes.filter(function (st) { return (st.b || 0) === B.i; });
  }
  // Two boards sit left and right in the speakers; one board spreads the singers a little.
  function panFor(vid, b, idx) {
    var base = S.duet ? (b ? 0.3 : -0.3) : VMAP[vid].pan;
    return clamp(base + (((idx * 37) % 11) / 10 - 0.5) * 0.3, -1, 1);
  }

  function scaleNotes() {
    var pcs = SMAP[S.scale].pcs, out = [];
    if (!pcs) return out;
    for (var m = Math.ceil(LO); m <= Math.floor(HI); m++) {
      if (pcs.indexOf((((m - S.key) % 12) + 12) % 12) >= 0) out.push(m);
    }
    return out;
  }
  var scaleCache = [];
  // Nearest allowed note. "prev" keeps the old note until the hand has clearly left it.
  function snapMidi(m, prev) {
    var ns = scaleCache;
    if (!ns.length) return m;
    var best = ns[0], bd = Infinity;
    for (var i = 0; i < ns.length; i++) { var d = Math.abs(ns[i] - m); if (d < bd) { bd = d; best = ns[i]; } }
    if (prev != null && best !== prev && Math.abs(m - prev) - bd < 0.3) return prev;
    return best;
  }

  // Split typed text into sung syllables: "sakura" -> sa ku ra, "konnichiwa" -> ko n ni chi wa
  function syllables(text) {
    var out = [];
    String(text || '').toLowerCase().split(/[^a-z]+/).forEach(function (w) {
      if (!w) return;
      var re = /([^aeiou]*)([aeiou])|([^aeiou]+)$/g, m;
      while ((m = re.exec(w))) {
        if (m[2]) {
          var c = m[1];
          if (c.length > 1 && (c[0] === 'n' || c[0] === 'm') && c[1] !== 'y') { out.push('n'); c = c.slice(1); }
          out.push(c + m[2]);
        } else if (/^[nm]/.test(m[3])) out.push('n');
      }
    });
    return out;
  }
  function wordsOf(vid) {
    var w = syllables(S.words[vid]);
    return w.length ? w : ['a'];
  }
  function rowIndex(y, n, prev) {
    var pos = clamp(y, 0, 0.9999) * n, raw = Math.floor(pos);
    if (prev >= 0 && raw !== prev) {
      if (raw > prev ? pos < prev + 1.12 : pos > prev - 0.12) return prev;
    }
    return raw;
  }

  // Ramer-Douglas-Peucker: drop points that do not change the shape.
  function simplify(pts, eps) {
    if (pts.length < 3) return pts.slice();
    var keep = new Uint8Array(pts.length), stack = [[0, pts.length - 1]];
    keep[0] = keep[pts.length - 1] = 1;
    while (stack.length) {
      var seg = stack.pop(), a = pts[seg[0]], b = pts[seg[1]];
      var dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1e-9, worst = 0, wi = -1;
      for (var i = seg[0] + 1; i < seg[1]; i++) {
        var d = Math.abs((pts[i][0] - a[0]) * dy - (pts[i][1] - a[1]) * dx) / len;
        if (len < 1e-8) d = Math.hypot(pts[i][0] - a[0], pts[i][1] - a[1]);
        if (d > worst) { worst = d; wi = i; }
      }
      if (worst > eps) { keep[wi] = 1; stack.push([seg[0], wi], [wi, seg[1]]); }
    }
    return pts.filter(function (_, i) { return keep[i]; });
  }

  // A line can go back and forth. Time only goes forward, so cut it into left-to-right pieces.
  function splitRuns(pts) {
    var HYST = 0.012, runs = [];
    var cur = [[pts[0][0], pts[0][1]]], dir = 0, ext = pts[0][0];
    for (var i = 1; i < pts.length; i++) {
      var x = pts[i][0], y = pts[i][1];
      if (dir === 0) {
        if (Math.abs(x - cur[0][0]) > HYST * 0.5) { dir = x > cur[0][0] ? 1 : -1; ext = x; cur.push([x, y]); }
        else cur.push([cur[0][0], y]);
      } else if ((x - ext) * dir >= 0) { ext = x; cur.push([x, y]); }
      else if ((ext - x) * dir > HYST) {
        runs.push({ p: cur, dir: dir });
        var last = cur[cur.length - 1];
        cur = [[last[0], last[1]], [x, y]];
        dir = -dir; ext = x;
      } else cur.push([ext, y]);
    }
    runs.push({ p: cur, dir: dir || 1 });
    return runs.map(function (r) { return r.dir < 0 ? r.p.reverse() : r.p; });
  }

  // One left-to-right piece -> one sung note: a pitch curve plus the words on the way.
  function runToNote(st, run, len, idx) {
    var x0 = run[0][0], x1 = run[run.length - 1][0];
    var dur = (x1 - x0) * len, tp = [], i;
    if (dur < MIN_NOTE) {
      var acc = [0];
      for (i = 1; i < run.length; i++) acc.push(acc[i - 1] + Math.abs(run[i][1] - run[i - 1][1]) + Math.abs(run[i][0] - run[i - 1][0]));
      var total = acc[acc.length - 1];
      for (i = 0; i < run.length; i++) tp.push(total > 0 ? acc[i] / total * MIN_NOTE : 0);
      dur = MIN_NOTE;
    } else {
      for (i = 0; i < run.length; i++) tp.push((run[i][0] - x0) * len);
    }
    var STEP = 0.012, n = Math.max(2, Math.ceil(dur / STEP) + 1);
    var times = new Float32Array(n), midis = new Float32Array(n);
    var j = 0, prev = null, row = -1, syls = [], multi = st.w.length > 1, last = run.length - 1;
    for (var k = 0; k < n; k++) {
      var t = Math.min(dur, k * STEP), y;
      while (j < last - 1 && tp[j + 1] < t) j++;
      if (last === 0) y = run[0][1];
      else {
        var span = tp[j + 1] - tp[j];
        var u = span > 1e-9 ? clamp((t - tp[j]) / span, 0, 1) : 1;
        y = run[j][1] + (run[j + 1][1] - run[j][1]) * u;
      }
      var m = snapMidi(yToMidi(y), prev);
      prev = m;
      times[k] = t; midis[k] = m;
      if (multi) {
        var r = rowIndex(y, st.w.length, row);
        if (r !== row) { row = r; syls.push([t, st.w[r]]); }
      }
    }
    if (!multi) syls.push([0, st.w[0]]);
    return { v: st.v, t0: x0 * len, dur: dur, times: times, midis: midis, syls: syls, gain: 1, pan: panFor(st.v, st.b || 0, idx) };
  }

  function buildNotes(len) {
    var notes = [];
    S.strokes.forEach(function (st, si) {
      splitRuns(st.p).forEach(function (run) { notes.push(runToNote(st, run, len, si)); });
    });
    return notes;
  }

  // ------------------------------------------------------------------ sound
  var Sound = (function () {
    var ctx = null, graph = null, ready = null, url = null, failed = false;
    var levels = {}, liveNotes = {}, groups = [];
    var noiseBufs = new WeakMap();

    // Load the engine into the audio thread. A Blob link works on web sites; a page opened
    // straight from disk needs a data: link instead, so try that second.
    function loadEngine(c) {
      var src = '(' + utaEngine.toString() + ')();';
      if (!url) url = URL.createObjectURL(new Blob([src], { type: 'application/javascript' }));
      return c.audioWorklet.addModule(url).catch(function () {
        return c.audioWorklet.addModule('data:application/javascript;charset=utf-8,' + encodeURIComponent(src));
      });
    }
    function presets() { var p = {}; VOICES.forEach(function (v) { p[v.id] = v.p; }); return p; }
    function cfgMsg() { return { t: 'cfg', vib: S.fx.vib, glide: S.scale === 'free' ? 0.012 : 0.038 }; }
    function echoTime() { return clamp(0.75 * 60 / S.bpm, 0.12, 1.4); }

    function makeIR(c) {
      var sr = c.sampleRate, len = Math.floor(sr * 2.6), buf = c.createBuffer(2, len, sr);
      for (var ch = 0; ch < 2; ch++) {
        var d = buf.getChannelData(ch), lp = 0;
        for (var i = 0; i < len; i++) {
          var u = i / len, env = Math.pow(1 - u, 2) * Math.exp(-(i / sr) * 2.0);
          lp += ((Math.random() * 2 - 1) - lp) * (0.75 - 0.6 * u);     // the tail gets darker
          d[i] = lp * env * Math.min(1, i / (sr * 0.012));
        }
      }
      return buf;
    }

    // voices + band -> chorus / echo / hall -> compressor -> soft ceiling -> out
    function build(c, initMsgs) {
      var node = new AudioWorkletNode(c, 'uta-sing', {
        numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2],
        processorOptions: { init: initMsgs || [] },
      });
      var voiceBus = c.createGain(), bandBus = c.createGain(), mix = c.createGain(), master = c.createGain();
      bandBus.gain.value = 0.42;
      var comp = c.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.18;
      node.connect(voiceBus); voiceBus.connect(mix); bandBus.connect(mix);

      var chorus = c.createGain(); chorus.gain.value = 0.22;
      [[0.017, 0.31, -0.7], [0.024, 0.43, 0.7]].forEach(function (a) {
        var d = c.createDelay(0.1); d.delayTime.value = a[0];
        var lfo = c.createOscillator(), lg = c.createGain();
        lfo.frequency.value = a[1]; lg.gain.value = 0.0022;
        lfo.connect(lg); lg.connect(d.delayTime); lfo.start();
        voiceBus.connect(d);
        if (c.createStereoPanner) { var p = c.createStereoPanner(); p.pan.value = a[2]; d.connect(p); p.connect(chorus); }
        else d.connect(chorus);
      });
      chorus.connect(mix);

      var echoSend = c.createGain(), echo = c.createDelay(1.5), fb = c.createGain(), lp = c.createBiquadFilter();
      fb.gain.value = 0.36; lp.type = 'lowpass'; lp.frequency.value = 2600;
      voiceBus.connect(echoSend); echoSend.connect(echo); echo.connect(lp); lp.connect(fb); fb.connect(echo); lp.connect(mix);

      var hallSend = c.createGain(), conv = c.createConvolver(), bandHall = c.createGain();
      conv.buffer = makeIR(c); bandHall.gain.value = 0.12;
      voiceBus.connect(hallSend); lp.connect(hallSend); hallSend.connect(conv);
      bandBus.connect(bandHall); bandHall.connect(conv); conv.connect(mix);

      // soft ceiling: untouched below 0.7, rounds off loud peaks instead of crackling
      var clip = c.createWaveShaper(), curve = new Float32Array(2049);
      for (var i = 0; i < 2049; i++) {
        var x = (i - 1024) / 1024 * 2, a = Math.abs(x);
        curve[i] = (a < 0.7 ? a : 0.7 + 0.3 * Math.tanh((a - 0.7) / 0.3)) * (x < 0 ? -1 : 1);
      }
      clip.curve = curve;
      var pre = c.createGain(); pre.gain.value = 0.5;       // the curve covers inputs from -2 to 2
      var analyser = c.createAnalyser(); analyser.fftSize = 2048;
      mix.connect(comp); comp.connect(master); master.connect(pre); pre.connect(clip);
      clip.connect(c.destination); clip.connect(analyser);
      var g = { node: node, bandBus: bandBus, master: master, echoSend: echoSend, echo: echo, hallSend: hallSend, analyser: analyser };
      applyFx(g);
      return g;
    }
    function applyFx(g) {
      g.echoSend.gain.value = S.fx.echo;
      g.hallSend.gain.value = S.fx.hall;
      g.master.gain.value = S.fx.vol * 1.15;
      g.echo.delayTime.value = echoTime();
    }

    function init() {
      if (failed) return Promise.resolve(false);
      if (ready) { if (ctx.state !== 'running') ctx.resume(); return ready; }
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC || !window.AudioWorkletNode) { failed = true; toast('Sorry, this browser cannot make the sound. Try Chrome, Edge, Firefox or Safari.'); return Promise.resolve(false); }
      ctx = new AC({ latencyHint: 'interactive' });
      ready = loadEngine(ctx).then(function () {
        graph = build(ctx, [{ t: 'presets', presets: presets() }, cfgMsg()]);
        graph.node.port.onmessage = function (e) { if (e.data.t === 'lv') { levels = e.data.lv; wake(); } };
        // a finger may already be down: start those notes now
        Object.keys(liveNotes).forEach(function (id) { var n = liveNotes[id]; post({ t: 'on', id: +id, v: n.v, syl: n.syl, midi: n.midi, pan: n.pan }); });
        return true;
      }).catch(function (err) {
        failed = true; console.error(err);
        toast('Sound could not start in this browser.');
        return false;
      });
      ctx.resume();
      return ready;
    }
    function post(m) { if (graph) graph.node.port.postMessage(m); }

    // ---- band instruments (plain Web Audio nodes, scheduled ahead of time)
    function noise(c) {
      var b = noiseBufs.get(c);
      if (!b) {
        b = c.createBuffer(1, c.sampleRate, c.sampleRate);
        var d = b.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        noiseBufs.set(c, b);
      }
      return b;
    }
    function hit(c, dest, t, peak, attack, decay) {
      var g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
      g.connect(dest);
      return g;
    }
    function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
    function kick(c, dest, t, v) {
      var o = c.createOscillator();
      o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(46, t + 0.12);
      o.connect(hit(c, dest, t, 0.95 * v, 0.002, 0.3)); o.start(t); o.stop(t + 0.36);
    }
    function snare(c, dest, t, v) {
      var s = c.createBufferSource(), f = c.createBiquadFilter();
      s.buffer = noise(c); f.type = 'bandpass'; f.frequency.value = 2100; f.Q.value = 0.7;
      s.connect(f); f.connect(hit(c, dest, t, 0.5 * v, 0.002, 0.17)); s.start(t, Math.random() * 0.5, 0.25);
      var o = c.createOscillator(); o.type = 'triangle';
      o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(150, t + 0.08);
      o.connect(hit(c, dest, t, 0.3 * v, 0.002, 0.1)); o.start(t); o.stop(t + 0.15);
    }
    function hat(c, dest, t, v, open) {
      var s = c.createBufferSource(), f = c.createBiquadFilter();
      s.buffer = noise(c); f.type = 'highpass'; f.frequency.value = 7600;
      s.connect(f); f.connect(hit(c, dest, t, 0.16 * v, 0.001, open ? 0.2 : 0.04)); s.start(t, Math.random() * 0.5, open ? 0.3 : 0.08);
    }
    function pad(c, dest, t, dur, midis, lv) {
      var f = c.createBiquadFilter(), g = c.createGain();
      f.type = 'lowpass'; f.frequency.value = 1250; f.Q.value = 0.4;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(lv, t + 0.12);
      g.gain.setValueAtTime(lv, t + dur - 0.08); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.25);
      f.connect(g); g.connect(dest);
      midis.forEach(function (m) {
        [-6, 6].forEach(function (det) {
          var o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det;
          o.connect(f); o.start(t); o.stop(t + dur + 0.3);
        });
      });
    }
    function bass(c, dest, t, dur, m, lv) {
      dur = Math.max(dur, 0.2);
      var o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
      o.type = 'triangle'; o.frequency.value = mtof(m); f.type = 'lowpass'; f.frequency.value = 520;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(lv, t + 0.008);
      g.gain.exponentialRampToValueAtTime(lv * 0.55, t + 0.12);
      g.gain.setValueAtTime(lv * 0.55, t + dur - 0.03); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.03);
      o.connect(f); f.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.06);
    }
    function keys(c, dest, t, dur, midis, lv) {
      midis.forEach(function (m, i) {
        var tt = t + i * 0.012, o = c.createOscillator(), o2 = c.createOscillator(), g2 = c.createGain(), g = c.createGain();
        o.frequency.value = mtof(m); o2.type = 'triangle'; o2.frequency.value = mtof(m) * 2; g2.gain.value = 0.18;
        g.gain.setValueAtTime(0.0001, tt); g.gain.linearRampToValueAtTime(lv, tt + 0.008);
        g.gain.exponentialRampToValueAtTime(lv * 0.25, tt + Math.min(dur, 1.2));
        g.gain.linearRampToValueAtTime(0.0001, tt + dur + 0.15);
        o.connect(g); o2.connect(g2); g2.connect(g); g.connect(dest);
        o.start(tt); o2.start(tt); o.stop(tt + dur + 0.2); o2.stop(tt + dur + 0.2);
      });
    }

    var CHORD = { M: [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], 5: [0, 7, 12] };
    var PROG = {
      major: [[0, 'M'], [7, 'M'], [9, 'm'], [5, 'M']],
      minor: [[0, 'm'], [8, 'M'], [3, 'M'], [10, 'M']],
      japan: [[0, 'm'], [8, 'M'], [0, 'm'], [7, '5']],
      blues: [[0, '7'], [5, '7'], [0, '7'], [7, '7']],
    };
    function fold(m, lo) { while (m >= lo + 12) m -= 12; while (m < lo) m += 12; return m; }

    // Write one loop of band music into "dest", starting at time t0.
    function bandInto(c, dest, t0, len, o) {
      if (o.band === 'off') return;
      var beat = len / (o.bars * 4), half = beat / 2;
      var prog = PROG[o.scale] || PROG.major;
      for (var bar = 0; bar < o.bars; bar++) {
        var tb = t0 + bar * 4 * beat, ch = prog[bar % 4], root = (o.key + ch[0]) % 12, tones = CHORD[ch[1]], s;
        if (o.band === 'pop' || o.band === 'drums') {
          var K = [1, 0, 0, 1, 1, 0, 0, 0], N = [0, 0, 1, 0, 0, 0, 1, 0];
          for (s = 0; s < 8; s++) {
            var t = tb + s * half;
            if (K[s]) kick(c, dest, t, 1);
            if (N[s]) snare(c, dest, t, 1);
            hat(c, dest, t, s % 2 ? 0.55 : 1, s === 7 && bar % 2 === 1);
          }
        }
        if (o.band === 'pop') {
          pad(c, dest, tb, 4 * beat, tones.map(function (x) { return fold(48 + root + x, 48); }), 0.085);
          var B = [1, 0, 1, 1, 0, 1, 1, 0];
          for (s = 0; s < 8; s++) if (B[s]) bass(c, dest, tb + s * half, half * 0.9, fold(36 + root, 36), 0.5);
        }
        if (o.band === 'chill') {
          kick(c, dest, tb, 0.8); kick(c, dest, tb + 2.5 * beat, 0.7);
          snare(c, dest, tb + 2 * beat, 0.55);
          for (s = 1; s < 8; s += 2) hat(c, dest, tb + s * half, 0.5, false);
          var seventh = ch[1] === 'm' ? [10] : (ch[1] === 'M' && ch[0] !== 7 && ch[0] !== 10 ? [11] : []);
          var kn = tones.concat(seventh).map(function (x) { return fold(52 + root + x, 52); });
          keys(c, dest, tb, 2.4 * beat, kn, 0.16);
          keys(c, dest, tb + 2.5 * beat, 1.4 * beat, kn, 0.11);
          bass(c, dest, tb, 2.2 * beat, fold(36 + root, 36), 0.55);
          bass(c, dest, tb + 3.5 * beat, 0.45 * beat, fold(36 + root, 36), 0.4);
        }
      }
    }

    function opts() { return { band: S.band, bars: S.bars, key: S.key, scale: PROG[S.scale] ? S.scale : 'major' }; }

    function floatTo16(buf) {
      var n = buf.length, ch = buf.numberOfChannels, out = new DataView(new ArrayBuffer(44 + n * ch * 2));
      var w = function (o, s) { for (var i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
      w(0, 'RIFF'); out.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVEfmt '); out.setUint32(16, 16, true);
      out.setUint16(20, 1, true); out.setUint16(22, ch, true); out.setUint32(24, buf.sampleRate, true);
      out.setUint32(28, buf.sampleRate * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true);
      w(36, 'data'); out.setUint32(40, n * ch * 2, true);
      var data = [], peak = 0, c, i;
      for (c = 0; c < ch; c++) { data.push(buf.getChannelData(c)); for (i = 0; i < n; i++) { var a = Math.abs(data[c][i]); if (a > peak) peak = a; } }
      var k = peak > 0.98 ? 0.98 / peak : 1;
      for (i = 0; i < n; i++) for (c = 0; c < ch; c++) out.setInt16(44 + (i * ch + c) * 2, Math.round(clamp(data[c][i] * k, -1, 1) * 32767), true);
      return { blob: new Blob([out], { type: 'audio/wav' }), peak: peak };
    }

    return {
      init: init,
      now: function () { return ctx ? ctx.currentTime : 0; },
      latency: function () { return ctx ? (ctx.outputLatency || ctx.baseLatency || 0) : 0; },
      levels: function () { return levels; },
      on: function (id, v, syl, midi, pan) {
        liveNotes[id] = { v: v, syl: syl, midi: midi, pan: pan };
        post({ t: 'on', id: id, v: v, syl: syl, midi: midi, pan: pan });
      },
      pitch: function (id, midi) { if (liveNotes[id]) liveNotes[id].midi = midi; post({ t: 'pitch', id: id, midi: midi }); },
      syl: function (id, syl) { if (liveNotes[id]) liveNotes[id].syl = syl; post({ t: 'syl', id: id, syl: syl }); },
      off: function (id) { delete liveNotes[id]; post({ t: 'off', id: id }); },
      score: function (notes, t0) { post({ t: 'score', t0: t0, notes: notes }); },
      band: function (t0, len) {
        if (!graph || S.band === 'off') return;
        var grp = ctx.createGain(); grp.connect(graph.bandBus);
        bandInto(ctx, grp, t0, len, opts());
        groups.push({ g: grp, end: t0 + len + 2 });
        var now = ctx.currentTime;
        groups = groups.filter(function (x) { if (x.end < now) { x.g.disconnect(); return false; } return true; });
      },
      stop: function () {
        post({ t: 'stop' });
        if (!ctx) return;
        var now = ctx.currentTime;
        groups.forEach(function (x) {
          x.g.gain.setValueAtTime(x.g.gain.value, now); x.g.gain.linearRampToValueAtTime(0, now + 0.04);
          setTimeout(function () { x.g.disconnect(); }, 200);
        });
        groups = [];
      },
      config: function () { if (graph) { post(cfgMsg()); applyFx(graph); } },
      peak: function () {
        if (!graph) return 0;
        var a = new Float32Array(graph.analyser.fftSize), p = 0;
        graph.analyser.getFloatTimeDomainData(a);
        for (var i = 0; i < a.length; i++) if (Math.abs(a[i]) > p) p = Math.abs(a[i]);
        return p;
      },
      // Render one loop (plus the ringing tail) to a WAV file without playing it.
      render: function () {
        var len = loopLen(), tail = 2.4, sr = 44100, lead = 0.05;
        var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        var off = new OAC(2, Math.ceil((len + tail + lead) * sr), sr);
        return loadEngine(off).then(function () {
          var g = build(off, [{ t: 'presets', presets: presets() }, cfgMsg(), { t: 'score', t0: lead, notes: buildNotes(len) }]);
          g.master.gain.value = 1;
          bandInto(off, g.bandBus, lead, len, opts());
          return off.startRendering();
        }).then(floatTo16);
      },
    };
  })();

  // ------------------------------------------------------------------ boards
  var live = new Map(), liveSeq = 0;           // fingers that are down right now
  var stripAva = {}, shown = {};               // mouths in the singer strips, and how open they are
  VOICES.forEach(function (v) { stripAva[v.id] = []; shown[v.id] = 0; });

  function makeBoard(i) {
    var el = document.createElement('section');
    el.className = 'board';
    el.innerHTML =
      '<div class="screen">' +
        '<canvas class="bg"></canvas><div class="mascot"></div><canvas class="ink"></canvas><canvas class="fx"></canvas>' +
        '<div class="plate"><span class="face"></span><b></b><em></em></div>' +
        '<div class="hint"><div class="hint-big">Draw here</div><div class="hint-small"><span>up = high tone</span><span>down = low tone</span></div>' +
        (i === 0 ? '<button class="pill shine" type="button"><svg viewBox="0 0 24 24"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.200-.8z"/></svg>Play a demo</button>' : '') + '</div>' +
      '</div>' +
      '<div class="strip" role="group" aria-label="Singer of board ' + (i + 1) + '"></div>';
    $('#boards').appendChild(el);
    var q = function (s) { return el.querySelector(s); };
    var B = {
      i: i, el: el, screen: q('.screen'), cBg: q('.bg'), cInk: q('.ink'), cFx: q('.fx'),
      mascot: q('.mascot'), face: q('.plate .face'), name: q('.plate b'), say: q('.plate em'), hint: q('.hint'), strip: q('.strip'),
      btns: {}, W: 0, H: 0, TH: 5, runs: [], sparks: [],
    };
    B.gBg = B.cBg.getContext('2d'); B.gInk = B.cInk.getContext('2d'); B.gFx = B.cFx.getContext('2d');
    VOICES.forEach(function (v) {
      var b = document.createElement('button');
      b.className = 'voice'; b.type = 'button'; b.title = v.name;
      b.style.setProperty('--vc', v.color);
      b.innerHTML = '<span class="ava-wrap">' + UTA_ART[v.id] + '</span><span class="nm">' + v.name + '</span>';
      b.addEventListener('click', function () { setBoardVoice(B, v.id); save(); previewVoice(B); });
      B.strip.appendChild(b);
      B.btns[v.id] = b;
      stripAva[v.id].push(b.querySelector('.ava'));
    });
    var demo = q('.hint .pill');
    if (demo) demo.addEventListener('click', loadDemo);
    attachPointer(B);
    new ResizeObserver(function () { resizeBoard(B); }).observe(B.screen);
    return B;
  }

  function resizeBoard(B) {
    var r = B.screen.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    B.W = r.width; B.H = r.height;
    B.TH = clamp(Math.min(B.W, B.H) / 90, 3.5, 6.5);
    [B.cBg, B.cInk, B.cFx].forEach(function (c) { c.width = Math.round(B.W * dpr); c.height = Math.round(B.H * dpr); });
    [B.gBg, B.gInk, B.gFx].forEach(function (g) { g.setTransform(dpr, 0, 0, dpr, 0, 0); });
    drawBg(B); drawInk(B); wake();
  }

  // Note lanes, beat lines and the word rows behind the drawing.
  function drawBg(B) {
    var g = B.gBg, W = B.W, H = B.H, v = VMAP[S.boards[B.i]], acc = v.color, oct = (v.p.oct || 0) * 12, i, y0, y1;
    if (!W) return;
    var small = W < 280;
    g.clearRect(0, 0, W, H);
    g.textBaseline = 'middle';
    g.font = '500 ' + (small ? 9 : 10.5) + 'px ' + FONT;
    var ns = scaleCache;
    if (ns.length) {
      for (i = 0; i < ns.length; i++) {
        var top = i === ns.length - 1 ? HI : (ns[i] + ns[i + 1]) / 2, bot = i === 0 ? LO : (ns[i] + ns[i - 1]) / 2;
        y0 = midiToY(top) * H; y1 = midiToY(bot) * H;
        var root = (((ns[i] - S.key) % 12) + 12) % 12 === 0;
        if (root) { g.fillStyle = hexA(acc, 0.1); g.fillRect(0, y0, W, y1 - y0); }
        else if (i % 2 === 0) { g.fillStyle = 'rgba(255,255,255,0.022)'; g.fillRect(0, y0, W, y1 - y0); }
        g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(0, Math.round(y0), W, 1);
        if (y1 - y0 >= 11) { g.fillStyle = root ? hexA(acc, 0.95) : 'rgba(255,255,255,0.4)'; g.fillText(noteName(ns[i] + oct), 7, (y0 + y1) / 2 + 0.5); }
      }
    } else {
      for (var m = Math.ceil(LO); m <= HI; m++) {
        var y = midiToY(m) * H, pc = m % 12, isC = pc === 0, nat = [0, 2, 4, 5, 7, 9, 11].indexOf(pc) >= 0;
        g.fillStyle = isC ? hexA(acc, 0.4) : 'rgba(255,255,255,' + (nat ? 0.07 : 0.028) + ')';
        g.fillRect(0, Math.round(y), W, 1);
        if (isC || pc === 4 || pc === 7 || pc === 9) { g.fillStyle = isC ? hexA(acc, 0.95) : 'rgba(255,255,255,0.4)'; g.fillText(noteName(m + oct), 7, y + 0.5); }
      }
    }
    var beats = S.bars * 4;
    for (i = 1; i < beats; i++) {
      if (small && i % 4 && beats > 16) continue;
      g.fillStyle = i % 4 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.045)';
      g.fillRect(Math.round(i / beats * W), 0, 1, H);
    }
    var ws = wordsOf(v.id);
    if (S.wordMode === 'rows' && ws.length > 1) {
      ws = ws.slice(0, 8);
      var rh = H / ws.length;
      g.font = '600 ' + Math.round(clamp(rh * 0.3, 13, small ? 20 : 27)) + 'px ' + FONT;
      for (i = 0; i < ws.length; i++) {
        if (i) {
          g.strokeStyle = hexA(acc, 0.4); g.lineWidth = 1; g.setLineDash([4, 6]);
          g.beginPath(); g.moveTo(0, Math.round(i * rh) + 0.5); g.lineTo(W, Math.round(i * rh) + 0.5); g.stroke(); g.setLineDash([]);
        }
        g.fillStyle = hexA(acc, 0.62);
        g.fillText(ws[i], small ? 30 : 40, i * rh + rh / 2);
      }
    }
  }

  function tracePath(g, pts, W, H) {
    var n = pts.length, i;
    g.beginPath();
    g.moveTo(pts[0][0] * W, pts[0][1] * H);
    if (n === 1) { g.lineTo(pts[0][0] * W + 0.01, pts[0][1] * H); return; }
    for (i = 1; i < n - 1; i++) {
      g.quadraticCurveTo(pts[i][0] * W, pts[i][1] * H, (pts[i][0] + pts[i + 1][0]) / 2 * W, (pts[i][1] + pts[i + 1][1]) / 2 * H);
    }
    g.lineTo(pts[n - 1][0] * W, pts[n - 1][1] * H);
  }
  // A glowing line: wide soft halo, the colour, then a thin white core.
  function drawStroke(g, st, B) {
    var c = VMAP[st.v] ? VMAP[st.v].color : '#ffffff', TH = B.TH;
    g.lineCap = 'round'; g.lineJoin = 'round';
    tracePath(g, st.p, B.W, B.H);
    g.strokeStyle = hexA(c, 0.13); g.lineWidth = TH * 3.6; g.stroke();
    g.strokeStyle = hexA(c, 0.3); g.lineWidth = TH * 2; g.stroke();
    g.strokeStyle = c; g.lineWidth = TH; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = TH * 0.28; g.stroke();
  }
  function drawInk(B) {
    if (!B.W) return;
    B.gInk.clearRect(0, 0, B.W, B.H);
    strokesOf(B).forEach(function (st) { drawStroke(B.gInk, st, B); });
  }
  function rebuildRuns(B) {
    B.runs = [];
    strokesOf(B).forEach(function (st) {
      splitRuns(st.p).forEach(function (r) { B.runs.push({ c: VMAP[st.v].color, p: r, x0: r[0][0], x1: r[r.length - 1][0] }); });
    });
  }
  function hasLive(B) {
    var yes = false;
    live.forEach(function (L) { if (L.B === B) yes = true; });
    return yes;
  }
  function refreshBoard(B) {
    rebuildRuns(B); drawInk(B);
    B.hint.classList.toggle('hide', strokesOf(B).length > 0 || hasLive(B));
  }

  function visibleVoices() {
    var out = [];
    visibleBoards().forEach(function (B) { if (out.indexOf(S.boards[B.i]) < 0) out.push(S.boards[B.i]); });
    return out;
  }
  function setBoardVoice(B, vid) {
    var v = VMAP[vid];
    S.boards[B.i] = vid;
    B.el.style.setProperty('--c', v.color);
    VOICES.forEach(function (x) { B.btns[x.id].classList.toggle('on', x.id === vid); B.btns[x.id].setAttribute('aria-pressed', x.id === vid); });
    B.mascot.innerHTML = UTA_ART[vid];
    B.face.innerHTML = UTA_ART[vid];
    B.name.textContent = v.name;
    B.say.textContent = '';
    B.screen.classList.remove('sing');
    shown[vid] = -1;                    // forces the new mouth to be set on the next frame
    drawBg(B); renderWords(); wake();
  }

  // ---- finger / mouse drawing on one board
  function attachPointer(B) {
    var c = B.cFx;
    function pos(e) {
      var r = c.getBoundingClientRect();
      return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)];
    }
    function wordFor(L, y) {
      var w = L.st.w;
      if (w.length === 1) return w[0];
      L.row = rowIndex(y, w.length, L.row);
      return w[L.row];
    }
    function tell(L) {
      var v = VMAP[L.st.v];
      B.say.textContent = '“' + L.syl + '” ' + noteName(L.snap + (v.p.oct || 0) * 12);
    }
    c.addEventListener('pointerdown', function (e) {
      if (e.button) return;
      e.preventDefault();
      try { c.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
      Sound.init();
      var p = pos(e), vid = S.boards[B.i], ws = wordsOf(vid), w;
      if (S.wordMode === 'rows') w = ws.slice(0, 8);
      else { var k = orderPos[vid] || 0; w = [ws[k % ws.length]]; orderPos[vid] = k + 1; renderNext(); }
      var L = { id: ++liveSeq, B: B, st: { v: vid, w: w, p: [p], b: B.i }, row: -1, snap: null, syl: '' };
      L.snap = snapMidi(yToMidi(p[1]), null);
      L.syl = wordFor(L, p[1]);
      Sound.on(L.id, vid, L.syl, L.snap, panFor(vid, B.i, L.id));
      live.set(e.pointerId, L);
      B.hint.classList.add('hide');
      tell(L); wake();
    });
    c.addEventListener('pointermove', function (e) {
      var L = live.get(e.pointerId);
      if (!L || L.B !== B) return;
      var list = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
      if (!list || !list.length) list = [e];
      var p = null;
      for (var i = 0; i < list.length; i++) {
        p = pos(list[i]);
        var q = L.st.p[L.st.p.length - 1];
        if (Math.hypot((p[0] - q[0]) * B.W, (p[1] - q[1]) * B.H) >= 1.5) L.st.p.push(p);
      }
      var m = snapMidi(yToMidi(p[1]), L.snap);
      if (m !== L.snap) { L.snap = m; Sound.pitch(L.id, m); }
      var prevRow = L.row, syl = wordFor(L, p[1]);
      if (L.row !== prevRow && syl !== undefined) { L.syl = syl; Sound.syl(L.id, syl); }
      tell(L); wake();
    });
    function end(e) {
      var L = live.get(e.pointerId);
      if (!L || L.B !== B) return;
      live.delete(e.pointerId);
      Sound.off(L.id);
      L.st.p = simplify(L.st.p, 0.0016).map(function (p) { return [Math.round(p[0] * 1e4) / 1e4, Math.round(p[1] * 1e4) / 1e4]; });
      if (!hasLive(B)) B.say.textContent = '';
      commit(S.strokes.concat([L.st]));
    }
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  // ------------------------------------------------------------------ animation
  var raf = 0, lastBusy = 0;
  function wake() { if (!raf) raf = requestAnimationFrame(frame); }

  function drawFx(B, ts, pos) {
    var g = B.gFx, W = B.W, H = B.H, TH = B.TH, busy = false;
    g.clearRect(0, 0, W, H);
    live.forEach(function (L) {
      if (L.B !== B) return;
      busy = true;
      drawStroke(g, L.st, B);
      var p = L.st.p[L.st.p.length - 1], c = VMAP[L.st.v].color;
      g.beginPath(); g.arc(p[0] * W, p[1] * H, TH * 2.8 + Math.sin(ts * 0.012) * 2, 0, 6.3);
      g.strokeStyle = hexA(c, 0.85); g.lineWidth = 2; g.stroke();
      if (B.sparks.length < 90 && Math.random() < 0.35) B.sparks.push({ x: p[0] * W, y: p[1] * H, vx: (Math.random() - 0.5) * 2, vy: -0.4 - Math.random() * 1.4, life: 1, c: c });
    });
    if (pos != null) {
      var x = pos * W, grad = g.createLinearGradient(x - 28, 0, x, 0);
      grad.addColorStop(0, 'rgba(255,255,255,0)'); grad.addColorStop(1, 'rgba(255,255,255,0.14)');
      g.fillStyle = grad; g.fillRect(x - 28, 0, 28, H);
      g.fillStyle = 'rgba(255,255,255,0.92)'; g.fillRect(x - 1, 0, 2, H);
      var minW = MIN_NOTE / Player.len;
      for (var i = 0; i < B.runs.length; i++) {
        var r = B.runs[i];
        if (pos < r.x0 || pos > Math.max(r.x1, r.x0 + minW)) continue;
        var y = r.p[r.p.length - 1][1];
        if (r.x1 - r.x0 < minW) { var u = (pos - r.x0) / minW; y = r.p[Math.min(r.p.length - 1, Math.floor(u * r.p.length))][1]; }
        else for (var j = 0; j < r.p.length - 1; j++) {
          if (pos <= r.p[j + 1][0]) { var sp = r.p[j + 1][0] - r.p[j][0]; y = r.p[j][1] + (r.p[j + 1][1] - r.p[j][1]) * (sp > 1e-9 ? (pos - r.p[j][0]) / sp : 1); break; }
        }
        g.beginPath(); g.arc(x, y * H, TH * 2.5, 0, 6.3); g.fillStyle = hexA(r.c, 0.36); g.fill();
        g.beginPath(); g.arc(x, y * H, TH * 1.1, 0, 6.3); g.fillStyle = '#fff'; g.fill();
        if (B.sparks.length < 120 && Math.random() < 0.5) B.sparks.push({ x: x, y: y * H, vx: -0.3 - Math.random() * 1.6, vy: (Math.random() - 0.5) * 2.2, life: 1, c: r.c });
      }
    }
    for (var k = B.sparks.length - 1; k >= 0; k--) {
      var s = B.sparks[k];
      s.x += s.vx; s.y += s.vy; s.life -= 0.035;
      if (s.life <= 0) { B.sparks.splice(k, 1); continue; }
      g.beginPath(); g.arc(s.x, s.y, TH * 0.55 * s.life, 0, 6.3); g.fillStyle = hexA(s.c, s.life * 0.9); g.fill();
    }
    return busy || B.sparks.length > 0;
  }

  function frame(ts) {
    raf = 0;
    var busy = false, pos = Player.playing ? Player.pos() : null;
    if (Player.playing) busy = true;
    visibleBoards().forEach(function (B) { if (B.W && drawFx(B, ts, pos)) busy = true; });

    // mouths follow the loudness of each voice
    var lv = Sound.levels();
    VOICES.forEach(function (v) {
      var target = clamp((lv[v.id] || 0) * 1.2, 0, 1) * (0.78 + 0.22 * Math.sin(ts * 0.028));
      var cur = shown[v.id] + (target - shown[v.id]) * 0.45;
      if (cur < 0.012) cur = 0;
      if (cur !== shown[v.id]) {
        shown[v.id] = cur;
        var val = cur.toFixed(2), on = cur > 0.06;
        stripAva[v.id].forEach(function (a) { a.style.setProperty('--m', val); a.closest('.voice').classList.toggle('sing', on); });
        boards.forEach(function (B) {
          if (S.boards[B.i] !== v.id) return;
          if (B.mascot.firstChild) B.mascot.firstChild.style.setProperty('--m', val);
          B.screen.classList.toggle('sing', on);
        });
      }
      if (cur > 0) busy = true;
    });

    if (busy) lastBusy = ts;
    if (ts - lastBusy < 500) wake();
  }

  // ------------------------------------------------------------------ playback
  var Player = {
    playing: false, t0: 0, len: 1, next: 0, count: 0, timer: 0,
    start: function () {
      var self = this;
      return Sound.init().then(function (ok) {
        if (!ok || self.playing) return;
        self.playing = true;
        self.len = loopLen();
        self.t0 = Sound.now() + 0.12;
        self.next = self.t0; self.count = 0;
        Sound.config();
        self.tick();
        self.timer = setInterval(function () { self.tick(); }, 50);
        ui.play(true); wake();
      });
    },
    tick: function () {
      if (!this.playing) return;
      var now = Sound.now(), ahead = document.hidden ? 1.6 : 0.35;
      while (this.next < now + ahead) {
        if (!S.loop && this.count >= 1) break;
        Sound.score(buildNotes(this.len), this.next);
        Sound.band(this.next, this.len);
        this.next += this.len; this.count++;
      }
      if (!S.loop && now > this.next + 0.05) this.stop(true);
    },
    stop: function (natural) {
      if (!this.playing) return;
      this.playing = false;
      clearInterval(this.timer);
      if (!natural) Sound.stop();
      ui.play(false); wake();
    },
    restart: function () { if (this.playing) { this.stop(); this.start(); } },
    pos: function () {
      var t = Sound.now() - Sound.latency() - this.t0;
      if (t < 0) return null;
      if (!S.loop && t > this.count * this.len) return null;
      return (t % this.len) / this.len;
    },
  };

  // ------------------------------------------------------------------ UI
  var toastEl = $('#toast'), toastTimer = 0;
  function toast(msg) {
    toastEl.textContent = msg; toastEl.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2600);
  }
  function fill(el) { el.style.setProperty('--p', ((el.value - el.min) / (el.max - el.min) * 100) + '%'); }

  // One text box per singer that is on a board right now.
  function renderWords() {
    var box = $('#wordRows'), vids = visibleVoices();
    if (vids.indexOf(wordTarget) < 0) wordTarget = vids[0];
    box.innerHTML = '';
    vids.forEach(function (vid) {
      var v = VMAP[vid], row = document.createElement('label');
      row.className = 'wrow' + (vid === wordTarget ? ' target' : '');
      row.style.setProperty('--vc', v.color);
      row.innerHTML = '<span class="face" title="' + v.name + '">' + UTA_ART[vid] + '</span>';
      var input = document.createElement('input');
      input.className = 'text'; input.type = 'text'; input.value = S.words[vid];
      input.spellcheck = false; input.autocomplete = 'off'; input.setAttribute('autocapitalize', 'off');
      input.setAttribute('aria-label', 'Words for ' + v.name); input.placeholder = v.rows;
      input.addEventListener('focus', function () {
        wordTarget = vid;
        Array.prototype.forEach.call(box.children, function (r) { r.classList.toggle('target', r === row); });
        renderNext();
      });
      input.addEventListener('input', function () { S.words[vid] = input.value; orderPos[vid] = 0; wordsChanged(vid); });
      row.appendChild(input);
      box.appendChild(row);
    });
    renderNext();
  }
  function renderNext() {
    var v = VMAP[wordTarget], ws = wordsOf(wordTarget), html;
    if (S.wordMode === 'rows') {
      html = ws.length > 1 ? v.name + ': top <i>' + ws.slice(0, 8).join('</i><i>') + '</i> bottom' : v.name + ' sings <i class="cur">' + ws[0] + '</i> on every line';
    } else {
      var cur = (orderPos[wordTarget] || 0) % ws.length;
      html = v.name + ', next line: ' + ws.slice(0, 24).map(function (w, i) { return '<i' + (i === cur ? ' class="cur"' : '') + '>' + w + '</i>'; }).join('');
    }
    $('#nextWord').innerHTML = html;
    Array.prototype.forEach.call($('#wordChips').children, function (b) { b.classList.toggle('on', b.dataset.v === S.words[wordTarget].trim()); });
  }
  function wordsChanged(vid) {
    renderNext();
    boards.forEach(function (B) { if (S.boards[B.i] === vid) drawBg(B); });
    save();
  }

  var ui = {
    play: function (on) {
      $('#btnPlay').classList.toggle('on', on);
      $('#playLabel').textContent = on ? 'Stop' : 'Play';
    },
    history: function () { $('#btnUndo').disabled = !undoStack.length; $('#btnRedo').disabled = !redoStack.length; },
    seg: function (id, val) {
      Array.prototype.forEach.call($(id).children, function (b) { b.classList.toggle('on', b.dataset.v === String(val)); });
    },
    all: function () {
      scaleCache = scaleNotes();
      document.body.classList.toggle('duet', S.duet);
      boards[1].el.hidden = !S.duet;
      ui.seg('#mode', S.duet ? 'duet' : 'solo');
      ui.seg('#wordMode', S.wordMode); ui.seg('#band', S.band); ui.seg('#bars', S.bars);
      Array.prototype.forEach.call($('#scaleChips').children, function (b) { b.classList.toggle('on', b.dataset.v === S.scale); });
      $('#key').value = S.key;
      $('#bpm').value = S.bpm; $('#bpmVal').textContent = S.bpm;
      $('#btnLoop').setAttribute('aria-pressed', S.loop);
      $('#fxVib').value = S.fx.vib; $('#fxEcho').value = S.fx.echo; $('#fxHall').value = S.fx.hall; $('#fxVol').value = S.fx.vol;
      Array.prototype.forEach.call(document.querySelectorAll('input[type="range"]'), fill);
      boards.forEach(function (B) { setBoardVoice(B, S.boards[B.i]); refreshBoard(B); });
      ui.history(); wake();
    },
  };

  function changed() {
    boards.forEach(refreshBoard);
    ui.history(); save(); wake();
  }
  function commit(next) {
    undoStack.push(S.strokes); if (undoStack.length > 200) undoStack.shift();
    redoStack.length = 0; S.strokes = next; changed();
  }
  function undo() { if (!undoStack.length) return; redoStack.push(S.strokes); S.strokes = undoStack.pop(); changed(); }
  function redo() { if (!redoStack.length) return; undoStack.push(S.strokes); S.strokes = redoStack.pop(); changed(); }

  // ---- build the controls
  (function buildControls() {
    boards.push(makeBoard(0), makeBoard(1));
    var chips = $('#wordChips');
    WORD_CHIPS.forEach(function (w) {
      var b = document.createElement('button');
      b.type = 'button'; b.dataset.v = w; b.textContent = w === 'n' ? 'mm (hum)' : w;
      b.addEventListener('click', function () {
        S.words[wordTarget] = w; orderPos[wordTarget] = 0;
        var input = document.querySelector('#wordRows .wrow.target input');
        if (input) input.value = w;
        wordsChanged(wordTarget);
      });
      chips.appendChild(b);
    });
    var sc = $('#scaleChips');
    SCALES.forEach(function (s) {
      var b = document.createElement('button');
      b.type = 'button'; b.dataset.v = s.id; b.textContent = s.name;
      b.addEventListener('click', function () { S.scale = s.id; ui.all(); Sound.config(); save(); });
      sc.appendChild(b);
    });
    var key = $('#key');
    NOTE.forEach(function (n, i) { var o = document.createElement('option'); o.value = i; o.textContent = n; key.appendChild(o); });
    key.addEventListener('change', function () { S.key = +key.value; ui.all(); save(); });
    $('#splashFaces').innerHTML = UTA_ART.miku + UTA_ART.teto;
  })();

  function segClick(id, fn) {
    $(id).addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) fn(b.dataset.v); });
  }
  segClick('#mode', function (v) {
    if ((v === 'duet') === S.duet) return;
    S.duet = v === 'duet';
    live.forEach(function (L) { Sound.off(L.id); }); live.clear();
    ui.all(); save();
    toast(S.duet ? 'Two boards: put one finger on each!' : 'One big board');
  });
  segClick('#wordMode', function (v) { S.wordMode = v; orderPos = {}; ui.seg('#wordMode', v); renderNext(); boards.forEach(drawBg); save(); });
  segClick('#band', function (v) { S.band = v; ui.seg('#band', v); save(); if (!Player.playing && v !== 'off') Player.start(); });
  segClick('#bars', function (v) { S.bars = +v; ui.seg('#bars', v); boards.forEach(drawBg); save(); Player.restart(); });

  $('#bpm').addEventListener('input', function (e) { S.bpm = +e.target.value; $('#bpmVal').textContent = S.bpm; fill(e.target); });
  $('#bpm').addEventListener('change', function () { save(); Sound.config(); Player.restart(); });
  [['#fxVib', 'vib'], ['#fxEcho', 'echo'], ['#fxHall', 'hall'], ['#fxVol', 'vol']].forEach(function (a) {
    $(a[0]).addEventListener('input', function (e) { S.fx[a[1]] = +e.target.value; fill(e.target); Sound.config(); save(); });
  });

  $('#btnPlay').addEventListener('click', function () {
    if (Player.playing) { Player.stop(); return; }
    if (!S.strokes.length && S.band === 'off') { toast('Draw a line first'); return; }
    Player.start();
  });
  $('#btnLoop').addEventListener('click', function () { S.loop = !S.loop; $('#btnLoop').setAttribute('aria-pressed', S.loop); save(); toast(S.loop ? 'Loop is on' : 'Loop is off'); });
  $('#btnUndo').addEventListener('click', undo);
  $('#btnRedo').addEventListener('click', redo);
  $('#btnClear').addEventListener('click', function () {
    if (!S.strokes.length) return;
    Player.stop(); orderPos = {}; commit([]); renderNext(); toast('Cleared. Undo brings it back.');
  });
  $('#btnHelp').addEventListener('click', function () { $('#help').showModal(); });
  $('#btnAbout').addEventListener('click', function () { $('#help').showModal(); });
  $('#btnDemo').addEventListener('click', loadDemo);

  $('#btnWav').addEventListener('click', function () {
    if (!S.strokes.length && S.band === 'off') { toast('Draw a line first'); return; }
    var btn = $('#btnWav'); btn.disabled = true; toast('Making the sound file…');
    Sound.render().then(function (res) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(res.blob); a.download = 'utadoodle.wav';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 20000);
      toast('Saved utadoodle.wav');
    }).catch(function (err) { console.error(err); toast('Could not save the sound file'); })
      .then(function () { btn.disabled = false; });
  });

  $('#btnShare').addEventListener('click', function () {
    encodeState().then(function (code) {
      var link = location.origin + location.pathname + '#s=' + code;
      try { history.replaceState(null, '', '#s=' + code); } catch (err) { /* file pages */ }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(link).then(function () { toast('Link copied. Send it to a friend!'); });
      }
      toast('The link is in the address bar');
    }).catch(function () { toast('The link is in the address bar'); });
  });

  // Start screen: one tap lets the browser make sound, so the very first line already sings.
  var splash = $('#splash');
  function closeSplash() {
    if (splash.classList.contains('hide')) return;
    Sound.init();
    splash.classList.add('hide');
  }
  splash.addEventListener('click', closeSplash);

  document.addEventListener('keydown', function (e) {
    if (!splash.classList.contains('hide')) { if (e.key === 'Enter' || e.code === 'Space') { e.preventDefault(); closeSplash(); } return; }
    var tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'select' || tag === 'textarea' || $('#help').open) return;
    if (e.code === 'Space') { e.preventDefault(); $('#btnPlay').click(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    else if (!e.ctrlKey && !e.metaKey && !e.altKey && /^Digit[1-9]$/.test(e.code)) {
      var n = +e.code.slice(5) - 1, B = boards[e.shiftKey && S.duet ? 1 : 0];
      if (n < VOICES.length) B.btns[VOICES[n].id].click();
    }
  });
  document.addEventListener('visibilitychange', function () { Player.tick(); });
  // Phones only allow sound after a finished tap, so wake the sound on any of them.
  ['pointerup', 'touchend', 'click'].forEach(function (ev) {
    document.addEventListener(ev, function () { if (splash.classList.contains('hide')) Sound.init(); }, { passive: true });
  });

  // A short "hello" in the new voice when a singer is picked.
  var previewId = 0;
  function previewVoice(B) {
    Sound.init().then(function (ok) {
      if (!ok || live.size) return;
      var id = ++liveSeq, mine = ++previewId, vid = S.boards[B.i], ws = wordsOf(vid);
      Sound.on(id, vid, ws[0], snapMidi(69, null), panFor(vid, B.i, 5));
      setTimeout(function () { if (mine === previewId && ws.length > 1) { Sound.pitch(id, snapMidi(72, null)); Sound.syl(id, ws[1]); } }, 230);
      setTimeout(function () { Sound.off(id); }, 520);
    });
  }

  // ------------------------------------------------------------------ demo song
  function loadDemo() {
    Player.stop();
    S.scale = 'penta'; S.key = 0; S.bars = 4; S.bpm = 104; S.band = 'pop'; S.loop = true;
    S.duet = true; S.boards[0] = 'miku'; S.boards[1] = 'teto';
    scaleCache = scaleNotes();
    var out = [], beats = 16;
    function line(b, v, w, b0, b1, m0, m1, wob) {
      var p = [], x0 = (b0 + 0.05) / beats, x1 = (b1 - 0.07) / beats, n = Math.max(6, Math.round((x1 - x0) * 110));
      for (var i = 0; i <= n; i++) {
        var u = i / n, e = u * u * (3 - 2 * u);
        var m = m0 + (m1 - m0) * e - 0.7 * Math.exp(-i / 2.2) + (wob || 0) * Math.sin(u * 6.283 * (b1 - b0) * 1.3) * Math.min(1, u * 3);
        p.push([Math.round((x0 + (x1 - x0) * u) * 1e4) / 1e4, Math.round(midiToY(m) * 1e4) / 1e4]);
      }
      out.push({ v: v, w: [w], p: p, b: b });
    }
    // board 1: Miku sings the tune, Kitty adds little calls
    [[0, 1, 67, 'mi'], [1, 2, 69, 'ku'], [2, 3, 72, 'mi'], [3, 4, 69, 'ku'], [4, 5, 67, 'la'], [5, 6, 64, 'la'], [6, 8, 67, 'la', 0.35],
      [8, 9, 69, 'ne'], [9, 10, 72, 'ne'], [10, 11, 74, 'ne'], [11, 12, 76, 'yo'], [12, 13, 74, 'la'], [13, 14, 72, 'la'], [14, 16, 72, 'la', 0.35],
    ].forEach(function (n) { line(0, 'miku', n[3], n[0], n[1], n[2], n[2], n[4]); });
    [[7, 76], [7.5, 79], [15, 79], [15.5, 76]].forEach(function (n) { line(0, 'neko', 'nya', n[0], n[0] + 0.45, n[1], n[1]); });
    // board 2: Teto sings the long notes under it, Kuma is the bass
    line(1, 'teto', 'to', 0, 4, 64, 64, 0.25); line(1, 'teto', 'ra', 4, 8, 62, 62, 0.25);
    line(1, 'teto', 'to', 8, 12, 64, 67, 0.2); line(1, 'teto', 'da', 12, 14, 69, 69); line(1, 'teto', 'da', 14, 16, 67, 67, 0.3);
    [[0, 60], [1.5, 60], [2.5, 60], [4, 67], [5.5, 67], [6.5, 67], [8, 57], [9.5, 57], [10.5, 57], [12, 60], [13.5, 60], [14.5, 60]]
      .forEach(function (n, i) { line(1, 'kuma', i % 3 ? 'bo' : 'do', n[0], n[0] + 0.8, n[1], n[1]); });
    commit(out);
    ui.all(); save();
    Player.start();
  }

  // ------------------------------------------------------------------ save / share
  function packState() {
    return {
      v: 1, duet: S.duet, boards: S.boards, mode: S.wordMode, words: S.words, scale: S.scale, key: S.key, band: S.band, bars: S.bars,
      bpm: S.bpm, loop: S.loop, fx: S.fx,
      strokes: S.strokes.map(function (st) {
        var flat = [];
        st.p.forEach(function (p) { flat.push(Math.round(p[0] * 1000), Math.round(p[1] * 1000)); });
        return { v: st.v, w: st.w.join(' '), p: flat, b: st.b ? 1 : 0 };
      }),
    };
  }
  function unpackState(d) {
    if (!d || d.v !== 1) return false;
    if (typeof d.duet === 'boolean') S.duet = d.duet;
    if (Array.isArray(d.boards)) { if (VMAP[d.boards[0]]) S.boards[0] = d.boards[0]; if (VMAP[d.boards[1]]) S.boards[1] = d.boards[1]; }
    else if (VMAP[d.voice]) { S.boards[0] = d.voice; S.duet = false; }      // saved before boards existed
    if (d.mode === 'rows' || d.mode === 'order') S.wordMode = d.mode;
    if (d.words) VOICES.forEach(function (v) { if (typeof d.words[v.id] === 'string') S.words[v.id] = d.words[v.id].slice(0, 300); });
    if (SMAP[d.scale]) S.scale = d.scale;
    if (d.key >= 0 && d.key < 12) S.key = d.key | 0;
    if (['off', 'drums', 'pop', 'chill'].indexOf(d.band) >= 0) S.band = d.band;
    if ([2, 4, 8].indexOf(d.bars) >= 0) S.bars = d.bars;
    if (d.bpm >= 60 && d.bpm <= 180) S.bpm = Math.round(d.bpm);
    if (typeof d.loop === 'boolean') S.loop = d.loop;
    if (d.fx) ['vib', 'echo', 'hall', 'vol'].forEach(function (k) { if (typeof d.fx[k] === 'number' && isFinite(d.fx[k])) S.fx[k] = clamp(d.fx[k], 0, 2); });
    S.fx.echo = Math.min(S.fx.echo, 0.6); S.fx.hall = Math.min(S.fx.hall, 0.8); S.fx.vol = Math.min(S.fx.vol, 1);
    var strokes = [];
    (Array.isArray(d.strokes) ? d.strokes : []).slice(0, 400).forEach(function (st) {
      if (!VMAP[st.v] || !Array.isArray(st.p) || st.p.length < 2) return;
      var p = [];
      for (var i = 0; i + 1 < st.p.length && p.length < 4000; i += 2) p.push([clamp(st.p[i] / 1000, 0, 1) || 0, clamp(st.p[i + 1] / 1000, 0, 1) || 0]);
      var w = syllables(st.w).slice(0, 8);
      strokes.push({ v: st.v, w: w.length ? w : ['a'], p: p, b: st.b ? 1 : 0 });
    });
    S.strokes = strokes;
    wordTarget = S.boards[0];
    return true;
  }
  var saveTimer = 0;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(packState())); } catch (err) { /* private mode */ }
    }, 300);
  }
  function b64(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unb64(str) {
    var s = atob(str.replace(/-/g, '+').replace(/_/g, '/')), out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function pipe(bytes, Stream) {
    return new Response(new Blob([bytes]).stream().pipeThrough(new Stream('deflate-raw'))).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function encodeState() {
    var bytes = new TextEncoder().encode(JSON.stringify(packState()));
    if (window.CompressionStream) {
      try { return pipe(bytes, CompressionStream).then(function (z) { return 'z' + b64(z); }); } catch (err) { /* fall through */ }
    }
    return Promise.resolve('j' + b64(bytes));
  }
  function decodeState(code) {
    var bytes = unb64(code.slice(1));
    var p = code[0] === 'z' ? pipe(bytes, DecompressionStream) : Promise.resolve(bytes);
    return p.then(function (raw) { return JSON.parse(new TextDecoder().decode(raw)); });
  }

  // ------------------------------------------------------------------ start
  function boot() {
    try { unpackState(JSON.parse(localStorage.getItem(STORE_KEY))); } catch (err) { /* nothing saved */ }
    ui.all();
    var m = /[#&]s=([A-Za-z0-9_-]+)/.exec(location.hash);
    if (m) {
      decodeState(m[1]).then(function (d) {
        if (unpackState(d)) { undoStack.length = 0; redoStack.length = 0; ui.all(); toast('Song loaded. Press Play!'); }
      }).catch(function () { toast('This link is broken'); });
    }
    // the labels are drawn with the web font, so draw them again when it has arrived
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { boards.forEach(drawBg); });
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
  }
  boot();

  // Handles for automated tests.
  window.__uta = { S: S, Sound: Sound, Player: Player, boards: boards, liveCount: function () { return live.size; }, buildNotes: buildNotes, splitRuns: splitRuns, syllables: syllables, encodeState: encodeState, decodeState: decodeState, loadDemo: loadDemo };
})();
