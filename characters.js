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
  img.src = `assets/characters/${id}.png?v=119`;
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
   SKINS POR PERSONAGEM — 4 visuais para cada um dos 6 personagens.
   O sprite base é tingido UMA vez em um canvas offscreen
   (CharacterSkinRenderer); o loop de render só faz drawImage.
   ========================================================================= */
const CHAR_SKIN_VARIANTS = {
  kuro: [
    { id: 'default', name: 'Ninja Clássico', desc: 'O traje original do ninja.', rarity: 'starter', price: 0, body: '#e63946', visor: '#a8d8ea', accent: '#1a1a2e', filter: '' },
    { id: 'shadow', name: 'Sombra Obsidiana', desc: 'Tinta negra e olhos de brasa.', rarity: 'rare', price: 1500, body: '#312e81', visor: '#c7d2fe', accent: '#0f172a', filter: 'brightness(0.62) saturate(0.65) hue-rotate(205deg)' },
    { id: 'gold', name: 'Shogun Dourado', desc: 'Armadura de shogun banhada a ouro.', rarity: 'epic', price: 3500, body: '#fbbf24', visor: '#fffbeb', accent: '#b45309', filter: 'sepia(0.5) saturate(1.9) hue-rotate(355deg) brightness(1.12)', aura: '#fbbf24' },
    { id: 'spectral', name: 'Fantasma Carmesim', desc: 'Um espírito vingativo em chamas.', rarity: 'legendary', price: 8000, body: '#fb7185', visor: '#ffe4e6', accent: '#9f1239', filter: 'hue-rotate(320deg) saturate(1.8) brightness(1.18)', aura: '#fb7185' }
  ],
  volt: [
    { id: 'default', name: 'Unidade 01', desc: 'O robô de fábrica.', rarity: 'starter', price: 0, body: '#3b82f6', visor: '#93c5f9', accent: '#1e3a5f', filter: '' },
    { id: 'nuclear', name: 'Volt Nuclear', desc: 'Reator verde em estado crítico.', rarity: 'rare', price: 1500, body: '#a3e635', visor: '#ecfccb', accent: '#365314', filter: 'hue-rotate(65deg) saturate(1.6) brightness(1.08)', aura: '#a3e635' },
    { id: 'gold', name: 'Mecha Dourado', desc: 'Chassi de ouro maciço.', rarity: 'epic', price: 3500, body: '#fbbf24', visor: '#fffbeb', accent: '#92400e', filter: 'sepia(0.6) saturate(2) hue-rotate(5deg) brightness(1.1)', aura: '#fbbf24' },
    { id: 'ice', name: 'Protótipo Glacial', desc: 'Resfriamento criogênico extremo.', rarity: 'legendary', price: 8000, body: '#7dd3fc', visor: '#f0f9ff', accent: '#0369a1', filter: 'hue-rotate(165deg) saturate(1.35) brightness(1.16)', aura: '#7dd3fc' }
  ],
  rex: [
    { id: 'default', name: 'Capitão Clássico', desc: 'O pirata demolidor de sempre.', rarity: 'starter', price: 0, body: '#f97316', visor: '#fbbf24', accent: '#7c2d12', filter: '' },
    { id: 'corsair', name: 'Barba Negra', desc: 'Terror dos sete mares.', rarity: 'rare', price: 1500, body: '#dc2626', visor: '#fecaca', accent: '#450a0a', filter: 'brightness(0.72) saturate(1.35) hue-rotate(345deg)' },
    { id: 'ghost', name: 'Pirata Fantasma', desc: 'Navega em névoa espectral.', rarity: 'epic', price: 3500, body: '#67e8f9', visor: '#ecfeff', accent: '#164e63', filter: 'hue-rotate(160deg) saturate(0.7) brightness(1.22)', aura: '#67e8f9' },
    { id: 'admiral', name: 'Almirante Real', desc: 'Comanda a frota com punho de ouro.', rarity: 'legendary', price: 8000, body: '#fbbf24', visor: '#fffbeb', accent: '#1e3a8a', filter: 'sepia(0.55) saturate(1.7) hue-rotate(10deg) brightness(1.14)', aura: '#fbbf24' }
  ],
  clara: [
    { id: 'default', name: 'Resgate Rosa', desc: 'A médica de campo da arena.', rarity: 'starter', price: 0, body: '#f472b6', visor: '#fdf2f8', accent: '#9d174d', filter: '' },
    { id: 'angel', name: 'Anjo Dourado', desc: 'Asas de luz e bisturi sagrado.', rarity: 'rare', price: 1500, body: '#fbbf24', visor: '#fffbeb', accent: '#b45309', filter: 'sepia(0.5) saturate(1.8) hue-rotate(350deg) brightness(1.16)', aura: '#fde68a' },
    { id: 'ruby', name: 'Valquíria Rubi', desc: 'Guerreira de armadura vermelha.', rarity: 'epic', price: 3500, body: '#f43f5e', visor: '#ffe4e6', accent: '#881337', filter: 'saturate(1.9) hue-rotate(340deg) brightness(0.95)', aura: '#f43f5e' },
    { id: 'star', name: 'Estrela Cósmica', desc: 'Poeira de estrelas na armadura.', rarity: 'legendary', price: 8000, body: '#a78bfa', visor: '#f5f3ff', accent: '#4c1d95', filter: 'hue-rotate(250deg) saturate(1.5) brightness(1.18)', aura: '#a78bfa' }
  ],
  flashy: [
    { id: 'default', name: 'Corredor Verde', desc: 'Velocidade em estado puro.', rarity: 'starter', price: 0, body: '#34d399', visor: '#d1fae5', accent: '#047857', filter: '' },
    { id: 'bolt', name: 'Relâmpago Dourado', desc: 'Deixa um rastro de ouro pelo chão.', rarity: 'rare', price: 1500, body: '#facc15', visor: '#fefce8', accent: '#a16207', filter: 'sepia(0.45) saturate(1.9) hue-rotate(5deg) brightness(1.12)', aura: '#facc15' },
    { id: 'turbo', name: 'Turbo Azul', desc: 'Turbina azul sempre no limite.', rarity: 'epic', price: 3500, body: '#3b82f6', visor: '#dbeafe', accent: '#1e3a8a', filter: 'hue-rotate(150deg) saturate(1.5) brightness(1.12)', aura: '#60a5fa' },
    { id: 'crimson', name: 'Fúria Escarlate', desc: 'Vermelho de tanto acelerar.', rarity: 'legendary', price: 8000, body: '#ef4444', visor: '#fee2e2', accent: '#7f1d1d', filter: 'hue-rotate(330deg) saturate(1.8) brightness(1.05)', aura: '#ef4444' }
  ],
  brutus: [
    { id: 'default', name: 'Traje Orbital', desc: 'O brutamontes astronauta.', rarity: 'starter', price: 0, body: '#94a3b8', visor: '#e2e8f0', accent: '#334155', filter: '' },
    { id: 'gold', name: 'Cosmonauta Dourado', desc: 'Traje espacial de ouro reluzente.', rarity: 'rare', price: 1500, body: '#fbbf24', visor: '#fffbeb', accent: '#92400e', filter: 'sepia(0.55) saturate(1.9) hue-rotate(5deg) brightness(1.15)', aura: '#fbbf24' },
    { id: 'titan', name: 'Titã de Titânio', desc: 'Blindagem que ri de explosões.', rarity: 'epic', price: 3500, body: '#64748b', visor: '#f1f5f9', accent: '#0f172a', filter: 'saturate(0.6) brightness(1.1) contrast(1.25)', aura: '#94a3b8' },
    { id: 'arctic', name: 'Explorador Ártico', desc: 'Sobreviveu ao inverno orbital.', rarity: 'legendary', price: 8000, body: '#7dd3fc', visor: '#f0f9ff', accent: '#075985', filter: 'hue-rotate(170deg) saturate(1.25) brightness(1.2)', aura: '#bae6fd' }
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
      filter: v.filter || '', aura: v.aura || '',
      rarity: v.rarity, price: v.price, emoji: chr.emoji, style: charId,
      desc: { pt: v.desc, en: v.desc }
    });
  });
});

/* Renderer com cache: gera a variação tingida uma única vez por skin. */
const CharacterSkinRenderer = (() => {
  const cache = new Map();
  function defFor(charId, skinId) {
    const list = CHAR_SKIN_VARIANTS[charId] || [];
    const variant = String(skinId || '').replace(charId + '_', '') || 'default';
    return list.find(v => v.id === variant) || list[0] || null;
  }
  function build(charId, skinId) {
    const base = CHAR_SPRITES[charId];
    if (!base || !base.loaded) return null;
    const def = defFor(charId, skinId);
    if (!def) return null;
    const key = charId + '_' + def.id;
    if (cache.has(key)) return cache.get(key);
    // Sem filtro: usa o sprite original (zero cópia).
    if (!def.filter) { cache.set(key, base); return base; }
    const w = base.naturalWidth || base.width || 256;
    const h = base.naturalHeight || base.height || 256;
    const off = document.createElement('canvas');
    off.width = w; off.height = h;
    const g = off.getContext('2d');
    g.filter = def.filter;
    g.drawImage(base, 0, 0, w, h);
    g.filter = 'none';
    cache.set(key, off);
    return off;
  }
  return {
    def: defFor,
    get: build,
    invalidate() { cache.clear(); }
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
  const flip = Math.cos(f.facingAngle) < 0;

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
