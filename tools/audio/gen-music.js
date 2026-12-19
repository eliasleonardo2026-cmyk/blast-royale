/* =========================================================================
   BLAST ROYALE — COMPOSITOR (gera a trilha com o motor synth.js)
   -------------------------------------------------------------------------
   Saída (audio/):
     music_final.mp3      loop da reta final (funk bruxaria, Dm, 130 BPM, 16 compassos, ~29,5 s)
     stinger_victory.mp3  fanfarra de vitória (Dó maior, ~4 s)
     stinger_defeat.mp3   sting de derrota (Lá menor, ~3,4 s)
     stinger_final2.mp3   alarme do FINAL 2 (~2,2 s)
   Rodar: node tools/audio/gen-music.js
   ========================================================================= */
'use strict';
const path = require('path');
const S = require('./synth');

const OUT = path.resolve(__dirname, '..', '..', 'audio');
const noteFreqCache = {};
const NOTE_IDX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function nf(name) {
  if (noteFreqCache[name]) return noteFreqCache[name];
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  let midi = 12 * (parseInt(m[3], 10) + 1) + NOTE_IDX[m[1]] + acc;
  const f = 440 * Math.pow(2, (midi - 69) / 12);
  noteFreqCache[name] = f;
  return f;
}

/* ================================================================ RETA FINAL */
/* Funk bruxaria BR: 130 BPM, Dm, 16 compassos (~29,5 s de loop). Tamborzão
   aproximado (kick sincopado + claps), sub limpo (sine, sem "wub" de sapo),
   riff sombrio e hats em 16ºs. Escolhida pelo dono do jogo em dez/2026 entre
   4 gêneros (trap, chiptune, épico e funk). */
function buildFinal() {
  const BPM = 130;
  const beat = 60 / BPM;
  const bar = beat * 4;
  const bars = 16;
  const dur = bar * bars;
  const buf = S.makeBuffer(dur);
  const riff = S.makeBuffer(dur);

  // Progressão de 8 compassos: i VI III VII | i VI iv V.
  const CHORDS = [
    ['D3', 'F3', 'A3'], ['Bb2', 'D3', 'F3'], ['F2', 'A2', 'C3'], ['C3', 'E3', 'G3'],
    ['D3', 'F3', 'A3'], ['Bb2', 'D3', 'F3'], ['G2', 'Bb2', 'D3'], ['A2', 'C#3', 'E3']
  ];
  const ROOTS = ['D2', 'Bb1', 'F2', 'C2', 'D2', 'Bb1', 'G1', 'A1'];

  for (let b = 0; b < bars; b++) {
    const t0 = b * bar;
    const ci = b % 8;
    // Sub limpo (sine + leve drive): grave estável, sem sapo.
    S.note(buf, { t: t0, dur: beat * 3.4, f: nf(ROOTS[ci]), type: 'sine', a: 0.01, d: 0.3, s: 0.9, r: 0.2, gain: 0.3, drive: 0.3 });
    // Tamborzão aproximado: kick + claps sincopados.
    const kicks = [0, 1, 1.75, 2.5, 3.25];
    for (const k of kicks) S.kickDrum(buf, t0 + k * beat, { gain: 0.42, f0: 145, f1: 50, pDecay: 0.07 });
    const claps = [1, 2.25, 3];
    for (const c of claps) S.clap(buf, t0 + c * beat, { gain: 0.22 });
    // Hats em 16ºs com acento no contratempo.
    for (let s = 0; s < 16; s++) S.hat(buf, t0 + s * beat * 0.25, { gain: s % 4 === 2 ? 0.075 : 0.045 });
    // Pad curto sombrio.
    CHORDS[ci].forEach((nm, i) => {
      S.note(buf, { t: t0, dur: beat * 1.8, f: nf(nm), type: 'tri', a: 0.15, d: 0.5, s: 0.7, r: 0.3, gain: 0.03, pan: i === 0 ? -0.45 : i === 2 ? 0.45 : 0 });
    });
  }

  // Riff bruxaria: motivo de 2 compassos (A) + variação (B), 4 repetições
  // nos primeiros 8 compassos (como na candidata aprovada).
  const cellA = [
    [0, 0, 'D4'], [0, 0.5, 'A3'], [0, 1.0, 'D4'], [0, 1.5, 'F4'], [0, 2.0, 'D4'], [0, 2.5, 'A3'], [0, 3.0, 'C4'],
    [1, 0, 'D4'], [1, 0.5, 'F4'], [1, 1.0, 'D4'], [1, 1.5, 'A3'], [1, 2.0, 'Bb3'], [1, 2.5, 'A3'], [1, 3.0, 'C4'], [1, 3.5, 'D4']
  ];
  const cellB = [
    [0, 0, 'F4'], [0, 0.5, 'D4'], [0, 1.0, 'F4'], [0, 1.5, 'G4'], [0, 2.0, 'F4'], [0, 2.5, 'D4'], [0, 3.0, 'C4'],
    [1, 0, 'D4'], [1, 0.5, 'A3'], [1, 1.0, 'C4'], [1, 1.5, 'D4'], [1, 2.0, 'E4'], [1, 2.5, 'D4'], [1, 3.0, 'C4'], [1, 3.5, 'A3']
  ];
  for (let k = 0; k < 8; k += 2) {
    const cell = (k % 4 === 2) ? cellB : cellA;
    for (const [rb, bt, nm] of cell) {
      S.note(riff, {
        t: (k + rb) * bar + bt * beat, dur: beat * 0.4, f: nf(nm), type: 'saw', detune: 9,
        gain: 0.085, a: 0.004, d: 0.07, s: 0.5, r: 0.05,
        filter: { fc: 1300, q: 1, env: 0.6, envDecay: 0.05 }
      });
    }
  }
  S.echo(riff, { time: beat * 0.5, fb: 0.2, mix: 0.18, spread: 0 });
  for (let i = 0; i < buf.n; i++) { buf.L[i] += riff.L[i]; buf.R[i] += riff.R[i]; }

  S.reverb(buf, { mix: 0.14, size: 1.05 });
  S.softClip(buf, 1.08);
  S.normalize(buf, 0.88);
  S.loopEdges(buf, 8);
  return buf;
}

/* ================================================================= VITÓRIA */
function buildVictory() {
  const buf = S.makeBuffer(4.2);
  S.boom(buf, 0.001, { f: 62, gain: 0.55, dur: 1.0 });
  S.crash(buf, 0.02, { gain: 0.3 });
  // Escadinha ascendente
  const steps = [['C5', 0.0], ['E5', 0.1], ['G5', 0.2], ['C6', 0.3], ['E6', 0.42]];
  for (const [nm, t] of steps) {
    S.note(buf, {
      t, dur: 0.12, f: nf(nm), type: 'saw', detune: 8, gain: 0.15,
      a: 0.004, d: 0.05, s: 0.7, r: 0.08, filter: { fc: 4200, q: 1, env: 0.8, envDecay: 0.05 }
    });
    S.note(buf, {
      t, dur: 0.12, f: nf(nm) * 2, type: 'tri', gain: 0.05, a: 0.004
    });
  }
  // Acorde final largo (Do maior brilhante)
  const chordAt = 0.72;
  for (const nm of ['C4', 'E4', 'G4', 'C5', 'E5', 'G5']) {
    S.note(buf, {
      t: chordAt, dur: 2.6, f: nf(nm), type: 'saw', detune: 10, gain: 0.075,
      a: 0.02, d: 0.5, s: 0.72, r: 1.1,
      vib: { f: 4.6, d: 7 },
      pan: nm.endsWith('5') ? 0.25 : nm.endsWith('4') ? -0.25 : 0,
      filter: { fc: 3600, q: 0.9, env: 0.6, envDecay: 0.4 }
    });
  }
  S.note(buf, { t: chordAt, dur: 2.6, f: nf('C2'), type: 'sine', gain: 0.28, a: 0.01, d: 0.6, s: 0.5, r: 1.0 });
  S.crash(buf, chordAt, { gain: 0.26 });
  S.reverb(buf, { mix: 0.3, size: 1.25 });
  S.softClip(buf, 1.05);
  S.normalize(buf, 0.92);
  return buf;
}

/* ================================================================= DERROTA */
function buildDefeat() {
  const buf = S.makeBuffer(3.6);
  // Swell reverso
  S.noiseBurst(buf, { t: 0, dur: 0.85, r: 0.05, gain: 0.24, hp: 220, sweepTo: 1900, rise: 0.04, seed: 71 });
  S.boom(buf, 0.88, { f: 42, gain: 0.5, dur: 1.3 });
  // Melodia descendente em Am
  const mel = [['A4', 0.88, 0.62], ['G4', 1.52, 0.55], ['E4', 2.1, 1.3]];
  for (const [nm, t, d] of mel) {
    S.note(buf, {
      t, dur: d, f: nf(nm), type: 'saw', detune: 12, gain: 0.16,
      a: 0.02, d: 0.25, s: 0.65, r: 0.5,
      vib: { f: 4.8, d: 10 },
      filter: { fc: 1750, q: 1, env: 0.9, envDecay: 0.12 }
    });
    S.note(buf, { t, dur: d, f: nf(nm) / 2, type: 'tri', gain: 0.05, r: 0.5 });
  }
  // Pad sombrio
  for (const [i, nm] of ['A2', 'C3', 'E3'].entries()) {
    S.note(buf, {
      t: 0.88, dur: 2.3, f: nf(nm), type: 'saw', detune: 7, gain: 0.05,
      a: 0.4, d: 0.6, s: 0.7, r: 0.9,
      pan: i === 0 ? -0.45 : i === 2 ? 0.45 : 0,
      filter: { fc: 780, q: 0.8, env: 0.2, envDecay: 1 }
    });
  }
  S.reverb(buf, { mix: 0.32, size: 1.3 });
  S.softClip(buf, 1.0);
  S.normalize(buf, 0.9);
  return buf;
}

/* ================================================================ FINAL 2 */
function buildFinal2() {
  const buf = S.makeBuffer(2.3);
  S.boom(buf, 0.001, { f: 50, gain: 0.6, dur: 1.0 });
  S.crash(buf, 0.02, { gain: 0.18 });
  // Alarme em stutter: E5+F5 (segunda menor = tensão) e depois A5+Bb5
  const stutter = (f1, f2, t0, step, n, dur) => {
    for (let k = 0; k < n; k++) {
      const t = t0 + k * step;
      S.note(buf, { t, dur, f: f1, type: 'saw', detune: 6, gain: 0.17, a: 0.002, d: 0.03, s: 0.6, r: 0.02, filter: { fc: 3000, q: 1.4, env: 0.5, envDecay: 0.03 } });
      S.note(buf, { t, dur, f: f2, type: 'saw', detune: 6, gain: 0.14, a: 0.002, d: 0.03, s: 0.6, r: 0.02, filter: { fc: 2600, q: 1.4, env: 0.5, envDecay: 0.03 } });
    }
  };
  stutter(nf('E5'), nf('F5'), 0.02, 0.095, 5, 0.06);
  stutter(nf('A5'), nf('Bb5'), 0.72, 0.095, 6, 0.06);
  S.noiseBurst(buf, { t: 0.05, dur: 1.3, r: 0.2, gain: 0.17, hp: 500, sweepTo: 5200, rise: 0.12, seed: 99 });
  S.boom(buf, 0.72, { f: 46, gain: 0.4, dur: 0.8 });
  S.reverb(buf, { mix: 0.24, size: 1.1 });
  S.softClip(buf, 1.1);
  S.normalize(buf, 0.86);
  return buf;
}

/* =================================================================== MAIN */
const JOBS = [
  ['music_final.mp3', buildFinal, 128],
  ['stinger_victory.mp3', buildVictory, 128],
  ['stinger_defeat.mp3', buildDefeat, 128],
  ['stinger_final2.mp3', buildFinal2, 128]
];
for (const [file, build, kbps] of JOBS) {
  const t0 = Date.now();
  const buf = build();
  const st = S.stats(buf);
  const out = path.join(OUT, file);
  const bytes = S.writeMp3(buf, out, kbps);
  console.log(
    file.padEnd(22),
    st.dur + 's',
    'peak=' + Math.max(st.peakL, st.peakR),
    'rms=' + Math.max(st.rmsL, st.rmsR),
    'dc=' + Math.max(Math.abs(st.dcL), Math.abs(st.dcR)),
    'nan=' + st.nans,
    Math.round(bytes / 1024) + 'KB',
    '(' + (Date.now() - t0) + 'ms)'
  );
}
console.log('\nOK — trilha gerada em audio/');
