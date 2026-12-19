/* =========================================================================
   BLAST ROYALE — CANDIDATAS DE GÊNERO PRA MÚSICA FINAL
   -------------------------------------------------------------------------
   Gera 4 loops (16 compassos cada) em gêneros diferentes pra escolha:
     cand_trap.mp3     trap/phonk sombrio (808 limpo + cowbell + hats)
     cand_chiptune.mp3 final de fase retrô 8-bit (com a melodia já aprovada)
     cand_epic.mp3     épico orquestral (cordas em ostinato + tais + trompa)
     cand_funk.mp3     funk bruxaria BR (tamborzão aproximado + riff sombrio)
   Regras aprendidas: sem "wub" ressonante (sapo), sem risers de ruído,
   sem pratos altos. Bass sempre limpo (sine/tri).
   Rodar: node tools/audio/gen-final-candidates.js
   ========================================================================= */
'use strict';
const path = require('path');
const fs = require('fs');
const S = require('./synth');

const OUT = path.resolve(__dirname, '..', '..', 'store', 'audio-candidatas');
const cache = {};
const IDX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function nf(name) {
  if (cache[name]) return cache[name];
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  const midi = 12 * (parseInt(m[3], 10) + 1) + IDX[m[1]] + acc;
  const f = 440 * Math.pow(2, (midi - 69) / 12);
  cache[name] = f;
  return f;
}
const CHORDS = [
  ['D3', 'F3', 'A3'], ['Bb2', 'D3', 'F3'], ['F2', 'A2', 'C3'], ['C3', 'E3', 'G3'],
  ['D3', 'F3', 'A3'], ['Bb2', 'D3', 'F3'], ['G2', 'Bb2', 'D3'], ['A2', 'C#3', 'E3']
];
const ROOTS = ['D2', 'Bb1', 'F2', 'C2', 'D2', 'Bb1', 'G1', 'A1'];

/* ------------------------------------------------------------------ TRAP */
function buildTrap() {
  const BPM = 132, beat = 60 / BPM, bar = beat * 4, bars = 16, dur = bar * bars;
  const buf = S.makeBuffer(dur);
  const lead = S.makeBuffer(dur);
  for (let b = 0; b < bars; b++) {
    const t0 = b * bar;
    const ci = b % 8;
    // 808 limpo (sine), duas notas longas por compasso.
    S.note(buf, { t: t0, dur: beat * 1.4, f: nf(ROOTS[ci]), type: 'sine', a: 0.012, d: 0.25, s: 0.95, r: 0.18, gain: 0.34, drive: 0.35 });
    S.note(buf, { t: t0 + beat * 2.5, dur: beat * 1.1, f: nf(ROOTS[ci]), type: 'sine', a: 0.012, d: 0.25, s: 0.95, r: 0.18, gain: 0.3, drive: 0.35 });
    // Kick: 1 + síncopes; caixa/clap no tempo 3 (half-time).
    S.kickDrum(buf, t0, { gain: 0.5, f0: 150, f1: 50, pDecay: 0.06 });
    S.kickDrum(buf, t0 + beat * 1.75, { gain: 0.4, f0: 150, f1: 50, pDecay: 0.06 });
    S.kickDrum(buf, t0 + beat * 2.5, { gain: 0.5, f0: 150, f1: 50, pDecay: 0.06 });
    S.clap(buf, t0 + beat * 2, { gain: 0.28 });
    // Hats em 16ºs com acento e rolinhos no fim de cada 4 compassos.
    for (let s = 0; s < 16; s++) {
      const g = (s % 4 === 2) ? 0.11 : 0.055;
      S.hat(buf, t0 + s * beat * 0.25, { gain: g });
      if (b % 4 === 3 && s >= 12) S.hat(buf, t0 + s * beat * 0.25 + beat * 0.125, { gain: g * 0.6 });
    }
    // Pad escuro bem baixo.
    CHORDS[ci].forEach((nm, i) => {
      S.note(buf, { t: t0, dur: bar * 0.95, f: nf(nm), type: 'tri', a: 0.5, d: 0.8, s: 0.8, r: 0.6, gain: 0.032, pan: i === 0 ? -0.5 : i === 2 ? 0.5 : 0 });
    });
  }
  // Cowbell (sininho phonk) — riff de 8 compassos, 2x.
  const cow = [
    [0, 0, 'D5'], [0, 0.75, 'F5'], [0, 1.75, 'D5'], [1, 0, 'A4'], [1, 0.75, 'C5'], [1, 1.75, 'D5'],
    [2, 0, 'D5'], [2, 0.75, 'F5'], [2, 1.75, 'G5'], [3, 0, 'F5'], [3, 0.75, 'D5'], [3, 2, 'A4'],
    [4, 0, 'D5'], [4, 0.75, 'F5'], [4, 1.75, 'D5'], [5, 0, 'A4'], [5, 0.75, 'C5'], [5, 1.75, 'D5'],
    [6, 0, 'F5'], [6, 0.75, 'E5'], [6, 1.75, 'D5'], [7, 0, 'C5'], [7, 0.75, 'A4'], [7, 2, 'D5']
  ];
  for (const rep of [0, 8]) {
    for (const [rb, bt, nm] of cow) {
      S.note(lead, {
        t: (rep + rb) * bar + bt * beat, dur: beat * 0.38, f: nf(nm) * 2,
        type: 'square', duty: 0.32, gain: 0.055, a: 0.002, d: 0.08, s: 0.4, r: 0.05,
        filter: { fc: 3600, q: 1, env: 0.5, envDecay: 0.03 }
      });
    }
  }
  S.echo(lead, { time: beat * 0.75, fb: 0.3, mix: 0.3, spread: 1 });
  for (let i = 0; i < buf.n; i++) { buf.L[i] += lead.L[i]; buf.R[i] += lead.R[i]; }
  S.reverb(buf, { mix: 0.12, size: 1 });
  S.softClip(buf, 1.05);
  S.normalize(buf, 0.88);
  S.loopEdges(buf, 8);
  return buf;
}

/* -------------------------------------------------------------- CHIPTUNE */
function buildChiptune() {
  const BPM = 158, beat = 60 / BPM, bar = beat * 4, bars = 16, dur = bar * bars;
  const buf = S.makeBuffer(dur);
  const lead = S.makeBuffer(dur);
  for (let b = 0; b < bars; b++) {
    const t0 = b * bar;
    const ci = b % 8;
    // Baixo NES: colcheias alternando fundamental e oitava.
    for (let e = 0; e < 8; e++) {
      const f = e % 2 === 0 ? nf(ROOTS[ci]) : nf(ROOTS[ci]) * 2;
      S.note(buf, {
        t: t0 + e * beat * 0.5, dur: beat * 0.4, f, type: 'square', duty: 0.5,
        gain: 0.11, a: 0.002, d: 0.05, s: 0.6, r: 0.04,
        filter: { fc: 1400, q: 0.8, env: 0.4, envDecay: 0.04 }
      });
    }
    // Bateria retrô.
    S.kickDrum(buf, t0, { gain: 0.42, f0: 150, f1: 50, pDecay: 0.05 });
    S.kickDrum(buf, t0 + beat * 2, { gain: 0.4, f0: 150, f1: 50, pDecay: 0.05 });
    S.snareDrum(buf, t0 + beat, { gain: 0.24 });
    S.snareDrum(buf, t0 + beat * 3, { gain: 0.26 });
    for (let s = 0; s < 8; s++) S.hat(buf, t0 + (s + 0.5) * beat * 0.5, { gain: 0.06 });
    CHORDS[ci].forEach((nm, i) => {
      S.note(buf, { t: t0, dur: bar * 0.9, f: nf(nm), type: 'tri', a: 0.3, d: 0.6, s: 0.8, r: 0.4, gain: 0.028, pan: i === 0 ? -0.4 : i === 2 ? 0.4 : 0 });
    });
  }
  // A melodia aprovada (a mesma do tema de confronto), agora em 8-bit.
  const T = [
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
      t: rb * bar + bt * beat, dur: rt * beat, f: nf(nm), type: 'square', duty: 0.5,
      gain: 0.085, a: 0.004, d: 0.08, s: 0.6, r: 0.06,
      vib: { f: 5.5, d: 4 }, filter: { fc: 3200, q: 1, env: 0.6, envDecay: 0.04 }
    });
  }
  S.echo(lead, { time: beat * 0.5, fb: 0.22, mix: 0.22, spread: 1 });
  for (let i = 0; i < buf.n; i++) { buf.L[i] += lead.L[i]; buf.R[i] += lead.R[i]; }
  S.reverb(buf, { mix: 0.1, size: 1 });
  S.softClip(buf, 1.05);
  S.normalize(buf, 0.86);
  S.loopEdges(buf, 8);
  return buf;
}

/* ------------------------------------------------------------------ ÉPICO */
function buildEpic() {
  const BPM = 100, beat = 60 / BPM, bar = beat * 4, bars = 16, dur = bar * bars;
  const buf = S.makeBuffer(dur);
  for (let b = 0; b < bars; b++) {
    const t0 = b * bar;
    const ci = b % 8;
    const ch = CHORDS[ci];
    // Cordas em ostinato de 16ºs (clássico de batalha, sobre as notas do acorde).
    const pick = [ch[0], ch[2], ch[1], ch[2]];
    for (let s = 0; s < 16; s++) {
      const nm = pick[s % 4];
      S.note(buf, {
        t: t0 + s * beat * 0.25, dur: beat * 0.24, f: nf(nm) * 2, type: 'saw', detune: 8,
        gain: 0.038, a: 0.006, d: 0.05, s: 0.55, r: 0.05,
        pan: s % 2 === 0 ? -0.5 : 0.5,
        filter: { fc: 1500, q: 0.8, env: 0.4, envDecay: 0.05 }
      });
    }
    // Cordas graves (fundamental longa).
    S.note(buf, { t: t0, dur: bar * 0.95, f: nf(ROOTS[ci]), type: 'saw', detune: 6, gain: 0.07, a: 0.1, d: 0.4, s: 0.8, r: 0.3, filter: { fc: 650, q: 0.7, env: 0.2, envDecay: 0.5 } });
    // Tai/timpano: 1 e 3; acento a cada 4 compassos.
    S.boom(buf, t0, { f: 52, gain: 0.34, dur: 0.7 });
    S.boom(buf, t0 + beat * 2, { f: 46, gain: 0.3, dur: 0.8 });
    if (b % 4 === 0) S.boom(buf, t0, { f: 40, gain: 0.5, dur: 1.5 });
    // Coro (pad lento).
    ch.forEach((nm, i) => {
      S.note(buf, { t: t0, dur: bar * 0.95, f: nf(nm), type: 'tri', a: 0.6, d: 0.9, s: 0.8, r: 0.7, gain: 0.03, pan: i === 0 ? -0.5 : i === 2 ? 0.5 : 0 });
    });
  }
  // Tema da trompa (notas longas, majestoso).
  const H = [
    [0, 0, 2, 'D4'], [0, 2, 2, 'F4'], [1, 0, 3, 'A4'], [1, 3, 1, 'G4'],
    [2, 0, 2, 'F4'], [2, 2, 2, 'D4'], [3, 0, 4, 'D4'],
    [4, 0, 2, 'D4'], [4, 2, 2, 'F4'], [5, 0, 3, 'A4'], [5, 3, 1, 'C5'],
    [6, 0, 2, 'Bb4'], [6, 2, 2, 'A4'], [7, 0, 4, 'E4'],
    [8, 0, 2, 'D4'], [8, 2, 2, 'F4'], [9, 0, 3, 'A4'], [9, 3, 1, 'G4'],
    [10, 0, 2, 'F4'], [10, 2, 2, 'E4'], [11, 0, 4, 'D4'],
    [12, 0, 2, 'D4'], [12, 2, 2, 'F4'], [13, 0, 3, 'A4'], [13, 3, 1, 'C5'],
    [14, 0, 2, 'Bb4'], [14, 2, 1, 'A4'], [14, 3, 1, 'G4'], [15, 0, 4, 'E4']
  ];
  for (const [rb, bt, rt, nm] of H) {
    S.note(buf, {
      t: rb * bar + bt * beat, dur: rt * beat, f: nf(nm), type: 'saw', detune: 5,
      gain: 0.1, a: 0.03, d: 0.2, s: 0.75, r: 0.25,
      vib: { f: 4.6, d: 6 },
      filter: { fc: 1900, q: 0.9, env: 0.5, envDecay: 0.2 }
    });
    S.note(buf, { t: rb * bar + bt * beat, dur: rt * beat, f: nf(nm) / 2, type: 'tri', gain: 0.04, a: 0.03, r: 0.25 });
  }
  S.reverb(buf, { mix: 0.24, size: 1.3 });
  S.softClip(buf, 1.05);
  S.normalize(buf, 0.86);
  S.loopEdges(buf, 10);
  return buf;
}

/* ------------------------------------------------------------------- FUNK */
function buildFunk() {
  const BPM = 130, beat = 60 / BPM, bar = beat * 4, bars = 16, dur = bar * bars;
  const buf = S.makeBuffer(dur);
  const riff = S.makeBuffer(dur);
  for (let b = 0; b < bars; b++) {
    const t0 = b * bar;
    const ci = b % 8;
    // Sub limpo (sine) por compasso.
    S.note(buf, { t: t0, dur: beat * 3.4, f: nf(ROOTS[ci]), type: 'sine', a: 0.01, d: 0.3, s: 0.9, r: 0.2, gain: 0.3, drive: 0.3 });
    // Tamborzão aproximado: kick + claps sincopados.
    const kicks = [0, 1, 1.75, 2.5, 3.25];
    for (const k of kicks) S.kickDrum(buf, t0 + k * beat, { gain: 0.42, f0: 145, f1: 50, pDecay: 0.07 });
    const claps = [1, 2.25, 3];
    for (const c of claps) S.clap(buf, t0 + c * beat, { gain: 0.22 });
    // Hats 16ºs.
    for (let s = 0; s < 16; s++) S.hat(buf, t0 + s * beat * 0.25, { gain: s % 4 === 2 ? 0.075 : 0.045 });
    // Pad curto sombrio.
    CHORDS[ci].forEach((nm, i) => {
      S.note(buf, { t: t0, dur: beat * 1.8, f: nf(nm), type: 'tri', a: 0.15, d: 0.5, s: 0.7, r: 0.3, gain: 0.03, pan: i === 0 ? -0.45 : i === 2 ? 0.45 : 0 });
    });
  }
  // Riff bruxaria: motivo de 2 compassos repetido (sombrio, sem wub).
  const cellA = [[0, 0, 'D4'], [0, 0.5, 'A3'], [0, 1.0, 'D4'], [0, 1.5, 'F4'], [0, 2.0, 'D4'], [0, 2.5, 'A3'], [0, 3.0, 'C4'], [1, 0, 'D4'], [1, 0.5, 'F4'], [1, 1.0, 'D4'], [1, 1.5, 'A3'], [1, 2.0, 'Bb3'], [1, 2.5, 'A3'], [1, 3.0, 'C4'], [1, 3.5, 'D4']];
  const cellB = [[0, 0, 'F4'], [0, 0.5, 'D4'], [0, 1.0, 'F4'], [0, 1.5, 'G4'], [0, 2.0, 'F4'], [0, 2.5, 'D4'], [0, 3.0, 'C4'], [1, 0, 'D4'], [1, 0.5, 'A3'], [1, 1.0, 'C4'], [1, 1.5, 'D4'], [1, 2.0, 'E4'], [1, 2.5, 'D4'], [1, 3.0, 'C4'], [1, 3.5, 'A3']];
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

/* =================================================================== MAIN */
fs.mkdirSync(OUT, { recursive: true });
const JOBS = [
  ['cand_trap.mp3', buildTrap, 96],
  ['cand_chiptune.mp3', buildChiptune, 96],
  ['cand_epic.mp3', buildEpic, 96],
  ['cand_funk.mp3', buildFunk, 96]
];
for (const [file, build, kbps] of JOBS) {
  const t0 = Date.now();
  const buf = build();
  const st = S.stats(buf);
  const out = path.join(OUT, file);
  const bytes = S.writeMp3(buf, out, kbps);
  console.log(file.padEnd(20), st.dur + 's', 'peak=' + Math.max(st.peakL, st.peakR), 'rms=' + Math.max(st.rmsL, st.rmsR), Math.round(bytes / 1024) + 'KB', '(' + (Date.now() - t0) + 'ms)');
}
console.log('\nOK — candidatas geradas em store/audio-candidatas/');
