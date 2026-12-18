/* =========================================================================
   BLAST ROYALE — GERADOR DE ARTE DAS SKINS EXCLUSIVAS (Node puro, sem deps)
   -------------------------------------------------------------------------
   Estratégia: as 12 skins PNG partem dos sprites-base profissionais (256×256)
   e aplicam:
     1) recolor HSL temático por faixa de cor (cabelo, traje, luva...);
     2) props desenhados por cima/por baixo com antialiasing (kabuto, chifres
        oni, asas, halo, jetpack, chapéu pirata, turbinas, tanque de O₂...);
     3) auras/brilhos aditivos.
   Entrada : art-recon/<char>.png        (sprites-base)
   Saída   : assets/skins/<arquivo>.png  (substituem o desenho procedural)
             art-recon/skins-sheet.png  (folha de contato para revisão)
   ========================================================================= */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..', '..');
const IN_DIR = path.join(__dirname, 'base');                 // sprites-base (versionados)
const OUT_DIR = path.join(ROOT, 'assets', 'skins');          // skins geradas (versionadas)
const SHEET_DIR = path.join(ROOT, 'art-recon');              // scratch local (gitignored)

/* ------------------------------------------------------------------ PNG --- */
function decodePng(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32BE(0) !== 0x89504e47) throw new Error('não é PNG: ' + file);
  let pos = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat = [];
  while (pos < b.length) {
    const len = b.readUInt32BE(pos);
    const type = b.toString('ascii', pos + 4, pos + 8);
    const data = b.slice(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9]; interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (bitDepth !== 8 || interlace !== 0 || (colorType !== 6 && colorType !== 2)) {
    throw new Error('PNG não suportado: bit=' + bitDepth + ' ct=' + colorType);
  }
  const channels = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const px = Buffer.alloc(width * height * 4);
  const line = Buffer.alloc(stride);
  const prev = Buffer.alloc(stride);
  let p = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[p++];
    raw.copy(line, 0, p, p + stride); p += stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels] : 0;
      const bb = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      let v = line[i];
      if (filter === 1) v = (v + a) & 255;
      else if (filter === 2) v = (v + bb) & 255;
      else if (filter === 3) v = (v + ((a + bb) >> 1)) & 255;
      else if (filter === 4) {
        const pa = Math.abs(bb - c), pb = Math.abs(a - c), pc = Math.abs(a + bb - 2 * c);
        v = (v + (pa <= pb && pa <= pc ? a : (pb <= pc ? bb : c))) & 255;
      }
      line[i] = v;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      px[o] = line[x * channels];
      px[o + 1] = line[x * channels + 1];
      px[o + 2] = line[x * channels + 2];
      px[o + 3] = channels === 4 ? line[x * channels + 3] : 255;
    }
    line.copy(prev);
  }
  return { width, height, px };
}

let CRC_TABLE = null;
function crc32(buf) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.slice(4, 8 + data.length)), 8 + data.length);
  return out;
}
function encodePng(width, height, px, file) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filtro none
    px.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
  fs.writeFileSync(file, png);
  return png.length;
}

/* ------------------------------------------------------- cores e pixels --- */
function rgb2hsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0; const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0));
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}
function hsl2rgb(h, s, l) {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}
// Recolor por predicado. op: {hue, sat, lum, mix} (hue/sat/lum em 0..1 = blend para o alvo)
function recolor(img, pred, op) {
  const px = img.px;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 16) continue;
    const r = px[i], g = px[i + 1], b = px[i + 2];
    if (!pred(r, g, b)) continue;
    const [h, s, l] = rgb2hsl(r, g, b);
    let nh = h, ns = s, nl = l;
    if (op.hue != null) nh = op.hue;
    if (op.sat != null) ns = s + (op.sat - s) * (op.mix == null ? 1 : op.mix);
    if (op.lum != null) nl = l + (op.lum - l) * (op.mix == null ? 1 : op.mix);
    if (op.hue != null && op.mix != null) {
      // blend angular de matiz
      let d = op.hue - h; if (d > 180) d -= 360; if (d < -180) d += 360;
      nh = h + d * op.mix;
    }
    const [nr, ng, nb] = hsl2rgb(nh, Math.min(1, Math.max(0, ns)), Math.min(1, Math.max(0, nl)));
    px[i] = nr; px[i + 1] = ng; px[i + 2] = nb;
  }
}
function alphaScale(img, factor) {
  for (let i = 3; i < img.px.length; i += 4) img.px[i] = Math.round(img.px[i] * factor);
}

/* -------------------------------------------------- desenho vetorial AA --- */
function blank(width, height) { return { width, height, px: Buffer.alloc(width * height * 4) }; }

function blendPx(img, x, y, r, g, b, a) {
  if (a <= 0 || x < 0 || y < 0 || x >= img.width || y >= img.height) return;
  const o = (y * img.width + x) * 4, px = img.px;
  const sa = a / 255, da = px[o + 3] / 255;
  const oa = sa + da * (1 - sa);
  if (oa <= 0) return;
  px[o] = Math.round((r * sa + px[o] * da * (1 - sa)) / oa);
  px[o + 1] = Math.round((g * sa + px[o + 1] * da * (1 - sa)) / oa);
  px[o + 2] = Math.round((b * sa + px[o + 2] * da * (1 - sa)) / oa);
  px[o + 3] = Math.round(oa * 255);
}
function over(dst, src) { // src por cima de dst
  for (let i = 0; i < src.px.length; i += 4) {
    const a = src.px[i + 3];
    if (!a) continue;
    const o = i;
    blendPx(dst, (o / 4) % dst.width, Math.floor((o / 4) / dst.width), src.px[i], src.px[i + 1], src.px[i + 2], a);
  }
}

// Preenchimentos com cobertura 3×3 (antialias).
function fillShape(img, color, inside, outline) {
  const [cr, cg, cb] = color;
  const or_ = outline ? outline[0] : 0;
  const og = outline ? outline[1] : 0;
  const ob = outline ? outline[2] : 0;
  const oaMax = outline ? outline[3] : 0;
  const ow = outline ? outline[4] : 0;
  const { width, height } = img;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let cov = 0;
      for (let sy = 0; sy < 3; sy++) for (let sx = 0; sx < 3; sx++) {
        if (inside(x + (sx + 0.5) / 3, y + (sy + 0.5) / 3)) cov++;
      }
      if (!cov) continue;
      if (ow > 0 && oaMax > 0) {
        let outCov = 0;
        for (let sy = 0; sy < 3; sy++) for (let sx = 0; sx < 3; sx++) {
          const px2 = x + (sx + 0.5) / 3, py2 = y + (sy + 0.5) / 3;
          let anyOut = false;
          for (let k = 0; k < 8; k++) {
            const ang = k * Math.PI / 4;
            if (!inside(px2 + Math.cos(ang) * ow, py2 + Math.sin(ang) * ow)) { anyOut = true; break; }
          }
          if (anyOut) outCov++;
        }
        if (outCov > 0) blendPx(img, x, y, or_, og, ob, Math.round(oaMax * outCov / 9));
      }
      blendPx(img, x, y, cr, cg, cb, Math.round(255 * cov / 9));
    }
  }
}
function ellipseInside(cx, cy, rx, ry, rot) {
  const cos = Math.cos(rot || 0), sin = Math.sin(rot || 0);
  return (x, y) => {
    const dx = x - cx, dy = y - cy;
    const lx = dx * cos + dy * sin, ly = -dx * sin + dy * cos;
    return (lx * lx) / (rx * rx) + (ly * ly) / (ry * ry) <= 1;
  };
}
function ellipse(img, cx, cy, rx, ry, rot, color, outline) {
  fillShape(img, color, ellipseInside(cx, cy, rx, ry, rot), outline);
}
function polyInside(points) {
  return (x, y) => {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const xi = points[i][0], yi = points[i][1], xj = points[j][0], yj = points[j][1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
}
function poly(img, points, color, outline) { fillShape(img, color, polyInside(points), outline); }
function capsule(img, x1, y1, x2, y2, r, color, outline) {
  const vx = x2 - x1, vy = y2 - y1;
  const len2 = vx * vx + vy * vy || 1;
  fillShape(img, color, (x, y) => {
    let t = ((x - x1) * vx + (y - y1) * vy) / len2;
    t = Math.max(0, Math.min(1, t));
    const dx = x - (x1 + vx * t), dy = y - (y1 + vy * t);
    return dx * dx + dy * dy <= r * r;
  }, outline);
}
function glow(img, cx, cy, radius, color, strength) {
  const [r, g, b] = color;
  const { width, height } = img;
  for (let y = Math.max(0, Math.floor(cy - radius)); y < Math.min(height, cy + radius); y++) {
    for (let x = Math.max(0, Math.floor(cx - radius)); x < Math.min(width, cx + radius); x++) {
      const d = Math.hypot(x - cx, y - cy) / radius;
      if (d >= 1) continue;
      const a = Math.round(255 * strength * Math.pow(1 - d, 2));
      if (a > 0) blendPx(img, x, y, r, g, b, a);
    }
  }
}
function bboxOf(img) {
  const { width, height, px } = img;
  let minX = width, minY = height, maxX = 0, maxY = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (px[(y * width + x) * 4 + 3] > 20) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  const bb = { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  bb.cx = bb.x + bb.w / 2;
  return bb;
}

/* ---------------------------------------------------------- predicados --- */
const isDark = (r, g, b) => Math.max(r, g, b) < 78;
const isNearBlack = (r, g, b) => Math.max(r, g, b) < 60;
const gray = (r, g, b) => Math.max(r, g, b) - Math.min(r, g, b) < 22;
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
function hueIn(r, g, b, lo, hi, minS) {
  const [h, s] = rgb2hsl(r, g, b);
  const hh = h >= lo ? h : h + 360;
  return hh >= lo && hh <= hi && s >= (minS == null ? 0.25 : minS);
}
const PINK = (r, g, b) => {
  const [h, s, l] = rgb2hsl(r, g, b);
  return s > 0.18 && l > 0.25 && (h >= 285 && h <= 350);
};
const ORANGE = (r, g, b) => hueIn(r, g, b, 12, 45, 0.45);
const GREEN = (r, g, b) => hueIn(r, g, b, 75, 165, 0.28);
const PURPLE = (r, g, b) => hueIn(r, g, b, 245, 300, 0.25);
const RED = (r, g, b) => hueIn(r, g, b, -15, 12, 0.40);
const WHITEY = (r, g, b) => lum(r, g, b) > 195 && (Math.max(r, g, b) - Math.min(r, g, b)) < 45;
const BLUE = (r, g, b) => hueIn(r, g, b, 195, 250, 0.28);
const YELLOW = (r, g, b) => hueIn(r, g, b, 42, 70, 0.5);

/* -------------------------------------------------------------- RECEITAS --- */
// Cada receita recebe o sprite-base decodificado e devolve a arte final.
const RECIPES = {
  // 1. Kuro — Shogun Dourado (kabuto + katanas)
  shogun(base) {
    const bb = bboxOf(base);
    const back = blank(base.width, base.height);
    const headTop = bb.y + 0.02 * bb.h;
    // Duas katanas cruzadas atrás dos ombros
    const kx1 = bb.cx + 0.34 * bb.w, ky1 = bb.y + 0.66 * bb.h;
    const kx2 = bb.cx + 0.60 * bb.w, ky2 = bb.y + 0.10 * bb.h;
    capsule(back, kx1, ky1, kx2, ky2, 3.4, [196, 205, 214], [26, 26, 46, 200, 1.4]);
    capsule(back, kx1 + 6, ky1 + 2, kx2 + 5, ky2 + 1, 1.4, [244, 247, 250]);
    ellipse(back, kx1 - 1, ky1 + 2, 6.5, 3.4, -1.17, [180, 130, 40], [70, 45, 10, 200, 1.2]);
    capsule(back, kx1 - 12, ky1 + 10, kx1 - 2, ky1 + 3, 3.1, [80, 30, 40], [30, 12, 18, 200, 1.2]);
    const mx1 = bb.cx - 0.34 * bb.w, my1 = bb.y + 0.66 * bb.h;
    const mx2 = bb.cx - 0.60 * bb.w, my2 = bb.y + 0.10 * bb.h;
    capsule(back, mx1, my1, mx2, my2, 3.4, [196, 205, 214], [26, 26, 46, 200, 1.4]);
    capsule(back, mx1 - 6, my1 + 2, mx2 - 5, my2 + 1, 1.4, [244, 247, 250]);
    ellipse(back, mx1 + 1, my1 + 2, 6.5, 3.4, 1.17, [180, 130, 40], [70, 45, 10, 200, 1.2]);
    capsule(back, mx1 + 12, my1 + 10, mx1 + 2, my1 + 3, 3.1, [80, 30, 40], [30, 12, 18, 200, 1.2]);
    // Corpo: hood quase-preto vira azul-noite; bandana fica vermelha.
    recolor(base, (r, g, b) => isNearBlack(r, g, b), { hue: 232, sat: 0.35, lum: 0.16, mix: 0.85 });
    recolor(base, (r, g, b) => isDark(r, g, b) && !isNearBlack(r, g, b), { hue: 228, sat: 0.22, lum: 0.24, mix: 0.6 });
    const front = blank(base.width, base.height);
    // A arte-base toca o topo do canvas: o elmo é desenhado SOBRE a cabeça.
    const hr = bb.h * 0.20;                 // raio da cabeça
    const hy = bb.y + hr * 0.60;            // centro do domo
    // Domo do kabuto (cobre a metade de cima do capuz)
    ellipse(front, bb.cx, hy, hr * 0.95, hr * 0.55, 0, [212, 160, 44], [92, 58, 10, 235, 2.4]);
    ellipse(front, bb.cx, hy - hr * 0.12, hr * 0.76, hr * 0.36, 0, [240, 196, 92]);
    // Aba do elmo (shikoro) na base
    ellipse(front, bb.cx, hy + hr * 0.52, hr * 0.92, hr * 0.24, 0, [176, 122, 34], [92, 58, 10, 230, 2]);
    // Kuwagata: chifres largos apontando para fora (cabem no canvas)
    for (const side of [-1, 1]) {
      poly(front, [
        [bb.cx + side * hr * 0.28, hy - hr * 0.05],
        [bb.cx + side * hr * 1.02, hy - hr * 0.42],
        [bb.cx + side * hr * 0.88, hy - hr * 0.58],
        [bb.cx + side * hr * 0.36, hy - hr * 0.30]
      ], [236, 190, 84], [92, 58, 10, 235, 2.2]);
      poly(front, [
        [bb.cx + side * hr * 0.44, hy - hr * 0.16],
        [bb.cx + side * hr * 0.90, hy - hr * 0.47],
        [bb.cx + side * hr * 0.70, hy - hr * 0.34]
      ], [252, 224, 138]);
    }
    // Disco frontal dourado
    ellipse(front, bb.cx, hy - hr * 0.30, hr * 0.15, hr * 0.15, 0, [255, 214, 102], [92, 58, 10, 230, 1.8]);
    const out = blank(base.width, base.height);
    over(out, back); over(out, base); over(out, front);
    return out;
  },

  // 2. Kuro — Oni Carmesim (chifres + aura)
  kuro_oni(base) {
    const bb = bboxOf(base);
    const back = blank(base.width, base.height);
    glow(back, bb.cx, bb.y + 0.45 * bb.h, bb.w * 0.58, [220, 38, 38], 0.22);
    recolor(base, (r, g, b) => isNearBlack(r, g, b), { hue: 350, sat: 0.4, lum: 0.13, mix: 0.8 });
    recolor(base, (r, g, b) => isDark(r, g, b) && !isNearBlack(r, g, b), { lum: 0.26, mix: 0.5 });
    recolor(base, (r, g, b) => RED(r, g, b), { sat: 0.85, lum: 0.5, mix: 0.7 });
    const front = blank(base.width, base.height);
    // Chifres sobre o capuz (a arte-base já toca o topo do canvas).
    const hx = bb.h * 0.21;
    const hy = bb.y + hx * 0.55;
    for (const side of [-1, 1]) {
      poly(front, [
        [bb.cx + side * hx * 0.38, hy + hx * 0.28],
        [bb.cx + side * hx * 1.18, hy - hx * 0.36],
        [bb.cx + side * hx * 0.98, hy - hx * 0.56],
        [bb.cx + side * hx * 0.50, hy - hx * 0.10]
      ], [240, 214, 210], [96, 24, 34, 235, 2.2]);
      poly(front, [
        [bb.cx + side * hx * 0.52, hy + hx * 0.10],
        [bb.cx + side * hx * 1.00, hy - hx * 0.42],
        [bb.cx + side * hx * 0.74, hy - hx * 0.18]
      ], [252, 236, 232]);
    }
    const out = blank(base.width, base.height);
    over(out, back); over(out, base); over(out, front);
    return out;
  },

  // 3. Volt — Nuclear (reator verde)
  volt_nuclear(base) {
    const bb = bboxOf(base);
    const back = blank(base.width, base.height);
    glow(back, bb.cx, bb.y + 0.06 * bb.h, bb.w * 0.34, [163, 230, 53], 0.5);
    glow(back, bb.cx, bb.y + 0.55 * bb.h, bb.w * 0.3, [74, 222, 128], 0.18);
    recolor(base, ORANGE, { hue: 84, sat: 0.72, lum: 0.52, mix: 0.85 });
    recolor(base, YELLOW, { hue: 92, sat: 0.75, lum: 0.6, mix: 0.8 });
    recolor(base, (r, g, b) => gray(r, g, b) && lum(r, g, b) > 190, { hue: 90, sat: 0.25, lum: 0.9, mix: 0.35 });
    const front = blank(base.width, base.height);
    // Anel do reator no peito
    const cy = bb.y + 0.55 * bb.h;
    ellipse(front, bb.cx, cy, bb.w * 0.14, bb.w * 0.14, 0, [26, 46, 26], null);
    ellipse(front, bb.cx, cy, bb.w * 0.10, bb.w * 0.10, 0, [163, 230, 53], [22, 101, 52, 230, 2]);
    ellipse(front, bb.cx, cy, bb.w * 0.045, bb.w * 0.045, 0, [236, 252, 203]);
    // Faíscas de energia
    for (const side of [-1, 1]) {
      const sx = bb.cx + side * bb.w * 0.42, sy = bb.y + 0.42 * bb.h;
      poly(front, [[sx, sy - 10], [sx + side * 8, sy], [sx + side * 2, sy], [sx + side * 6, sy + 10], [sx - side * 4, sy + 1], [sx + side * 1, sy + 1]], [190, 242, 100], [34, 84, 22, 200, 1]);
    }
    const out = blank(base.width, base.height);
    over(out, back); over(out, base); over(out, front);
    return out;
  },

  // 4. Volt — Mecha Dourado (blindagem dourada + arcos)
  mecha_gold(base) {
    const bb = bboxOf(base);
    const back = blank(base.width, base.height);
    recolor(base, (r, g, b) => gray(r, g, b), { hue: 42, sat: 0.55, lum: null, mix: 0.9 });
    const px = base.px;
    for (let i = 0; i < px.length; i += 4) { // enriquece o dourado preservando luz
      if (px[i + 3] < 16) continue;
      const [h, s, l] = rgb2hsl(px[i], px[i + 1], px[i + 2]);
      if (h >= 30 && h <= 60 && s > 0.3) {
        const [nr, ng, nb] = hsl2rgb(43, 0.7, Math.min(0.92, l * 1.02 + 0.04));
        px[i] = nr; px[i + 1] = ng; px[i + 2] = nb;
      }
    }
    recolor(base, YELLOW, { hue: 45, sat: 0.8, lum: 0.6, mix: 0.7 });
    const front = blank(base.width, base.height);
    const cy = bb.y + 0.5 * bb.h;
    // Emblema V no peito
    poly(front, [[bb.cx - 9, cy - 8], [bb.cx + 9, cy - 8], [bb.cx, cy + 9]], [124, 74, 18], [255, 224, 138, 220, 1.6]);
    poly(front, [[bb.cx - 4, cy - 5], [bb.cx + 4, cy - 5], [bb.cx, cy + 3]], [255, 214, 102]);
    // Arcos elétricos
    for (const side of [-1, 1]) {
      const sx = bb.cx + side * bb.w * 0.44, sy = bb.y + 0.35 * bb.h;
      poly(front, [[sx, sy - 12], [sx + side * 9, sy - 2], [sx + side * 2, sy - 1], [sx + side * 8, sy + 12], [sx - side * 3, sy + 3], [sx + side * 2, sy + 2]], [255, 232, 150], [140, 90, 20, 210, 1.2]);
    }
    // Placas de ombro douradas
    for (const side of [-1, 1]) {
      ellipse(front, bb.cx + side * bb.w * 0.42, bb.y + 0.42 * bb.h, bb.w * 0.15, bb.w * 0.10, side * 0.3, [232, 178, 58], [120, 78, 14, 225, 2]);
    }
    const out = blank(base.width, base.height);
    over(out, back); over(out, base); over(out, front);
    return out;
  },

  // 5. Rex — Barba Negra (casaco escuro + chapéu pirata)
  barba_negra(base) {
    const bb = bboxOf(base);
    const back = blank(base.width, base.height);
    recolor(base, WHITEY, { hue: 222, sat: 0.42, lum: 0.20, mix: 0.88 });
    recolor(base, (r, g, b) => gray(r, g, b) && !WHITEY(r, g, b), { hue: 222, sat: 0.3, lum: 0.3, mix: 0.55 });
    recolor(base, YELLOW, { hue: 42, sat: 0.75, lum: 0.55, mix: 0.85 });
    const front = blank(base.width, base.height);
    const hw = bb.w * 0.78, hy = bb.y + 0.05 * bb.h;
    // Chapéu tricorne com caveira dourada
    poly(front, [
      [bb.cx - hw * 0.62, hy + hw * 0.10], [bb.cx - hw * 0.30, hy - hw * 0.34],
      [bb.cx, hy - hw * 0.42], [bb.cx + hw * 0.30, hy - hw * 0.34],
      [bb.cx + hw * 0.62, hy + hw * 0.10], [bb.cx + hw * 0.30, hy + hw * 0.02],
      [bb.cx, hy + hw * 0.07], [bb.cx - hw * 0.30, hy + hw * 0.02]
    ], [28, 34, 56], [10, 12, 24, 235, 2.2]);
    // Borda dourada
    poly(front, [
      [bb.cx - hw * 0.62, hy + hw * 0.10], [bb.cx + hw * 0.62, hy + hw * 0.10],
      [bb.cx + hw * 0.60, hy + hw * 0.16], [bb.cx - hw * 0.60, hy + hw * 0.16]
    ], [214, 160, 44], [92, 58, 10, 220, 1.4]);
    // Caveira pequena
    ellipse(front, bb.cx, hy - hw * 0.02, hw * 0.075, hw * 0.08, 0, [236, 236, 224], [40, 44, 60, 220, 1.4]);
    ellipse(front, bb.cx - hw * 0.026, hy - hw * 0.045, hw * 0.020, hw * 0.024, 0, [30, 34, 50], null);
    ellipse(front, bb.cx + hw * 0.026, hy - hw * 0.045, hw * 0.020, hw * 0.024, 0, [30, 34, 50], null);
    capsule(front, bb.cx - hw * 0.067, hy + hw * 0.055, bb.cx + hw * 0.067, hy + hw * 0.035, hw * 0.018, [236, 236, 224]);
    const out = blank(base.width, base.height);
    over(out, back); over(out, base); over(out, front);
    return out;
  },

  // 6. Rex — Pirata Fantasma (translúcido teal + aura)
  pirata_fantasma(base) {
    const bb = bboxOf(base);
    const back = blank(base.width, base.height);
    glow(back, bb.cx, bb.y + 0.5 * bb.h, bb.w * 0.66, [74, 222, 128], 0.22);
    recolor(base, WHITEY, { hue: 168, sat: 0.3, lum: 0.82, mix: 0.8 });
    recolor(base, BLUE, { hue: 168, sat: 0.45, lum: 0.62, mix: 0.7 });
    recolor(base, YELLOW, { hue: 160, sat: 0.5, lum: 0.7, mix: 0.6 });
    alphaScale(base, 0.88);
    const front = blank(base.width, base.height);
    const hw = bb.w * 0.74, hy = bb.y + 0.06 * bb.h;
    // Chapéu espectral (só contorno, rasgado)
    poly(front, [
      [bb.cx - hw * 0.58, hy + hw * 0.08], [bb.cx - hw * 0.28, hy - hw * 0.30],
      [bb.cx, hy - hw * 0.37], [bb.cx + hw * 0.28, hy - hw * 0.30],
      [bb.cx + hw * 0.58, hy + hw * 0.08], [bb.cx + hw * 0.30, hy + hw * 0.00],
      [bb.cx + hw * 0.14, hy + hw * 0.06], [bb.cx, hy - hw * 0.01],
      [bb.cx - hw * 0.14, hy + hw * 0.06], [bb.cx - hw * 0.30, hy + hw * 0.00]
    ], [182, 232, 222], [10, 62, 56, 240, 2.4]);
    const out = blank(base.width, base.height);
    over(out, back); over(out, base); over(out, front);
    return out;
  },

  // 7. Clara — Anjo Celestial (asas + auréola)
  anjo(base) {
    const bb = bboxOf(base);
    const back = blank(base.width, base.height);
    glow(back, bb.cx, bb.y + 0.45 * bb.h, bb.w * 0.5, [253, 230, 138], 0.09);
    // Asas nos ombros (achatadas, abertas para os lados)
    const wy = bb.y + 0.56 * bb.h;
    for (const side of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        const spread = bb.w * (0.46 + k * 0.18);
        ellipse(back, bb.cx + side * spread * 0.68, wy + k * bb.h * 0.045, spread * 0.52, bb.h * (0.115 - k * 0.02), side * (0.30 + k * 0.14),
          k === 0 ? [255, 252, 240] : [253, 230, 138],
          [180, 130, 30, 200, 2.0]);
      }
    }
    recolor(base, GREEN, { hue: 46, sat: 0.42, lum: 0.84, mix: 0.85 });
    recolor(base, ORANGE, { hue: 42, sat: 0.6, lum: 0.66, mix: 0.8 });
    const front = blank(base.width, base.height);
    // Auréola de verdade (anel flutuando na altura da antena)
    const hy = bb.y + 4;
    fillShape(front, [214, 160, 44], (x, y) => {
      const dx = (x - bb.cx) / (bb.w * 0.30), dy = (y - hy) / (bb.w * 0.085);
      const dx2 = (x - bb.cx) / (bb.w * 0.245), dy2 = (y - hy) / (bb.w * 0.052);
      return dx * dx + dy * dy <= 1 && dx2 * dx2 + dy2 * dy2 >= 1;
    }, [92, 58, 10, 220, 1.6]);
    fillShape(front, [255, 240, 170], (x, y) => {
      const dx = (x - bb.cx) / (bb.w * 0.275), dy = (y - hy) / (bb.w * 0.077);
      const dx2 = (x - bb.cx) / (bb.w * 0.26), dy2 = (y - hy) / (bb.w * 0.062);
      return dx * dx + dy * dy <= 1 && dx2 * dx2 + dy2 * dy2 >= 1;
    });
    const out = blank(base.width, base.height);
    over(out, back); over(out, base); over(out, front);
    return out;
  },

  // 8. Clara — Valquíria Rubi (capa + asas no elmo)
  valquiria(base) {
    const bb = bboxOf(base);
    const back = blank(base.width, base.height);
    // Capa
    const sy = bb.y + 0.44 * bb.h;
    poly(back, [
      [bb.cx - bb.w * 0.34, sy], [bb.cx + bb.w * 0.34, sy],
      [bb.cx + bb.w * 0.52, bb.y + 0.98 * bb.h], [bb.cx - bb.w * 0.52, bb.y + 0.98 * bb.h]
    ], [153, 27, 27], [60, 8, 12, 235, 2.4]);
    poly(back, [
      [bb.cx - bb.w * 0.16, sy + bb.h * 0.05], [bb.cx - bb.w * 0.02, sy + bb.h * 0.05],
      [bb.cx - bb.w * 0.06, bb.y + 0.96 * bb.h], [bb.cx - bb.w * 0.30, bb.y + 0.96 * bb.h]
    ], [127, 20, 20]);
    recolor(base, GREEN, { hue: 357, sat: 0.62, lum: 0.5, mix: 0.85 });
    recolor(base, ORANGE, { hue: 356, sat: 0.6, lum: 0.36, mix: 0.75 });
    const front = blank(base.width, base.height);
    // Asinhas no elmo
    for (const side of [-1, 1]) {
      const hx = bb.cx + side * bb.w * 0.30, hy2 = bb.y + 0.16 * bb.h;
      for (let k = 0; k < 3; k++) {
        ellipse(front, hx + side * (4 + k * 7), hy2 - k * 7, 11 - k * 2.5, 4.5, side * (0.7 - k * 0.18), [248, 250, 252], [120, 60, 40, 170, 1.3]);
      }
    }
    const out = blank(base.width, base.height);
    over(out, back); over(out, base); over(out, front);
    return out;
  },

  // 9. Flashy — Relâmpago (amarelo elétrico + raios)
  relampago(base) {
    const bb = bboxOf(base);
    const back = blank(base.width, base.height);
    glow(back, bb.cx, bb.y + 0.45 * bb.h, bb.w * 0.6, [250, 204, 21], 0.22);
    recolor(base, PINK, { hue: 51, sat: 0.85, lum: 0.6, mix: 0.85 });
    recolor(base, (r, g, b) => WHITEY(r, g, b) && !PINK(r, g, b), { hue: 50, sat: 0.22, lum: 0.94, mix: 0.4 });
    const front = blank(base.width, base.height);
    // Raio no lugar do coração da antena
    const ax = bb.cx, ay = bb.y + 0.005 * bb.h;
    poly(front, [
      [ax - 3, ay - 12], [ax + 8, ay - 12], [ax + 1, ay - 1], [ax + 7, ay - 1],
      [ax - 4, ay + 13], [ax, ay + 2], [ax - 6, ay + 2]
    ], [255, 214, 60], [140, 90, 10, 220, 1.6]);
    // Raios nas botas
    for (const side of [-1, 1]) {
      const bx = bb.cx + side * bb.w * 0.24, by = bb.y + 0.83 * bb.h;
      poly(front, [
        [bx - 2, by - 9], [bx + 6, by - 9], [bx + 1, by - 1], [bx + 5, by - 1],
        [bx - 3, by + 10], [bx, by + 2], [bx - 4, by + 2]
      ], [255, 214, 60], [150, 96, 10, 215, 1.4]);
    }
    const out = blank(base.width, base.height);
    over(out, back); over(out, base); over(out, front);
    return out;
  },

  // 10. Flashy — Turbo Azul (azul + turbinas)
  turbo(base) {
    const bb = bboxOf(base);
    const back = blank(base.width, base.height);
    glow(back, bb.cx, bb.y + 0.45 * bb.h, bb.w * 0.58, [96, 165, 250], 0.20);
    recolor(base, PINK, { hue: 217, sat: 0.7, lum: 0.55, mix: 0.85 });
    const front = blank(base.width, base.height);
    // Viseira de corrida
    const vy = bb.y + 0.24 * bb.h;
    fillShape(front, [23, 37, 84], (x, y) => {
      const dx = (x - bb.cx) / (bb.w * 0.34), dy = (y - vy) / (bb.h * 0.075);
      return dx * dx + dy * dy <= 1;
    }, [180, 210, 255, 200, 1.6]);
    fillShape(front, [187, 214, 255], (x, y) => {
      const dx = (x - (bb.cx - bb.w * 0.10)) / (bb.w * 0.16), dy = (y - (vy - bb.h * 0.018)) / (bb.h * 0.016);
      return dx * dx + dy * dy <= 1;
    });
    // Turbinas nas botas
    for (const side of [-1, 1]) {
      const tx = bb.cx + side * bb.w * 0.235, ty = bb.y + 0.84 * bb.h;
      ellipse(front, tx, ty, 11, 11, 0, [148, 163, 184], [30, 41, 59, 225, 2]);
      ellipse(front, tx, ty, 6.5, 6.5, 0, [51, 65, 85], null);
      ellipse(front, tx, ty, 3, 3, 0, [191, 219, 254]);
      for (let k = 0; k < 4; k++) {
        const ang = k * Math.PI / 2 + 0.4;
        capsule(front, tx + Math.cos(ang) * 3, ty + Math.sin(ang) * 3, tx + Math.cos(ang) * 5.6, ty + Math.sin(ang) * 5.6, 1.1, [226, 232, 240]);
      }
    }
    const out = blank(base.width, base.height);
    over(out, back); over(out, base); over(out, front);
    return out;
  },

  // 11. Brutus — Cosmonauta Dourado (jetpack + chapéu dourado)
  cosmonauta(base) {
    const bb = bboxOf(base);
    const back = blank(base.width, base.height);
    // Jetpack
    const jw = bb.w * 0.44, jh = bb.h * 0.30;
    const jx = bb.cx, jy = bb.y + 0.36 * bb.h;
    fillShape(back, [196, 138, 30], (x, y) => {
      const dx = (x - jx) / (jw / 2), dy = (y - jy) / (jh / 2);
      return Math.pow(Math.abs(dx), 3) + Math.pow(Math.abs(dy), 3) <= 1;
    }, [92, 58, 10, 235, 2.4]);
    ellipse(back, jx, jy - jh * 0.22, jw * 0.34, jh * 0.16, 0, [240, 196, 92]);
    for (const side of [-1, 1]) {
      const nx = jx + side * jw * 0.32, ny = jy + jh * 0.42;
      ellipse(back, nx, ny, jw * 0.10, jw * 0.08, 0, [120, 78, 14], [60, 38, 8, 220, 1.4]);
      // Chama
      poly(back, [
        [nx - jw * 0.07, ny + jw * 0.06], [nx + jw * 0.07, ny + jw * 0.06],
        [nx, ny + jw * 0.34 + (side > 0 ? 4 : 0)]
      ], [251, 146, 60], [200, 80, 10, 200, 1.2]);
      poly(back, [
        [nx - jw * 0.035, ny + jw * 0.07], [nx + jw * 0.035, ny + jw * 0.07],
        [nx, ny + jw * 0.22]
      ], [254, 240, 138]);
    }
    recolor(base, PURPLE, { hue: 42, sat: 0.72, lum: 0.44, mix: 0.9 });
    const front = blank(base.width, base.height);
    ellipse(front, bb.cx, bb.y + 0.5 * bb.h, bb.w * 0.13, bb.w * 0.10, 0, [240, 196, 92], [92, 58, 10, 220, 1.8]);
    const out = blank(base.width, base.height);
    over(out, back); over(out, base); over(out, front);
    return out;
  },

  // 12. Brutus — Explorador Ártico (capuz de pelo + tanque de O₂)
  artico(base) {
    const bb = bboxOf(base);
    const back = blank(base.width, base.height);
    // Tanque de O₂
    const tx = bb.cx - bb.w * 0.34, ty = bb.y + 0.34 * bb.h;
    capsule(back, tx, ty, tx + bb.w * 0.06, ty + bb.h * 0.16, bb.w * 0.075, [148, 163, 184], [40, 52, 70, 230, 2]);
    ellipse(back, tx + bb.w * 0.03, ty - bb.h * 0.02, bb.w * 0.05, bb.w * 0.045, 0, [203, 213, 225], [40, 52, 70, 220, 1.5]);
    recolor(base, PURPLE, { hue: 202, sat: 0.75, lum: 0.55, mix: 0.9 });
    const front = blank(base.width, base.height);
    // Pelo do capuz (círculos fofos na borda)
    const brim = bb.y + 0.20 * bb.h;
    for (let k = -3; k <= 3; k++) {
      ellipse(front, bb.cx + k * bb.w * 0.075, brim + Math.abs(k) * bb.h * 0.008, bb.w * 0.055, bb.h * 0.045, 0, [244, 248, 252], [120, 140, 160, 190, 1.3]);
    }
    // Gola de pelo
    const ny = bb.y + 0.44 * bb.h;
    for (let k = -2; k <= 2; k++) {
      ellipse(front, bb.cx + k * bb.w * 0.09, ny + Math.abs(k) * 2, bb.w * 0.062, bb.h * 0.05, 0, [236, 244, 250], [120, 140, 160, 170, 1.2]);
    }
    // Cristais de gelo
    for (const [gx, gy, gs] of [[0.18, 0.7, 3.4], [0.82, 0.62, 3], [0.30, 0.9, 2.6], [0.72, 0.88, 2.8]]) {
      const x = bb.x + bb.w * gx, y = bb.y + bb.h * gy;
      poly(front, [[x, y - gs], [x + gs, y], [x, y + gs], [x - gs, y]], [224, 242, 254], [125, 211, 252, 190, 1]);
    }
    const out = blank(base.width, base.height);
    over(out, back); over(out, base); over(out, front);
    return out;
  }
};

/* ---------------------------------------------------------------- MAIN --- */
const JOBS = [
  ['kuro', 'shogun.png', 'shogun'],
  ['kuro', 'kuro_oni.png', 'kuro_oni'],
  ['volt', 'volt_nuclear.png', 'volt_nuclear'],
  ['volt', 'mecha_gold.png', 'mecha_gold'],
  ['rex', 'barba_negra.png', 'barba_negra'],
  ['rex', 'pirata_fantasma.png', 'pirata_fantasma'],
  ['clara', 'anjo.png', 'anjo'],
  ['clara', 'valquiria.png', 'valquiria'],
  ['flashy', 'relampago.png', 'relampago'],
  ['flashy', 'turbo.png', 'turbo'],
  ['brutus', 'cosmonauta.png', 'cosmonauta'],
  ['brutus', 'artico.png', 'artico']
];

fs.mkdirSync(OUT_DIR, { recursive: true });
const cacheBase = {};
const results = [];
for (const [charId, fileName, recipeId] of JOBS) {
  if (!cacheBase[charId]) cacheBase[charId] = decodePng(path.join(IN_DIR, charId + '.png'));
  const base = { width: cacheBase[charId].width, height: cacheBase[charId].height, px: Buffer.from(cacheBase[charId].px) };
  const out = RECIPES[recipeId](base);
  const file = path.join(OUT_DIR, fileName);
  const bytes = encodePng(out.width, out.height, out.px, file);
  results.push({ file: fileName, recipe: recipeId, bytes });
  console.log(fileName.padEnd(20), recipeId.padEnd(16), Math.round(bytes / 1024) + 'KB');
}

/* Folha de contato 4×3 com fundo escuro (para revisão visual). */
const COLS = 4, ROWS = 3, CELL = 148, PAD = 8;
const sheet = blank(COLS * (CELL + PAD) + PAD, ROWS * (CELL + PAD) + PAD);
for (let i = 0; i < sheet.px.length; i += 4) {
  sheet.px[i] = 13; sheet.px[i + 1] = 19; sheet.px[i + 2] = 32; sheet.px[i + 3] = 255;
}
const W = sheet.width;
JOBS.forEach(([charId, fileName], idx) => {
  const img = decodePng(path.join(OUT_DIR, fileName));
  const col = idx % COLS, row = Math.floor(idx / COLS);
  const ox = PAD + col * (CELL + PAD), oy = PAD + row * (CELL + PAD);
  const scale = CELL / 256;
  for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
    const sx = Math.min(255, Math.floor(x / scale)), sy = Math.min(255, Math.floor(y / scale));
    const so = (sy * 256 + sx) * 4;
    const a = img.px[so + 3];
    if (!a) continue;
    const dof = ((oy + y) * W + (ox + x)) * 4;
    const aa = a / 255;
    sheet.px[dof] = Math.round(img.px[so] * aa + sheet.px[dof] * (1 - aa));
    sheet.px[dof + 1] = Math.round(img.px[so + 1] * aa + sheet.px[dof + 1] * (1 - aa));
    sheet.px[dof + 2] = Math.round(img.px[so + 2] * aa + sheet.px[dof + 2] * (1 - aa));
  }
});
fs.mkdirSync(SHEET_DIR, { recursive: true });
encodePng(sheet.width, sheet.height, sheet.px, path.join(SHEET_DIR, 'skins-sheet.png'));
console.log('\nfolha de contato: art-recon/skins-sheet.png');
