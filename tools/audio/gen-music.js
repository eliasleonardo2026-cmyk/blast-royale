/* =========================================================================
   BLAST ROYALE — COMPOSITOR (gera a trilha com o motor synth.js)
   -------------------------------------------------------------------------
   Saída (audio/):
     music_final.mp3      loop da reta final (Dm, 145 BPM, 16 compassos)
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
function buildFinal() {
  const BPM = 145;
  const beat = 60 / BPM;
  const bar = beat * 4;
  const bars = 16;
  const dur = bar * bars;
  const buf = S.makeBuffer(dur);
  const lead = S.makeBuffer(dur);

  // Progressão: i VI III VII | i VI iv V (2x)
  const CHORDS = [
    ['D3', 'F3', 'A3'], ['Bb2', 'D3', 'F3'], ['F3', 'A3', 'C4'], ['C3', 'E3', 'G3'],
    ['D3', 'F3', 'A3'], ['Bb2', 'D3', 'F3'], ['G2', 'Bb2', 'D3'], ['A2', 'C#3', 'E3']
  ];
  const ROOTS = ['D2', 'Bb1', 'F2', 'C2', 'D2', 'Bb1', 'G2', 'A2'];

  for (let b = 0; b < bars; b++) {
    const t0 = b * bar;
    const ci = b % 8;
    // Pad (acorde sustentado, dois saws desafinados por nota, pan aberto)
    CHORDS[ci].forEach((nm, i) => {
      S.note(buf, {
        t: t0, dur: bar * 0.94, f: nf(nm), type: 'saw', detune: 9,
        a: 0.5, d: 0.8, s: 0.75, r: 0.35, gain: 0.052,
        pan: i === 0 ? -0.5 : i === 2 ? 0.5 : 0,
        filter: { fc: 950, q: 0.9, env: 0.25, envDecay: 2 }
      });
    });
    // Baixo: 8ºs pulsantes + pickup de 16º na virada
    for (let e = 0; e < 8; e++) {
      const t = t0 + e * beat * 0.5;
      S.note(buf, {
        t, dur: beat * 0.42, f: nf(ROOTS[ci]), type: 'saw', detune: 4,
        a: 0.003, d: 0.05, s: 0.55, r: 0.03, gain: 0.17,
        filter: { fc: 620, q: 1.1, env: 1.6, envDecay: 0.05 }
      });
      if (e === 7 && b % 2 === 1) {
        S.note(buf, {
          t: t + 0.22 * beat, dur: beat * 0.2, f: nf(ROOTS[(ci + 1) % 8]) * 2, type: 'square', duty: 0.4,
          gain: 0.09, filter: { fc: 900, q: 1 }
        });
      }
    }
    // Bateria
    for (let bt = 0; bt < 4; bt++) S.kickDrum(buf, t0 + bt * beat, { gain: 0.82 });
    S.snareDrum(buf, t0 + beat, { gain: 0.42 });
    S.snareDrum(buf, t0 + beat * 3, { gain: 0.46 });
    if (b >= 8) { S.clap(buf, t0 + beat, { gain: 0.3 }); S.clap(buf, t0 + beat * 3, { gain: 0.3 }); }
    for (let e = 0; e < 4; e++) S.hat(buf, t0 + (e + 0.5) * beat, { gain: 0.15 });
    if (b >= 8) {
      for (let s16 = 0; s16 < 16; s16++) {
        if (s16 % 2 === 1) S.hat(buf, t0 + s16 * beat * 0.25, { gain: 0.07 });
      }
    }
  }
  // Riff do lead (2 frases de 8 compassos) — tensão em Dm
  const riffA = [ // [compassoRel, batida, dur(batidas), nota]
    [0, 0, 0.5, 'D5'], [0, 0.75, 0.25, 'F5'], [0, 1.5, 0.5, 'A5'], [0, 2.25, 0.75, 'G5'],
    [1, 0, 0.5, 'F5'], [1, 1, 0.5, 'E5'], [1, 2, 1.5, 'D5'],
    [2, 0, 0.5, 'A4'], [2, 0.75, 0.25, 'C5'], [2, 1.5, 0.5, 'D5'], [2, 2.5, 0.5, 'F5'], [2, 3, 0.75, 'E5'],
    [3, 0, 1.75, 'D5'],
    [4, 0, 0.5, 'D5'], [4, 0.75, 0.25, 'F5'], [4, 1.5, 0.5, 'A5'], [4, 2.25, 0.25, 'Bb5'], [4, 2.75, 1.0, 'A5'],
    [5, 0, 0.5, 'G5'], [5, 1, 0.5, 'F5'], [5, 2, 1.5, 'D5'],
    [6, 0, 0.5, 'G5'], [6, 0.75, 0.25, 'A5'], [6, 1.5, 0.5, 'Bb5'], [6, 2.25, 1.25, 'A5'],
    [7, 0, 0.5, 'C#5'], [7, 1, 0.5, 'E5'], [7, 2, 1.75, 'A5', { vib: true }]
  ];
  const riffB = [ // variação subindo na segunda metade
    [0, 0, 0.5, 'A5'], [0, 0.75, 0.25, 'C6'], [0, 1.5, 0.5, 'D6'], [0, 2.25, 0.75, 'C6'],
    [1, 0, 0.5, 'Bb5'], [1, 1, 0.5, 'A5'], [1, 2, 1.5, 'F5'],
    [2, 0, 0.5, 'D6'], [2, 0.75, 0.25, 'C6'], [2, 1.5, 0.5, 'Bb5'], [2, 2.25, 0.75, 'A5'],
    [3, 0, 1.75, 'D6', { vib: true }],
    [4, 0, 0.5, 'A5'], [4, 0.75, 0.25, 'C6'], [4, 1.5, 0.5, 'D6'], [4, 2.25, 0.25, 'F6'], [4, 2.75, 1.0, 'E6'],
    [5, 0, 0.5, 'D6'], [5, 1, 0.5, 'C6'], [5, 2, 1.5, 'A5'],
    [6, 0, 0.5, 'Bb5'], [6, 0.75, 0.25, 'A5'], [6, 1.5, 0.5, 'G5'], [6, 2.25, 1.25, 'E5'],
    [7, 0, 0.5, 'C#5'], [7, 1, 0.5, 'E5'], [7, 2, 1.9, 'A5', { vib: true }]
  ];
  const placeRiff = (riff, baseBar) => {
    for (const [rb, bt, rt, nm, opt] of riff) {
      S.note(lead, {
        t: (baseBar + rb) * bar + bt * beat, dur: rt * beat, f: nf(nm),
        type: 'saw', detune: 7, gain: 0.13,
        a: 0.006, d: 0.09, s: 0.6, r: 0.12,
        vib: (opt && opt.vib) ? { f: 5.2, d: 9 } : { f: 5, d: 4 },
        filter: { fc: 2400, q: 1.3, env: 1.1, envDecay: 0.06 }
      });
    }
  };
  placeRiff(riffA, 0);
  placeRiff(riffB, 8);
  // Eco ping-pong no lead (3/16)
  S.echo(lead, { time: beat * 0.75, fb: 0.3, mix: 0.34, spread: 1 });
  for (let i = 0; i < buf.n; i++) { buf.L[i] += lead.L[i]; buf.R[i] += lead.R[i]; }
  // Risers + impacts nas viradas de 4/8 compassos
  S.noiseBurst(buf, { t: 6.5 * bar, dur: 1.35, r: 0.2, gain: 0.16, hp: 260, sweepTo: 3800, rise: 0.1, seed: 41 });
  S.noiseBurst(buf, { t: 14.4 * bar, dur: 1.4, r: 0.25, gain: 0.15, hp: 300, sweepTo: 4200, rise: 0.1, seed: 42 });
  S.boom(buf, 8 * bar, { f: 44, gain: 0.5, dur: 1.2 });
  S.boom(buf, 0.001, { f: 44, gain: 0.42, dur: 0.9 });
  S.crash(buf, 8 * bar, { gain: 0.2 });

  S.reverb(buf, { mix: 0.12, size: 1 });
  S.softClip(buf, 1.15);
  S.normalize(buf, 0.9);
  S.loopEdges(buf, 6);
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
