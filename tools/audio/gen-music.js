/* =========================================================================
   BLAST ROYALE — COMPOSITOR (gera a trilha com o motor synth.js)
   -------------------------------------------------------------------------
   Saída (audio/):
     music_final.mp3      loop da reta final (Dm, 108 BPM, 16 compassos, ~35,6 s)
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
/* Tema de confronto da reta final: synthwave/arcade, 108 BPM, Dm, 16
   compassos (~35,6 s de loop). Melodia marcante (quadrada, sem brilho
   extremo), baixo pulsando no contratempo e groove limpo. Sem FX de ruído
   (nada de riser/prato por cima) — só os instrumentos. */
function buildFinal() {
  const BPM = 108;
  const beat = 60 / BPM;
  const bar = beat * 4;
  const bars = 16;
  const dur = bar * bars;
  const buf = S.makeBuffer(dur);
  const lead = S.makeBuffer(dur);
  const arp = S.makeBuffer(dur);

  // Progressão de 8 compassos: i VI III VII | i VI iv V.
  const CHORDS = [
    ['D3', 'F3', 'A3'], ['Bb2', 'D3', 'F3'], ['F2', 'A2', 'C3'], ['C3', 'E3', 'G3'],
    ['D3', 'F3', 'A3'], ['Bb2', 'D3', 'F3'], ['G2', 'Bb2', 'D3'], ['A2', 'C#3', 'E3']
  ];
  const ROOTS = ['D2', 'Bb1', 'F2', 'C2', 'D2', 'Bb1', 'G1', 'A1'];

  for (let b = 0; b < bars; b++) {
    const t0 = b * bar;
    const ci = b % 8;
    // Pad sustentado (corte médio-baixo, sem agudo).
    CHORDS[ci].forEach((nm, i) => {
      S.note(buf, {
        t: t0, dur: bar * 0.96, f: nf(nm), type: 'tri', detune: 7,
        a: 0.35, d: 0.8, s: 0.8, r: 0.5, gain: 0.05,
        pan: i === 0 ? -0.5 : i === 2 ? 0.5 : 0,
        filter: { fc: 900, q: 0.8, env: 0.15, envDecay: 1.4 }
      });
    });
    // Baixo no contratempo (pump clássico): 4 notas por compasso.
    for (let e = 0; e < 4; e++) {
      S.note(buf, {
        t: t0 + (e + 0.5) * beat, dur: beat * 0.4, f: nf(ROOTS[ci]), type: 'saw', detune: 3,
        a: 0.004, d: 0.06, s: 0.6, r: 0.05, gain: 0.15,
        filter: { fc: 520, q: 1.2, env: 1.4, envDecay: 0.05 }
      });
    }
    // Groove: kick nos tempos (moderado), caixa em 2 e 4, hats no contratempo.
    for (let bt = 0; bt < 4; bt++) S.kickDrum(buf, t0 + bt * beat, { gain: 0.45, f1: 48 });
    S.snareDrum(buf, t0 + beat, { gain: 0.26 });
    S.snareDrum(buf, t0 + beat * 3, { gain: 0.3 });
    for (let e = 0; e < 4; e++) S.hat(buf, t0 + (e + 0.5) * beat, { gain: 0.07 });
    // Arpejo suave só na segunda metade: movimento sem peso.
    if (b >= 8) {
      const notes = [CHORDS[ci][0], CHORDS[ci][2], CHORDS[ci][1], CHORDS[ci][2]];
      for (let s = 1; s < 16; s += 2) {
        const nm = notes[(s >> 1) % 4];
        S.note(arp, {
          t: t0 + s * beat * 0.25, dur: beat * 0.22, f: nf(nm) * 2, type: 'tri',
          gain: 0.05, pan: (s % 4 === 1) ? -0.4 : 0.4,
          a: 0.004, d: 0.05, s: 0.4, r: 0.05
        });
      }
    }
    if (b === 7) {
      // Virada pro refrão só na música: walk-up de baixo subindo (sem ruído).
      S.note(buf, { t: t0 + beat * 2, dur: beat * 0.45, f: nf('D2'), type: 'saw', detune: 3, a: 0.004, d: 0.06, s: 0.6, r: 0.05, gain: 0.15, filter: { fc: 520, q: 1.2, env: 1.4, envDecay: 0.05 } });
      S.note(buf, { t: t0 + beat * 2.5, dur: beat * 0.45, f: nf('F2'), type: 'saw', detune: 3, a: 0.004, d: 0.06, s: 0.6, r: 0.05, gain: 0.15, filter: { fc: 520, q: 1.2, env: 1.4, envDecay: 0.05 } });
      S.note(buf, { t: t0 + beat * 3, dur: beat * 0.9, f: nf('A2'), type: 'saw', detune: 3, a: 0.004, d: 0.08, s: 0.6, r: 0.08, gain: 0.15, filter: { fc: 560, q: 1.2, env: 1.4, envDecay: 0.05 } });
    }
  }

  // Tema principal: frase A (compassos 1–8) e variação B (9–16).
  const T = [ // [compassoRel, batida, dur(batidas), nota]
    [0, 0, 0.75, 'A4'], [0, 0.75, 0.75, 'D5'], [0, 1.5, 1, 'F5'], [0, 2.5, 1, 'E5'], [0, 3.5, 0.5, 'D5'],
    [1, 0, 1, 'D5'], [1, 1, 1, 'F5'], [1, 2, 2, 'D5'],
    [2, 0, 0.75, 'A4'], [2, 0.75, 0.75, 'C5'], [2, 1.5, 1, 'D5'], [2, 2.5, 1, 'F5'], [2, 3.5, 0.5, 'A5'],
    [3, 0, 1.5, 'G5'], [3, 1.5, 1, 'F5'], [3, 2.5, 1.5, 'E5'],
    [4, 0, 0.75, 'A4'], [4, 0.75, 0.75, 'D5'], [4, 1.5, 1, 'F5'], [4, 2.5, 1, 'E5'], [4, 3.5, 0.5, 'D5'],
    [5, 0, 1, 'D5'], [5, 1, 1, 'C5'], [5, 2, 2, 'Bb4'],
    [6, 0, 0.75, 'F5'], [6, 0.75, 0.75, 'E5'], [6, 1.5, 1, 'D5'], [6, 2.5, 1.5, 'C5'],
    [7, 0, 3, 'D5'],
    [8, 0, 0.75, 'D5'], [8, 0.75, 0.75, 'F5'], [8, 1.5, 1, 'A5'], [8, 2.5, 1, 'G5'], [8, 3.5, 0.5, 'F5'],
    [9, 0, 1, 'D5'], [9, 1, 1, 'C5'], [9, 2, 2, 'Bb4'],
    [10, 0, 1, 'A5'], [10, 1, 1, 'G5'], [10, 2, 2, 'F5'],
    [11, 0, 2, 'E5'], [11, 2, 2, 'D5'],
    [12, 0, 0.75, 'D5'], [12, 0.75, 0.75, 'F5'], [12, 1.5, 1, 'A5'], [12, 2.5, 1, 'G5'], [12, 3.5, 0.5, 'F5'],
    [13, 0, 1, 'F5'], [13, 1, 1, 'G5'], [13, 2, 2, 'A5'],
    [14, 0, 1, 'A5'], [14, 1, 1, 'G5'], [14, 2, 1, 'F5'], [14, 3, 1, 'E5'],
    [15, 0, 3, 'D5']
  ];
  for (const [rb, bt, rt, nm] of T) {
    S.note(lead, {
      t: rb * bar + bt * beat, dur: rt * beat, f: nf(nm),
      type: 'square', duty: 0.5, detune: 4, gain: 0.095,
      a: 0.008, d: 0.12, s: 0.55, r: 0.1,
      vib: { f: 5, d: 5 },
      filter: { fc: 3000, q: 1.1, env: 0.7, envDecay: 0.05 }
    });
  }
  S.echo(lead, { time: beat * 0.75, fb: 0.24, mix: 0.26, spread: 1 });
  for (let i = 0; i < buf.n; i++) { buf.L[i] += lead.L[i] + arp.L[i]; buf.R[i] += lead.R[i] + arp.R[i]; }

  S.reverb(buf, { mix: 0.15, size: 1 });
  S.softClip(buf, 1.05);
  S.normalize(buf, 0.85);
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
