/* =========================================================================
   BLAST ROYALE — Sistema de 6 Personagens Jogáveis
   Definições de classes, poderes (ativo/passivo) e cores de fallback.
   ========================================================================= */

/** Lista oficial de personagens */
const CHARACTERS = [
  {
    id: 'kuro',
    name: 'Kuro',
    title: 'Ninja',
    emoji: '🥷',
    color: '#e63946',
    visor: '#a8d8ea',
    accent: '#1a1a2e',
    classes: ['agile', 'stealth'],
    power: {
      type: 'active',
      name: 'Passo Fantasma',
      icon: '👻',
      cooldown: 15,
      duration: 2.5,
      desc: 'Fica semitransparente e atravessa bombas por 2,5 s.'
    },
    // Fallback visual shape
    bodyW: 13, bodyH: 20, // mais esbelto
    headR: 5,
    shoulderW: 7,
  },
  {
    id: 'volt',
    name: 'Volt',
    title: 'Robô',
    emoji: '🤖',
    color: '#3b82f6',
    visor: '#93c5f9',
    accent: '#1e3a5f',
    classes: ['defense', 'support'],
    power: {
      type: 'passive',
      name: 'Blindagem',
      icon: '🛡️',
      desc: 'Absorve 1 explosão completamente com escudo de energia.'
    },
    bodyW: 16, bodyH: 22, // maior, tanque
    headR: 5.5,
    shoulderW: 9,
  },
  {
    id: 'rex',
    name: 'Rex',
    title: 'Demolidor',
    emoji: '💥',
    color: '#f97316',
    visor: '#fbbf24',
    accent: '#7c2d12',
    classes: ['offense', 'heavy'],
    power: {
      type: 'passive',
      name: 'Bomba Pesada',
      icon: '💣',
      desc: 'A cada 3 bombas, a 3ª atravessa caixas na explosão.'
    },
    bodyW: 15, bodyH: 21,
    headR: 5,
    shoulderW: 8,
  },
  {
    id: 'clara',
    name: 'Clara',
    title: 'Médica',
    emoji: '⚕️',
    color: '#22c55e',
    visor: '#a3f0c6',
    accent: '#14532d',
    classes: ['support', 'heal'],
    power: {
      type: 'passive',
      name: 'Resgate Turbo',
      icon: '❤️',
      desc: 'Revive aliados na metade do tempo (0,75s) com 60% de vida.'
    },
    bodyW: 12, bodyH: 19, // mais magra
    headR: 4.8,
    shoulderW: 6.5,
  },
  {
    id: 'flashy',
    name: 'Flashy',
    title: 'Velocista',
    emoji: '⚡',
    color: '#a855f7',
    visor: '#e9d5ff',
    accent: '#2d1b4e',
    classes: ['agile', 'speed'],
    power: {
      type: 'active',
      name: 'Arrancada',
      icon: '💨',
      cooldown: 12,
      duration: 0.35,
      desc: 'Dash rápido na direção do movimento.'
    },
    bodyW: 12, bodyH: 20,
    headR: 4.8,
    shoulderW: 6.5,
  },
  {
    id: 'brutus',
    name: 'Brutus',
    title: 'Brutamontes',
    emoji: '🦬',
    color: '#8b5cf6',
    visor: '#d6a0fa',
    accent: '#2a1b3a',
    classes: ['heavy', 'bruiser'],
    power: {
      type: 'passive',
      name: 'Chute Canhão',
      icon: '🦵',
      desc: 'Chuta bombas (próprias e aliadas) com o dobro da velocidade.'
    },
    bodyW: 17, bodyH: 23, // maior de todos
    headR: 5.8,
    shoulderW: 9.5,
  }
];

const CHARACTER_MAP = {};
CHARACTERS.forEach(c => { CHARACTER_MAP[c.id] = c; });

function getCharacter(id) { return CHARACTER_MAP[id] || CHARACTERS[0]; }

/* ---------- SISTEMA DE SPRITES ---------- */
// Cache de imagens carregadas
const CHAR_SPRITES = {};
function loadCharacterSprite(id) {
  if (CHAR_SPRITES[id]) return CHAR_SPRITES[id];
  if (typeof Image === 'undefined') return null;
  const img = new Image();
  img.loading = true;
  img.src = `assets/characters/${id}.png?v=134`;
  img.addEventListener('load', () => { img.loading = false; img.loaded = true; });
  img.addEventListener('error', () => { img.loading = false; img.error = true; console.warn('Falha ao carregar sprite:', id); });
  CHAR_SPRITES[id] = img;
  return img;
}
function getCharacterSprite(id) {
  const img = CHAR_SPRITES[id];
  if (!img) return loadCharacterSprite(id);
  return img;
}

// Tamanho do sprite no canvas — será recalculado quando TILE_SIZE estiver
// disponível (script.js carrega depois). Até lá, valor palpite.
let CHAR_SPRITE_W = 64, CHAR_SPRITE_H = 78;
function initSpriteSizes() {
  if (typeof TILE_SIZE !== 'undefined') { CHAR_SPRITE_W = TILE_SIZE * 0.95; CHAR_SPRITE_H = TILE_SIZE * 0.95; }
}

// Carrega todos os sprites na inicialização
function preloadCharacterSprites() {
  if (typeof Image === 'undefined') return;
  CHARACTERS.forEach(c => loadCharacterSprite(c.id));
}

// Personagem selecionado pelo jogador (salvo no perfil)
function getMyCharacterId() {
  const p = (typeof GameState !== 'undefined' && GameState.state && GameState.state.profile) ? GameState.state.profile : {};
  return p.character || 'kuro';
}
function setMyCharacterId(id) {
  if (!CHARACTER_MAP[id]) return;
  try {
    if (typeof GameState !== 'undefined' && GameState.state && GameState.state.profile) {
      GameState.state.profile.character = id;
      if (window.FirebaseSync && window.FirebaseSync.saveProfileNow) window.FirebaseSync.saveProfileNow();
    }
  } catch (e) {}
}

/* =========================================================================
   SKINS POR PERSONAGEM — padrão + no máximo 2 especiais com EQUIPAMENTO
   estrutural desenhado no canvas (elmo, asas, jetpack, chapéu...).
   Se existir assets/skins/<png>.png, esse PNG substitui a skin inteira.
   ========================================================================= */
const CHAR_SKIN_VARIANTS = {
  kuro: [
    { id: 'default', name: 'Ninja Clássico', desc: 'O traje original do ninja.', rarity: 'starter', price: 0, body: '#e63946', visor: '#a8d8ea', accent: '#1a1a2e' },
    { id: 'gold', name: 'Shogun Dourado', png: 'shogun', props: 'shogun', desc: 'Kabuto dourado com chifres e katana nas costas.', rarity: 'epic', price: 3500, body: '#fbbf24', visor: '#fffbeb', accent: '#b45309', aura: '#fbbf24' },
    { id: 'spectral', name: 'Oni Carmesim', png: 'kuro_oni', props: 'oni', desc: 'Máscara oni, capuz e faixa espectral.', rarity: 'legendary', price: 8000, body: '#fb7185', visor: '#ffe4e6', accent: '#9f1239', aura: '#fb7185' }
  ],
  volt: [
    { id: 'default', name: 'Unidade 01', desc: 'O robô de fábrica.', rarity: 'starter', price: 0, body: '#3b82f6', visor: '#93c5f9', accent: '#1e3a5f' },
    { id: 'nuclear', name: 'Volt Nuclear', png: 'volt_nuclear', props: 'reactor', desc: 'Ombreiras, reator verde e tubos de refrigeração.', rarity: 'rare', price: 1500, body: '#a3e635', visor: '#ecfccb', accent: '#365314', aura: '#a3e635' },
    { id: 'gold', name: 'Mecha Dourado', png: 'mecha_gold', props: 'mecha', desc: 'Blindagem dourada com reator e arcos elétricos.', rarity: 'epic', price: 3500, body: '#fbbf24', visor: '#fffbeb', accent: '#92400e', aura: '#fbbf24' }
  ],
  rex: [
    { id: 'default', name: 'Capitão Clássico', desc: 'O pirata demolidor de sempre.', rarity: 'starter', price: 0, body: '#f97316', visor: '#fbbf24', accent: '#7c2d12' },
    { id: 'corsair', name: 'Barba Negra', png: 'barba_negra', props: 'pirate', desc: 'Chapéu pirata com caveira dourada e casaco.', rarity: 'rare', price: 1500, body: '#dc2626', visor: '#fecaca', accent: '#450a0a' },
    { id: 'ghost', name: 'Pirata Fantasma', png: 'pirata_fantasma', props: 'ghostpirate', desc: 'Aura fantasma verde e chapéu rasgado.', rarity: 'epic', price: 3500, body: '#67e8f9', visor: '#ecfeff', accent: '#164e63', aura: '#4ade80' }
  ],
  clara: [
    { id: 'default', name: 'Resgate Rosa', desc: 'A médica de campo da arena.', rarity: 'starter', price: 0, body: '#f472b6', visor: '#fdf2f8', accent: '#9d174d' },
    { id: 'angel', name: 'Anjo Celestial', png: 'anjo', props: 'angel', desc: 'Asas abertas e auréola dourada flutuando.', rarity: 'rare', price: 1500, body: '#fbbf24', visor: '#fffbeb', accent: '#b45309', aura: '#fde68a' },
    { id: 'ruby', name: 'Valquíria Rubi', png: 'valquiria', props: 'valkyrie', desc: 'Elmo alado e capa de batalha vermelha.', rarity: 'epic', price: 3500, body: '#f43f5e', visor: '#ffe4e6', accent: '#881337', aura: '#f43f5e' }
  ],
  flashy: [
    { id: 'default', name: 'Corredor Verde', desc: 'Velocidade em estado puro.', rarity: 'starter', price: 0, body: '#34d399', visor: '#d1fae5', accent: '#047857' },
    { id: 'bolt', name: 'Relâmpago', png: 'relampago', props: 'bolt', desc: 'Viseira luminosa e asas de raio nas botas.', rarity: 'rare', price: 1500, body: '#facc15', visor: '#fefce8', accent: '#a16207', aura: '#facc15' },
    { id: 'turbo', name: 'Turbo Azul', png: 'turbo', props: 'turbo', desc: 'Óculos de corrida e turbinas nas botas.', rarity: 'epic', price: 3500, body: '#3b82f6', visor: '#dbeafe', accent: '#1e3a8a', aura: '#60a5fa' }
  ],
  brutus: [
    { id: 'default', name: 'Traje Orbital', desc: 'O brutamontes astronauta.', rarity: 'starter', price: 0, body: '#94a3b8', visor: '#e2e8f0', accent: '#334155' },
    { id: 'gold', name: 'Cosmonauta Dourado', png: 'cosmonauta', props: 'jetpack', desc: 'Jetpack dourado com propulsores acesos.', rarity: 'rare', price: 1500, body: '#fbbf24', visor: '#fffbeb', accent: '#92400e', aura: '#fbbf24' },
    { id: 'arctic', name: 'Explorador Ártico', png: 'artico', props: 'arctic', desc: 'Capuz de pelo, visor térmico e tanque de O₂.', rarity: 'epic', price: 3500, body: '#7dd3fc', visor: '#f0f9ff', accent: '#075985', aura: '#bae6fd' }
  ]
};

const CHARACTER_SKIN_CATALOG = [];
Object.keys(CHAR_SKIN_VARIANTS).forEach(charId => {
  const chr = CHARACTER_MAP[charId];
  CHAR_SKIN_VARIANTS[charId].forEach(v => {
    CHARACTER_SKIN_CATALOG.push({
      id: charId + '_' + v.id,
      characterId: charId,
      variant: v.id,
      name: chr.name + ' — ' + v.name,
      shortName: v.name,
      body: v.body, visor: v.visor, accent: v.accent,
      props: v.props || '', png: v.png || '', aura: v.aura || '',
      rarity: v.rarity, price: v.price, emoji: chr.emoji, style: charId,
      desc: { pt: v.desc, en: v.desc }
    });
  });
});

/* Renderer com cache. Skins especiais recebem adereços estruturais desenhados
   uma única vez em canvas offscreen; PNGs em assets/skins/ têm prioridade. */
const CharacterSkinRenderer = (() => {
  const cache = new Map();
  const pngCache = new Map();
  const boundsCache = new Map();
  const TAU = Math.PI * 2;

  function defFor(charId, skinId) {
    const list = CHAR_SKIN_VARIANTS[charId] || [];
    const variant = String(skinId || '').replace(charId + '_', '') || 'default';
    return list.find(v => v.id === variant) || list[0] || null;
  }

  function pngFor(charId, def, key) {
    if (!def.png || typeof Image === 'undefined') return null;
    let entry = pngCache.get(def.png);
    if (!entry) {
      entry = { img: new Image(), loaded: false, failed: false };
      entry.img.onload = () => { entry.loaded = true; cache.set(key, entry.img); };
      entry.img.onerror = () => { entry.failed = true; };
      entry.img.src = 'assets/skins/' + def.png + '.png';
      pngCache.set(def.png, entry);
    }
    return entry.loaded ? entry.img : null;
  }

  function boundsOf(charId, base) {
    if (boundsCache.has(charId)) return boundsCache.get(charId);
    const w = base.naturalWidth || base.width || 256;
    const h = base.naturalHeight || base.height || 256;
    const off = document.createElement('canvas');
    off.width = w; off.height = h;
    const g = off.getContext('2d');
    g.drawImage(base, 0, 0, w, h);
    let minX = w, minY = h, maxX = 0, maxY = 0;
    try {
      const d = g.getImageData(0, 0, w, h).data;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (d[(y * w + x) * 4 + 3] > 20) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
    } catch (e) { minX = 0; minY = 0; maxX = w - 1; maxY = h - 1; }
    if (maxX <= minX || maxY <= minY) { minX = 0; minY = 0; maxX = w - 1; maxY = h - 1; }
    const bb = { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
    bb.cx = bb.x + bb.w / 2;
    bb.headY = bb.y + bb.h * 0.20;
    bb.headR = Math.max(w * 0.1, bb.w * 0.26);
    bb.shoulderY = bb.y + bb.h * 0.42;
    bb.chestY = bb.y + bb.h * 0.50;
    bb.hipY = bb.y + bb.h * 0.64;
    boundsCache.set(charId, bb);
    return bb;
  }

  function ell(g, x, y, rx, ry, rot, fill, stroke, lw) {
    g.beginPath(); g.ellipse(x, y, Math.max(1, rx), Math.max(1, ry), rot || 0, 0, TAU);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 2; g.stroke(); }
  }

  function drawBack(g, charId, def, bb, w, h) {
    const cx = bb.cx;
    if (def.props === 'angel') {
      const wy = bb.shoulderY - bb.h * 0.02;
      for (const side of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          const spread = bb.w * (0.34 + k * 0.13);
          const rise = bb.h * (0.24 - k * 0.05);
          g.beginPath();
          g.moveTo(cx + side * bb.w * 0.08, wy + k * bb.h * 0.035);
          g.quadraticCurveTo(cx + side * spread * 0.55, wy - rise * 0.9, cx + side * spread, wy - rise);
          g.quadraticCurveTo(cx + side * spread * 0.62, wy - rise * 0.35, cx + side * bb.w * 0.1, wy + bb.h * 0.06);
          g.closePath();
          g.fillStyle = k === 0 ? 'rgba(255,251,235,0.97)' : (k === 1 ? 'rgba(254,243,199,0.92)' : 'rgba(253,230,138,0.85)');
          g.fill();
          g.strokeStyle = 'rgba(180,83,9,0.45)'; g.lineWidth = Math.max(1, w * 0.006); g.stroke();
        }
      }
    } else if (def.props === 'jetpack') {
      const bw = bb.w * 0.62, bh = bb.h * 0.34;
      const topY = bb.shoulderY - bb.h * 0.05;
      g.fillStyle = '#b45309';
      g.beginPath(); g.roundRect ? g.roundRect(cx - bw / 2, topY, bw, bh, bw * 0.16) : g.rect(cx - bw / 2, topY, bw, bh);
      g.fill();
      g.fillStyle = '#facc15';
      g.beginPath(); g.roundRect ? g.roundRect(cx - bw * 0.42, topY + bh * 0.12, bw * 0.84, bh * 0.2, 4) : g.rect(cx - bw * 0.42, topY + bh * 0.12, bw * 0.84, bh * 0.2);
      g.fill();
      g.strokeStyle = '#92400e'; g.lineWidth = Math.max(1, w * 0.007);
      g.strokeRect(cx - bw * 0.42, topY + bh * 0.12, bw * 0.84, bh * 0.2);
      for (const side of [-1, 1]) {
        const nx = cx + side * bw * 0.39;
        const ny = topY + bh * 0.94;
        ell(g, nx, ny, bw * 0.12, bh * 0.12, 0, '#78350f', '#fde68a', w * 0.007);
        const flame = bb.h * (0.11 + 0.035 * Math.sin(perfNow() / 90 + side));
        g.beginPath();
        g.moveTo(nx - bw * 0.09, ny);
        g.quadraticCurveTo(nx, ny + flame, nx + bw * 0.09, ny);
        g.closePath();
        g.fillStyle = 'rgba(251,191,36,0.95)'; g.fill();
        g.beginPath();
        g.moveTo(nx - bw * 0.045, ny);
        g.quadraticCurveTo(nx, ny + flame * 0.62, nx + bw * 0.045, ny);
        g.closePath();
        g.fillStyle = 'rgba(254,240,138,0.95)'; g.fill();
      }
    } else if (def.props === 'shogun') {
      // katana atravessada nas costas
      g.save();
      g.translate(cx, bb.chestY);
      g.rotate(-0.72);
      g.fillStyle = '#0f172a';
      g.fillRect(-bb.w * 0.03, -bb.h * 0.22, bb.w * 0.06, bb.h * 0.44);
      g.strokeStyle = 'rgba(148,163,184,0.5)'; g.lineWidth = Math.max(1, w * 0.006);
      g.strokeRect(-bb.w * 0.03, -bb.h * 0.22, bb.w * 0.06, bb.h * 0.44);
      g.fillStyle = '#fbbf24';
      g.fillRect(-bb.w * 0.04, bb.h * 0.22, bb.w * 0.08, bb.h * 0.09);
      g.fillStyle = '#7f1d1d';
      g.fillRect(-bb.w * 0.035, bb.h * 0.29, bb.w * 0.07, bb.h * 0.035);
      g.restore();
    } else if (def.props === 'pirate' || def.props === 'ghostpirate') {
      const coat = def.props === 'pirate' ? '#1e293b' : '#052e2b';
      g.beginPath();
      g.moveTo(cx - bb.w * 0.34, bb.shoulderY);
      g.lineTo(cx - bb.w * 0.46, bb.hipY + bb.h * 0.08);
      g.lineTo(cx - bb.w * 0.12, bb.hipY - bb.h * 0.02);
      g.lineTo(cx + bb.w * 0.12, bb.hipY - bb.h * 0.02);
      g.lineTo(cx + bb.w * 0.46, bb.hipY + bb.h * 0.08);
      g.lineTo(cx + bb.w * 0.34, bb.shoulderY);
      g.closePath();
      g.fillStyle = coat; g.fill();
      g.strokeStyle = def.props === 'pirate' ? 'rgba(251,191,36,0.4)' : 'rgba(74,222,128,0.45)';
      g.lineWidth = Math.max(1, w * 0.007); g.stroke();
      if (def.props === 'ghostpirate') {
        const grd = g.createRadialGradient(cx, bb.chestY, bb.w * 0.1, cx, bb.chestY, bb.w * 0.75);
        grd.addColorStop(0, 'rgba(74,222,128,0.26)');
        grd.addColorStop(1, 'rgba(74,222,128,0)');
        g.fillStyle = grd;
        g.beginPath(); g.arc(cx, bb.chestY, bb.w * 0.75, 0, TAU); g.fill();
      }
    } else if (def.props === 'valkyrie') {
      g.beginPath();
      g.moveTo(cx - bb.w * 0.30, bb.shoulderY);
      g.lineTo(cx - bb.w * 0.48, bb.hipY + bb.h * 0.12);
      g.lineTo(cx + bb.w * 0.48, bb.hipY + bb.h * 0.12);
      g.lineTo(cx + bb.w * 0.30, bb.shoulderY);
      g.closePath();
      g.fillStyle = 'rgba(159,18,57,0.95)'; g.fill();
      g.strokeStyle = 'rgba(253,164,175,0.55)'; g.lineWidth = Math.max(1, w * 0.007); g.stroke();
    } else if (def.props === 'reactor') {
      // tanque de refrigeração nas costas
      ell(g, cx - bb.w * 0.27, bb.chestY, bb.w * 0.08, bb.h * 0.16, 0, '#365314', '#0f172a', w * 0.006);
    } else if (def.props === 'arctic') {
      const tx = cx + bb.w * 0.36;
      ell(g, tx, bb.chestY, bb.w * 0.11, bb.h * 0.18, 0.1, '#c2410c', '#7c2d12', w * 0.008);
      ell(g, tx, bb.chestY - bb.h * 0.07, bb.w * 0.105, bb.h * 0.035, 0.1, '#fdba74');
      g.strokeStyle = '#c2410c'; g.lineWidth = Math.max(1.4, w * 0.008);
      g.beginPath(); g.moveTo(tx, bb.chestY - bb.h * 0.16); g.quadraticCurveTo(cx + bb.w * 0.22, bb.shoulderY - bb.h * 0.05, cx + bb.w * 0.16, bb.chestY); g.stroke();
    }
  }

  function drawFront(g, charId, def, bb, w, h) {
    const cx = bb.cx;
    const hr = bb.headR;
    if (def.props === 'shogun') {
      // kabuto + chifres (assenta no topo da cabeça, sem cobrir os olhos)
      const domeY = bb.headY - hr * 0.34;
      ell(g, cx, domeY, hr * 1.04, hr * 0.62, 0, '#fbbf24', '#78350f', w * 0.012);
      g.fillStyle = '#fde68a';
      g.beginPath();
      g.moveTo(cx - hr * 1.05, domeY + hr * 0.26);
      g.quadraticCurveTo(cx - hr * 1.5, domeY - hr * 0.2, cx - hr * 1.65, domeY - hr * 0.85);
      g.quadraticCurveTo(cx - hr * 1.1, domeY - hr * 0.3, cx - hr * 0.55, domeY - hr * 0.02);
      g.closePath(); g.fill();
      g.beginPath();
      g.moveTo(cx + hr * 1.05, domeY + hr * 0.26);
      g.quadraticCurveTo(cx + hr * 1.5, domeY - hr * 0.2, cx + hr * 1.65, domeY - hr * 0.85);
      g.quadraticCurveTo(cx + hr * 1.1, domeY - hr * 0.3, cx + hr * 0.55, domeY - hr * 0.02);
      g.closePath(); g.fill();
      g.fillStyle = '#b91c1c';
      ell(g, cx, domeY - hr * 0.4, hr * 0.22, hr * 0.16, 0, '#b91c1c');
      g.fillStyle = '#0f172a';
      rrRect(g, cx - hr * 0.66, domeY + hr * 0.16, hr * 1.32, hr * 0.16, hr * 0.06);
      g.fill();
    } else if (def.props === 'oni') {
      // máscara oni sobre o rosto + ombreira
      g.save();
      g.globalAlpha = 0.95;
      ell(g, cx, bb.headY + hr * 0.18, hr * 0.78, hr * 0.66, 0, '#f8fafc', '#7f1d1d', w * 0.01);
      g.fillStyle = '#b91c1c';
      ell(g, cx - hr * 0.3, bb.headY + hr * 0.1, hr * 0.12, hr * 0.07, -0.2, '#b91c1c');
      ell(g, cx + hr * 0.3, bb.headY + hr * 0.1, hr * 0.12, hr * 0.07, 0.2, '#b91c1c');
      g.strokeStyle = '#111827'; g.lineWidth = Math.max(1.4, w * 0.008);
      g.beginPath(); g.moveTo(cx - hr * 0.35, bb.headY + hr * 0.42); g.quadraticCurveTo(cx, bb.headY + hr * 0.6, cx + hr * 0.35, bb.headY + hr * 0.42); g.stroke();
      g.restore();
      ell(g, cx - bb.w * 0.36, bb.shoulderY, bb.w * 0.12, bb.h * 0.045, -0.25, '#9f1239', '#fecdd3', w * 0.005);
      ell(g, cx + bb.w * 0.36, bb.shoulderY, bb.w * 0.12, bb.h * 0.045, 0.25, '#9f1239', '#fecdd3', w * 0.005);
    } else if (def.props === 'mecha') {
      for (const side of [-1, 1]) ell(g, cx + side * bb.w * 0.34, bb.shoulderY, bb.w * 0.13, bb.h * 0.055, side * 0.18, '#fbbf24', '#78350f', w * 0.008);
      const grd = g.createRadialGradient(cx, bb.chestY, 1, cx, bb.chestY, bb.w * 0.13);
      grd.addColorStop(0, '#fffbeb'); grd.addColorStop(0.5, '#fbbf24'); grd.addColorStop(1, '#b45309');
      g.fillStyle = grd; g.beginPath(); g.arc(cx, bb.chestY, bb.w * 0.11, 0, TAU); g.fill();
      g.strokeStyle = '#fde68a'; g.lineWidth = Math.max(1.2, w * 0.007); g.stroke();
      g.strokeStyle = '#fef3c7'; g.lineWidth = Math.max(1, w * 0.006);
      for (let i = 0; i < 2; i++) {
        const y0 = bb.chestY - bb.h * (0.08 + i * 0.1);
        g.beginPath();
        g.moveTo(cx - bb.w * 0.22, y0);
        g.lineTo(cx - bb.w * 0.1, y0 + bb.h * 0.03);
        g.lineTo(cx - bb.w * 0.02, y0 - bb.h * 0.01);
        g.stroke();
      }
    } else if (def.props === 'reactor') {
      for (const side of [-1, 1]) ell(g, cx + side * bb.w * 0.33, bb.shoulderY, bb.w * 0.13, bb.h * 0.05, side * 0.16, '#1f2937', '#84cc16', w * 0.007);
      const grd = g.createRadialGradient(cx, bb.chestY, 1, cx, bb.chestY, bb.w * 0.12);
      grd.addColorStop(0, '#ecfccb'); grd.addColorStop(0.5, '#84cc16'); grd.addColorStop(1, '#365314');
      g.fillStyle = grd; g.beginPath(); g.arc(cx, bb.chestY, bb.w * 0.1, 0, TAU); g.fill();
      g.strokeStyle = '#d9f99d'; g.lineWidth = Math.max(1, w * 0.006); g.stroke();
      g.strokeStyle = '#65a30d'; g.lineWidth = Math.max(1.5, w * 0.008);
      g.beginPath(); g.moveTo(cx - bb.w * 0.28, bb.shoulderY); g.quadraticCurveTo(cx - bb.w * 0.12, bb.chestY - bb.h * 0.05, cx, bb.chestY); g.stroke();
      g.beginPath(); g.moveTo(cx + bb.w * 0.28, bb.shoulderY); g.quadraticCurveTo(cx + bb.w * 0.12, bb.chestY - bb.h * 0.05, cx, bb.chestY); g.stroke();
      g.fillStyle = 'rgba(163,230,53,0.55)';
      for (let i = 0; i < 3; i++) ell(g, cx + (i - 1) * bb.w * 0.1, bb.headY - bb.h * 0.06 - i * bb.h * 0.025, w * 0.012, w * 0.012, 0, 'rgba(163,230,53,0.55)');
    } else if (def.props === 'pirate' || def.props === 'ghostpirate') {
      const hat = def.props === 'pirate' ? '#111827' : '#042f2e';
      const trim = def.props === 'pirate' ? '#fbbf24' : '#4ade80';
      // tricorne
      g.beginPath();
      g.moveTo(cx - hr * 1.35, bb.headY - hr * 0.35);
      g.quadraticCurveTo(cx, bb.headY - hr * 1.05, cx + hr * 1.35, bb.headY - hr * 0.35);
      g.quadraticCurveTo(cx + hr * 0.7, bb.headY + hr * 0.05, cx, bb.headY - hr * 0.04);
      g.quadraticCurveTo(cx - hr * 0.7, bb.headY + hr * 0.05, cx - hr * 1.35, bb.headY - hr * 0.35);
      g.closePath();
      g.fillStyle = hat; g.fill();
      g.strokeStyle = trim; g.lineWidth = Math.max(1, w * 0.006); g.stroke();
      // caveira dourada
      ell(g, cx, bb.headY - hr * 0.44, hr * 0.24, hr * 0.2, 0, trim, '#78350f', w * 0.005);
      g.fillStyle = hat;
      ell(g, cx - hr * 0.09, bb.headY - hr * 0.46, hr * 0.05, hr * 0.06, 0, hat);
      ell(g, cx + hr * 0.09, bb.headY - hr * 0.46, hr * 0.05, hr * 0.06, 0, hat);
      g.fillStyle = trim;
      g.fillRect(cx - hr * 0.12, bb.headY - hr * 0.3, hr * 0.24, hr * 0.05);
      if (def.props === 'ghostpirate') {
        g.fillStyle = 'rgba(74,222,128,0.9)';
        ell(g, cx - hr * 0.34, bb.headY + hr * 0.16, hr * 0.1, hr * 0.05, 0, 'rgba(74,222,128,0.9)');
        ell(g, cx + hr * 0.34, bb.headY + hr * 0.16, hr * 0.1, hr * 0.05, 0, 'rgba(74,222,128,0.9)');
      }
    } else if (def.props === 'angel') {
      const haloY = bb.headY - hr * 0.82;
      g.strokeStyle = 'rgba(253,230,138,0.95)'; g.lineWidth = Math.max(2, w * 0.012);
      g.beginPath(); g.ellipse(cx, haloY, hr * 0.9, hr * 0.28, 0, 0, TAU); g.stroke();
      g.strokeStyle = 'rgba(255,251,235,0.7)'; g.lineWidth = Math.max(1, w * 0.005);
      g.beginPath(); g.ellipse(cx, haloY, hr * 0.75, hr * 0.2, 0, 0, TAU); g.stroke();
      g.fillStyle = '#fbbf24';
      g.fillRect(cx - hr * 0.09, bb.chestY - hr * 0.32, hr * 0.18, hr * 0.62);
      g.fillRect(cx - hr * 0.34, bb.chestY - hr * 0.08, hr * 0.68, hr * 0.18);
    } else if (def.props === 'valkyrie') {
      ell(g, cx, bb.headY, hr * 0.94, hr * 0.7, 0, '#9f1239', '#fda4af', w * 0.01);
      for (const side of [-1, 1]) {
        g.beginPath();
        g.moveTo(cx + side * hr * 0.65, bb.headY - hr * 0.02);
        g.quadraticCurveTo(cx + side * hr * 1.5, bb.headY - hr * 0.55, cx + side * hr * 1.3, bb.headY - hr * 0.9);
        g.quadraticCurveTo(cx + side * hr * 1.05, bb.headY - hr * 0.35, cx + side * hr * 0.55, bb.headY + hr * 0.1);
        g.closePath();
        g.fillStyle = '#e2e8f0'; g.fill();
        g.strokeStyle = 'rgba(148,163,184,0.8)'; g.lineWidth = Math.max(1, w * 0.005); g.stroke();
      }
      ell(g, cx, bb.chestY, hr * 0.2, hr * 0.2, 0, '#f43f5e', '#fecdd3', w * 0.006);
    } else if (def.props === 'bolt') {
      // viseira esportiva
      g.fillStyle = 'rgba(250,204,21,0.95)';
      rrRect(g, cx - hr * 0.92, bb.headY - hr * 0.04, hr * 1.84, hr * 0.3, hr * 0.12); g.fill();
      g.fillStyle = 'rgba(254,240,138,0.9)';
      rrRect(g, cx - hr * 0.78, bb.headY + hr * 0.02, hr * 0.5, hr * 0.13, hr * 0.06); g.fill();
      // asas nos pés + raios
      for (const side of [-1, 1]) {
        const bx = cx + side * bb.w * 0.22;
        const by = bb.y + bb.h * 0.88;
        g.beginPath();
        g.moveTo(bx, by);
        g.quadraticCurveTo(bx + side * bb.w * 0.18, by - bb.h * 0.06, bx + side * bb.w * 0.24, by + bb.h * 0.02);
        g.quadraticCurveTo(bx + side * bb.w * 0.12, by + bb.h * 0.04, bx, by + bb.h * 0.04);
        g.closePath();
        g.fillStyle = '#facc15'; g.fill();
        g.strokeStyle = '#fef08a'; g.lineWidth = Math.max(1, w * 0.005); g.stroke();
        g.strokeStyle = '#fde047'; g.lineWidth = Math.max(1.2, w * 0.007);
        g.beginPath();
        g.moveTo(bx + side * bb.w * 0.06, by + bb.h * 0.02);
        g.lineTo(bx + side * bb.w * 0.01, by + bb.h * 0.06);
        g.lineTo(bx + side * bb.w * 0.07, by + bb.h * 0.06);
        g.stroke();
      }
    } else if (def.props === 'turbo') {
      g.fillStyle = 'rgba(37,99,235,0.95)';
      rrRect(g, cx - hr * 0.95, bb.headY - hr * 0.02, hr * 1.9, hr * 0.28, hr * 0.14); g.fill();
      g.fillStyle = 'rgba(191,219,254,0.95)';
      ell(g, cx - hr * 0.4, bb.headY + hr * 0.1, hr * 0.2, hr * 0.12, 0, 'rgba(191,219,254,0.95)');
      ell(g, cx + hr * 0.4, bb.headY + hr * 0.1, hr * 0.2, hr * 0.12, 0, 'rgba(191,219,254,0.95)');
      for (const side of [-1, 1]) {
        const bx = cx + side * bb.w * 0.22;
        const by = bb.y + bb.h * 0.88;
        ell(g, bx, by, bb.w * 0.1, bb.h * 0.045, 0, '#1e3a8a', '#60a5fa', w * 0.007);
        g.strokeStyle = '#93c5fd'; g.lineWidth = Math.max(1, w * 0.005);
        for (let i = 0; i < 3; i++) {
          const a = i * (TAU / 3);
          g.beginPath();
          g.moveTo(bx, by);
          g.lineTo(bx + Math.cos(a) * bb.w * 0.08, by + Math.sin(a) * bb.h * 0.03);
          g.stroke();
        }
      }
    } else if (def.props === 'jetpack') {
      for (const side of [-1, 1]) ell(g, cx + side * bb.w * 0.3, bb.shoulderY, bb.w * 0.09, bb.h * 0.04, 0, '#fbbf24', '#92400e', w * 0.006);
      g.strokeStyle = '#fde68a'; g.lineWidth = Math.max(1, w * 0.006);
      g.beginPath(); g.moveTo(cx - bb.w * 0.26, bb.shoulderY); g.lineTo(cx + bb.w * 0.26, bb.shoulderY); g.stroke();
      ell(g, cx, bb.chestY, bb.w * 0.07, bb.h * 0.05, 0, '#78350f', '#fbbf24', w * 0.006);
    } else if (def.props === 'arctic') {
      // capuz de pelo
      g.fillStyle = 'rgba(241,245,249,0.95)';
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI * 0.95 + (i / 9) * Math.PI * 1.9;
        ell(g, cx + Math.cos(a) * hr * 1.16, bb.headY + Math.sin(a) * hr * 0.9, hr * 0.22, hr * 0.2, 0, 'rgba(241,245,249,0.95)');
      }
      g.fillStyle = 'rgba(14,165,233,0.85)';
      rrRect(g, cx - hr * 0.72, bb.headY - hr * 0.02, hr * 1.44, hr * 0.26, hr * 0.1); g.fill();
      g.strokeStyle = '#c2410c'; g.lineWidth = Math.max(1.8, w * 0.009);
      g.beginPath(); g.moveTo(cx + bb.w * 0.24, bb.chestY); g.quadraticCurveTo(cx + bb.w * 0.42, bb.chestY, cx + bb.w * 0.36, bb.shoulderY); g.stroke();
      g.fillStyle = '#f97316';
      ell(g, cx + bb.w * 0.3, bb.shoulderY + bb.h * 0.02, bb.w * 0.08, bb.h * 0.035, 0, '#f97316', '#7c2d12', w * 0.005);
    }
  }

  function rrRect(g, x, y, w, h, r) {
    g.beginPath();
    if (g.roundRect) { g.roundRect(x, y, w, h, Math.max(0, r)); return; }
    g.rect(x, y, w, h);
  }

  function perfNow() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }

  function build(charId, skinId) {
    const base = CHAR_SPRITES[charId];
    if (!base || !base.loaded) return null;
    const def = defFor(charId, skinId);
    if (!def) return null;
    const key = charId + '_' + def.id;
    if (cache.has(key)) return cache.get(key);
    const custom = pngFor(charId, def, key);
    if (custom) { cache.set(key, custom); return custom; }
    if (!def.props) { cache.set(key, base); return base; }
    const w = base.naturalWidth || base.width || 256;
    const h = base.naturalHeight || base.height || 256;
    const off = document.createElement('canvas');
    off.width = w; off.height = h;
    const g = off.getContext('2d');
    const bb = boundsOf(charId, base);
    drawBack(g, charId, def, bb, w, h);
    g.drawImage(base, 0, 0, w, h);
    drawFront(g, charId, def, bb, w, h);
    cache.set(key, off);
    return off;
  }
  return {
    def: defFor,
    get: build,
    invalidate() { cache.clear(); boundsCache.clear(); }
  };
})();

// Retorna dados do personagem de um fighter baseado no nome/nick salvo
function fighterCharacter(f) {
  if (!f) return CHARACTERS[0];
  if (f.characterId && CHARACTER_MAP[f.characterId]) return CHARACTER_MAP[f.characterId];
  if (f.character && CHARACTER_MAP[f.character]) return CHARACTER_MAP[f.character];
  // Deriva do nome quando o jogador escolheu um personagem cujo id aparece no nick
  const byName = CHARACTERS.find(c => (f.name || '').toLowerCase().includes(c.id));
  if (byName) return byName;
  // Determinístico: distribui bots/oponentes entre os 6 personagens pelo nome,
  // evitando que todos virem "Kuro".
  const key = String(f.name || f.id || 'p1');
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return CHARACTERS[h % CHARACTERS.length];
}

/* Desenha o sprite PNG do personagem se ele já tiver carregado. Retorna true
   se desenhou (mesmo que ainda carregando — mostra uma silhueta placeholder) ou
   false para cair no fallback procedural. */
let _spriteSizesInited = false;
function drawCharSprite(f, charId) {
  if (!_spriteSizesInited) { _spriteSizesInited = true; initSpriteSizes(); }
  const baseImg = CHAR_SPRITES[charId];
  if (!baseImg || !baseImg.loaded) return false;
  const skinId = f.cosmeticSkin || (charId + '_default');
  const skinDef = (typeof CharacterSkinRenderer !== 'undefined') ? CharacterSkinRenderer.def(charId, skinId) : null;
  const img = (typeof CharacterSkinRenderer !== 'undefined' ? CharacterSkinRenderer.get(charId, skinId) : baseImg) || baseImg;

  // Personagem ocupa ~0.95 do tile (antes 1.5). A hitbox física continua
  // independente (raio ~0.34 * tile) em script2/script.
  const H = (typeof TILE_SIZE !== 'undefined' ? TILE_SIZE : 32) * 0.95;
  const W = H;
  // Movimento real (deslocamento entre frames) — vx/vy são direção (-1..1),
  // não pixels/s, então NÃO servem de base.
  const moving = !!f._animMoving;
  const seed = ((f.name || 'x').length * 1.7) % 6.283;
  // Ciclo de caminhada avança com a distância percorrida. Passo mais lento
  // (~2 passos/seg) para não parecer que o personagem "bate o pé".
  const cyc = (f._walkPhase || 0) + seed;
  const swing = moving ? Math.sin(cyc) : 0;
  const bob = moving ? -Math.abs(swing) * 1.0 : 0;
  const sway = moving ? swing * 0.7 : 0;
  const feetY = f.y + 13;
  const sx = f.x - W / 2 + sway;
  const sy = feetY - H + bob;
  // Os PNGs base olham para a ESQUERDA. O espelhamento acontece quando o
  // lutador está virado para a direita (cos > 0); antes ficava invertido.
  const flip = Math.cos(f.facingAngle) > 0.05;

  const iw = img.naturalWidth || img.width || 256;
  const ih = img.naturalHeight || img.height || 256;
  const hipSrc = Math.round(ih * 0.60);
  const legSh = ih - hipSrc;
  const topH = H * (hipSrc / ih);
  const legH = H - topH;
  const halfW = W / 2;
  const hipY = sy + topH;
  // Alternância: cada perna levanta e gira no quadril, opostas entre si.
  const liftL = moving ? Math.max(0, swing) * 2.2 : 0;
  const liftR = moving ? Math.max(0, -swing) * 2.2 : 0;
  const rotL = moving ? swing * 0.16 : 0;
  const rotR = moving ? -swing * 0.16 : 0;

  ctx.save();
  if (f.phantomActive || (f.characterId === 'kuro' && f.phantomTimer > 0)) {
    ctx.globalAlpha = 0.5 + Math.sin(nowT * 18) * 0.18;
  }
  if (f.invulnTimer > 0 && Math.floor(nowT * 16) % 2 === 0) ctx.globalAlpha *= 0.5;
  // Aura das skins épicas/douradas (atrás do sprite, sem custo por frame).
  if (skinDef && skinDef.aura) {
    ctx.save();
    ctx.globalAlpha = 0.22 + Math.sin(nowT * 3.2 + seed) * 0.08;
    ctx.fillStyle = skinDef.aura;
    ctx.beginPath(); ctx.ellipse(f.x, f.y - H * 0.32, W * 0.62, H * 0.72, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  if (flip) { ctx.translate(f.x * 2, 0); ctx.scale(-1, 1); }
  // Tronco/cabeça (parte superior)
  ctx.drawImage(img, 0, 0, iw, hipSrc, sx, sy, W, topH + 1);
  // Perna esquerda — gira no quadril (pivô no topo da perna)
  ctx.save();
  ctx.translate(sx + W * 0.25, hipY);
  ctx.rotate(rotL);
  ctx.drawImage(img, 0, hipSrc - 1, iw * 0.5, legSh + 1, -halfW / 2, -1 - liftL, halfW, legH + 1);
  ctx.restore();
  // Perna direita
  ctx.save();
  ctx.translate(sx + W * 0.75, hipY);
  ctx.rotate(rotR);
  ctx.drawImage(img, iw * 0.5, hipSrc - 1, iw * 0.5, legSh + 1, -halfW / 2, -1 - liftR, halfW, legH + 1);
  ctx.restore();
  ctx.restore();

  // Topo do sprite (para a placa de nome acompanhar a nova altura da cabeça)
  f._labelY = sy;
  // Escudo do Volt (bolha em volta do corpo, não é o círculo antigo do chão)
  if (f.voltShield) {
    ctx.save(); ctx.globalAlpha = 0.28 + Math.sin(nowT * 8) * 0.15;
    ctx.strokeStyle = 'rgba(59,130,246,0.85)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(f.x, f.y - H * 0.28, W * 0.5, H * 0.52, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  return true;
}

// Renderiza um personagem no Canvas usando SPRITE PNG (com fallback procedural)
// Chamado de dentro de drawFighters
function drawCharacterBody(f, charData) {
  const c = charData || fighterCharacter(f);
  // --- Detecção de movimento por deslocamento real (1x por frame) ---
  const px = f._animLX, py = f._animLY;
  let dist = (px == null || py == null) ? 0 : Math.hypot(f.x - px, f.y - py);
  if (dist > 40) dist = 0; // teleporte/reposição não conta como passo
  f._animLX = f.x; f._animLY = f.y;
  f._animDist = dist;
  f._animMoving = dist > 0.06;
  if (f._animMoving) f._walkPhase = ((f._walkPhase || 0) + dist * 0.085) % (Math.PI * 2);
  else if (!f._walkPhase) f._walkPhase = 0;
  // Tenta renderizar o sprite PNG primeiro
  if (drawCharSprite(f, c.id)) return;
  // Fallback: personagem geométrico estilizado
  const ang = f.facingAngle;
  const cosA = Math.cos(ang), sinA = Math.sin(ang);
  const moving = !!f._animMoving;
  const step = moving ? Math.sin((f._walkPhase || 0) + f.id.length) * 2.8 : 0;
  const pulse = 1 + Math.sin(nowT * 12 + f.id.length) * 0.06;
  const alpha = (f.invulnTimer > 0 && Math.floor(nowT * 16) % 2 === 0) ? 0.55 : 1;

  ctx.save(); ctx.globalAlpha = alpha;

  // (a sombra do chão é desenhada uma única vez por drawFighterGround)

  // Corpo (tronco) — desenhado como um retângulo arredondado na direção do personagem
  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.rotate(ang);
  const bw = c.bodyW * pulse, bh = c.bodyH * pulse;
  // Tronco principal
  const bodyGrad = radialCachedGrad('ch|' + c.id + '|' + c.color, 0, -bh * 0.3, 4, 0, 0, bw * 1.4,
    [[0, c.color], [0.5, shadeColor(c.color, -30)], [1, '#0b1220']]);
  ctx.fillStyle = bodyGrad;
  rr(-bw * 0.45, -bh * 0.4, bw * 0.9, bh * 0.8, 5); ctx.fill();

  // Cinturão/munhão
  ctx.fillStyle = shadeColor(c.color, -55);
  ctx.fillRect(-bw * 0.48, bh * 0.25, bw * 0.96, 3);

  // Braços (articulados)
  ctx.strokeStyle = shadeColor(c.color, -20);
  ctx.lineWidth = 2.6;
  // Braço esquerdo (atrás, mais escuro)
  ctx.beginPath();
  ctx.moveTo(-bw * 0.4 + cosA * 2, -bh * 0.28);
  ctx.lineTo(-bw * 0.5 - sinA * 2, bh * 0.12);
  ctx.stroke();
  // Braço direito (frente)
  ctx.strokeStyle = c.color;
  ctx.beginPath();
  ctx.moveTo(bw * 0.4 + cosA * 2, -bh * 0.28);
  ctx.lineTo(bw * 0.5 + sinA * 2, bh * 0.12);
  ctx.stroke();

  // Cabeça (capacete)
  const cx = cosA * (bh * 0.38), cy = -bh * 0.38;
  ctx.fillStyle = '#0f172a';
  ctx.beginPath(); ctx.arc(cx, cy, c.headR * pulse, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = c.color;
  ctx.beginPath(); ctx.arc(cx, cy, c.headR * pulse * 0.82, 0, Math.PI * 2); ctx.fill();
  // Visor (brilho direcional)
  ctx.save();
  if (QUALITY.glow) { ctx.shadowColor = c.visor; ctx.shadowBlur = 6; }
  ctx.fillStyle = c.visor;
  ctx.beginPath();
  ctx.arc(cx + cosA * 3.2, cy + sinA * 3.2, c.headR * 0.55, ang - 0.9, ang + 0.9);
  ctx.fill();
  ctx.restore();
  // Antena/orelha robótica para o Volt (diferenciação)
  if (c.id === 'volt') {
    ctx.strokeStyle = '#60a5fa'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(cx + cosA * 2 - sinA * 4, cy - c.headR * 1.1); ctx.lineTo(cx - sinA * 2, cy - c.headR * 0.4); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx - sinA * 2, cy - c.headR * 1.3, 2.2, 0, Math.PI * 2); ctx.fillStyle = '#93c5f9'; ctx.fill();
  }
  // Chifres para Brutus
  if (c.id === 'brutus') {
    ctx.strokeStyle = '#a78bfa'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(cx + cosA * 3 - sinA * 4, cy - c.headR * 0.9); ctx.lineTo(cx + cosA * 5 - sinA * 6, cy - c.headR * 1.4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - cosA * 3 - sinA * 4, cy - c.headR * 0.9); ctx.lineTo(cx - cosA * 5 - sinA * 6, cy - c.headR * 1.4); ctx.stroke();
  }
  // Orelhas pontudas para Clara
  if (c.id === 'clara') {
    ctx.fillStyle = c.visor;
    ctx.beginPath(); ctx.ellipse(cx + cosA * 2 - sinA * 3.5, cy - c.headR * 0.6, 2.2, 3.8, ang - 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx - cosA * 2 - sinA * 3.5, cy - c.headR * 0.6, 2.2, 3.8, ang + 0.3, 0, Math.PI * 2); ctx.fill();
  }

  // Pernas com passo animado
  ctx.strokeStyle = shadeColor(c.color, -55);
  ctx.lineWidth = 3;
  const legSw = Math.sin(nowT * 18 + f.id.length) * 1.6;
  ctx.beginPath();
  ctx.moveTo(-bw * 0.22, bh * 0.3);
  ctx.lineTo(-bw * 0.22 + legSw, bh * 0.62 + step);
  ctx.lineWidth = 3.8; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(bw * 0.22, bh * 0.3);
  ctx.lineTo(bw * 0.22 - legSw, bh * 0.62 - step);
  ctx.lineWidth = 3.8; ctx.stroke();

  // Botas
  ctx.fillStyle = shadeColor(c.accent || c.color, -70);
  ctx.beginPath(); ctx.ellipse(-bw * 0.22 + legSw, bh * 0.62 + step, 3.6, 2.8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(bw * 0.22 - legSw, bh * 0.62 - step, 3.6, 2.8, 0, 0, Math.PI * 2); ctx.fill();

  ctx.restore();

  // Mochila de bombas
  const mx = f.x + Math.cos(ang + Math.PI) * (PLAYER_RADIUS * 0.55);
  const my = f.y + Math.sin(ang + Math.PI) * (PLAYER_RADIUS * 0.55);
  ctx.fillStyle = '#0f172a';
  ctx.beginPath(); ctx.arc(mx, my, 5.6 * pulse, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = c.accent; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(mx, my, 5.6 * pulse, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#f97316';
  ctx.beginPath(); ctx.arc(mx, my + 1, 2.4, 0, Math.PI * 2); ctx.fill();

  // Indicador de chão do time é desenhado por drawFighters (antes do sprite);
  // aqui não desenhamos mais o círculo antigo na cintura.
  f._labelY = f.y - PLAYER_RADIUS - 4;

  ctx.restore();
}

// Função de efeito visual de escudo de equipe (sem dano)
function drawTeamShieldEffect(f) {
  if (!f || f.shieldPoof && f.shieldPoof > 0) {
    const t = f.shieldPoof || 0;
    ctx.save(); ctx.globalAlpha = Math.min(0.6, t * 2);
    ctx.strokeStyle = f.team === 1 ? 'rgba(52,211,153,0.7)' : 'rgba(248,113,113,0.7)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(f.x, f.y, PLAYER_RADIUS + 8, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(f.x, f.y, PLAYER_RADIUS + 16, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    if (f.shieldPoof > 0) f.shieldPoof = Math.max(0, f.shieldPoof - 0.04);
  }
}
