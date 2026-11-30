/*
 * The singers. "p" is the voice recipe read by the engine (js/engine.js):
 *   fs      formant scale: above 1 = smaller, younger, brighter voice
 *   bw      formant width: below 1 = sharper, more nasal / ringing
 *   slope   how fast harmonics get weaker (1 = soft, 0.7 = bright and buzzy)
 *   tiltFc  where the high harmonics start to fade (Hz); lower = softer
 *   pres    extra shine around 3 kHz (makes words clear)
 *   h1      extra strength for the first harmonic (soft, flute-like)
 *   even    strength of even harmonics (near 0 = hollow robot tone)
 *   breath  air noise mixed into the voice; whisp = whisper through the formants
 *   vib*    vibrato speed (Hz), depth (cents) and how long a note is held before it starts
 *   scoop   how far below the note a syllable starts (semitones)
 * "rows" are the default syllables, top row first.
 */
var UTA_VOICES = [
  {
    id: 'miku', name: 'Miku', color: '#39D5C9', rows: 'mi ku la ne yo', pan: -0.18,
    p: { fs: 1.19, bw: 1.0, slope: 0.85, tiltFc: 4200, pres: 1.3, h1: 0.15, breath: 0.05, vibRate: 5.8, vibDepth: 26, vibDelay: 0.28, drift: 4, scoop: 0.4, gain: 1.0 },
  },
  {
    id: 'teto', name: 'Teto', color: '#FF4D6D', rows: 'te to ra pa da', pan: 0.18,
    p: { fs: 1.09, bw: 0.8, slope: 0.75, tiltFc: 5000, pres: 1.6, h1: 0, breath: 0.03, vibRate: 5.3, vibDepth: 34, vibDelay: 0.24, drift: 6, scoop: 0.6, gain: 0.95 },
  },
  {
    id: 'neko', name: 'Kitty', color: '#FFC145', rows: 'nya mya nyu myu nyo', pan: -0.35,
    p: { fs: 1.42, bw: 1.1, slope: 0.85, tiltFc: 4500, pres: 1.0, h1: 0.3, breath: 0.05, vibRate: 6.6, vibDepth: 22, vibDelay: 0.2, drift: 5, scoop: 0.8, gain: 0.9 },
  },
  {
    id: 'robo', name: 'Robo', color: '#A6F04B', rows: 'pi po bi bo zu', pan: 0.35,
    p: { fs: 1.0, bw: 0.5, slope: 0.7, tiltFc: 5000, pres: 0.5, even: 0.1, breath: 0, vibDepth: 0, drift: 0, scoop: 0, glideMul: 0, gain: 0.8 },
  },
  {
    id: 'kuma', name: 'Kuma', color: '#9B8CFF', rows: 'do bo mu ho wa', pan: 0.1,
    p: { fs: 0.86, bw: 1.0, slope: 1.0, tiltFc: 2200, pres: 0.6, h1: 0.2, breath: 0.03, vibRate: 5.0, vibDepth: 30, vibDelay: 0.3, drift: 5, scoop: 0.5, oct: -1, gain: 1.0 },
  },
  {
    id: 'air', name: 'Air', color: '#EDEBFF', rows: 'ha fu hu ho a', pan: -0.1,
    p: { fs: 1.12, bw: 1.4, slope: 1.2, tiltFc: 1200, pres: 0.3, h1: 0.6, breath: 0.12, whisp: 1, voiced: 0.5, vibRate: 5.0, vibDepth: 18, vibDelay: 0.4, drift: 6, scoop: 0.2, attack: 0.07, release: 0.12, gain: 1.1 },
  },
];

if (typeof module !== 'undefined' && module.exports) module.exports = { UTA_VOICES };
