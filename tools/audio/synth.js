/* =========================================================================
   BLAST ROYALE — MOTOR DE ÁUDIO PROCEDURAL (Node puro, sem deps de sistema)
   -------------------------------------------------------------------------
   Sintetizador offline + efeitos + export WAV/MP3. Usado por gen-music.js.
   Tudo determinístico (seed fixa) — rodar de novo gera os MESMOS arquivos.
   ========================================================================= */
'use strict';
const fs = require('fs');
const zlib = require('zlib');

/* lamejs no Node precisa dos módulos internos como globals (o pacote foi feito
   para concatenação no browser). Ordem importa. */
global.MPEGMode = require('lamejs/src/js/MPEGMode.js');
global.Lame = require('lamejs/src/js/Lame.js');
global.BitStream = require('lamejs/src/js/BitStream.js');
global.Encoder = require('lamejs/src/js/Encoder.js');
global.GainAnalysis = require('lamejs/src/js/GainAnalysis.js');
global.ATH = require('lamejs/src/js/ATH.js');
global.CalcNoiseData = require('lamejs/src/js/CalcNoiseData.js');
global.CalcNoiseResult = require('lamejs/src/js/CalcNoiseResult.js');
global.CBRNewIterationLoop = require('lamejs/src/js/CBRNewIterationLoop.js');
global.FFT = require('lamejs/src/js/FFT.js');
const lamejs = require('lamejs/src/js/index.js');

const SR = 44100;
const TAU = Math.PI * 2;

function makeBuffer(seconds) {
  const n = Math.max(1, Math.ceil(seconds * SR));
  return { n, L: new Float32Array(n), R: new Float32Array(n) };
}
function bufferSeconds(buf) { return buf.n / SR; }

/* --------------------------------------------------------- determinismo --- */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------- waveforms --- */
function waveSine(ph) { return Math.sin(TAU * ph); }
function waveTri(ph) { const p = ph - Math.floor(ph); return 4 * Math.abs(p - 0.5) - 1; }
function waveSaw(ph) { const p = ph - Math.floor(ph); return 2 * p - 1; }
function waveSquare(ph, duty) { const p = ph - Math.floor(ph); return p < (duty == null ? 0.5 : duty) ? 1 : -1; }
function waveAt(type, ph, opt) {
  if (type === 'sine') return waveSine(ph);
  if (type === 'tri') return waveTri(ph);
  if (type === 'saw') return waveSaw(ph);
  if (type === 'square') return waveSquare(ph, opt && opt.duty);
  return 0;
}

/* ------------------------------------------------ envelope + filtro SVF --- */
// a=ataque, d=decaimento (tempo p/ 63%), s=nível sustentado, r=release
function envAt(t, a, d, s, r, dur) {
  if (t < 0) return 0;
  if (t < a) return t / a;
  const td = t - a;
  if (td < dur) {
    const decayed = s + (1 - s) * Math.exp(-td / Math.max(0.001, d));
    return decayed;
  }
  const tr = td - dur;
  if (tr < r) {
    const last = s + (1 - s) * Math.exp(-dur / Math.max(0.001, d));
    return last * (1 - tr / r);
  }
  return 0;
}
// Filtro estado-variável (Chamberlin) por amostra.
// Estabilidade: o corte máximo é limitado a ~SR/7 (f ≤ 0,87) — acima disso o
// filtro "explode" exponencialmente com entrada de ruído.
const SVF_MAX_FC = 6300;
class SVF {
  constructor() { this.low = 0; this.band = 0; }
  run(x, fc, q) {
    fc = Math.min(SVF_MAX_FC, Math.max(20, fc));
    const f = Math.min(0.87, 2 * Math.sin(Math.PI * fc / SR));
    const iq = 1 / Math.max(0.3, q == null ? 1 : q);
    const high = x - this.low - iq * this.band;
    this.band += f * high;
    this.low += f * this.band;
    return { low: this.low, high, band: this.band };
  }
}

/* ------------------------------------------------------------ instrumentos --- */
// Nota melódica/baixo/pad com filtro, vibrato, unison e drive opcional.
function note(buf, o) {
  const t0 = Math.max(0, Math.floor((o.t || 0) * SR));
  const dur = o.dur || 0.2;
  const a = o.a == null ? 0.004 : o.a;
  const d = o.d == null ? 0.06 : o.d;
  const s = o.s == null ? 0.75 : o.s;
  const r = o.r == null ? 0.08 : o.r;
  const total = a + dur + r;
  const nEnd = Math.min(buf.n, t0 + Math.ceil(total * SR) + 2);
  const f = o.f || 440;
  const gain = o.gain == null ? 0.2 : o.gain;
  const pan = Math.max(-1, Math.min(1, o.pan || 0));
  const gl = gain * Math.cos((pan + 1) * Math.PI / 4);
  const gr = gain * Math.sin((pan + 1) * Math.PI / 4);
  const type = o.type || 'saw';
  const det = o.detune == null ? 0.0 : o.detune;          // cents do 2º osc
  const filt = o.filter || null;
  const vibF = o.vib ? o.vib.f : 0;
  const vibD = o.vib ? o.vib.d : 0;
  const drive = o.drive || 0;
  const svfL = filt ? new SVF() : null;
  const svfR = filt ? new SVF() : null;
  let ph1 = 0, ph2 = 0;
  const dt = 1 / SR;
  for (let i = t0; i < nEnd; i++) {
    const t = (i - t0) * dt;
    const e = envAt(t, a, d, s, r, dur);
    if (e <= 0) continue;
    const vib = vibF ? Math.sin(TAU * vibF * t) * vibD : 0;
    const fmul = Math.pow(2, vib / 12);
    const f1 = f * fmul;
    const f2 = det ? f * fmul * Math.pow(2, det / 1200) : f1;
    ph1 += f1 / SR;
    ph2 += f2 / SR;
    let x = waveAt(type, ph1);
    if (det) x = (x + waveAt(type, ph2)) * 0.62;
    if (o.fm) {
      const m = Math.sin(TAU * f1 * o.fm.ratio * t);
      x += o.fm.idx * m;
      x *= 0.8;
    }
    if (filt) {
      const env = filt.env ? filt.env * e : 0;
      const fc = filt.fc * (1 + env) * (1 + (filt.vib ? Math.sin(TAU * filt.vib * t) * 0.2 : 0));
      const outL = svfL.run(x, fc, filt.q);
      const outR = svfR.run(x, fc, filt.q);
      const pick = filt.type || 'low';
      x = { low: (outL.low + outR.low) * 0.5, high: (outL.high + outR.high) * 0.5, band: (outL.band + outR.band) * 0.5 }[pick];
    }
    let g = e;
    if (drive) g = Math.tanh(g * (1 + drive * 3)) / Math.tanh(1 + drive * 3);
    buf.L[i] += x * g * gl;
    buf.R[i] += x * g * gr;
  }
}
function noiseBurst(buf, o) {
  const rnd = mulberry32(o.seed || 7);
  const t0 = Math.max(0, Math.floor((o.t || 0) * SR));
  const dur = o.dur || 0.2;
  const a = o.a == null ? 0.001 : o.a;
  const r = o.r == null ? 0.05 : o.r;
  const nEnd = Math.min(buf.n, t0 + Math.ceil((a + dur + r) * SR) + 2);
  const gain = o.gain == null ? 0.2 : o.gain;
  const pan = o.pan || 0;
  const gl = gain * Math.cos((pan + 1) * Math.PI / 4);
  const gr = gain * Math.sin((pan + 1) * Math.PI / 4);
  const hp = o.hp || 0;
  const lp = o.lp || 0;
  const svfHp = hp ? new SVF() : null;
  const svfLp = lp ? new SVF() : null;
  const rise = o.rise || 0;                     // gain ramp (riser)
  const sweepTo = o.sweepTo || 0;               // filtro varre hp/lp até esse valor
  for (let i = t0; i < nEnd; i++) {
    const t = (i - t0) / SR;
    let e;
    if (t < a) e = t / a;
    else if (t < a + dur) e = Math.exp(-(t - a) / Math.max(0.001, dur));
    else e = Math.exp(-dur / Math.max(0.001, dur)) * Math.max(0, 1 - (t - a - dur) / r);
    if (e <= 0) continue;
    let x = rnd() * 2 - 1;
    const k = Math.min(1, t / Math.max(0.001, a + dur));
    if (svfHp) {
      const f = sweepTo ? hp + (sweepTo - hp) * k : hp;
      x = svfHp.run(x, f, 1).high;
    }
    if (svfLp) {
      const f = sweepTo ? lp + (sweepTo - lp) * k : lp;
      x = svfLp.run(x, f, 1).low;
    }
    const g2 = rise ? e * (rise + (1 - rise) * k) : e;
    buf.L[i] += x * g2 * gl;
    buf.R[i] += x * g2 * gr;
  }
}

/* --------------------------------------------------------------- bateria --- */
function kickDrum(buf, t, o = {}) {
  const t0 = Math.floor(t * SR);
  const dur = o.dur || 0.38;
  const f0 = o.f0 || 160, f1 = o.f1 || 46;
  const pDecay = o.pDecay || 0.055;
  const gain = o.gain == null ? 0.85 : o.gain;
  let ph = 0;
  for (let i = t0; i < Math.min(buf.n, t0 + Math.floor(dur * SR)); i++) {
    const tt = (i - t0) / SR;
    const f = f1 + (f0 - f1) * Math.exp(-tt / pDecay);
    ph += f / SR;
    const e = Math.exp(-tt / (dur * 0.42));
    const x = Math.tanh(waveSine(ph) * 1.35) * e * gain;
    buf.L[i] += x;
    buf.R[i] += x;
  }
  // clique
  noiseBurst(buf, { t, dur: 0.012, gain: gain * 0.22, hp: 2500, seed: (t * 1000) | 0 });
}
function snareDrum(buf, t, o = {}) {
  const gain = o.gain == null ? 0.5 : o.gain;
  noiseBurst(buf, { t, dur: 0.14, r: 0.06, gain: gain * 0.85, hp: 1400, lp: 8200, seed: ((t * 7717) | 0) });
  // corpo tonal
  const t0 = Math.floor(t * SR);
  let ph = 0;
  for (let i = t0; i < Math.min(buf.n, t0 + Math.floor(0.09 * SR)); i++) {
    const tt = (i - t0) / SR;
    ph += (188 - tt * 260) / SR;
    const e = Math.exp(-tt / 0.035);
    buf.L[i] += waveSine(ph) * e * gain * 0.42;
    buf.R[i] += waveSine(ph) * e * gain * 0.42;
  }
}
function hat(buf, t, o = {}) {
  const open = !!o.open;
  noiseBurst(buf, {
    t, dur: open ? 0.16 : 0.03, r: open ? 0.14 : 0.015,
    gain: (o.gain == null ? 0.24 : o.gain) * (open ? 1 : 0.9),
    hp: 7400, seed: ((t * 4201) | 0) + (open ? 91 : 3)
  });
}
function clap(buf, t, o = {}) {
  const g = o.gain == null ? 0.4 : o.gain;
  for (let k = 0; k < 3; k++) {
    noiseBurst(buf, { t: t + k * 0.011, dur: 0.02, r: 0.02, gain: g * (k === 2 ? 1 : 0.6), hp: 1100, lp: 5600, seed: ((t * 999) | 0) + k * 17 });
  }
  noiseBurst(buf, { t: t + 0.028, dur: 0.09, r: 0.05, gain: g * 0.5, hp: 900, lp: 4600, seed: ((t * 555) | 0) + 7 });
}
function crash(buf, t, o = {}) {
  noiseBurst(buf, { t, dur: 0.9, r: 0.7, gain: o.gain == null ? 0.34 : o.gain, hp: 4200, lp: 12000, seed: ((t * 313) | 0) + 5 });
  noiseBurst(buf, { t: t + 0.005, dur: 0.4, r: 0.5, gain: 0.14, hp: 8000, seed: ((t * 317) | 0) + 9 });
}
function boom(buf, t, o = {}) {
  const f = o.f || 55, gain = o.gain == null ? 0.7 : o.gain, dur = o.dur || 1.1;
  const t0 = Math.floor(t * SR);
  let ph = 0;
  for (let i = t0; i < Math.min(buf.n, t0 + Math.floor(dur * SR)); i++) {
    const tt = (i - t0) / SR;
    ph += f / SR;
    const e = Math.exp(-tt / (dur * 0.3));
    const x = Math.tanh(waveSine(ph) * 1.2) * e * gain;
    buf.L[i] += x;
    buf.R[i] += x;
  }
  noiseBurst(buf, { t, dur: 0.05, gain: gain * 0.3, lp: 300, seed: ((t * 777) | 0) });
}

/* ------------------------------------------------------------- efeitos --- */
function echo(buf, o = {}) {
  const time = o.time || 0.28;         // segundos
  const fb = o.fb == null ? 0.34 : o.fb;
  const mix = o.mix == null ? 0.35 : o.mix;
  const spread = o.spread == null ? 1 : o.spread;   // ping-pong
  const dL = Math.floor(time * SR);
  const dR = Math.floor(time * SR * (spread ? 1.5 : 1));
  const outL = new Float32Array(buf.n), outR = new Float32Array(buf.n);
  outL.set(buf.L); outR.set(buf.R);
  const tmpL = new Float32Array(buf.n), tmpR = new Float32Array(buf.n);
  for (let k = 1; k <= 4; k++) {
    const g = Math.pow(fb, k) * mix;
    if (g < 0.01) break;
    const shiftL = dL * k, shiftR = dR * k;
    for (let i = 0; i < buf.n; i++) {
      const j = i - shiftL;
      if (j >= 0) tmpL[i] += (k % 2 === 0 && spread ? buf.R[j] : buf.L[j]) * g;
      const j2 = i - shiftR;
      if (j2 >= 0) tmpR[i] += (k % 2 === 0 && spread ? buf.L[j2] : buf.R[j2]) * g;
    }
  }
  for (let i = 0; i < buf.n; i++) { buf.L[i] = outL[i] + tmpL[i]; buf.R[i] = outR[i] + tmpR[i]; }
}
// Reverb Schroeder simples (4 combs + 2 allpass, offsets estéreo).
function reverb(buf, o = {}) {
  const mix = o.mix == null ? 0.25 : o.mix;
  const size = o.size == null ? 1 : o.size;
  const combs = [0.0297, 0.0371, 0.0411, 0.0437].map(d => Math.floor(d * size * SR));
  const fb = 0.79;
  const ap = [0.005, 0.0017].map(d => Math.floor(d * SR));
  const wetL = new Float32Array(buf.n), wetR = new Float32Array(buf.n);
  for (let ci = 0; ci < combs.length; ci++) {
    const d = combs[ci];
    const dR2 = Math.floor(d * (1.03 + ci * 0.017));
    const bufL = new Float32Array(buf.n), bufR = new Float32Array(buf.n);
    for (let i = 0; i < buf.n; i++) {
      const dl = i >= d ? bufL[i - d] : 0;
      const dr = i >= dR2 ? bufR[i - dR2] : 0;
      bufL[i] = buf.L[i] + dl * fb;
      bufR[i] = buf.R[i] + dr * fb;
    }
    for (let i = 0; i < buf.n; i++) { wetL[i] += bufL[i] * 0.25; wetR[i] += bufR[i] * 0.25; }
  }
  // Allpass Schroeder de verdade: y[n] = -g·x[n] + x[n-d] + g·y[n-d]
  // (ganho unitário em DC — a versão anterior virava integrador e acumulava DC).
  for (const d of ap) {
    const srcL = wetL.slice(), srcR = wetR.slice();
    for (let i = d; i < buf.n; i++) {
      wetL[i] = -0.5 * srcL[i] + srcL[i - d] + 0.5 * wetL[i - d];
      wetR[i] = -0.5 * srcR[i] + srcR[i - d] + 0.5 * wetR[i - d];
    }
  }
  for (let i = 0; i < buf.n; i++) {
    buf.L[i] = buf.L[i] * (1 - mix) + wetL[i] * mix;
    buf.R[i] = buf.R[i] * (1 - mix) + wetR[i] * mix;
  }
}
function softClip(buf, drive = 1) {
  for (let i = 0; i < buf.n; i++) {
    buf.L[i] = Math.tanh(buf.L[i] * drive);
    buf.R[i] = Math.tanh(buf.R[i] * drive);
  }
}
function normalize(buf, peak = 0.9) {
  let m = 0;
  for (let i = 0; i < buf.n; i++) {
    m = Math.max(m, Math.abs(buf.L[i]), Math.abs(buf.R[i]));
  }
  if (m < 1e-6) return { peak: 0, gain: 1 };
  const g = peak / m;
  for (let i = 0; i < buf.n; i++) { buf.L[i] *= g; buf.R[i] *= g; }
  return { peak: m, gain: g };
}
function loopEdges(buf, ms = 5) {
  const k = Math.floor(ms / 1000 * SR);
  for (let i = 0; i < k; i++) {
    const f = i / k;
    buf.L[i] *= f; buf.R[i] *= f;
    buf.L[buf.n - 1 - i] *= f; buf.R[buf.n - 1 - i] *= f;
  }
}
function stats(buf) {
  let pl = 0, pr = 0, sl = 0, sr = 0, dl = 0, dr = 0, nans = 0;
  for (let i = 0; i < buf.n; i++) {
    if (!Number.isFinite(buf.L[i]) || !Number.isFinite(buf.R[i])) { nans++; continue; }
    pl = Math.max(pl, Math.abs(buf.L[i])); pr = Math.max(pr, Math.abs(buf.R[i]));
    sl += buf.L[i] * buf.L[i]; sr += buf.R[i] * buf.R[i];
    dl += buf.L[i]; dr += buf.R[i];
  }
  return {
    dur: +(buf.n / SR).toFixed(2),
    peakL: +pl.toFixed(3), peakR: +pr.toFixed(3),
    rmsL: +Math.sqrt(sl / buf.n).toFixed(4), rmsR: +Math.sqrt(sr / buf.n).toFixed(4),
    dcL: +(dl / buf.n).toFixed(5), dcR: +(dr / buf.n).toFixed(5),
    nans
  };
}

/* --------------------------------------------------------------- saída --- */
function wavBytes(buf) {
  const n = buf.n, dataLen = n * 4;
  const out = Buffer.alloc(44 + dataLen);
  out.write('RIFF', 0); out.writeUInt32LE(36 + dataLen, 4); out.write('WAVE', 8);
  out.write('fmt ', 12); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20);
  out.writeUInt16LE(2, 22); out.writeUInt32LE(SR, 24); out.writeUInt32LE(SR * 4, 28);
  out.writeUInt16LE(4, 32); out.writeUInt16LE(16, 34);
  out.write('data', 36); out.writeUInt32LE(dataLen, 40);
  let p = 44;
  for (let i = 0; i < n; i++) {
    out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(buf.L[i] * 32767))), p); p += 2;
    out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(buf.R[i] * 32767))), p); p += 2;
  }
  return out;
}
function writeWav(buf, file) { fs.writeFileSync(file, wavBytes(buf)); }
function writeMp3(buf, file, kbps = 128) {
  const enc = new lamejs.Mp3Encoder(2, SR, kbps);
  const block = 1152;
  const li = new Int16Array(block), ri = new Int16Array(block);
  const parts = [];
  for (let i = 0; i < buf.n; i += block) {
    const len = Math.min(block, buf.n - i);
    for (let j = 0; j < len; j++) {
      li[j] = Math.max(-32768, Math.min(32767, Math.round(buf.L[i + j] * 32767)));
      ri[j] = Math.max(-32768, Math.min(32767, Math.round(buf.R[i + j] * 32767)));
    }
    const chunk = len === block ? enc.encodeBuffer(li, ri) : enc.encodeBuffer(li.subarray(0, len), ri.subarray(0, len));
    if (chunk.length) parts.push(Buffer.from(chunk));
  }
  const end = enc.flush();
  if (end.length) parts.push(Buffer.from(end));
  fs.writeFileSync(file, Buffer.concat(parts));
  return fs.statSync(file).size;
}

module.exports = {
  SR, makeBuffer, bufferSeconds, mulberry32,
  note, noiseBurst, kickDrum, snareDrum, hat, clap, crash, boom,
  echo, reverb, softClip, normalize, loopEdges, stats, writeWav, writeMp3, zlib
};
