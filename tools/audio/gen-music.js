/* =========================================================================
   BLAST ROYALE — COMPOSITOR (gera a trilha com o motor synth.js)
   -------------------------------------------------------------------------
   Saída (audio/):
     music_final.mp3      loop da reta final (Dm, 92 BPM, 16 compassos, ~41,7 s)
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
/* Tensão calma pra reta final: 92 BPM, Dm, 16 compassos (~41,7 s de loop).
   A versão anterior era um refrão denso (riff agudo D5–F6 + bumbo em todos os
   tempos + claps) que cansava em loop. Agora é atmosfera: drone grave, pad
   lento, motivo de sinos médio com eco, percussão esparsa — menos evento por
   segundo e sem brilho agudo. */
function buildFinal() {
  const BPM = 92;
  const beat = 60 / BPM;
  const bar = beat * 4;
  const bars = 16;
  const dur = bar * bars;
  const buf = S.makeBuffer(dur);
  const motif = S.makeBuffer(dur);

  // Progressão: i VI III VII (2x) | i VI iv V (2x) — ciclo de 8 compassos.
  const CHORDS = [
    ['D3', 'F3', 'A3'], ['Bb2', 'D3', 'F3'], ['F2', 'A2', 'C3'], ['C3', 'E3', 'G3'],
    ['D3', 'F3', 'A3'], ['Bb2', 'D3', 'F3'], ['G2', 'Bb2', 'D3'], ['A2', 'C#3', 'E3']
  ];
  const ROOTS = ['D2', 'Bb1', 'F2', 'C2', 'D2', 'Bb1', 'G1', 'A1'];

  for (let b = 0; b < bars; b++) {
    const t0 = b * bar;
    const ci = b % 8;
    // Pad lento: ataque longo, corte baixo, quase sem brilho.
    CHORDS[ci].forEach((nm, i) => {
      S.note(buf, {
        t: t0, dur: bar * 0.98, f: nf(nm), type: 'tri', detune: 6,
        a: 0.9, d: 1.2, s: 0.8, r: 0.9, gain: 0.05,
        pan: i === 0 ? -0.55 : i === 2 ? 0.55 : 0,
        filter: { fc: 720, q: 0.7, env: 0.18, envDecay: 1.6 }
      });
    });
    // Sub-drone: fundamental longa por compasso + quinta suave na 2ª metade.
    S.note(buf, {
      t: t0, dur: bar * 0.5, f: nf(ROOTS[ci]), type: 'sine',
      a: 0.05, d: 0.3, s: 0.8, r: 0.35, gain: 0.2,
      filter: { fc: 300, q: 0.6, env: 0.1, envDecay: 0.4 }
    });
    S.note(buf, {
      t: t0 + bar * 0.5, dur: bar * 0.5, f: nf(ROOTS[ci]) * 1.5, type: 'tri',
      a: 0.08, d: 0.3, s: 0.7, r: 0.3, gain: 0.07
    });
    // Percussão esparsa: kick só no tempo 1; ticks bem baixos nos tempos 2 e 4.
    S.kickDrum(buf, t0, { gain: 0.3, f1: 42 });
    S.hat(buf, t0 + beat * 2, { gain: 0.05 });
    S.hat(buf, t0 + beat * 3.5, { gain: 0.04 });
    if (b === 7 || b === 15) {
      // Virada: coração acelerado antes do meio e do loop.
      S.kickDrum(buf, t0 + beat * 2, { gain: 0.26, f1: 42 });
      S.kickDrum(buf, t0 + beat * 3, { gain: 0.3, f1: 42 });
    }
    if (b === 4 || b === 12) S.boom(buf, t0, { f: 40, gain: 0.3, dur: 1.6 });
  }

  // Motivo (sinos médios, D4..A4): 8 células esparsas com eco ping-pong.
  const cells = [
    [[0, 0, 'D4'], [0, 1.5, 'F4'], [0, 2.5, 'A4']],
    [[0, 0, 'A4'], [0, 1.5, 'F4'], [0, 2.5, 'D4']],
    [[0, 0, 'D4'], [0, 1.5, 'F4'], [0, 2.5, 'A4']],
    [[0, 0, 'Bb3'], [0, 1.5, 'D4'], [0, 2.5, 'G4']],
    [[0, 0, 'A4'], [0, 1.5, 'F4'], [0, 2.5, 'D4']],
    [[0, 0, 'D4'], [0, 1.5, 'F4'], [0, 2.5, 'A4']],
    [[0, 0, 'C#4'], [0, 1.5, 'E4'], [0, 2.75, 'A4', { vib: true }]],
    [[0, 0, 'Bb3'], [0, 1.5, 'D4'], [0, 2.5, 'G4']]
  ];
  cells.forEach((cell, k) => {
    const baseBar = k * 2;
    const pan = k % 2 === 0 ? 0.25 : -0.25;
    for (const [rb, bt, nm, opt] of cell) {
      S.note(motif, {
        t: (baseBar + rb) * bar + bt * beat, dur: beat * 0.9, f: nf(nm),
        type: 'sine', detune: 4, gain: 0.105,
        a: 0.01, d: 0.5, s: 0.25, r: 0.6, pan,
        vib: opt ? { f: 4.6, d: 8 } : { f: 4.4, d: 3 }
      });
    }
  });
  S.echo(motif, { time: beat * 0.75, fb: 0.26, mix: 0.3, spread: 1 });
  for (let i = 0; i < buf.n; i++) { buf.L[i] += motif.L[i]; buf.R[i] += motif.R[i]; }

  // Sopros de ar e risers discretos nas viradas (sem sustos agudos).
  S.noiseBurst(buf, { t: 3.6 * bar, dur: 2.2, r: 1.6, gain: 0.05, hp: 500, lp: 2400, seed: 61 });
  S.noiseBurst(buf, { t: 11.6 * bar, dur: 2.2, r: 1.6, gain: 0.05, hp: 500, lp: 2400, seed: 62 });
  S.noiseBurst(buf, { t: 7.4 * bar, dur: 0.6, r: 0.1, gain: 0.07, hp: 260, sweepTo: 2600, rise: 0.12, seed: 63 });
  S.noiseBurst(buf, { t: 15.4 * bar, dur: 0.6, r: 0.1, gain: 0.08, hp: 280, sweepTo: 3000, rise: 0.12, seed: 64 });
  S.crash(buf, 8 * bar, { gain: 0.07 });

  S.reverb(buf, { mix: 0.22, size: 1.15 });
  S.softClip(buf, 1.03);
  S.normalize(buf, 0.8);
  S.loopEdges(buf, 10);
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
