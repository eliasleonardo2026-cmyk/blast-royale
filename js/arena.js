/* ========================================================================
   6. DOM REFERENCES & GAME STATE
   ======================================================================== */
const canvas = document.getElementById('gameCanvas');
let ctx = canvas.getContext('2d');
const radarCanvas = document.getElementById('radarCanvas');
const rctx = radarCanvas.getContext('2d');

const UI = {
  hud: document.getElementById('hudLayer'),
  startScreen: document.getElementById('startScreen'),
  endModal: document.getElementById('endModal'),
  hearts: document.getElementById('hudHearts'),
  alive: document.getElementById('hudAlive'),
  time: document.getElementById('hudTime'),
  stormTimer: document.getElementById('hudStormTimer'),
  kills: document.getElementById('hudKills'),
  statBombs: document.getElementById('statBombs'),
  statRange: document.getElementById('statRange'),
  statSpeed: document.getElementById('statSpeed'),
  shieldPill: document.getElementById('statShieldPill'),
  stealthBadge: document.getElementById('stealthBadge'),
  stormChip: document.getElementById('hudStormChip'),
  hazardChip: document.getElementById('hudHazardChip'),
  hazardIcon: document.getElementById('hudHazardIcon'),
  hazardText: document.getElementById('hudHazardText'),
  stormBanner: document.getElementById('stormBanner'),
  airdropBanner: document.getElementById('airdropBanner'),
  killFeed: document.getElementById('killFeed'),
  dashFill: document.getElementById('dashCooldownFill'),
  bombFill: document.getElementById('bombCooldownFill'),
  btnBombEl: document.getElementById('btnBomb'),
  tacticalIcon: document.getElementById('tacticalIcon'),
  tacticalLabel: document.getElementById('tacticalLabel'),
  tacticalAmmo: document.getElementById('tacticalAmmoBadge'),
  btnTactical: document.getElementById('btnTactical'),
  btnPower: document.getElementById('btnPower'),
  powerFill: document.getElementById('powerCooldownFill'),
  powerIcon: document.getElementById('powerIcon'),
  powerLabel: document.getElementById('powerLabel'),
  powerBadge: document.getElementById('powerBadge'),
  btnPlayAgain: document.getElementById('btnPlayAgain'),
  hudP2: document.getElementById('hudP2'),
  hudP2Hearts: document.getElementById('hudP2Hearts'),
  hudP2Bombs: document.getElementById('hudP2Bombs'),
  hudP2Range: document.getElementById('hudP2Range'),
  hudP2Tactical: document.getElementById('hudP2Tactical'),
  hintText: document.getElementById('hintText'),
  // nameInput removido do lobby (nick vem exclusivamente do Perfil)
  joyContainer: document.getElementById('floatingJoystickContainer'),
  joyBase: document.getElementById('joystickBase'),
  joyKnob: document.getElementById('joystickKnob'),
  endTrophy: document.getElementById('endTrophy'),
  endRank: document.getElementById('endRankBadge'),
  endTitle: document.getElementById('endTitle'),
  endSub: document.getElementById('endSubtitle'),
  endKills: document.getElementById('endKillsVal'),
  endTime: document.getElementById('endTimeVal'),
  pauseModal: document.getElementById('pauseModal'),
  pauseSubtitle: document.getElementById('pauseSubtitle')
};

let grid = [];
let fighters = [];
let bombs = [];
let explosions = [];
let powerups = [];
let particles = [];
/* Rastros de chão dos cosméticos (~1,2s de vida). Gerados a partir das
   posições sincronizadas, então host e convidado veem o mesmo caminho. */
let trails = [];
const TRAIL_LIFE = 1.2;
let floatingLabels = [];
let portals = [];
let safeSpawnSet = new Set();
let activeAirdrop = null;
let cryoTiles = new Map();
let smokeZones = [];
let bombSeq = 0;
let explosionSeq = 0;
let gridRev = 0;
let nowT = 0;

function markGridDirty() { gridRev++; }

const match = {
  running: false, demoMode: true, ended: false, paused: false,
  mode: 'SOLO', mapId: 'NEON', theme: null,
  netRole: null, myControl: 'p1', localControls: ['p1'],
  elapsedTime: 0, safeRing: 1, stormInterval: 25, stormTimer: 25, stormTick: 0,
  stormWarning: false, warningDuration: 4.5, airdropTimer: 20,
  shake: 0, shakeEnabled: true, humanRank: 12, demoRestart: 0, hitFlash: 0, hitStop: 0, lastDeath: null,
  // Fase 2 (hype de combate): cadeia de abates recentes, punch de câmera e
  // controle dos anúncios de FINAL 2.
  killChain: [], lastKillsSeen: 0, lastAnnouncedChain: 0, zoomPunch: 0, finalTwoShown: false, lastAliveSeen: 16,
  controlsLocked: false, serverCounting: false, localCountdownEndsAt: 0,
  aliveCount: null, totalPlayers: null, totalCollapse: false, timeLimit: 210, rankedResult: null, rankedPending: false, matchId: '',
  humanSurvived: null, eventMode: false, eventGoldSpawned: false, suddenDeath: false
};

const cam = { x: WORLD_PX / 2, y: WORLD_PX / 2, zoom: 1 };
let viewW = window.innerWidth;
let viewH = window.innerHeight;
let dpr = 1;

function isOnlineMode(m) { const c = MODE_CONFIG[m]; return !!(c && c.online); }
function isHumanDevice(d) { return typeof d === 'string' && /^p\d+$/.test(d); }
function myOnlineDevice() {
  const idx = (typeof netServer !== 'undefined' && netServer && netServer.playerIndex != null) ? netServer.playerIndex : 0;
  return 'p' + (idx + 1);
}
function deviceOfIndex(i) { return 'p' + (i + 1); }
function teamForFighter(i, cap) { const half = Math.floor((cap || 2) / 2); return i < half ? 1 : 2; }

function getHuman() { return fighterForControl('p1') || fighters.find(f => f.isHuman) || null; }
function getHumans() { return fighters.filter(f => f.isHuman); }
function controlOf(device) {
  if (!isHumanDevice(device)) return null;
  // Online: cada jogador controla exatamente UM lutador (o seu).
  if (match.netRole === 'guest') return device === myOnlineDevice() ? 'p1' : null;
  if (match.netRole === 'host') return device === 'p1' ? 'p1' : null;
  // Offline/local: p1 e p2 são controláveis (modo LOCAL 2P usa 2 controles).
  if (device === 'p1') return 'p1';
  if (device === 'p2') return 'p2';
  return null;
}
function isLocalControl(slot) { return match.localControls.includes(slot); }
function fighterForControl(slot) { return fighters.find(f => controlOf(f.device) === slot) || null; }
function isMyFighter(f) { return !!f && f === getHuman(); }
function aliveCount() { return fighters.reduce((n, f) => n + (f.alive ? 1 : 0), 0); }

/* ========================================================================
   7. MAPS & ARENA GENERATION
   ======================================================================== */
const MAPS = [
  { id: 'NEON', name: 'Neon Grid', emoji: '🌐', accent: '#38bdf8', floor: ['#101a2c', '#0d1524'], layout: 'pillars', crate: 0.5, bush: 0.55, bushBand: true, deco: 'circuit', ground: 'circuit', props: 'conduit', pillarStyle: 'tech', crateStyle: 'neon', bushStyle: 'leaf', ambience: 'spark', border: 'tech', glow: 'rgba(56,189,248,0.12)', pillar: ['#1e293b', '#334155', '#475569'] },
  { id: 'DUNES', name: 'Dunas', emoji: '🏜️', accent: '#fbbf24', floor: ['#241a12', '#1d150f'], layout: 'open', crate: 0.4, bush: 0.7, bushBand: true, deco: 'sand', ground: 'sand', props: 'desert', pillarStyle: 'sandstone', crateStyle: 'wood', bushStyle: 'dry', ambience: 'sand', border: 'sand', glow: 'rgba(251,191,36,0.09)', pillar: ['#3f2d1e', '#5b422b', '#8a6135'] },
  { id: 'FROST', name: 'Geleira', emoji: '❄️', accent: '#67e8f9', floor: ['#0f2027', '#0b1a20'], layout: 'maze', crate: 0.48, bush: 0.4, bushBand: false, deco: 'ice', ground: 'ice', props: 'ice', pillarStyle: 'ice', crateStyle: 'ice', bushStyle: 'snow', ambience: 'snow', border: 'ice', hazard: 'ice', glow: 'rgba(103,232,249,0.10)', pillar: ['#1b3a44', '#2c5a68', '#7dd3fc'] },
  { id: 'EMBER', name: 'Vulcão', emoji: '🌋', accent: '#fb7185', floor: ['#201016', '#180b10'], layout: 'blocks', crate: 0.55, bush: 0.3, bushBand: false, deco: 'lava', ground: 'lava', props: 'volcano', pillarStyle: 'obsidian', crateStyle: 'obsidian', bushStyle: 'charred', ambience: 'ember', border: 'lava', hazard: 'lava', glow: 'rgba(251,113,133,0.11)', pillar: ['#30141c', '#4a1e28', '#9f1239'] },
  { id: 'JUNGLE', name: 'Selva', emoji: '🌿', accent: '#34d399', floor: ['#0d1f16', '#0a1811'], layout: 'islands', crate: 0.34, bush: 0.75, bushBand: true, deco: 'leaf', ground: 'leaf', props: 'forest', pillarStyle: 'tree', crateStyle: 'bamboo', bushStyle: 'jungle', ambience: 'firefly', border: 'jungle', glow: 'rgba(52,211,153,0.10)', pillar: ['#1f3a2a', '#2f5238', '#4ade80'] },
  { id: 'SAKURA', name: 'Sakura', emoji: '🌸', accent: '#f9a8d4', floor: ['#201426', '#180f1e'], layout: 'ring', crate: 0.44, bush: 0.3, bushBand: false, deco: 'petal', ground: 'petal', props: 'shrine', pillarStyle: 'lantern', crateStyle: 'wood', bushStyle: 'blossom', ambience: 'petal', border: 'shrine', glow: 'rgba(249,168,212,0.13)', pillar: ['#3b2347', '#553166', '#e9a8d0'] },
  { id: 'METRO', name: 'Metrópole', emoji: '🏙️', accent: '#a78bfa', floor: ['#14121f', '#0f0d18'], layout: 'cross', crate: 0.5, bush: 0.35, bushBand: true, deco: 'circuit', ground: 'asphalt', props: 'city', pillarStyle: 'building', crateStyle: 'metal', bushStyle: 'citybush', ambience: 'rain', border: 'concrete', glow: 'rgba(167,139,250,0.13)', pillar: ['#231f38', '#332c52', '#8b7bd8'] },
  { id: 'PORTO', name: 'Porto', emoji: '⚓', accent: '#2dd4bf', floor: ['#101c22', '#0c151a'], layout: 'islands', crate: 0.46, bush: 0.3, bushBand: false, deco: 'plank', ground: 'plank', props: 'harbor', pillarStyle: 'container', crateStyle: 'dock', bushStyle: 'reed', ambience: 'spray', border: 'water', hazard: 'water', glow: 'rgba(45,212,191,0.10)', pillar: ['#1c3b3f', '#2c5a5c', '#5eead4'] },
  { id: 'ORBIT', name: 'Estação', emoji: '🛰️', accent: '#c084fc', floor: ['#12131f', '#0d0e18'], layout: 'ring', crate: 0.5, bush: 0.24, bushBand: false, deco: 'panel', ground: 'panel', props: 'orbit', pillarStyle: 'bulkhead', crateStyle: 'pod', bushStyle: 'vent', ambience: 'dust', border: 'space', hazard: 'lowgrav', glow: 'rgba(192,132,252,0.10)', pillar: ['#241f38', '#3a3158', '#a78bfa'] }
];

function getMap(id) { return MAPS.find(m => m.id === id) || MAPS[0]; }

/* 🎲 "Aleatório": um id especial resolvido no início de CADA partida, para o
   mapa sorteado valer a partida inteira (match.mapId vira o mapa concreto). */
const RANDOM_MAP_ID = 'RANDOM';
function mapIdLabel(id) {
  if (id === RANDOM_MAP_ID) return (currentLang === 'en' ? '🎲 Random' : '🎲 Aleatório');
  return getMap(id).name;
}
function resolveMapId(id) {
  if (id !== RANDOM_MAP_ID) return id;
  return MAPS[Math.floor(Math.random() * MAPS.length)].id;
}

/* ---- Perigos de cenário ----
   Cada mapa pode ter uma regra de terreno própria. 'ice' e 'lowgrav' valem
   para a arena inteira; 'lava' e 'water' aparecem em células determinísticas
   (hash por coordenada), então host e convidado online concordam sem enviar
   nada pela rede. No duelo 15×15 o hash usa o espelho da coordenada para
   manter a arena simétrica e justa. */
const HAZARD_INFO = {
  lava: { icon: '🌋', pt: 'LAVA QUEIMA', en: 'LAVA BURNS', warnPt: 'SAIA DA LAVA!', warnEn: 'GET OFF THE LAVA!', color: '#fb923c' },
  water: { icon: '🌊', pt: 'ÁGUA ATRASA', en: 'WATER SLOWS', color: '#2dd4bf' },
  ice: { icon: '❄️', pt: 'GELO ESCORREGA', en: 'ICE IS SLIPPERY', color: '#67e8f9' },
  lowgrav: { icon: '🛰️', pt: 'BAIXA GRAVIDADE', en: 'LOW GRAVITY', color: '#c084fc' }
};
function mapHazard() {
  const theme = match.theme || MAPS[0];
  return theme.hazard || null;
}
function hazardCellType(c, r) {
  const hz = mapHazard();
  if (hz !== 'lava' && hz !== 'water') return null;
  if (!inBounds(c, r)) return null;
  if (c <= 0 || r <= 0 || c >= GRID_SIZE - 1 || r >= GRID_SIZE - 1) return null;
  if (grid[r][c] !== CELL.FLOOR) return null;
  if (safeSpawnSet.has(`${c},${r}`)) return null;
  const cc = GRID_SIZE <= 15 ? Math.min(c, GRID_SIZE - 1 - c) : c;
  const rr = GRID_SIZE <= 15 ? Math.min(r, GRID_SIZE - 1 - r) : r;
  const h = tileHash(cc + 17, rr + 31);
  if (hz === 'lava') return h < 0.045 ? 'lava' : null;
  return h < 0.07 ? 'water' : null;
}


/* Texturas opcionais dos biomas: se o arquivo não existir, o piso procedural
   do mapa continua valendo. Elas não fazem parte do pacote, então o preload
   fica desligado por padrão para não gerar 5 erros 404 no console. Ative
   quando adicionar os arquivos em assets/maps/. */
const BIOME_TEXTURES_ENABLED = false;
/* O botão "+200 moedas" é uma ferramenta de teste. Ele só aparece em builds
   de desenvolvimento (?dev=1), para não dar moedas de graça ao jogador. */
const DEV_MODE = false;
const BIOMES = { quatro_nucleos: 'NEON', selva: 'JUNGLE', cristal: 'FROST', vulcao: 'EMBER', oasis: 'SAKURA' };
const BIOME_TEXTURE = {};
function loadBiomeTextures() {
  if (!BIOME_TEXTURES_ENABLED) return;
  Object.keys(BIOMES).forEach(key => {
    const img = new Image();
    img.onload = () => { BIOME_TEXTURE[key] = { img, ok: true }; markGridDirty(); };
    img.onerror = () => { BIOME_TEXTURE[key] = { img: null, ok: false }; };
    img.src = `assets/maps/${key}.jpg`;
  });
}
function biomeImageFor(mapId) {
  const key = Object.keys(BIOMES).find(k => BIOMES[k] === mapId);
  const entry = key ? BIOME_TEXTURE[key] : null;
  return entry && entry.ok ? entry.img : null;
}


let SPAWN_COORDS = [];
let SPAWN_P1 = { c: 0, r: 0 };
let SPAWN_P2 = { c: 0, r: 0 };
function rebuildSpawns() {
  if (GRID_SIZE <= 15) {
    SPAWN_P1 = { c: 2, r: 2 };
    SPAWN_P2 = { c: GRID_SIZE - 3, r: GRID_SIZE - 3 };
    SPAWN_COORDS = [
      { c: 2, r: 2 }, { c: GRID_SIZE - 3, r: GRID_SIZE - 3 },
      { c: GRID_SIZE - 3, r: 2 }, { c: 2, r: GRID_SIZE - 3 },
      { c: GRID_MID, r: 2 }, { c: GRID_MID, r: GRID_SIZE - 3 },
      { c: 2, r: GRID_MID }, { c: GRID_SIZE - 3, r: GRID_MID }
    ];
    return;
  }
  SPAWN_P1 = { c: GRID_MID - 7, r: GRID_MID };
  SPAWN_P2 = { c: GRID_MID + 7, r: GRID_MID };
  SPAWN_COORDS = [
    { c: 3, r: 3 }, { c: GRID_MID, r: 3 }, { c: GRID_SIZE - 4, r: 3 },
    { c: GRID_MID - 7, r: 3 }, { c: GRID_MID + 7, r: 3 },
    { c: 3, r: GRID_MID - 6 }, { c: GRID_SIZE - 4, r: GRID_MID - 6 },
    { c: GRID_MID - 7, r: GRID_MID }, { c: GRID_MID + 7, r: GRID_MID },
    { c: 3, r: GRID_MID + 6 }, { c: GRID_SIZE - 4, r: GRID_MID + 6 },
    { c: 3, r: GRID_SIZE - 4 }, { c: GRID_MID, r: GRID_SIZE - 4 }, { c: GRID_SIZE - 4, r: GRID_SIZE - 4 },
    { c: GRID_MID - 7, r: GRID_SIZE - 4 }, { c: GRID_MID + 7, r: GRID_SIZE - 4 }
  ];
  // Pontos internos usados pelo ONLINE: ficam BEM dentro do anel seguro
  // inicial (nunca colados na Zona) e são simétricos por time. Também entram
  // na lista geral para o gerador de mapa garantir piso livre ao redor.
  [1, 2, 3].forEach(per => onlineSpawnRows(per).forEach(sp => SPAWN_COORDS.push(sp)));
}

/* Spawns justos do ONLINE: time 1 à esquerda, time 2 à direita, com margem
   do anel da Zona. Antes o online reaproveitava SPAWN_COORDS[0..N] (borda do
   mapa), então os jogadores nasciam dentro da zona vermelha e tomavam dano
   assim que o anel fechava. */
function onlineSpawnRows(perTeam, gridSize, mid) {
  const g = gridSize == null ? GRID_SIZE : gridSize;
  const m = mid == null ? GRID_MID : mid;
  const off = Math.max(3, Math.min(6, Math.floor(g / 2) - 5));
  const rows = perTeam <= 1 ? [m]
    : perTeam === 2 ? [m - 3, m + 3]
    : [m - 5, m, m + 5];
  const out = [];
  rows.forEach(r => out.push({ c: m - off, r }));
  rows.forEach(r => out.push({ c: m + off, r }));
  return out;
}
function onlineSpawnCoords(cap) {
  return onlineSpawnRows(Math.max(1, Math.floor((cap || 2) / 2)));
}
function applyGridSize(n) {
  GRID_SIZE = n;
  GRID_MID = (n - 1) / 2;
  MAX_RING = Math.ceil(n / 2);
  WORLD_PX = n * TILE_SIZE;
  rebuildSpawns();
  markGridDirty();
}
rebuildSpawns();
const BFS_DIRS_4 = [[0, -1], [0, 1], [-1, 0], [1, 0]];

function floodFillFrom(start) {
  const seen = new Set([`${start.c},${start.r}`]);
  const stack = [start];
  while (stack.length) {
    const n = stack.pop();
    for (const [dc, dr] of BFS_DIRS_4) {
      const c = n.c + dc, r = n.r + dr;
      if (!inBounds(c, r)) continue;
      const k = `${c},${r}`;
      if (seen.has(k)) continue;
      const t = grid[r][c];
      if (t === CELL.CRUSHED || t === CELL.PILLAR) continue;
      seen.add(k);
      stack.push({ c, r });
    }
  }
  return seen;
}

function carveCorridor(a, b) {
  let c = a.c, r = a.r;
  while (c !== b.c) { c += Math.sign(b.c - c); if (inBounds(c, r)) grid[r][c] = CELL.FLOOR; }
  while (r !== b.r) { r += Math.sign(b.r - r); if (inBounds(c, r)) grid[r][c] = CELL.FLOOR; }
}

function buildArenaLayout(mapDef, portalSet) {
  grid = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(CELL.FLOOR));
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (r === 0 || c === 0 || r === GRID_SIZE - 1 || c === GRID_SIZE - 1) { grid[r][c] = CELL.CRUSHED; continue; }
      if (Math.abs(r - GRID_MID) <= 1 && Math.abs(c - GRID_MID) <= 1) continue;
      if (mapDef.layout === 'pillars') { if (r % 2 === 0 && c % 2 === 0) grid[r][c] = CELL.PILLAR; }
      else if (mapDef.layout === 'open') { if (r % 4 === 0 && c % 4 === 0) grid[r][c] = CELL.PILLAR; }
      else if (mapDef.layout === 'blocks') {
        if (r % 3 === 0 && c % 3 === 0) {
          grid[r][c] = CELL.PILLAR;
          if (c + 1 < GRID_SIZE - 1) grid[r][c + 1] = CELL.PILLAR;
          if (r + 1 < GRID_SIZE - 1) { grid[r + 1][c] = CELL.PILLAR; grid[r + 1][c + 1] = CELL.PILLAR; }
        }
      } else if (mapDef.layout === 'maze') { if (r % 2 === 0 && c % 2 === 0 && Math.random() < 0.4) grid[r][c] = CELL.BUSH; }
      else if (mapDef.layout === 'islands') {
        if (r % 5 === 0 && c % 5 === 0) grid[r][c] = CELL.PILLAR;
        else if ((r % 5 <= 1 && c % 5 <= 1) && !(r % 5 === 0 && c % 5 === 0) && Math.random() < 0.4) grid[r][c] = CELL.BUSH;
      } else if (mapDef.layout === 'cross') {
        const onRow = (r === GRID_MID - 3 || r === GRID_MID + 3);
        const onCol = (c === GRID_MID - 3 || c === GRID_MID + 3);
        if ((onRow || onCol) && (c + r) % 4 !== 0) grid[r][c] = CELL.PILLAR;
        if (r % 4 === 0 && c % 4 === 2) grid[r][c] = CELL.PILLAR;
      } else if (mapDef.layout === 'ring') {
        const dist = Math.hypot(c - GRID_MID, r - GRID_MID);
        const ringR = GRID_SIZE * 0.29;
        if (dist > ringR - 1 && dist < ringR + 1) {
          const ang = Math.atan2(r - GRID_MID, c - GRID_MID);
          const gap = Math.abs(Math.sin(ang * 2)) > 0.92;
          if (!gap) grid[r][c] = CELL.PILLAR;
        } else if (r % 3 === 0 && c % 3 === 0) grid[r][c] = CELL.PILLAR;
      }
    }
  }
  if (mapDef.layout === 'maze') {
    for (let r = 3; r < GRID_SIZE - 2; r += 6) {
      for (let c = 1; c < GRID_SIZE - 1; c++) {
        if (c % 6 === 0 || c % 6 === 1) continue;
        grid[r][c] = CELL.CRUSHED;
      }
    }
  }
  for (const key of [...safeSpawnSet, ...portalSet]) {
    const [c, r] = key.split(',').map(Number);
    if (!inBounds(c, r)) continue;
    if (grid[r][c] === CELL.CRUSHED || grid[r][c] === CELL.PILLAR) grid[r][c] = CELL.FLOOR;
  }
  const reach = floodFillFrom(SPAWN_P1);
  SPAWN_COORDS.forEach(sp => { if (!reach.has(`${sp.c},${sp.r}`)) carveCorridor(SPAWN_P1, sp); });
  for (let r = 1; r < GRID_SIZE - 1; r++) {
    for (let c = 1; c < GRID_SIZE - 1; c++) {
      if (grid[r][c] !== CELL.FLOOR) continue;
      const key = `${c},${r}`;
      if (safeSpawnSet.has(key) || portalSet.has(key)) continue;
      const distCenter = Math.hypot(c - GRID_MID, r - GRID_MID);
      if (distCenter < 2.5) continue;
      const bandScale = GRID_SIZE / 27;
      const inBand = distCenter >= 3.5 * bandScale && distCenter <= 7.0 * bandScale;
      const bushChance = (mapDef.bushBand ? (inBand ? mapDef.bush : mapDef.bush * 0.18) : (inBand ? mapDef.bush * 0.5 : mapDef.bush * 0.12)) * 0.4;
      if (Math.random() < bushChance) grid[r][c] = CELL.BUSH;
      else if (Math.random() < mapDef.crate) grid[r][c] = CELL.CRATE;
    }
  }
  SPAWN_COORDS.forEach(({ c, r }) => {
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
      const cc = c + dc, rr = r + dr;
      if (inBounds(cc, rr) && grid[rr][cc] === CELL.CRATE) grid[rr][cc] = CELL.FLOOR;
    }
  });
}

/* Arena 15×15 do duelo: gera só o quadrante superior-esquerdo e espelha
   nos dois eixos, garantindo simetria perfeita (inclusive nos spawns opostos). */
function buildDuelLayout(mapDef, portalSet) {
  grid = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(CELL.FLOOR));
  const mid = GRID_MID;
  const mir = (v) => GRID_SIZE - 1 - v;
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (r === 0 || c === 0 || r === GRID_SIZE - 1 || c === GRID_SIZE - 1) grid[r][c] = CELL.CRUSHED;
    }
  }
  const nearSpawn = (c, r) =>
    (Math.abs(c - SPAWN_P1.c) <= 2 && Math.abs(r - SPAWN_P1.r) <= 2) ||
    (Math.abs(c - SPAWN_P2.c) <= 2 && Math.abs(r - SPAWN_P2.r) <= 2);
  for (let r = 1; r < mid; r++) {
    for (let c = 1; c < mid; c++) {
      if (nearSpawn(c, r)) continue;
      let t = CELL.FLOOR;
      const d = Math.hypot(c - mid, r - mid);
      if (mapDef.layout === 'pillars') { if (r % 2 === 0 && c % 2 === 0) t = CELL.PILLAR; }
      else if (mapDef.layout === 'open') { if (r % 4 === 0 && c % 4 === 0) t = CELL.PILLAR; }
      else if (mapDef.layout === 'blocks') { if (r % 3 === 0 && c % 3 === 0) t = CELL.PILLAR; }
      else if (mapDef.layout === 'maze') { if (r % 2 === 0 && c % 2 === 0 && Math.random() < 0.4) t = CELL.BUSH; }
      else if (mapDef.layout === 'islands') {
        if (r % 5 === 0 && c % 5 === 0) t = CELL.PILLAR;
        else if (r % 5 <= 1 && c % 5 <= 1 && Math.random() < 0.4) t = CELL.BUSH;
      } else if (mapDef.layout === 'cross') {
        if ((r === mid - 3 || c === mid - 3) && (c + r) % 4 !== 0) t = CELL.PILLAR;
        if (r % 4 === 0 && c % 4 === 2) t = CELL.PILLAR;
      } else if (mapDef.layout === 'ring') {
        const ringR = GRID_SIZE * 0.29;
        if (d > ringR - 1 && d < ringR + 1) {
          const ang = Math.atan2(r - mid, c - mid);
          if (Math.abs(Math.sin(ang * 2)) <= 0.92) t = CELL.PILLAR;
        } else if (r % 3 === 0 && c % 3 === 0) t = CELL.PILLAR;
      }
      if (t === CELL.FLOOR && d > 2.2) {
        if (Math.random() < mapDef.bush * 0.7 * 0.4) t = CELL.BUSH;
        else if (Math.random() < mapDef.crate) t = CELL.CRATE;
      }
      grid[r][c] = t;
      grid[r][mir(c)] = t;
      grid[mir(r)][c] = t;
      grid[mir(r)][mir(c)] = t;
    }
  }
  for (const key of [...safeSpawnSet, ...portalSet]) {
    const [c, r] = key.split(',').map(Number);
    if (!inBounds(c, r)) continue;
    if (grid[r][c] === CELL.CRUSHED || grid[r][c] === CELL.PILLAR || grid[r][c] === CELL.CRATE) grid[r][c] = CELL.FLOOR;
  }
  const center = { c: mid, r: mid };
  let reach = floodFillFrom(SPAWN_P1);
  if (!reach.has(`${center.c},${center.r}`)) {
    carveCorridor(SPAWN_P1, center);
    carveCorridor(SPAWN_P2, center);
  }
  reach = floodFillFrom(SPAWN_P1);
  if (!reach.has(`${SPAWN_P2.c},${SPAWN_P2.r}`)) carveCorridor(center, SPAWN_P2);
}

/* ========================================================================
   📱 MOBILE QoL (v180): tela ACESA durante a partida (Wake Lock) + haptics
   nos momentos que importam. Tudo degrada em silêncio — iOS sem vibrate e
   navegador sem wake lock continuam jogando normal.
   ======================================================================== */
const wakeLock = { sentinel: null, want: false };
async function wakeLockRequest() {
  if (!('wakeLock' in navigator) || wakeLock.sentinel) return;
  try {
    wakeLock.sentinel = await navigator.wakeLock.request('screen');
    wakeLock.sentinel.addEventListener('release', () => { wakeLock.sentinel = null; });
  } catch (e) { /* sem suporte/permissão: segue o jogo */ }
}
function wakeLockSync() {
  const want = !!(match.running && !match.demoMode && !match.ended && document.visibilityState === 'visible');
  wakeLock.want = want;
  if (want) wakeLockRequest();
  else if (wakeLock.sentinel) {
    const s = wakeLock.sentinel;
    wakeLock.sentinel = null;
    try { s.release(); } catch (e) {}
  }
}
document.addEventListener('visibilitychange', () => wakeLockSync());

function initArena(isDemo = false, modeId = null, mapId = null) {
  if (typeof stopEliminationFlow === 'function') stopEliminationFlow();
  if (typeof stopEliminationSpectate === 'function') stopEliminationSpectate();
  hideMatchCountdown();
  lockMatchControls(false);
  match.serverCounting = false;
  match.aliveCount = null;
  match.totalPlayers = null;
  match.rankedResult = null;
  match.rankedPending = false;
  match.matchId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const cfg = MODE_CONFIG[modeId || match.mode] || MODE_CONFIG.SOLO;
  const mapDef = getMap(resolveMapId(mapId || match.mapId || 'NEON'));
  if (!isDemo) requestGameFullscreen();
  if (cfg.grid && GRID_SIZE !== cfg.grid) applyGridSize(cfg.grid);
  else if (!cfg.grid && GRID_SIZE !== 35) applyGridSize(35);
  match.mode = cfg.id; match.mapId = mapDef.id; match.theme = mapDef;
  match.demoMode = isDemo; match.running = true; match.ended = false;
  // 🎲 Regra da Semana: vale só nas partidas contra bots (nunca online/local).
  match.weeklyRule = (!isDemo && typeof isWeeklyRuleMode === 'function' && isWeeklyRuleMode(modeId))
    ? weeklyRuleNow().id : '';
  wakeLockSync();
  // Partida real começa travada até a contagem terminar. Offline roda a
  // contagem local; online espera o estado autoritativo do servidor.
  match.offlineTicket = null;
  if (!isDemo && cfg.id !== 'TUTORIAL') {
    lockMatchControls(true);
    if (!isOnlineMode(cfg.id) && !match.netRole) {
      startLocalMatchCountdown();
      try {
        const baseTicket = String(window.BLAST_SERVER || location.origin || '').replace(/\/+$/, '');
        const FTicket = window.FirebaseSync;
        fetch(baseTicket + '/api/ranked/offline/ticket', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uid: (FTicket && FTicket.uid) || '' })
        }).then(r => r.json()).then(d => {
          if (d && d.ticket) match.offlineTicket = d.ticket;
        }).catch(() => {});
      } catch (e) {}
    }
  }
  // Evento rotativo: só partidas iniciadas pelo card JOGAR EVENTO entram
  // na contagem deste ciclo de 3 horas.
  match.eventMode = !isDemo && pendingEventMatch;
  pendingEventMatch = false;
  match.eventGoldSpawned = false;
  const rotEv = match.eventMode ? currentRotatingEvent() : null;
  match.eventIndex = rotEv ? rotEv.index : -1;
  match.eventMods = rotEv ? {
    speed: rotEv.index === 1 ? 3 : 0,
    bombs: rotEv.index === 4 ? 3 : 0,
    range: rotEv.index === 4 ? 7 : 0,
    hp: rotEv.index === 6 ? 1 : 0,
    gold: rotEv.index === 2,
    doubleLoot: rotEv.index === 0,
    shortFuse: rotEv.index === 3,
    lightning: rotEv.index === 5
  } : null;
  // Voz é por partida: reaparece desligada no 1v1/Online e some no resto.
  if (window.VoiceChat) window.VoiceChat.setVisible(!isDemo && !spectate.active && (cfg.id === 'DUEL' || isOnlineMode(cfg.id)));
  match.paused = false;
  match.pausedByRotate = false;
  if (UI.pauseModal) UI.pauseModal.classList.add('hidden');
  match.demoRestart = 0; match.elapsedTime = 0; match.humanSurvived = null;
  match.safeRing = isDemo ? 0 : cfg.startRing;
  match.totalCollapse = false;
  match.timeLimit = 210;
  const stormMod = dailyEvent().mods.storm || 1;
  match.stormInterval = cfg.stormInterval * stormMod;
  match.stormTimer = (cfg.stormDelay || cfg.stormInterval) * stormMod;
  // Reset por partida: o colapso encolhe o aviso (2,5 s) e, sem reset, a
  // partida seguinte já começava com o aviso curtinho (antes era 1,2 s).
  match.warningDuration = 4.5;
  // Arena Relâmpago: queda de blocos começa aos 30s e acelera o fechamento.
  if (match.eventMods && match.eventMods.lightning) {
    match.stormTimer = 30;
    match.stormInterval = Math.min(match.stormInterval, 10);
  }
  match.stormTick = 0;
  match.stormWarning = false; match.airdropTimer = cfg.airdropTimer;
  match.shake = 0; match.hitFlash = 0; match.lastDeath = null;
  match.humanHeartsTaken = 0; match.selfKillEarly = false;
  match.suddenDeath = false;
  match.localControls = (cfg.humans >= 2 && !isOnlineMode(cfg.id)) ? ['p1', 'p2'] : ['p1'];
  match.myControl = 'p1';
  match.bracketSlot = ''; match.bracketRival = '';
  if (!isOnlineMode(cfg.id)) match.netRole = null;
  
  bombs = []; explosions = []; powerups = []; particles = []; floatingLabels = [];
  trails = [];
  cryoTiles = new Map(); activeAirdrop = null; smokeZones = [];
  bombSeq = 0; explosionSeq = 0;
  UI.killFeed.innerHTML = '';
  UI.stormBanner.classList.add('hidden');
  UI.airdropBanner.classList.add('hidden');
  
  // 🆕 HUD de times
  const hudTeams = document.getElementById('hudTeams');
  if (hudTeams) {
    if (cfg.teamMode && !isDemo) hudTeams.classList.remove('hidden');
    else hudTeams.classList.add('hidden');
  }
  
  portals = [
    { id: 'P1A', pairId: 'P1B', c: 5, r: 5, color: '#22d3ee' },
    { id: 'P1B', pairId: 'P1A', c: GRID_SIZE - 6, r: GRID_SIZE - 6, color: '#22d3ee' },
    { id: 'P2A', pairId: 'P2B', c: GRID_SIZE - 6, r: 5, color: '#e879f9' },
    { id: 'P2B', pairId: 'P2A', c: 5, r: GRID_SIZE - 6, color: '#e879f9' }
  ];
  const portalSet = new Set(portals.map(p => `${p.c},${p.r}`));
  safeSpawnSet = new Set();
  SPAWN_COORDS.forEach(sp => {
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) safeSpawnSet.add(`${sp.c + dc},${sp.r + dr}`);
  });
  if (cfg.duel) buildDuelLayout(mapDef, portalSet);
  else buildArenaLayout(mapDef, portalSet);
  markGridDirty();
  
  // 🆕 Criação de fighters COM TIMES
  fighters = [];
  const humans = [];
  const isTeamMode = cfg.teamMode;
  
  if (!isDemo) {
    const fallbackName = (I18N[currentLang] || {}).nickFallback || 'JOGADOR';
    if (isOnlineMode(cfg.id)) {
      // Online: a sala tem N humanos (2/4/6). Cada um controla um lutador;
      // times divididos pela metade (time 1 = índices 0..N/2-1). Os nomes/cos
      // dos convidados chegam pelo hello/snapshot — aqui ficam placeholders.
      const cap = cfg.humans;
      const onlineSpawns = onlineSpawnCoords(cap);
      for (let i = 0; i < cap; i++) {
        const dev = deviceOfIndex(i);
        const sp = onlineSpawns[i] || SPAWN_COORDS[i] || { c: GRID_MID, r: GRID_MID };
        const isMine = dev === myOnlineDevice();
        const name = (i === 0)
          ? ((GameState.state.profile.nick || '').trim().slice(0, 15) || fallbackName)
          : ((I18N[currentLang] || {}).onlinePlayerTmp || ('Jogador ' + (i + 1))).replace('{n}', i + 1);
        const look = i === 0 ? resolvePlayerLook() : null;
        humans.push({
          sp, name,
          color: look ? look.body : '#38bdf8',
          visor: look ? look.visor : '#e0f2fe',
          device: dev, team: teamForFighter(i, cap)
        });
      }
    } else {
      const n1 = (GameState.state.profile.nick || fallbackName).trim().slice(0, 15) || fallbackName;
      const look = resolvePlayerLook();
      humans.push({ sp: SPAWN_P1, name: n1, color: look.body, visor: look.visor, device: 'p1', team: 1 });
      if (cfg.humans >= 2) {
        const p2El = document.getElementById('player2NameInput');
        const n2 = (((p2El && p2El.value) || 'Viper-02').trim() || 'Viper-02').slice(0, 14);
        const p2Team = isTeamMode ? 1 : 2;
        const p2Saved = prefs.name2 ? String(prefs.name2).trim().slice(0, 14) : '';
        const p2Default = (I18N[currentLang] || {}).nickFallback || 'JOGADOR 2';
        humans.push({ sp: SPAWN_P2, name: (p2Saved || p2Default), color: '#38bdf8', visor: '#e0f2fe', device: 'p2', team: p2Team });
      }
    }
  }
  if (isDemo) {
    const look = resolvePlayerLook();
    const nick = (GameState.state.profile.nick || (I18N[currentLang] || {}).nickFallback || 'JOGADOR').trim().slice(0, 15);
    humans.push({ sp: SPAWN_P1, name: nick, color: look.body, visor: look.visor, device: 'p1', team: 0 });
  }
  humans.forEach(h => fighters.push(makeFighter(fighters.length, h.sp, h.name, h.color, h.visor, h.device, h.team)));
  
  const used = new Set(humans.map(h => `${h.sp.c},${h.sp.r}`));
  const botSpawns = shuffle(SPAWN_COORDS.filter(sp => !used.has(`${sp.c},${sp.r}`)));
  const botCount = cfg.duel ? (isDemo ? 2 : 1) : (isDemo ? 12 : cfg.bots);
  
  for (let i = 0; i < botCount; i++) {
    let profile = BOT_PROFILES[i % BOT_PROFILES.length];
    let sp = botSpawns[i] || { c: 3 + (i % 9) * 2, r: 3 + (i % 7) * 3 };
    let botName = profile.name;
    let botColor = profile.color;
    let botVisor = profile.visor;
    if (cfg.duel) {
      const pair = isDemo ? spectatePair : [null, duel.opponent || (I18N[currentLang] || {}).trainingBot || 'BOT TREINO'];
      botName = pair[i] || pair[1] || 'Nova';
      const look = getProfileDef(botName);
      botColor = look.body; botVisor = look.visor;
      profile = { ...botProfileFor(botName), name: botName, color: botColor, visor: botVisor };
      sp = isDemo ? [SPAWN_P1, SPAWN_P2][i] : SPAWN_P2;
    }
    
    let botTeam = 0;
    if (isTeamMode) {
      const teamSize = cfg.teamSize;
      const team1Count = fighters.filter(f => f.team === 1).length;
      const team2Count = fighters.filter(f => f.team === 2).length;
      const team1Open = team1Count < teamSize;
      const team2Open = team2Count < teamSize;
      // Distribui bots para preencher times vazios primeiro, depois o que tiver menos
      if (!team1Open && !team2Open) {
        // Times cheios: não cria mais bots além do limite (segurança)
        continue;
      }
      if (team1Open && !team2Open) botTeam = 1;
      else if (team2Open && !team1Open) botTeam = 2;
      else if (team1Count <= team2Count) botTeam = 1;
      else botTeam = 2;
    } else if (cfg.duel) {
      botTeam = isDemo ? (i === 0 ? 1 : 2) : 2;
    }
    
    const bot = makeFighter(fighters.length, sp, botName, botColor, botVisor, 'bot', botTeam, profile);
    bot.avatar = getProfileDef(botName).avatar;
    if (cfg.duel) bot.duelSide = isDemo ? i : 1;
    fighters.push(bot);
  }
  
  match.humanRank = fighters.length;
  // Fase 2: zera os controladores de hype a cada partida nova.
  match.killChain = [];
  match.lastKillsSeen = 0;
  match.lastAnnouncedChain = 0;
  match.zoomPunch = 0;
  match.finalTwoShown = false;
  match.lastAliveSeen = fighters.length;
  // Caça ao Ouro: 5 moedas douradas espalhadas pela arena a cada partida.
  if (match.eventMods && match.eventMods.gold) spawnGoldPickups(5);
  if (!isDemo) fighters.forEach(f => { f.invulnTimer = 2; });
  const localHuman = fighters.find(f => f.device === 'p1');
  if (localHuman) localHuman.avatar = GameState.state.profile.avatar;
  cam.x = WORLD_PX / 2; cam.y = WORLD_PX / 2;
  resetJoystick();
  updateHUD();
  if (cfg.duel) updateDuelHUD();

  // Chat rápido online: mostra o painel só em partidas online.
  const chatPanel = document.getElementById('hudChatQuick');
  const chatMsgs = document.getElementById('hudChatMsgs');
  const online = !!(isOnlineMode(cfg.id) || match.netRole);
  if (chatPanel) chatPanel.classList.toggle('hidden', !online);
  if (chatMsgs) chatMsgs.classList.add('hidden');
  // Chat de texto: botão só em partidas online; painel sempre começa fechado.
  const chatToggleBtn = document.getElementById('btnHudChat');
  if (chatToggleBtn) chatToggleBtn.classList.toggle('hidden', !online);
  const hudChatP = document.getElementById('hudChatPanel');
  if (hudChatP) hudChatP.classList.add('hidden');
  // 🎵 v196: música SÓ no lobby. Na partida (e na tela de resultado) fica
  // silêncio — só os SFX de jogo tocam.
  if (isDemo) MUSIC.play('menu');
  else MUSIC.stop();
  updateRotateGate();
  if (!isDemo) {
    if (match.eventMode && rotEv) {
      applyEventHud(match.eventIndex);
      showEventSplash(rotEv);
      SFX.playEventStart();
    } else {
      applyEventHud(-1);
    }
  } else {
    applyEventHud(-1);
  }
}

function makeFighter(idx, sp, name, color, visor, device = 'bot', team = 0, profile = null) {
  const isHuman = isHumanDevice(device);
  const traits = profile || BOT_PROFILES[idx % BOT_PROFILES.length];
  let skin = null;
  let bombSkinId = 'classic';
  if (device === 'p1') {
    const look = resolvePlayerLook();
    color = look.body; visor = look.visor;
    skin = getSkin(prefs.skin);
    bombSkinId = GameState.state.bombs.equipped;
  } else if (device === 'p2') {
    bombSkinId = 'dynamite';
  } else {
    bombSkinId = BOMB_SKINS[idx % BOMB_SKINS.length].id;
  }
  const tactical = isHuman ? selectedStarterTactical : TACTICAL_ORDER[idx % TACTICAL_ORDER.length];
  const evm = match.eventMods || null;
  const f = {
    id: `F_${idx}`, name, isHuman, device, team,
    characterId: (typeof getMyCharacterId === 'function' && device === 'p1') ? getMyCharacterId() : null,
    alive: true, hp: evm && evm.hp ? evm.hp : 2, maxHp: evm && evm.hp ? evm.hp : 2,
    x: (sp.c + 0.5) * TILE_SIZE, y: (sp.r + 0.5) * TILE_SIZE,
    netX: 0, netY: 0, vx: 0, vy: 0, kbX: 0, kbY: 0,
    slideX: 0, slideY: 0, lavaTime: 0, onHazard: null,
    netInX: 0, netInY: 0, netInTime: 0,
    facingAngle: Math.atan2(GRID_MID - sp.r, GRID_MID - sp.c),
    color, visor, kills: 0, skin: skin ? skin.id : null, bombSkinId,
    cosmeticSkin: device === 'p1' ? GameState.state.skins.equipped : null,
    trailId: device === 'p1' ? GameState.state.cosmetics.trails.equipped : 'none',
    explosionSkin: device === 'p1' ? GameState.state.cosmetics.explosions.equipped : 'classic',
    maxBombs: evm && evm.bombs ? evm.bombs : ((device === 'p1' && dailyEvent().mods.bombs) ? 2 : 3), activeBombs: 0,
    bombRange: evm && evm.range ? evm.range : 2, speedLevel: evm && evm.speed ? 3 : 1,
    canKick: false, shield: false,
    tacticalType: tactical, tacticalAmmo: { SHOCK: 0, CRYO: 0, C4: 0, SMOKE: 0 },
    invulnTimer: 0, invulnerableUntil: 0, dashTimer: 0, dashCooldown: 0, dashCooldownMax: 0, dashDirX: 0, dashDirY: 1,
    dashCount: 0, dashChargeLevel: 0,
    phantomTimer: 0, flashyDashTimer: 0, rexBombCounter: 0, doubleBombs: 0,
    powerCooldown: 0, powerCooldownMax: 0, shieldPoof: 0,
    portalCooldown: 0.8, inBush: false,
    ai: {
      timer: 0, targetX: null, targetY: null, stuckTimer: 0, lastX: 0, lastY: 0, pathTimer: 0, stepX: 0, stepY: 0,
      style: traits.style || 'hunter', vision: traits.vision || 760,
      aggression: traits.aggression != null ? traits.aggression : 0.8,
      reaction: traits.reaction || [0.26, 0.5], farm: traits.farm != null ? traits.farm : 0.35,
      sense: ({ hunter: 1.3, trapper: 1.45, guard: 1.55, farmer: 1.75 }[traits.style] || 1.4) + Math.random() * 0.2,
      targetId: null, targetUntil: 0, bombCd: 0, digAt: 0
    }
  };
  f.tacticalAmmo[tactical] = 3;
  // Personagem efetivo (humano escolhe na loja; bots/heróis derivam do nome).
  if (!f.characterId && typeof fighterCharacter === 'function') f.characterId = fighterCharacter(f).id;
  if (device === 'p1' && typeof GameState.skinForCharacter === 'function') {
    f.cosmeticSkin = GameState.skinForCharacter(f.characterId);
  }
  f.voltShield = f.characterId === 'volt';
  if (f.characterId === 'brutus') f.canKick = true;
  f.netX = f.x; f.netY = f.y;
  f.ai.lastX = f.x; f.ai.lastY = f.y;
  f.ai.stepX = f.x; f.ai.stepY = f.y;
  // 🎲 Regra da Semana (só offline): ajustes leves direto na criação.
  if (match.weeklyRule === 'coracao') { f.hp += 1; f.maxHp += 1; }
  else if (match.weeklyRule === 'arsenal') { f.maxBombs = Math.min(6, f.maxBombs + 1); f.bombRange = Math.min(8, f.bombRange + 1); }
  else if (match.weeklyRule === 'turbo') { f.speedLevel += 1; }
  return f;
}

/* ========================================================================
   7.1 DUELO 1v1 — SÉRIE MD3 / MD5
   ======================================================================== */
const duel = {
  active: false, best: 3, wins: [0, 0], round: 0, over: false,
  roundOver: false, roundTimer: 0, seriesWinner: null,
  opponent: null, biomeIndex: 0,
  biomeCycle: ['NEON', 'JUNGLE', 'FROST', 'EMBER', 'PORTO', 'ORBIT'],
  humanFighter: null, botFighter: null, bannerTimer: null
};
let spectatePair = ['JOGADOR 1', 'JOGADOR 2'];
const DUEL_BANNER_MS = 2600;

function isDuelRoundActive() {
  return match.mode === 'DUEL' && duel.active && !duel.over && !duel.roundOver;
}
function pickDuelOpponent() {
  const table = GameState.leagueTable().filter(r => !r.me);
  const pool = table.slice(0, 8);
  if (!pool.length) return null;
  return pool[Math.floor(Math.random() * pool.length)].name;
}
function showDuelBanner(title, score, sub) {
  const el = document.getElementById('duelBanner');
  if (!el) return;
  document.getElementById('duelBannerTitle').textContent = title || '';
  document.getElementById('duelBannerScore').textContent = score || '';
  document.getElementById('duelBannerSub').textContent = sub || '';
  el.classList.add('show');
  clearTimeout(duel.bannerTimer);
  duel.bannerTimer = setTimeout(() => el.classList.remove('show'), DUEL_BANNER_MS);
}
function updateDuelHUD() {
  const wrap = document.getElementById('hudDuel');
  if (!wrap) return;
  const visible = match.mode === 'DUEL' && duel.active && !match.demoMode && !spectate.active;
  wrap.classList.remove('hidden');
  wrap.style.display = visible ? 'flex' : 'none';
  if (!visible) return;
  const h = duel.humanFighter, b = duel.botFighter;
  const hearts = (f) => (f && f.alive ? '♥'.repeat(Math.max(1, f.hp)) : '🖤').slice(0, 3);
  const name1 = document.getElementById('duelName1');
  const name2 = document.getElementById('duelName2');
  const hearts1 = document.getElementById('duelHearts1');
  const hearts2 = document.getElementById('duelHearts2');
  const pts1 = document.getElementById('duelPts1');
  const pts2 = document.getElementById('duelPts2');
  const fmt = document.getElementById('duelFormat');
  if (name1) name1.textContent = h ? h.name.slice(0, 9) : 'P1';
  if (name2) name2.textContent = b ? b.name.slice(0, 9) : 'P2';
  if (hearts1) hearts1.textContent = hearts(h);
  if (hearts2) hearts2.textContent = hearts(b);
  if (pts1) pts1.textContent = duel.wins[0];
  if (pts2) pts2.textContent = duel.wins[1];
  if (fmt) fmt.textContent = `MD${duel.best}`;
}
function startDuelSeries(best = 3, kind = null) {
  duel.best = Number(best) === 5 ? 5 : 3;
  duel.wins = [0, 0]; duel.round = 0; duel.over = false;
  duel.roundOver = false; duel.roundTimer = 0; duel.seriesWinner = null;
  duel.biomeIndex = 0;
  duel.kind = (kind === 'league' || kind === 'bracket' || kind === 'copa') ? kind : null;
  duel.seriesTime = 0;
  duel.heartsTaken = 0;
  duel.earlySelfKill = false;
  duel.bracketId = null;
  duel.opponent = duel.forcedOpponent || pickDuelOpponent() || (I18N[currentLang] || {}).trainingBot || 'BOT TREINO';
  duel.forcedOpponent = null;
  duel.active = true;
  savePrefs({ duelBest: duel.best });
  duelStartRound();
}
function duelStartRound() {
  duel.round++;
  duel.roundOver = false;
  duel.roundTimer = 0;
  duel.seriesWinner = null;
  const biome = duel.biomeCycle[duel.biomeIndex % duel.biomeCycle.length];
  selectedMap = biome;
  initArena(false, 'DUEL', biome);
  match.stormTimer = match.stormInterval = 999;
  match.airdropTimer = 999;
  duel.humanFighter = fighters.find(f => f.device === 'p1') || fighters[0];
  duel.botFighter = fighters.find(f => f.device === 'bot' && f.team === 2) || fighters.find(f => f.device === 'bot') || fighters[1];
  const dict = I18N[currentLang] || {};
  showDuelBanner(`${dict.duelRound || 'ROUND'} ${duel.round}`, `${duel.wins[0]} × ${duel.wins[1]}`, `${duel.humanFighter.name} vs ${duel.botFighter.name}`);
  updateDuelHUD();
}
function updateDuel(dt) {
  if (!duel.active || match.mode !== 'DUEL' || duel.over || match.demoMode || !match.running) return;
  if (match.paused) return;
  if (duel.roundTimer > 0) {
    duel.roundTimer -= dt;
    if (duel.roundTimer <= 0) {
      duel.roundTimer = 0;
      if (duel.seriesWinner !== null) finishDuelSeries();
      else { duel.biomeIndex++; duelStartRound(); }
    }
    return;
  }
  if (duel.roundOver) return;
  const h = duel.humanFighter, b = duel.botFighter;
  if (!h || !b || match.elapsedTime < 1.5) return;
  if (h.alive && b.alive) return;
  const dict = I18N[currentLang] || {};
  if (!h.alive && !b.alive) {
    duel.roundOver = true;
    duel.roundTimer = 2.2;
    duel.seriesTime += match.elapsedTime;
    showDuelBanner(dict.duelRoundDraw || 'ROUND EMPATADO', `${duel.wins[0]} × ${duel.wins[1]}`, '');
    updateDuelHUD();
    return;
  }
  const winner = h.alive ? 0 : 1;
  duel.roundOver = true;
  duel.roundTimer = 2.2;
  duel.seriesTime += match.elapsedTime;
  duel.wins[winner]++;
  duel.seriesWinner = duel.wins[winner] >= Math.ceil(duel.best / 2) ? winner : null;
  const winnerName = winner === 0 ? h.name : b.name;
  SFX.playVictory();
  showDuelBanner(
    (dict.duelRoundWon || '{name} won the round!').replace('{name}', winnerName),
    `${duel.wins[0]} × ${duel.wins[1]}`,
    duel.seriesWinner !== null ? (winner === 0 ? dict.duelSeriesWon : dict.duelSeriesLost) : (dict.duelNextRound || '')
  );
  updateDuelHUD();
}
function finishDuelSeries() {
  duel.over = true;
  const winner = duel.seriesWinner;
  const dict = I18N[currentLang] || {};
  const win = winner === 0;
  showDuelBanner(
    win ? (dict.duelSeriesWon || 'SERIES WON!') : (dict.duelSeriesLost || 'SERIES LOST'),
    `${duel.wins[0]} × ${duel.wins[1]}`,
    (dict.duelSeriesSub || '{a} × {b} — {bo}').replace('{a}', duel.wins[0]).replace('{b}', duel.wins[1]).replace('{bo}', `MD${duel.best}`)
  );
  setTimeout(() => { if (duel.active && duel.over) endMatch(win, false, { duelSeries: true }); }, 900);
}

/* ========================================================================
   8. COLLISION, FX & COMBAT
   ======================================================================== */
function isTileWalkable(c, r, fighter) {
  if (!inBounds(c, r)) return false;
  const t = grid[r][c];
  if (t !== CELL.FLOOR && t !== CELL.BUSH) return false;
  for (const b of bombs) {
    if (b.exploded) continue;
    // Kuro — Passo Fantasma atravessa bombas plantadas.
    if (fighter && fighter.phantomTimer > 0) continue;
    if (b.c === c && b.r === r) {
      if (fighter && b.passThroughPlayers.has(fighter.id)) continue;
      return false;
    }
  }
  return true;
}

function canOccupyPosition(px, py, radius, fighter) {
  const minC = Math.floor((px - radius) / TILE_SIZE);
  const maxC = Math.floor((px + radius) / TILE_SIZE);
  const minR = Math.floor((py - radius) / TILE_SIZE);
  const maxR = Math.floor((py + radius) / TILE_SIZE);
  for (let r = minR; r <= maxR; r++) for (let c = minC; c <= maxC; c++) if (!isTileWalkable(c, r, fighter)) return false;
  return true;
}

function triggerShake(raw, wx = null, wy = null) {
  if (!match.shakeEnabled || settings.reduceMotion) return;
  let amt = raw;
  if (wx !== null && wy !== null) {
    const h = getHuman();
    if (!h || !h.alive) return;
    const d = Math.hypot(wx - h.x, wy - h.y);
    if (d >= 450) return;
    amt = raw * Math.max(0, 1 - d / 450);
  }
  match.shake = Math.max(match.shake, Math.min(MAX_SHAKE, amt));
}

function addFloatingLabel(text, x, y, color = '#ffffff') {
  floatingLabels.push({ text, x, y, color, life: 1.1, maxLife: 1.1 });
  // Teto rígido: um evento grande (muitas mortes juntas) não pode fazer o array
  // crescer sem limite e pesar no GC.
  if (floatingLabels.length > 60) floatingLabels.splice(0, floatingLabels.length - 60);
}

const PARTICLE_CAP = 900;

function spawnParticles(x, y, color, count = 10, speed = 140, life = 0.5) {
  let n = Math.max(1, Math.round(count * (QUALITY.particles || 1)));
  if (settings.reduceMotion) n = Math.min(n, 3);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.3 + Math.random() * 0.7);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, color, life, maxLife: life, size: 2 + Math.random() * 3 });
  }
  if (particles.length > PARTICLE_CAP) particles.splice(0, particles.length - PARTICLE_CAP);
}

function addKillFeed(killer, victim, mode) {
  if (typeof netFeedEvent === 'function') netFeedEvent(killer, victim, mode);
  renderKillFeedRow(killer ? killer.name : '', killer ? killer.color : '', victim.name, victim.color, mode);
}

function renderKillFeedRow(kN, kC, vN, vC, mode) {
  const dict = I18N[currentLang];
  const row = document.createElement('div');
  row.className = 'kill-feed-item bg-slate-950/85 border border-slate-700/70 px-2.5 py-1 rounded-full text-[10px] font-bold text-slate-200 shadow';
  const vTag = `<span style="color:${vC}">${escapeHtml(vN)}</span>`;
  if (mode === 'storm') row.innerHTML = `☢️ ${vTag} ${dict.stormEliminated}`;
  else if (mode === 'lava') row.innerHTML = `🌋 ${vTag} ${dict.lavaEliminated}`;
  else if (mode === 'airdrop') row.innerHTML = `📦 ${vTag} ${dict.airdropEliminated || (currentLang === 'en' ? 'was crushed by the airdrop' : 'foi esmagado pelo Airdrop')}`;
  else if (mode === 'self') row.innerHTML = `💥 ${vTag} ${dict.selfEliminated}`;
  else {
    const kTag = `<span style="color:${kC}">${escapeHtml(kN)}</span>`;
    row.innerHTML = `${kTag} ${dict.eliminatedBy} ${vTag}`;
  }
  UI.killFeed.appendChild(row);
  setTimeout(() => row.remove(), 3400);
  while (UI.killFeed.children.length > 4) UI.killFeed.firstChild.remove();
}

function applyPowerup(fighter, type) {
  if (type === 'BOMB') fighter.maxBombs = Math.min(6, fighter.maxBombs + 1);
  else if (type === 'RANGE') fighter.bombRange = Math.min(7, fighter.bombRange + 1);
  else if (type === 'SPEED') fighter.speedLevel = Math.min(5, fighter.speedLevel + 1);
  else if (type === 'KICK') fighter.canKick = true;
  else if (type === 'SHIELD') fighter.shield = true;
  else if (type === 'GOLD') {
    if (isMyFighter(fighter)) {
      const got = GameState.goldCrateReward();
      addFloatingLabel(got ? '+2 🪙' : 'LIMITE 🪙', fighter.x, fighter.y - 26, POWERUP_TYPES.GOLD.color);
      SFX.playPickup();
      updateHUD();
    }
    spawnParticles(fighter.x, fighter.y, POWERUP_TYPES.GOLD.color, 12, 120, 0.4);
    return;
  }
  else if (type === 'SHOCK' || type === 'CRYO' || type === 'C4') {
    fighter.tacticalAmmo[type] = Math.min(9, fighter.tacticalAmmo[type] + 2);
  }
  else if (type === 'SMOKE') {
    fighter.tacticalAmmo.SMOKE = Math.min(3, (fighter.tacticalAmmo.SMOKE || 0) + 1);
  }
  else if (type === 'DOUBLE') {
    fighter.doubleBombs = Math.min(3, (fighter.doubleBombs || 0) + 1);
  }
  // O host simula a partida; ele avisa o convidado para que o efeito
  // (som, partículas e etiqueta) também apareça do outro lado.
  if (net.role === 'host') netQueuePickup(fighter, type);
  if (isMyFighter(fighter)) {
    SFX.playPickup();
    addFloatingLabel(POWERUP_TYPES[type].label, fighter.x, fighter.y - 26, POWERUP_TYPES[type].color);
    updateHUD();
    tutorialEvent('pickup');
    // 📊 Telemetria: powerup coletado
    telemetryPowerupPicked(type);
  } else {
    // Coleta do adversário: o host também mostra o efeito; o convidado
    // recebe o mesmo efeito pelo evento de pickup no snapshot.
    spawnParticles(fighter.x, fighter.y, POWERUP_TYPES[type].color, 10, 120, 0.35);
  }
}

function damageFighter(f, amount, killer, isStorm = false, cause = null) {
  if (!f.alive || f.invulnTimer > 0) return;
  if (f.invulnerableUntil && match.elapsedTime < f.invulnerableUntil) return;
  // Mini-arena do lobby: bombas de treino não machucam ninguém.
  if (match.demoMode) {
    if (amount > 0) spawnParticles(f.x, f.y, '#fbbf24', 6, 90, 0.35);
    return;
  }
  if (killer === f && !f.isHuman) return;

  // 🆕 Friendly fire desligado em modos de time
  if (killer && f.team !== 0 && killer.team === f.team && killer !== f) {
    return;
  }

  if (match.mode === 'TUTORIAL' && tutorial.active) {
    // Bot "dormante" é intocável nos passos de aprendizado; no último passo
    // ele vira ALVO DE TREINO: continua parado, mas pode ser destruído.
    if (f.ai && f.ai.tutorialDormant && !f.ai.tutorialPractice) return;
    if (f === getHuman() && f.hp - amount <= 0) {
      f.hp = 1; f.invulnTimer = 2.2;
      spawnParticles(f.x, f.y, '#22d3ee', 14, 140, 0.4);
      addFloatingLabel(currentLang === 'en' ? 'CAREFUL!' : 'CUIDADO!', f.x, f.y - 26, '#fbbf24');
      match.hitFlash = 0.4; SFX.playHit(); triggerShake(4); updateHUD();
      return;
    }
  }

  // Escudo (item) / Blindagem do Volt: absorve 100%, quebra com efeito e
  // concede 1,5 s de invulnerabilidade para os frames seguintes da explosão.
  if ((f.shield || f.voltShield) && killer !== f && !isStorm && cause !== 'airdrop' && cause !== 'lava') {
    if (f.shield) f.shield = false;
    if (f.voltShield) f.voltShield = false;
    f.invulnerableUntil = match.elapsedTime + 1.5;
    f.invulnTimer = Math.max(f.invulnTimer, 1.5);
    spawnParticles(f.x, f.y, '#22d3ee', 18, 160, 0.45);
    addFloatingLabel('ESCUDO!', f.x, f.y - 24, '#22d3ee');
    if (f.isHuman) { SFX.playPickup(); updateHUD(); }
    return;
  }

  const hpBefore = Math.max(0, f.hp);
  f.hp -= amount;
  const heartsRemoved = Math.min(hpBefore, Math.max(0, amount));
  if (killer && killer !== f && !isStorm && isMyFighter(killer) && !f.isHuman) {
    if (match.mode === 'DUEL' && duel.active && f === duel.botFighter) duel.heartsTaken += heartsRemoved;
    else match.humanHeartsTaken = (match.humanHeartsTaken || 0) + heartsRemoved;
  }
  spawnParticles(f.x, f.y, '#f43f5e', 16, 150, 0.45);
  // Juice: número de dano + hit-stop quando o jogador leva o golpe.
  addFloatingLabel('-' + heartsRemoved, f.x, f.y - 22, f.isHuman ? '#fca5a5' : '#fda4af');
  if (f.isHuman) match.hitStop = 0.06;
  if (f.hp > 0) {
    f.invulnTimer = 2;
    addFloatingLabel('-1 ❤️', f.x, f.y - 24, '#fb7185');
    if (isMyFighter(f)) {
      match.hitFlash = 0.45;
      SFX.playHit(); triggerShake(6); updateHUD();
      haptic(28); padRumble(140, 0.5, 0.7, controlOf(f.device) || 'p1');
    }
    return;
  }
  f.hp = 0;
  eliminateFighter(f, killer, isStorm, cause);
}

function eliminateFighter(victim, killer, isStorm = false, cause = null) {
  if (!victim.alive) return;
  victim.alive = false; victim.hp = 0; victim.vx = 0; victim.vy = 0;
  victim.dying = true; victim.dyingTime = 1.5;
  victim.eliminated = true;
  // Colocação segura: quem continua vivo depois desta morte + 1.
  const aliveAfterDeath = fighters.filter(f => f.alive).length;
  const placement = aliveAfterDeath + 1;
  spawnParticles(victim.x, victim.y, victim.color, 28, 210, 0.7);
  triggerShake(6, victim.x, victim.y);
  const drops = [];
  for (let i = 3; i < victim.maxBombs; i++) drops.push('BOMB');
  for (let i = 2; i < victim.bombRange; i++) drops.push('RANGE');
  for (let i = 1; i < victim.speedLevel; i++) drops.push('SPEED');
  if (victim.canKick) drops.push('KICK');
  if (victim.shield) drops.push('SHIELD');
  TACTICAL_ORDER.forEach(t => { for (let i = 0; i < Math.min(2, victim.tacticalAmmo[t]); i++) drops.push(t); });
  const dropCount = match.weeklyRule === 'chuva' ? 12 : 6;
  shuffle(drops).slice(0, dropCount).forEach(type => {
    const ang = Math.random() * Math.PI * 2;
    const d = 10 + Math.random() * 18;
    powerups.push({ type, x: clamp(victim.x + Math.cos(ang) * d, TILE_SIZE, WORLD_PX - TILE_SIZE), y: clamp(victim.y + Math.sin(ang) * d, TILE_SIZE, WORLD_PX - TILE_SIZE), bobPhase: Math.random() * 6 });
  });
  if (!isStorm && killer && killer !== victim) { killer.kills++; addKillFeed(killer, victim, 'pvp'); }
  else if (!isStorm && killer === victim) {
    addKillFeed(null, victim, 'self');
  }
  else addKillFeed(null, victim, cause || 'storm');
  if (killer && isMyFighter(killer)) updateHUD();
  // 📊 Telemetria: morte do jogador
  if (victim.isHuman) telemetryPlayerDeath(cause || (isStorm ? 'storm' : 'pvp'));
  if (victim.isHuman) {
    match.humanRank = aliveAfterDeath + 1;
    match.humanSurvived = match.elapsedTime;
    // 📱 Derrubada do jogador: vibração curta e marcante (só fora do lobby).
    if (!match.demoMode && isMyFighter(victim)) haptic(90);
    match.lastDeath = {
      storm: !!isStorm,
      self: !isStorm && killer === victim,
      hazard: cause || null,
      killer: killer && killer !== victim ? killer.name : null
    };
    if (!isStorm && killer === victim) {
      const seriesElapsed = (match.mode === 'DUEL' && duel.active)
        ? duel.seriesTime + match.elapsedTime
        : match.elapsedTime;
      if (seriesElapsed < 10) {
        match.selfKillEarly = true;
        if (match.mode === 'DUEL' && duel.active) duel.earlySelfKill = true;
      }
    }
  }
  if (isMyFighter(victim)) {
    match.humanSurvived = match.elapsedTime;
    padRumble(320, 0.9, 0.8, controlOf(victim.device) || 'p1');
    const causeKind = cause === 'airdrop' ? 'airdrop'
      : (!isStorm && killer === victim) ? 'self'
      : (killer && !isStorm) ? 'player'
      : 'zone';
    startEliminationSequence({
      victimId: victim.id,
      victimName: victim.name,
      killerName: killer && killer !== victim ? killer.name : '',
      killerCharacterId: killer ? (killer.characterId || '') : '',
      killerSkinId: killer ? (killer.cosmeticSkin || '') : '',
      cause: causeKind,
      placement,
      totalPlayers: fighters.length,
      kills: victim.kills || 0,
      survivalTime: match.elapsedTime,
      coinsEarned: Math.max(0, Math.min(40, (placement <= 3 ? 15 : placement <= 8 ? 8 : 3) + (victim.kills || 0) * 2))
    });
    // Ao morrer contra bots, calcula a pontuação imediatamente (não precisa
    // esperar os bots terminarem a partida para gravar no servidor).
    if (!match.netRole && match.mode !== 'TUTORIAL' && match.mode !== 'DUEL' && !match.demoMode) {
      renderEndRankedLine(false);
    }
  }
}

function destroyCrate(c, r, isAirdrop) {
  grid[r][c] = CELL.FLOOR; markGridDirty();
  const wx = (c + 0.5) * TILE_SIZE, wy = (r + 0.5) * TILE_SIZE;
  spawnParticles(wx, wy, isAirdrop ? '#fbbf24' : '#d97706', 14, 140, 0.45);
  if (isAirdrop) {
    const pool = ['SHIELD', 'RANGE', 'BOMB', 'KICK', 'SHOCK', 'CRYO', 'C4'];
    for (let i = 0; i < 3; i++) {
      const type = pool[(i + Math.floor(Math.random() * pool.length)) % pool.length];
      const ang = (i / 3) * Math.PI * 2;
      powerups.push({ type, x: wx + Math.cos(ang) * 18, y: wy + Math.sin(ang) * 18, bobPhase: Math.random() * 6 });
    }
    return;
  }
  const lootMult = (dailyEvent().mods.loot || 1) * ((match.eventMods && match.eventMods.doubleLoot) ? 2 : 1);
  if (Math.random() < Math.min(0.95, 0.55 * lootMult)) {
    const roll = Math.random();
    let type = 'BOMB';
    if (roll < 0.22) type = 'BOMB';
    else if (roll < 0.42) type = 'RANGE';
    else if (roll < 0.58) type = 'SPEED';
    else if (roll < 0.68) type = 'KICK';
    else if (roll < 0.78) type = 'SHIELD';
    else if (roll < 0.86) type = 'SHOCK';
    else if (roll < 0.93) type = 'CRYO';
    else type = 'C4';
    powerups.push({ type, x: wx, y: wy, bobPhase: Math.random() * 6 });
  }
}

/* Caça ao Ouro: moedas douradas em piso livre, longe dos spawns. */
function spawnGoldPickups(count) {
  const spots = [];
  for (let r = 1; r < GRID_SIZE - 1; r++) {
    for (let c = 1; c < GRID_SIZE - 1; c++) {
      if (grid[r][c] === CELL.FLOOR || grid[r][c] === CELL.BUSH) spots.push({ c, r });
    }
  }
  shuffle(spots);
  let placed = 0;
  for (const s of spots) {
    if (placed >= count) break;
    const x = (s.c + 0.5) * TILE_SIZE, y = (s.r + 0.5) * TILE_SIZE;
    if (fighters.some(f => Math.hypot(f.x - x, f.y - y) < TILE_SIZE * 1.5)) continue;
    if (powerups.some(pu => Math.hypot(pu.x - x, pu.y - y) < TILE_SIZE * 0.6)) continue;
    powerups.push({ type: 'GOLD', x, y, bobPhase: Math.random() * 6 });
    placed++;
  }
  match.eventGoldSpawned = placed > 0;
}

/* ========================================================================
   9. BOMBS, TACTICALS & EXPLOSIONS
   ======================================================================== */
function circleOverlapsTile(x, y, c, r, radius) {
  const minX = c * TILE_SIZE, minY = r * TILE_SIZE;
  const nx = clamp(x, minX, minX + TILE_SIZE);
  const ny = clamp(y, minY, minY + TILE_SIZE);
  const dx = x - nx, dy = y - ny;
  return dx * dx + dy * dy < radius * radius;
}

function updateBombPassThrough(b) {
  if (b.exploded) return;
  const allowed = new Set();
  // O dono da bomba SEMPRE pode atravessar a própria bomba
  const owner = fighters.find(f => f.id === b.ownerId);
  if (owner && owner.alive) allowed.add(b.ownerId);
  for (const f of fighters) {
    if (!f.alive) continue;
    const fc = Math.floor(f.x / TILE_SIZE), fr = Math.floor(f.y / TILE_SIZE);
    if ((fc === b.c && fr === b.r) || circleOverlapsTile(f.x, f.y, b.c, b.r, PLAYER_RADIUS + 1.5)) allowed.add(f.id);
  }
  b.passThroughPlayers = allowed;
}

function audibilityAt(x, y) {
  const h = getHuman();
  if (!h) return 0.55;
  return clamp(1 - Math.hypot(x - h.x, y - h.y) / 900, 0, 1);
}

function placeBomb(f, type = 'NORMAL', at = null, freeSlot = false) {
  if (!f.alive || bombs.length > 70) return null;
  const { c, r } = at || worldToGrid(f.x, f.y);
  if (!inBounds(c, r)) return null;
  const tile = grid[r][c];
  if (tile !== CELL.FLOOR && tile !== CELL.BUSH) return null;
  if (bombs.some(b => !b.exploded && b.c === c && b.r === r)) return null;
  if (type === 'NORMAL' && !freeSlot && f.activeBombs >= f.maxBombs) return null;
  let heavy = false;
  if (type === 'NORMAL' && f.characterId === 'rex') {
    f.rexBombCounter = (f.rexBombCounter || 0) + 1;
    heavy = f.rexBombCounter >= 3;
    if (heavy) f.rexBombCounter = 0;
  }
  const bomb = {
    id: `B_${++bombSeq}`, type,
    x: (c + 0.5) * TILE_SIZE, y: (r + 0.5) * TILE_SIZE, c, r,
    ownerId: f.id, teamId: f.team, range: f.bombRange, skinId: f.bombSkinId || 'classic',
    blastId: f.explosionSkin || 'classic',
    fuse: type === 'SHOCK' ? 1.35 : type === 'SMOKE' ? 0.85 : type === 'CRYO' ? 1.15 : type === 'C4' ? 30 : 2.35 * (match.weeklyRule === 'relampago' ? 0.55 : 1),
    bornAt: match.elapsedTime,
    vx: 0, vy: 0, passThroughPlayers: new Set(), exploded: false, seed: Math.random() * 10,
    isHeavy: heavy
  };
  bombs.push(bomb);
  updateBombPassThrough(bomb);
  if (bomb.type === 'NORMAL') f.activeBombs++;
  if (isMyFighter(f)) SFX.playPlaceBomb();
  if (tutorial.active && f === getHuman()) tutorialEvent('bomb');
  // 📊 Telemetria: bomba colocada
  if (isMyFighter(f)) telemetryBombPlaced(f.bombRange);
  return bomb;
}

function placeBombPair(f) {
  const first = placeBomb(f, 'NORMAL');
  if (!first) return;
  if ((f.doubleBombs || 0) <= 0) return;
  const ang = f.facingAngle || 0;
  const cosA = Math.cos(ang), sinA = Math.sin(ang);
  const dc = Math.abs(cosA) >= Math.abs(sinA) ? Math.sign(cosA) : 0;
  const dr = dc === 0 ? Math.sign(sinA) : 0;
  const g = worldToGrid(f.x, f.y);
  const second = placeBomb(f, 'NORMAL', { c: g.c + dc, r: g.r + dr }, true);
  if (second) {
    f.doubleBombs--;
    if (isMyFighter(f)) addFloatingLabel('BOMBA DUPLA!', f.x, f.y - 30, '#f472b6');
  }
}

function useTactical(f) {
  if (!f.alive) return;
  const type = f.tacticalType;
  if (type === 'C4') {
    const liveC4 = bombs.filter(b => !b.exploded && b.type === 'C4' && b.ownerId === f.id);
    if (liveC4.length) {
      liveC4.forEach(b => { b.fuse = 0.01; });
      if (isMyFighter(f)) { SFX.playBeep(); addFloatingLabel('DETONAR!', f.x, f.y - 30, '#f43f5e'); }
      return;
    }
  }
  if (f.tacticalAmmo[type] <= 0) {
    if (isMyFighter(f)) addFloatingLabel('SEM MUNIÇÃO', f.x, f.y - 30, '#94a3b8');
    return;
  }
  const bomb = placeBomb(f, type);
  if (!bomb) return;
  f.tacticalAmmo[type]--;
  if (isMyFighter(f)) {
    tutorialEvent('tactical');
    if (!match.demoMode) missionProgress('tactical', 1);
    if (type === 'SHOCK') SFX.playShockwave();
    else if (type === 'CRYO') SFX.playCryo();
    else SFX.playPlaceBomb();
    updateHUD();
    // 📊 Telemetria: tática usada
    telemetryTacticalUsed(type);
  }
}

function cycleTactical(who = null) {
  const h = who || getHuman();
  if (!h || !h.alive) return;
  const idx = TACTICAL_ORDER.indexOf(h.tacticalType);
  h.tacticalType = TACTICAL_ORDER[(idx + 1) % TACTICAL_ORDER.length];
  if (isMyFighter(h)) SFX.playPickup();
  updateHUD();
}

function tryDash(f) {
  if (!f || !f.alive || f.dashCooldown > 0) return;
  // O primeiro dash deixa mais um disponível após um intervalo curto.
  f.dashCount = f.dashCount > 0 ? 0 : 1;
  doDash(f);
}

function useCharacterPower(f) {
  if (!f || !f.alive) return false;
  const chr = (typeof fighterCharacter === 'function') ? fighterCharacter(f) : null;
  const cid = f.characterId || (chr && chr.id) || '';
  if (f.powerCooldown > 0) {
    if (isMyFighter(f)) addFloatingLabel('RECARGA', f.x, f.y - 30, '#94a3b8');
    return false;
  }
  if (cid === 'kuro') {
    f.phantomTimer = 2.5;
    f.powerCooldownMax = 15; f.powerCooldown = 15;
    spawnParticles(f.x, f.y, '#a78bfa', 14, 130, 0.4);
    if (isMyFighter(f)) { SFX.playDash(); addFloatingLabel('PASSO FANTASMA', f.x, f.y - 30, '#a78bfa'); }
    return true;
  }
  if (cid === 'flashy') {
    f.flashyDashTimer = 0.35;
    const spd = 380;
    f.kbX += Math.cos(f.facingAngle) * spd;
    f.kbY += Math.sin(f.facingAngle) * spd;
    f.powerCooldownMax = 12; f.powerCooldown = 12;
    spawnParticles(f.x, f.y, '#4ade80', 14, 150, 0.35);
    if (isMyFighter(f)) { SFX.playDash(); addFloatingLabel('ARRANCADA', f.x, f.y - 30, '#4ade80'); }
    return true;
  }
  return false;
}

function doDash(f) {
  let dx = f.vx, dy = f.vy;
  const len = Math.hypot(dx, dy);
  if (len < 0.15) { dx = Math.cos(f.facingAngle); dy = Math.sin(f.facingAngle); }
  else { dx /= len; dy /= len; }
  f.dashDirX = dx; f.dashDirY = dy;
  f.dashTimer = DASH_DURATION;
  // Após o segundo dash, a recarga cresce a cada sequência completada.
  f.dashCooldownMax = f.dashCount > 0 ? DASH_CHAIN_DELAY : DASH_RECHARGE_STEP * ++f.dashChargeLevel;
  f.dashCooldown = f.dashCooldownMax;
  f.invulnTimer = Math.max(f.invulnTimer, 0.3);
  spawnParticles(f.x, f.y, '#22d3ee', 10, 140, 0.3);
  if (isMyFighter(f)) { SFX.playDash(); tutorialEvent('dash'); telemetryDashUsed(); }
}

function updateBombs(dt) {
  for (let i = bombs.length - 1; i >= 0; i--) {
    const b = bombs[i];
    if (b.exploded) { bombs.splice(i, 1); continue; }
    updateBombPassThrough(b);
    if (Math.abs(b.vx) > 4 || Math.abs(b.vy) > 4) {
      const nx = b.x + b.vx * dt, ny = b.y + b.vy * dt;
      const nc = Math.floor(nx / TILE_SIZE), nr = Math.floor(ny / TILE_SIZE);
      const tile = inBounds(nc, nr) ? grid[nr][nc] : CELL.CRUSHED;
      const free = (tile === CELL.FLOOR || tile === CELL.BUSH) && !bombs.some(o => o !== b && !o.exploded && o.c === nc && o.r === nr);
      // Distância máxima de 3 quadrados desde o ponto do chute
      const overKick = b.kickX != null && Math.hypot(nx - b.kickX, ny - b.kickY) > (b.kickMax || 3 * TILE_SIZE);
      if (free && !overKick) { b.x = nx; b.y = ny; b.c = nc; b.r = nr; }
      else { const ct = tileCenter(b.c, b.r); b.x = ct.x; b.y = ct.y; b.vx = 0; b.vy = 0; }
      b.vx *= Math.exp(-2.4 * dt); b.vy *= Math.exp(-2.4 * dt);
    }
    b.fuse -= dt;
    if (b.fuse <= 0) explodeBomb(b);
  }
}

function explodeBomb(bomb) {
  if (bomb.exploded) return;
  bomb.exploded = true;
  match.lastBoom = { x: bomb.x, y: bomb.y, t: match.elapsedTime };
  const owner = fighters.find(f => f.id === bomb.ownerId) || null;
  const credit = bomb.chainedFrom || owner;
  if (owner && bomb.type === 'NORMAL') {
    owner.activeBombs = Math.max(0, owner.activeBombs - 1);
    if (owner.isHuman) updateHUD();
  }
  const bc = Math.floor(bomb.x / TILE_SIZE), br = Math.floor(bomb.y / TILE_SIZE);
  if (bomb.type === 'SHOCK') { SFX.playShockwave(); triggerShake(4.5, bomb.x, bomb.y); shockBlast(bomb, credit); }
  else if (bomb.type === 'SMOKE') { smokeBlast(bomb, credit); }
  else if (bomb.type === 'CRYO') { SFX.playCryo(); cryoBlast(bomb, credit); }
  else crossBlast(bomb, credit, bc, br);
}

function crossBlast(bomb, owner, bc, br) {
  const cells = [{ c: bc, r: br }];
  const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  for (const [dx, dy] of dirs) {
    for (let i = 1; i <= bomb.range; i++) {
      const c = bc + dx * i, r = br + dy * i;
      if (!inBounds(c, r)) break;
      const t = grid[r][c];
      if (t === CELL.CRUSHED || t === CELL.PILLAR) break;
      if (t === CELL.CRATE) {
        // Rex — Bomba Pesada: a explosão atravessa a PRIMEIRA caixa sem parar.
        if (bomb.isHeavy && i === 1) { destroyCrate(c, r, false); if (owner === getHuman() && !match.demoMode) missionProgress('crates', 1); cells.push({ c, r }); continue; }
        destroyCrate(c, r, false); if (owner === getHuman() && !match.demoMode) missionProgress('crates', 1); if (tutorial.active && owner === getHuman()) tutorialEvent('crate'); cells.push({ c, r }); break;
      }
      if (t === CELL.AIRDROP_CRATE) { destroyCrate(c, r, true); if (owner === getHuman() && !match.demoMode) missionProgress('crates', 1); if (tutorial.active && owner === getHuman()) tutorialEvent('crate'); cells.push({ c, r }); break; }
      cells.push({ c, r });
    }
  }
  const blastSkin = bomb.type === 'C4' ? null : getCosmetic('explosions', bomb.blastId || 'classic');
  explosions.push({
    id: ++explosionSeq, type: 'cross', x: bomb.x, y: bomb.y, cells,
    color: bomb.type === 'C4' ? '#fb7185' : blastSkin.color,
    center: bomb.type === 'C4' ? '#fef3c7' : blastSkin.core,
    tier: blastSkin ? rarityTier(blastSkin.rarity) : 0,
    timer: 0.45, maxTimer: 0.45
  });
  SFX.playExplosion(audibilityAt(bomb.x, bomb.y));
  triggerShake(bomb.type === 'C4' ? 7 : 5.5, bomb.x, bomb.y);
  damageInCells(cells, owner, bomb.type === 'C4' ? 2 : 1);
  // Explosões queimam moitas (o grid volta a ficar limpo no local).
  let burned = false;
  for (const cell of cells) {
    if (!inBounds(cell.c, cell.r)) continue;
    if (grid[cell.r][cell.c] === CELL.BUSH) { grid[cell.r][cell.c] = CELL.FLOOR; burned = true; }
  }
  if (burned) markGridDirty();
  bombs.forEach(o => { if (o === bomb || o.exploded) return; if (cells.some(cell => cell.c === o.c && cell.r === o.r)) { o.fuse = 0.02; o.chainedFrom = owner; } });
}

function smokeBlast(bomb, owner) {
  smokeZones.push({
    id: ++explosionSeq, x: bomb.x, y: bomb.y,
    radius: SMOKE_RADIUS, until: match.elapsedTime + SMOKE_DURATION,
    ownerId: owner ? owner.id : (bomb.ownerId || ''),
    teamId: owner ? owner.team : (bomb.teamId || 0)
  });
  if (smokeZones.length > 24) smokeZones.shift();
  explosions.push({ id: ++explosionSeq, type: 'smoke', x: bomb.x, y: bomb.y, radius: SMOKE_RADIUS, cells: [], color: '#cbd5e1', timer: 0.5, maxTimer: 0.5 });
  SFX.playBeep();
}

function damageInCells(cells, owner, amount) {
  const set = new Set(cells.map(c => `${c.c},${c.r}`));
  fighters.forEach(f => {
    if (!f.alive) return;
    const { c, r } = worldToGrid(f.x, f.y);
    if (set.has(`${c},${r}`)) damageFighter(f, amount, owner);
  });
}

function shockBlast(bomb, owner) {
  const radiusPx = 1.6 * TILE_SIZE;
  explosions.push({ id: ++explosionSeq, type: 'shock', x: bomb.x, y: bomb.y, radius: radiusPx, cells: [], color: '#fbbf24', timer: 0.55, maxTimer: 0.55 });
  fighters.forEach(f => {
    if (!f.alive) return;
    // Sem empurrão em aliados (zero fogo amigo absoluto).
    if (owner && f !== owner && f.team !== 0 && f.team === owner.team) return;
    const dx = f.x - bomb.x, dy = f.y - bomb.y, d = Math.hypot(dx, dy);
    if (d > radiusPx || d < 0.001) return;
    const push = (1 - d / radiusPx) * 620;
    f.kbX += (dx / d) * push; f.kbY += (dy / d) * push;
    damageFighter(f, 1, owner);
  });
  bombs.forEach(b => {
    if (b === bomb || b.exploded) return;
    const dx = b.x - bomb.x, dy = b.y - bomb.y, d = Math.hypot(dx, dy);
    if (d > radiusPx || d < 0.001) return;
    const push = (1 - d / radiusPx) * 460;
    b.vx += (dx / d) * push; b.vy += (dy / d) * push;
    b.passThroughPlayers.clear();
  });
}

function cryoBlast(bomb, owner) {
  const cells = [{ c: Math.floor(bomb.x / TILE_SIZE), r: Math.floor(bomb.y / TILE_SIZE) }];
  const bc = cells[0].c, br = cells[0].r;
  const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  for (const [dx, dy] of dirs) {
    for (let i = 1; i <= bomb.range; i++) {
      const c = bc + dx * i, r = br + dy * i;
      if (!inBounds(c, r)) break;
      const t = grid[r][c];
      if (t === CELL.CRUSHED || t === CELL.PILLAR || t === CELL.CRATE || t === CELL.AIRDROP_CRATE) break;
      cells.push({ c, r });
    }
  }
  cells.forEach(cell => cryoTiles.set(`${cell.c},${cell.r}`, 7));
  explosions.push({ id: ++explosionSeq, type: 'cryo', x: bomb.x, y: bomb.y, cells, color: '#67e8f9', timer: 0.6, maxTimer: 0.6 });
  damageInCells(cells, owner, 1);
}

/* ========================================================================
   10. FIGHTER MOVEMENT
   ======================================================================== */
function fighterSpeed(f) {
  let spd = 118 + f.speedLevel * 18;
  const { c, r } = worldToGrid(f.x, f.y);
  if (cryoTiles.has(`${c},${r}`)) spd *= 0.55;
  return spd;
}

function moveFighter(f, stepX, stepY) {
  const R = PLAYER_RADIUS;
  const penetration = (px, py) => {
    let sum = 0;
    const minC = Math.floor((px - R) / TILE_SIZE), maxC = Math.floor((px + R) / TILE_SIZE);
    const minR = Math.floor((py - R) / TILE_SIZE), maxR = Math.floor((py + R) / TILE_SIZE);
    for (let r = minR; r <= maxR; r++) for (let c = minC; c <= maxC; c++) {
      if (isTileWalkable(c, r, f)) continue;
      const left = c * TILE_SIZE, top = r * TILE_SIZE;
      sum += Math.min(px + R, left + TILE_SIZE) - Math.max(px - R, left)
        + Math.min(py + R, top + TILE_SIZE) - Math.max(py - R, top);
    }
    return sum;
  };
  // Corpo sobreposto (spawn/desync): sai pelo lado mais curto. Antes isso era
  // resolvido pelo alinhamento de corredor, que atrapalhava o movimento normal.
  if (!canOccupyPosition(f.x, f.y, R, f)) {
    for (let i = 0; i < 40; i++) {
      let best = penetration(f.x, f.y), bx = 0, by = 0;
      if (best <= 1e-4) break;
      for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const p = penetration(f.x + sx, f.y + sy);
        if (p < best - 1e-4) { best = p; bx = sx; by = sy; }
      }
      if (!bx && !by) break;
      f.x += bx; f.y += by;
    }
  }
  const stuckPen = canOccupyPosition(f.x, f.y, R, f) ? 0 : penetration(f.x, f.y);
  const canGoTo = (px, py) => canOccupyPosition(px, py, R, f)
    || (stuckPen > 0 && penetration(px, py) < stuckPen - 1e-4);
  // Passo em bloco penetrava no canto e a colisão recusava o movimento por
  // inteiro, deixando o lutador parado raspando o bloco. Avança o máximo
  // permitido no eixo para o contato ser contínuo e o deslize não travar.
  const advance = (step, horizontal) => {
    if (Math.abs(step) <= 0.001) return;
    const probe = (d) => (horizontal ? canGoTo(f.x + d, f.y) : canGoTo(f.x, f.y + d));
    if (probe(step)) {
      if (horizontal) f.x += step; else f.y += step;
      return;
    }
    let free = 0, wall = step;
    for (let i = 0; i < 12; i++) {
      const mid = (free + wall) / 2;
      if (probe(mid)) free = mid; else wall = mid;
    }
    if (Math.abs(free) < 0.01) return;
    if (horizontal) f.x += free; else f.y += free;
  };
  advance(stepX, true);
  advance(stepY, false);
  f.x = clamp(f.x, R, WORLD_PX - R);
  f.y = clamp(f.y, R, WORLD_PX - R);
}

function updateFighter(f, dt) {
  f.invulnTimer = Math.max(0, f.invulnTimer - dt);
  f.dashCooldown = Math.max(0, f.dashCooldown - dt);
  f.dashTimer = Math.max(0, f.dashTimer - dt);
  f.powerCooldown = Math.max(0, f.powerCooldown - dt);
  f.phantomTimer = Math.max(0, (f.phantomTimer || 0) - dt);
  f.flashyDashTimer = Math.max(0, (f.flashyDashTimer || 0) - dt);
  f.shieldPoof = Math.max(0, (f.shieldPoof || 0) - dt);
  f.portalCooldown = Math.max(0, f.portalCooldown - dt);
  if (!f.alive) return;
  const startCell = worldToGrid(f.x, f.y);
  const floorHz = mapHazard();
  const cellHz = hazardCellType(startCell.c, startCell.r);
  let speed = fighterSpeed(f);
  if (cellHz === 'water') speed *= 0.7;
  if (floorHz === 'lowgrav') speed *= 1.06;
  let moveX = f.vx, moveY = f.vy;
  if (f.dashTimer > 0) { speed *= 3.1 * (floorHz === 'lowgrav' ? 1.12 : 1); moveX = f.dashDirX * speed; moveY = f.dashDirY * speed; }
  else {
    const len = Math.hypot(moveX, moveY);
    if (len > 0.01) { moveX = (moveX / len) * speed; moveY = (moveY / len) * speed; }
    else { moveX = 0; moveY = 0; }
  }
  // Gelo escorregadio / baixa gravidade: acelera e freia devagar, então o
  // personagem desliza depois de soltar o direcional (e depois do dash).
  if (f.dashTimer > 0) {
    f.slideX = moveX; f.slideY = moveY;
  } else if (floorHz === 'ice' || floorHz === 'lowgrav') {
    const moving = Math.hypot(moveX, moveY) > 1;
    const grip = floorHz === 'ice' ? (moving ? 6.0 : 2.1) : (moving ? 30 : 4.0);
    const k = 1 - Math.exp(-grip * dt);
    f.slideX += (moveX - f.slideX) * k;
    f.slideY += (moveY - f.slideY) * k;
    const sl = Math.hypot(f.slideX, f.slideY);
    const cap = speed * (floorHz === 'ice' ? 1.25 : 1.15);
    if (sl > cap) { f.slideX = (f.slideX / sl) * cap; f.slideY = (f.slideY / sl) * cap; }
    moveX = f.slideX; moveY = f.slideY;
  } else {
    f.slideX = moveX; f.slideY = moveY;
  }
  moveX += f.kbX; moveY += f.kbY;
  const kbDecay = floorHz === 'lowgrav' ? 3.2 : 7;
  f.kbX *= Math.exp(-kbDecay * dt); f.kbY *= Math.exp(-kbDecay * dt);
  if (Math.abs(f.kbX) < 1) f.kbX = 0;
  if (Math.abs(f.kbY) < 1) f.kbY = 0;
  if (Math.abs(moveX) > 1 || Math.abs(moveY) > 1) f.facingAngle = Math.atan2(moveY, moveX);
  if (f.canKick && (Math.abs(moveX) > 20 || Math.abs(moveY) > 20)) {
    const probeX = f.x + Math.sign(moveX || 0) * (PLAYER_RADIUS + 8);
    const probeY = f.y + Math.sign(moveY || 0) * (PLAYER_RADIUS + 8);
    const { c: pc, r: pr } = worldToGrid(probeX, probeY);
    bombs.forEach(b => {
      if (b.exploded || Math.abs(b.vx) > 10 || Math.abs(b.vy) > 10) return;
      if (b.passThroughPlayers.has(f.id)) return;
      if (!f.isHuman && b.ownerId === f.id) return;
      const bc = Math.floor(b.x / TILE_SIZE), br = Math.floor(b.y / TILE_SIZE);
      if (bc === pc && br === pr) {
        const kickSpd = (f.characterId === 'brutus') ? 680 : 340;
        if (Math.abs(moveX) >= Math.abs(moveY)) { b.vx = Math.sign(moveX) * kickSpd; b.vy = 0; }
        else { b.vx = 0; b.vy = Math.sign(moveY) * kickSpd; }
        b.kickX = b.x; b.kickY = b.y; b.kickMax = 3 * TILE_SIZE;
        b.passThroughPlayers.clear();
        if (isMyFighter(f)) SFX.playShockwave();
      }
    });
  }
  moveFighter(f, moveX * dt, moveY * dt);
  if (f.portalCooldown <= 0) {
    for (const p of portals) {
      const center = tileCenter(p.c, p.r);
      if (Math.hypot(f.x - center.x, f.y - center.y) < TILE_SIZE * 0.42) {
        const dest = portals.find(o => o.id === p.pairId) || portals.find(o => o.pairId === p.id);
        if (dest) {
          const target = tileCenter(dest.c, dest.r);
          f.x = target.x; f.y = target.y;
          f.portalCooldown = 1.4;
          spawnParticles(f.x, f.y, p.color, 16, 180, 0.5);
          if (isMyFighter(f)) SFX.playPortal();
        }
        break;
      }
    }
  }
  for (let i = powerups.length - 1; i >= 0; i--) {
    const pu = powerups[i];
    if (Math.hypot(pu.x - f.x, pu.y - f.y) < PLAYER_RADIUS + 10) {
      powerups.splice(i, 1);
      spawnParticles(pu.x, pu.y, POWERUP_TYPES[pu.type].color, 10, 120, 0.35);
      applyPowerup(f, pu.type);
    }
  }
  const { c, r } = worldToGrid(f.x, f.y);
  f.inBush = inBounds(c, r) && grid[r][c] === CELL.BUSH;
  f.onHazard = hazardCellType(c, r);
  if (f.onHazard === 'lava') {
    f.lavaTime += dt;
    if (f.lavaTime >= 0.7) {
      f.lavaTime = 0;
      if (f.invulnTimer <= 0) {
        spawnParticles(f.x, f.y, '#fb923c', 12, 150, 0.45);
        if (isMyFighter(f)) addFloatingLabel(currentLang === 'en' ? 'LAVA!' : 'LAVA!', f.x, f.y - 26, '#fb923c');
        damageFighter(f, 1, null, false, 'lava');
      }
    }
  } else if (f.lavaTime > 0) {
    f.lavaTime = Math.max(0, f.lavaTime - dt * 2);
  }
  if (f.onHazard === 'water' && Math.random() < dt * 7) {
    spawnParticles(f.x, f.y + 8, 'rgba(94,234,212,0.85)', 2, 60, 0.32);
  }
}

/* ========================================================================
   11. BOT AI (COM APOIO A ALIADOS)
   ======================================================================== */
function simulatedBlastSet(extraBombs = null) {
  const set = new Set();
  const all = bombs.filter(b => !b.exploded);
  if (extraBombs) all.push(...extraBombs);
  const queued = new Set();
  const pending = all.slice();
  for (let i = 0; i < pending.length; i++) {
    const b = pending[i];
    if (queued.has(b)) continue;
    queued.add(b);
    const bc = Math.floor(b.x / TILE_SIZE), br = Math.floor(b.y / TILE_SIZE);
    if (b.type === 'SHOCK') {
      const radiusPx = (1.4 + b.range * 0.55) * TILE_SIZE + TILE_SIZE * 0.35;
      const rc = Math.ceil(radiusPx / TILE_SIZE);
      for (let dr = -rc; dr <= rc; dr++) for (let dc = -rc; dc <= rc; dc++) {
        const c = bc + dc, r = br + dr;
        if (!inBounds(c, r)) continue;
        const t = tileCenter(c, r);
        if (Math.hypot(t.x - b.x, t.y - b.y) <= radiusPx) set.add(`${c},${r}`);
      }
      continue;
    }
    set.add(`${bc},${br}`);
    for (const [dx, dy] of BFS_DIRS) {
      for (let n = 1; n <= b.range; n++) {
        const c = bc + dx * n, r = br + dy * n;
        if (!inBounds(c, r)) break;
        const t = grid[r][c];
        if (t === CELL.CRUSHED || t === CELL.PILLAR) break;
        const isCrate = t === CELL.CRATE || t === CELL.AIRDROP_CRATE;
        if (isCrate && b.type === 'CRYO') break;
        set.add(`${c},${r}`);
        if (isCrate) break;
        const chained = all.find(o => o !== b && !queued.has(o) && o.c === c && o.r === r);
        if (chained) pending.push(chained);
      }
    }
  }
  return set;
}

function bombFuseFor(type) {
  if (type === 'NORMAL' && match.eventMods && match.eventMods.shortFuse) return 1.5;
  const base = type === 'SHOCK' ? 1.35 : type === 'CRYO' ? 1.15 : type === 'C4' ? 30 : 2.35;
  // 🎲 Regra da Semana: Bomba Relâmpago encurta o pavio (C4 é manual, imune).
  return (match.weeklyRule === 'relampago' && type !== 'C4') ? base * 0.55 : base;
}

function bombBlastHas(b, c, r) {
  const bc = Math.floor(b.x / TILE_SIZE), br = Math.floor(b.y / TILE_SIZE);
  if (b.type === 'SHOCK') {
    const radiusPx = (1.4 + b.range * 0.55) * TILE_SIZE + TILE_SIZE * 0.35;
    const t = tileCenter(c, r);
    return Math.hypot(t.x - b.x, t.y - b.y) <= radiusPx;
  }
  if (c === bc && r === br) return true;
  if (c !== bc && r !== br) return false;
  const dc = Math.sign(c - bc), dr = Math.sign(r - br);
  const dist = Math.abs(c - bc) + Math.abs(r - br);
  if (dist > b.range) return false;
  for (let i = 1; i < dist; i++) {
    const t = grid[br + dr * i][bc + dc * i];
    if (t === CELL.CRUSHED || t === CELL.PILLAR || t === CELL.CRATE || t === CELL.AIRDROP_CRATE) return false;
  }
  const endT = grid[r][c];
  if (endT === CELL.CRUSHED || endT === CELL.PILLAR) return false;
  if (b.type === 'CRYO' && (endT === CELL.CRATE || endT === CELL.AIRDROP_CRATE)) return false;
  return true;
}

function threatFuseAt(c, r) {
  let fuse = Infinity;
  const covers = [];
  for (const b of bombs) {
    if (b.exploded) continue;
    if (bombBlastHas(b, c, r)) { fuse = Math.min(fuse, b.fuse); covers.push(b); }
  }
  for (const b of covers) {
    for (const o of bombs) {
      if (o.exploded || o === b) continue;
      if (bombBlastHas(o, b.c, b.r)) fuse = Math.min(fuse, o.fuse);
    }
  }
  return Number.isFinite(fuse) ? fuse : 2.35;
}

function bombProbe(f, type = 'NORMAL') {
  const { c, r } = worldToGrid(f.x, f.y);
  return { type, range: f.bombRange, c, r, x: (c + 0.5) * TILE_SIZE, y: (r + 0.5) * TILE_SIZE, fuse: bombFuseFor(type), exploded: false };
}

function botBlastHitsAlly(f, probe) {
  if (!f.team) return false;
  for (const o of fighters) {
    if (!o.alive || o === f || o.team !== f.team) continue;
    const t = worldToGrid(o.x, o.y);
    if (bombBlastHas(probe, t.c, t.r)) return true;
  }
  return false;
}

function botCanPlaceSafely(f, type = 'NORMAL') {
  const { c, r } = worldToGrid(f.x, f.y);
  if (!inBounds(c, r)) return false;
  const tile = grid[r][c];
  if (tile !== CELL.FLOOR && tile !== CELL.BUSH) return false;
  if (bombs.some(b => !b.exploded && b.c === c && b.r === r)) return false;
  if (fighters.some(o => o !== f && o.alive && Math.floor(o.x / TILE_SIZE) === c && Math.floor(o.y / TILE_SIZE) === r)) return false;
  const probe = bombProbe(f, type);
  if (botBlastHitsAlly(f, probe)) return false;
  const dangerLimit = Math.min(probe.fuse, threatFuseAt(c, r));
  return escapeExistsFrom(f, c, r, bombs.filter(b => !b.exploded).concat(probe), dangerLimit, 0.7);
}

function botTryBomb(f, chance = 1) {
  if (f.activeBombs >= f.maxBombs) return false;
  if (match.elapsedTime < (f.ai.bombCd || 0)) return false;
  if (chance < 1 && Math.random() > chance) return false;
  if (!botCanPlaceSafely(f)) return false;
  if (!placeBomb(f, 'NORMAL')) return false;
  f.ai.bombCd = match.elapsedTime + 0.35 + Math.random() * 0.5;
  f.ai.pathTimer = 0;
  return true;
}

function inSmokeAt(x, y) {
  for (const z of smokeZones) {
    if (match.elapsedTime > z.until) continue;
    if (Math.hypot(x - z.x, y - z.y) <= z.radius) return z;
  }
  return null;
}

function botCanSee(f, o) {
  const d = Math.hypot(o.x - f.x, o.y - f.y);
  if (d > f.ai.vision) return false;
  if (o.inBush && !f.inBush && d > TILE_SIZE * 2.2) return false;
  // Fumaça: quem está dentro some do alvo dos bots (a não ser que o bot
  // esteja na mesma nuvem ou seja aliado do dono).
  const zone = inSmokeAt(o.x, o.y);
  if (zone) {
    const sameZone = Math.hypot(f.x - zone.x, f.y - zone.y) <= zone.radius;
    const ally = f.team !== 0 && f.team === zone.teamId;
    if (!sameZone && !ally) return false;
  }
  return true;
}

function botPickTarget(f) {
  const held = f.ai.targetId ? fighters.find(o => o.id === f.ai.targetId) : null;
  if (held && held.alive && match.elapsedTime < (f.ai.targetUntil || 0) && botCanSee(f, held)) return held;
  const claimedByOther = o => fighters.some(b => b !== f && b !== o && b.alive && b.ai && b.ai.targetId === o.id && match.elapsedTime < (b.ai.targetUntil || 0));
  let best = null, bestScore = Infinity;
  for (const o of fighters) {
    if (!o.alive || o === f) continue;
    if (f.team !== 0 && o.team === f.team) continue;
    if (!botCanSee(f, o)) continue;
    const d = Math.hypot(o.x - f.x, o.y - f.y);
    const score = d * (o.hp === 1 ? 0.6 : 1) * (claimedByOther(o) ? 1.8 : 1);
    if (score < bestScore) { best = o; bestScore = score; }
  }
  f.ai.targetId = best ? best.id : null;
  f.ai.targetUntil = match.elapsedTime + 1.6;
  return best;
}

// Fecha o cerco: anda até uma célula vizinha do alvo em vez de empurrar contra ele
function botApproachStep(f, enemy) {
  const et = worldToGrid(enemy.x, enemy.y);
  let best = null, bestD = Infinity;
  for (const [dc, dr] of BFS_DIRS) {
    const c = et.c + dc, r = et.r + dr;
    if (!isTileWalkable(c, r, f)) continue;
    if (bombs.some(b => !b.exploded && b.c === c && b.r === r)) continue;
    const d = Math.hypot((c + 0.5) * TILE_SIZE - f.x, (r + 0.5) * TILE_SIZE - f.y);
    if (d < bestD) { bestD = d; best = { c, r }; }
  }
  if (best) return tileCenter(best.c, best.r);
  return { x: enemy.x, y: enemy.y };
}

function botTrapsEnemy(f, enemy) {
  if (!enemy || !enemy.alive) return false;
  const probe = bombProbe(f);
  const et = worldToGrid(enemy.x, enemy.y);
  return !escapeExistsFrom(enemy, et.c, et.r, bombs.filter(b => !b.exploded).concat(probe), probe.fuse, 0.15);
}

function escapeExistsFrom(f, sc, sr, list, limit, margin) {
  const eff = new Map();
  for (const b of list) eff.set(b, b.fuse != null ? b.fuse : bombFuseFor(b.type));
  for (let pass = 0; pass < 2; pass++) {
    for (const b of list) for (const o of list) {
      if (o === b) continue;
      if (bombBlastHas(o, b.c, b.r)) eff.set(b, Math.min(eff.get(b), eff.get(o)));
    }
  }
  const cellFuse = (c, r) => {
    let t = Infinity;
    for (const [b, fu] of eff) if (bombBlastHas(b, c, r)) t = Math.min(t, fu);
    return t;
  };
  const startFuse = cellFuse(sc, sr);
  const budget = Math.min(limit, Number.isFinite(startFuse) ? startFuse : limit);
  const speed = Math.max(60, fighterSpeed(f)) * 0.75;
  const maxSteps = Math.floor(((budget - margin) * speed) / TILE_SIZE);
  if (maxSteps < 1) return false;
  const seen = new Set([`${sc},${sr}`]);
  let frontier = [{ c: sc, r: sr }];
  for (let step = 1; step <= maxSteps; step++) {
    const arrival = ((step - 0.5) * TILE_SIZE) / speed;
    const next = [];
    for (const node of frontier) {
      for (const [dc, dr] of BFS_DIRS) {
        const c = node.c + dc, r = node.r + dr;
        const k = `${c},${r}`;
        if (seen.has(k) || !isTileWalkable(c, r, f)) continue;
        seen.add(k);
        const fu = cellFuse(c, r);
        if (fu < arrival + 0.2) continue;
        if (!Number.isFinite(fu)) return true;
        next.push({ c, r });
      }
    }
    if (!next.length) break;
    frontier = next;
  }
  return false;
}

function bestEffortStep(f) {
  const { c: sc, r: sr } = worldToGrid(f.x, f.y);
  const live = bombs.filter(b => !b.exploded);
  let urgent = null, uf = Infinity;
  for (const b of live) if (bombBlastHas(b, sc, sr) && b.fuse < uf) { urgent = b; uf = b.fuse; }
  let best = null, bestFuse = -1;
  for (const [dc, dr] of BFS_DIRS) {
    const c = sc + dc, r = sr + dr;
    if (!isTileWalkable(c, r, f)) continue;
    if (urgent && bombBlastHas(urgent, c, r)) continue;
    let fu = Infinity;
    for (const b of live) if (bombBlastHas(b, c, r)) fu = Math.min(fu, b.fuse);
    if (fu > bestFuse) { bestFuse = fu; best = { c, r }; }
  }
  return best;
}

function botEscapeStep(f, extra = [], fuseLimit = 2.35) {
  const list = bombs.filter(b => !b.exploded).concat(extra);
  const eff = new Map();
  for (const b of list) eff.set(b, Math.min(b.fuse != null ? b.fuse : bombFuseFor(b.type), fuseLimit));
  for (const b of list) for (const o of list) {
    if (o === b) continue;
    if (bombBlastHas(o, b.c, b.r)) eff.set(b, Math.min(eff.get(b), eff.get(o)));
  }
  const cellFuse = (c, r) => {
    let t = Infinity;
    for (const [b, fu] of eff) if (bombBlastHas(b, c, r)) t = Math.min(t, fu);
    return t;
  };
  const { c: sc, r: sr } = worldToGrid(f.x, f.y);
  const startFuse = cellFuse(sc, sr);
  if (!Number.isFinite(startFuse)) return { c: sc, r: sr };
  const speed = Math.max(60, fighterSpeed(f)) * 0.6;
  const maxSteps = Math.max(1, Math.floor((Math.min(fuseLimit, startFuse) * speed) / TILE_SIZE + 0.35));
  const prev = new Map();
  const seen = new Set([`${sc},${sr}`]);
  let frontier = [{ c: sc, r: sr }];
  for (let step = 1; step <= maxSteps; step++) {
    const arrival = Math.max(0.05, (step - 0.5) * TILE_SIZE / speed) + 0.45;
    const next = [];
    for (const node of frontier) {
      for (const [dc, dr] of BFS_DIRS) {
        const c = node.c + dc, r = node.r + dr;
        const k = `${c},${r}`;
        if (seen.has(k) || !isTileWalkable(c, r, f)) continue;
        seen.add(k);
        prev.set(k, node);
        const fu = cellFuse(c, r);
        if (fu !== Infinity && fu <= arrival) continue;
        if (!Number.isFinite(fu)) {
          let cur = { c, r };
          for (let guard = 0; guard < 600; guard++) {
            const p = prev.get(`${cur.c},${cur.r}`);
            if (!p || (p.c === sc && p.r === sr)) break;
            cur = p;
          }
          return cur;
        }
        next.push({ c, r });
      }
    }
    if (!next.length) break;
    frontier = next;
  }
  return null;
}

function findDanger(f) {
  const { c: fc, r: fr } = worldToGrid(f.x, f.y);
  // Lookup de dono por id, montado sob demanda (só em modos de time com bombas
  // de aliado). Evita um fighters.find() por bomba a cada frame.
  let ownerById = null;
  const sameTeam = b => {
    if (f.team === 0 || !b.ownerId) return false;
    if (!ownerById) ownerById = new Map(fighters.map(o => [o.id, o]));
    const owner = ownerById.get(b.ownerId);
    return !!owner && owner.team === f.team;
  };
  const alert = bombs.some(b => !b.exploded && b.ownerId === f.id && Math.hypot(b.x - f.x, b.y - f.y) < TILE_SIZE * 5);
  let worst = null, worstDist = Infinity;
  for (const b of bombs) {
    if (b.exploded) continue;
    // Bombas de aliado só são perigo se estão prestes a explodir (fuse baixo)
    if (sameTeam(b) && b.fuse > 0.8) continue;
    if (!alert && b.ownerId !== f.id && b.bornAt != null && match.elapsedTime - b.bornAt < (f.ai.sense || 1.0)) continue;
    let hit = false;
    if (b.type === 'SHOCK') {
      const radiusPx = (1.4 + b.range * 0.55) * TILE_SIZE;
      hit = Math.hypot(b.x - f.x, b.y - f.y) < radiusPx;
    } else hit = bombBlastHas(b, fc, fr);
    if (hit) { const d = Math.hypot(b.x - f.x, b.y - f.y); if (d < worstDist) { worst = b; worstDist = d; } }
  }
  return worst;
}

function tileThreatened(c, r) {
  for (const b of bombs) {
    if (b.exploded) continue;
    if (bombBlastHas(b, c, r)) return true;
  }
  return false;
}

const BFS_DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]];

function bfsFirstStep(f, startC, startR, isGoal, maxNodes = 500, blocked = null) {
  if (!inBounds(startC, startR)) return null;
  const keyOf = (c, r) => `${c},${r}`;
  const prev = new Map();
  const seen = new Set([keyOf(startC, startR)]);
  const queue = [{ c: startC, r: startR }];
  let head = 0, goal = null;
  while (head < queue.length && head < maxNodes) {
    const node = queue[head++];
    const isStart = node.c === startC && node.r === startR;
    if (!isStart && isGoal(node.c, node.r)) { goal = node; break; }
    for (const [dc, dr] of BFS_DIRS) {
      const c = node.c + dc, r = node.r + dr;
      const k = keyOf(c, r);
      if (seen.has(k) || !isTileWalkable(c, r, f)) continue;
      if (blocked && blocked.has(k)) continue;
      seen.add(k); prev.set(k, node); queue.push({ c, r });
    }
  }
  if (!goal) return null;
  let cur = goal;
  for (let guard = 0; guard < 600; guard++) {
    const p = prev.get(keyOf(cur.c, cur.r));
    if (!p || (p.c === startC && p.r === startR)) break;
    cur = p;
  }
  return cur;
}

function setBotStep(f, step, delay = 0.2) {
  const center = tileCenter(step.c, step.r);
  f.ai.stepX = center.x; f.ai.stepY = center.y; f.ai.pathTimer = delay;
}

function replanBotPath(f, dangerIn) {
  const start = worldToGrid(f.x, f.y);
  if (!inBounds(start.c, start.r)) return;
  // O perigo já foi calculado no updateAI; reaproveita em vez de varrer as
  // bombas de novo (eram até 3 findDanger por frame por bot).
  const danger = (dangerIn !== undefined) ? dangerIn : findDanger(f);
  if (hazardCellType(start.c, start.r) === 'lava' && !danger) {
    const safeSteps = [];
    for (const [dc, dr] of BFS_DIRS_4) {
      const c = start.c + dc, r = start.r + dr;
      if (isTileWalkable(c, r, f) && hazardCellType(c, r) !== 'lava') safeSteps.push({ c, r });
    }
    if (safeSteps.length) { setBotStep(f, safeSteps[Math.floor(Math.random() * safeSteps.length)], 0.12); return; }
  }
  if (danger) {
    const fuseLimit = Math.max(0.3, threatFuseAt(start.c, start.r));
    const step = botEscapeStep(f, [], fuseLimit);
    if (step && (step.c !== start.c || step.r !== start.r)) { setBotStep(f, step, 0.12); return; }
    const best = bestEffortStep(f);
    if (best) { setBotStep(f, best, 0.1); return; }
    f.ai.stepX = f.x; f.ai.stepY = f.y; f.ai.pathTimer = 0.25; return;
  }
  if (f.ai.targetX === null || f.ai.targetY === null) {
    f.ai.stepX = f.x; f.ai.stepY = f.y; f.ai.pathTimer = 0.35; return;
  }
  const goal = worldToGrid(f.ai.targetX, f.ai.targetY);
  if (goal.c !== start.c || goal.r !== start.r) {
    const blast = simulatedBlastSet();
    const step = bfsFirstStep(f, start.c, start.r, (c, r) => c === goal.c && r === goal.r, 900, blast);
    if (step) { setBotStep(f, step, 0.22); return; }
    const safe = randomWalkableNear(f, 6);
    if (safe) {
      const sg = worldToGrid(safe.x, safe.y);
      const alt = bfsFirstStep(f, start.c, start.r, (c, r) => c === sg.c && r === sg.r, 900, blast);
      if (alt) { f.ai.targetX = null; f.ai.targetY = null; setBotStep(f, alt, 0.16); return; }
    }
  }
  f.ai.targetX = null; f.ai.targetY = null;
  if (match.elapsedTime >= (f.ai.digAt || 0) && hasCrateInCross(f) && botTryBomb(f, 1)) {
    f.ai.digAt = match.elapsedTime + 0.9;
    f.ai.pathTimer = 0.3;
    return;
  }
  const roam = roamStep(f);
  if (roam) { setBotStep(f, roam, 0.22); return; }
  f.ai.stepX = f.x; f.ai.stepY = f.y; f.ai.pathTimer = 0.3;
}

function roamStep(f, depth = 4) {
  const start = worldToGrid(f.x, f.y);
  const blast = simulatedBlastSet();
  const prev = new Map();
  const seen = new Set([`${start.c},${start.r}`]);
  const options = [];
  let frontier = [{ c: start.c, r: start.r }];
  for (let step = 1; step <= depth; step++) {
    const next = [];
    for (const node of frontier) {
      for (const [dc, dr] of BFS_DIRS) {
        const c = node.c + dc, r = node.r + dr;
        const k = `${c},${r}`;
        if (seen.has(k) || !isTileWalkable(c, r, f) || blast.has(k) || hazardCellType(c, r) === 'lava') continue;
        seen.add(k); prev.set(k, node); next.push({ c, r });
      }
    }
    if (!next.length) break;
    options.push(...next);
    frontier = next;
  }
  if (!options.length) return null;
  let cur = options[Math.floor(Math.random() * options.length)];
  for (let guard = 0; guard < 50; guard++) {
    const p = prev.get(`${cur.c},${cur.r}`);
    if (!p || (p.c === start.c && p.r === start.r)) break;
    cur = p;
  }
  return cur;
}

function randomWalkableNear(f, range) {
  const { c: fc, r: fr } = worldToGrid(f.x, f.y);
  const blast = simulatedBlastSet();
  for (let attempt = 0; attempt < 24; attempt++) {
    const c = fc + Math.floor((Math.random() * 2 - 1) * range);
    const r = fr + Math.floor((Math.random() * 2 - 1) * range);
    if (!inBounds(c, r)) continue;
    if (match.safeRing > 0 && (c <= match.safeRing || r <= match.safeRing || c >= GRID_SIZE - 1 - match.safeRing || r >= GRID_SIZE - 1 - match.safeRing)) continue;
    if (!isTileWalkable(c, r, f) || blast.has(`${c},${r}`)) continue;
    return tileCenter(c, r);
  }
  return null;
}

// 🆕 nearestEnemy IGNORA ALIADOS DO MESMO TIME
function nearestEnemy(f, maxDist) {
  let best = null, bestD = maxDist;
  for (const o of fighters) {
    if (!o.alive || o === f) continue;
    if (f.team !== 0 && o.team === f.team) continue;
    const d = Math.hypot(o.x - f.x, o.y - f.y);
    if (d < bestD) { best = o; bestD = d; }
  }
  return best;
}

function nearestPowerup(f, maxDist) {
  let best = null, bestD = maxDist;
  for (const pu of powerups) {
    const d = Math.hypot(pu.x - f.x, pu.y - f.y);
    if (d < bestD) { best = pu; bestD = d; }
  }
  return best;
}

function hasCrateInCross(f) {
  const { c: fc, r: fr } = worldToGrid(f.x, f.y);
  const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  for (const [dx, dy] of dirs) {
    for (let i = 1; i <= f.bombRange; i++) {
      const c = fc + dx * i, r = fr + dy * i;
      if (!inBounds(c, r)) break;
      const t = grid[r][c];
      if (t === CELL.CRATE || t === CELL.AIRDROP_CRATE) return true;
      if (t === CELL.CRUSHED || t === CELL.PILLAR) break;
    }
  }
  return false;
}

// Após colocar uma bomba, o bot define um alvo para se afastar dela
function setBotFleeTarget(f) {
  const { c: bc, r: br } = worldToGrid(f.x, f.y);
  // Encontra a bomba própria mais próxima
  const ownBomb = bombs.find(b => !b.exploded && b.ownerId === f.id);
  if (!ownBomb) return;
  const bc2 = Math.floor(ownBomb.x / TILE_SIZE), br2 = Math.floor(ownBomb.y / TILE_SIZE);
  // Fogê na direção oposta à bomba, procurando célula walkable distante
  const dirs = [[0,-1],[0,1],[-1,0],[1,0],[-1,-1],[-1,1],[1,-1],[1,1]];
  let best = null, bestD = -1;
  for (let dist = 1; dist <= 4; dist++) {
    for (const [dx, dy] of dirs) {
      const c = bc2 + dx * dist, r = br2 + dy * dist;
      if (!inBounds(c, r) || !isTileWalkable(c, r, f)) continue;
      const d = Math.hypot((c + 0.5) * TILE_SIZE - f.x, (r + 0.5) * TILE_SIZE - f.y);
      if (d > bestD) { bestD = d; best = { c, r }; }
    }
    if (best) break;
  }
  if (best) {
    f.ai.targetX = tileCenter(best.c, best.r).x;
    f.ai.targetY = tileCenter(best.c, best.r).y;
    setBotStep(f, best, 0.1);
  } else {
    f.ai.targetX = WORLD_PX / 2;
    f.ai.targetY = WORLD_PX / 2;
    setBotStep(f, { c: bc, r: br }, 0.1);
  }
  f.ai.pathTimer = 0;
}

function decideBotAction(f) {
  const danger = findDanger(f);
  const chr = (typeof fighterCharacter === 'function') ? fighterCharacter(f) : null;
  // Poderes ativos: Kuro usa para escapar atravessando bombas; Flashy usa
  // para fechar distância/correr quando há ameaça.
  if (chr && chr.power && chr.power.type === 'active' && f.powerCooldown <= 0) {
    const foe = nearestEnemy(f, TILE_SIZE * 9);
    if (chr.id === 'kuro' && danger) { useCharacterPower(f); f.ai.pathTimer = 0; return; }
    if (chr.id === 'flashy' && (danger || foe)) {
      if (foe) f.facingAngle = Math.atan2(foe.y - f.y, foe.x - f.x);
      useCharacterPower(f);
      if (danger) { f.ai.pathTimer = 0; return; }
    }
  }
  if (danger) { f.ai.pathTimer = 0; return; }

  // Bots agressivos: usam o dash para fechar distância quando o alvo está
  // algumas casas à frente (e têm recarga).
  if (f.dashCooldown <= 0) {
    const foe = nearestEnemy(f, TILE_SIZE * 9);
    if (foe) {
      const dd = Math.hypot(foe.x - f.x, foe.y - f.y);
      if (dd > TILE_SIZE * 2.4 && dd < TILE_SIZE * 8 && Math.random() < 0.55) {
        f.facingAngle = Math.atan2(foe.y - f.y, foe.x - f.x);
        f.vx = Math.cos(f.facingAngle);
        f.vy = Math.sin(f.facingAngle);
        tryDash(f);
      }
    }
  }

  // Se o bot está em cima de sua própria bomba, foge imediatamente
  const ownBomb = bombs.find(b => !b.exploded && b.ownerId === f.id &&
    Math.floor(b.x / TILE_SIZE) === Math.floor(f.x / TILE_SIZE) &&
    Math.floor(b.y / TILE_SIZE) === Math.floor(f.y / TILE_SIZE));
  if (ownBomb) {
    // Fogê para a célula walkable mais próxima longe da bomba
    const { c: bc, r: br } = worldToGrid(f.x, f.y);
    let best = null, bestD = 0;
    for (const [dc, dr] of [[0,-1],[0,1],[-1,0],[1,0]]) {
      const c = bc + dc, r = br + dr;
      if (!inBounds(c, r) || !isTileWalkable(c, r, f)) continue;
      const d = Math.hypot((c + 0.5) * TILE_SIZE - f.x, (r + 0.5) * TILE_SIZE - f.y);
      if (d > bestD) { bestD = d; best = { c, r }; }
    }
    if (best) { f.ai.targetX = tileCenter(best.c, best.r).x; f.ai.targetY = tileCenter(best.c, best.r).y; }
    else { f.ai.targetX = WORLD_PX / 2; f.ai.targetY = WORLD_PX / 2; }
    return;
  }

  const { c: bc, r: br } = worldToGrid(f.x, f.y);
  const edge = Math.min(bc, br, GRID_SIZE - 1 - bc, GRID_SIZE - 1 - br);
  const stormClose = match.stormWarning || match.stormTimer <= match.warningDuration + 2;
  if (edge <= match.safeRing + 1 || (stormClose && edge <= match.safeRing + 3)) {
    f.ai.targetX = WORLD_PX / 2; f.ai.targetY = WORLD_PX / 2;
    return;
  }

  const snack = nearestPowerup(f, TILE_SIZE * 4);
  if (snack) { f.ai.targetX = snack.x; f.ai.targetY = snack.y; return; }

  // Aliados: protege companheiros de time e nunca bombardeia colega de equipe
  if (f.team !== 0) {
    const allies = fighters.filter(h => h.team === f.team && h.alive && h !== f);
    const humanAlly = allies.find(h => h.isHuman);
    const botAllies = allies.filter(h => !h.isHuman);
    const threat = nearestEnemy(f, TILE_SIZE * 13);
    // Protege o aliado mais próximo que está em perigo (humano tem prioridade)
    const allyInDanger = allies.find(a => {
      const d = Math.hypot(a.x - f.x, a.y - f.y);
      return d < TILE_SIZE * 6 && findDanger(a);
    }) || humanAlly || allies[0];
    if (allyInDanger && threat) {
      const dEnemy = Math.hypot(threat.x - allyInDanger.x, threat.y - allyInDanger.y);
      const dAlly = Math.hypot(allyInDanger.x - f.x, allyInDanger.y - f.y);
      if (dEnemy < TILE_SIZE * 5 && dAlly < TILE_SIZE * 7) {
        const step = botApproachStep(f, threat);
        f.ai.targetX = step.x; f.ai.targetY = step.y;
        const alignedX = Math.abs(threat.y - f.y) < TILE_SIZE * 0.8 &&
          Math.abs(threat.x - f.x) <= TILE_SIZE * (f.bombRange + 1.2);
        const alignedY = Math.abs(threat.x - f.x) < TILE_SIZE * 0.8 &&
          Math.abs(threat.y - f.y) <= TILE_SIZE * (f.bombRange + 1.2);
        if (alignedX || alignedY) botTryBomb(f, 0.7);
        return;
      }
    }
    // Se não há ameaça imediata, mantém distância dos aliados para não atrapalhar
    if (allies.length > 0) {
      const tooClose = allies.find(a => Math.hypot(a.x - f.x, a.y - f.y) < TILE_SIZE * 1.5);
      if (tooClose) {
        const dx = f.x - tooClose.x;
        const dy = f.y - tooClose.y;
        const len = Math.hypot(dx, dy) || 1;
        f.ai.targetX = f.x + (dx / len) * TILE_SIZE * 2;
        f.ai.targetY = f.y + (dy / len) * TILE_SIZE * 2;
        return;
      }
    }
    if (humanAlly && !threat) {
      const d = Math.hypot(humanAlly.x - f.x, humanAlly.y - f.y);
      if (d > TILE_SIZE * 3) { f.ai.targetX = humanAlly.x; f.ai.targetY = humanAlly.y; return; }
    }
    // Se não há humano, segue o aliado bot mais próximo se estiver muito longe
    if (!humanAlly && !threat && allies.length > 0) {
      const nearestAlly = allies.reduce((best, a) => {
        const d = Math.hypot(a.x - f.x, a.y - f.y);
        const bd = Math.hypot(best.x - f.x, best.y - f.y);
        return d < bd ? a : best;
      });
      const d = Math.hypot(nearestAlly.x - f.x, nearestAlly.y - f.y);
      if (d > TILE_SIZE * 5) { f.ai.targetX = nearestAlly.x; f.ai.targetY = nearestAlly.y; return; }
    }
  }

  const enemy = botPickTarget(f);
  if (enemy) {
    const d = Math.hypot(enemy.x - f.x, enemy.y - f.y);
    const alignedX = Math.abs(enemy.y - f.y) < TILE_SIZE * 0.8 && Math.abs(enemy.x - f.x) <= TILE_SIZE * (f.bombRange + 0.3);
    const alignedY = Math.abs(enemy.x - f.x) < TILE_SIZE * 0.8 && Math.abs(enemy.y - f.y) <= TILE_SIZE * (f.bombRange + 0.3);
    if (d <= TILE_SIZE * (f.bombRange + 0.7) && botTrapsEnemy(f, enemy)) {
      if (botTryBomb(f, 1)) { setBotFleeTarget(f); return; }
    }
    else if ((alignedX || alignedY) && d <= TILE_SIZE * (f.bombRange + 0.25)) {
      const aliveCount = fighters.filter(o => o.alive).length;
      const finishMultiplier = aliveCount <= 6 ? 2.2 : 1;
      const chance = (alignedX && alignedY ? 0.98 : 0.85) * f.ai.aggression * finishMultiplier;
      if (botTryBomb(f, chance)) { setBotFleeTarget(f); return; }
    }
    const step = botApproachStep(f, enemy);
    f.ai.targetX = step.x; f.ai.targetY = step.y;
    return;
  }

  // Sem ninguém à vista: investiga a última explosão (bots "ouvem" a arena)
  const boom = match.lastBoom;
  if (boom && match.elapsedTime - boom.t < 2.8 && f.ai.style !== 'farmer') {
    const d = Math.hypot(boom.x - f.x, boom.y - f.y);
    if (d > TILE_SIZE * 2 && d < TILE_SIZE * 9) { f.ai.targetX = boom.x; f.ai.targetY = boom.y; return; }
  }

  if (hasCrateInCross(f) && botTryBomb(f, f.ai.farm)) { f.ai.digAt = match.elapsedTime + 0.9; setBotFleeTarget(f); return; }

  const pu = nearestPowerup(f, 420);
  if (pu) { f.ai.targetX = pu.x; f.ai.targetY = pu.y; return; }
  if (f.ai.targetX === null || f.ai.targetY === null || Math.hypot(f.ai.targetX - f.x, f.ai.targetY - f.y) < TILE_SIZE) {
    const target = randomWalkableNear(f, 6);
    if (target) { f.ai.targetX = target.x; f.ai.targetY = target.y; }
    else { f.ai.targetX = WORLD_PX / 2; f.ai.targetY = WORLD_PX / 2; }
  }
}

function botFinalAggression(f) {
  if (!f || !f.alive || match.demoMode) return;
  const safeWidth = GRID_SIZE - 2 * match.safeRing;
  const finalPhase = match.totalCollapse || safeWidth <= 7 || match.elapsedTime >= 150;
  if (!finalPhase) return;
  const enemy = nearestEnemy(f, TILE_SIZE * 2.5);
  if (!enemy) return;
  const g = worldToGrid(f.x, f.y);
  const hasBombHere = bombs.some(b => !b.exploded && b.c === g.c && b.r === g.r);
  if (!hasBombHere && f.activeBombs < f.maxBombs && match.elapsedTime >= (f.ai.finalBombCd || 0)) {
    if (placeBomb(f, 'NORMAL')) {
      f.ai.finalBombCd = match.elapsedTime + 0.7 + Math.random() * 0.5;
      f.ai.bombCd = match.elapsedTime + 0.7;
      f.ai.pathTimer = 0;
    }
  }
  // Anti-travamento: se não saiu do lugar, escolhe uma célula válida.
  const moved = Math.hypot(f.x - (f.ai.lastX || f.x), f.y - (f.ai.lastY || f.y));
  if (moved < 0.5) {
    const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]].sort(() => Math.random() - 0.5);
    for (const [dc, dr] of dirs) {
      const c = g.c + dc, r = g.r + dr;
      if (isTileWalkable(c, r, f)) { setBotStep(f, { c, r }, 0.1); break; }
    }
  }
  const d = Math.hypot(enemy.x - f.x, enemy.y - f.y);
  if (d <= TILE_SIZE * 1.7 && f.tacticalType === 'SHOCK' && (f.tacticalAmmo.SHOCK || 0) > 0 && (f.shield || f.hp > (enemy.hp || 0))) {
    useTactical(f);
    f.ai.finalBombCd = match.elapsedTime + 1;
  }
  if (d <= TILE_SIZE * 5 && f.dashCooldown <= 0) {
    f.facingAngle = Math.atan2(enemy.y - f.y, enemy.x - f.x);
    f.vx = Math.cos(f.facingAngle);
    f.vy = Math.sin(f.facingAngle);
    tryDash(f);
  }
}

function updateAI(f, dt) {
  botFinalAggression(f);
  f.ai.timer -= dt; f.ai.pathTimer -= dt;
  const moved = Math.hypot(f.x - f.ai.lastX, f.y - f.ai.lastY);
  f.ai.stuckTimer = moved < 0.35 ? f.ai.stuckTimer + dt : 0;
  f.ai.lastX = f.x; f.ai.lastY = f.y;
  if (f.ai.stuckTimer > 0.3) {
    f.ai.stuckTimer = 0; f.ai.targetX = null; f.ai.targetY = null; f.ai.pathTimer = 0;
    // Se travado por mais de 1.5s, solta uma bomba para abrir caminho ou dash
    if (f.ai.stuckTotal > 1.5) {
      f.ai.stuckTotal = 0;
      if (f.activeBombs < f.maxBombs) { botTryBomb(f, 1); setBotFleeTarget(f); return; }
    }
    f.ai.stuckTotal = (f.ai.stuckTotal || 0) + 0.3;
  } else {
    f.ai.stuckTotal = 0;
  }
  if (f.ai.timer <= 0) {
    const r = f.ai.reaction || [0.26, 0.5];
    f.ai.timer = r[0] + Math.random() * (r[1] - r[0]);
    decideBotAction(f);
  }
  const dangerNow = findDanger(f);
  if (dangerNow || f.ai.pathTimer <= 0) replanBotPath(f, dangerNow);
  const dx = f.ai.stepX - f.x, dy = f.ai.stepY - f.y;
  const d = Math.hypot(dx, dy);
  if (d > 6) {
    const { c: curC, r: curR } = worldToGrid(f.x, f.y);
    const { c: stepC, r: stepR } = worldToGrid(f.ai.stepX, f.ai.stepY);
    if (!tileThreatened(curC, curR) && tileThreatened(stepC, stepR)) {
      f.ai.pathTimer = 0;
      f.vx = 0; f.vy = 0;
    } else {
      f.vx = dx / d; f.vy = dy / d;
      if (!dangerNow) {
        let sx = 0, sy = 0;
        for (const o of fighters) {
          if (o === f || !o.alive) continue;
          const ox = f.x - o.x, oy = f.y - o.y;
          const od = Math.hypot(ox, oy);
          if (od < TILE_SIZE * 0.75) {
            if (od < 0.5) { sx += (Math.random() - 0.5) * 2; sy += (Math.random() - 0.5) * 2; }
            else { sx += (ox / od) * (1 - od / (TILE_SIZE * 0.75)); sy += (oy / od) * (1 - od / (TILE_SIZE * 0.75)); }
          }
        }
        if (sx || sy) {
          const sl = Math.hypot(sx, sy);
          f.vx = f.vx * 0.6 + (sx / sl) * 0.4;
          f.vy = f.vy * 0.6 + (sy / sl) * 0.4;
          const nl = Math.hypot(f.vx, f.vy);
          f.vx /= nl; f.vy /= nl;
        }
      }
    }
  } else {
    f.ai.pathTimer = 0;
    f.vx = 0; f.vy = 0;
  }
}

/* ========================================================================
   12. STORM, AIRDROPS & MATCH FLOW (COM VITÓRIA POR TIME)
   ======================================================================== */
function updateStormAndAirdrops(dt) {
  // Colapso Total: ~02:40 em diante a zona acelera para 1 anel a cada ~8 s,
  // com aviso de 3,5 s, até o miolo do mapa. (v194: era 1 anel a cada 6 s
  // desde 02:30 com aviso de 2,5 s — os jogadores acharam rápido demais.)
  const finalRing = MAX_RING - 2;
  const safeWidth = GRID_SIZE - 2 * match.safeRing;
  if (!match.totalCollapse && (match.elapsedTime >= 160 || safeWidth <= 7 || match.safeRing >= finalRing - 1)) {
    match.totalCollapse = true;
    match.stormInterval = Math.min(match.stormInterval, 8);
    match.warningDuration = Math.min(match.warningDuration, 3.5);
    // O ciclo em andamento continua com o aviso já dado (sem corte seco).
    if (UI.stormBanner) UI.stormBanner.classList.remove('hidden');
    if (typeof SFX.playWarning === 'function') SFX.playWarning();
  }
  match.stormTimer -= dt;

  // 💀 Morte súbita: quando sobram poucos vivos e a partida já demora,
  // acelera o ritmo do anel — mas sem cortar o ciclo em andamento, para a
  // zona não fechar em cima do jogador sem aviso.
  const aliveCount = fighters.filter(f => f.alive).length;
  if (!match.suddenDeath && aliveCount <= 4 && match.elapsedTime > 90) {
    match.suddenDeath = true;
    match.stormInterval = Math.min(match.stormInterval, 8);
    match.warningDuration = Math.min(match.warningDuration, 3.5);
    if (UI.stormBanner) UI.stormBanner.classList.remove('hidden');
    if (typeof SFX.playWarning === 'function') SFX.playWarning();
  }

  if (!match.stormWarning && match.stormTimer <= match.warningDuration && match.safeRing < finalRing) {
    match.stormWarning = true;
    UI.stormBanner.classList.remove('hidden');
    SFX.playWarning();
  }
  if (match.stormTimer <= 0) {
    match.stormWarning = false;
    UI.stormBanner.classList.add('hidden');
    if (match.safeRing < finalRing) {
      crushRing(match.safeRing);
      match.safeRing++;
    }
    match.stormTimer = match.stormInterval;
  }

  // Dano contínuo na zona vermelha (fora do anel seguro).
  // Antes, só o fechamento do anel machucava; dava para ficar parado no
  // vermelho entre fechamentos sem perder vida.
  if (!match.demoMode && match.safeRing > 0) {
    match.stormTick += dt;
    if (match.stormTick >= 0.8) {
      match.stormTick = 0;
      const lo = match.safeRing, hi = GRID_SIZE - 1 - match.safeRing;
      for (const f of fighters) {
        if (!f.alive) continue;
        const { c, r } = worldToGrid(f.x, f.y);
        if (c >= lo && c <= hi && r >= lo && r <= hi) continue;
        damageFighter(f, 1, null, true);
      }
    }
  } else {
    match.stormTick = 0;
  }

  if (!activeAirdrop) {
    match.airdropTimer -= dt;
    if (match.airdropTimer <= 0) {
      // Na zona final (3x3) não cai airdrop: não há para onde desviar e o
      // baú virava morte inevitável.
      if (GRID_SIZE - 2 * match.safeRing > 7) spawnAirdropBeacon();
      match.airdropTimer = 28;
    }
  } else if (!activeAirdrop.landed) {
    activeAirdrop.timer -= dt;
    if (activeAirdrop.timer <= 0) {
      activeAirdrop.landed = true;
      UI.airdropBanner.classList.add('hidden');
      const { c, r } = activeAirdrop;
      // Airdrop esmagador: elimina quem estiver embaixo no instante do pouso.
      // Na zona final isso é desativado (não existe esquiva possível).
      const canCrush = GRID_SIZE - 2 * match.safeRing > 7;
      const cx = (c + 0.5) * TILE_SIZE, cy = (r + 0.5) * TILE_SIZE;
      for (const f of fighters) {
        if (!canCrush || !f.alive) continue;
        if (Math.hypot(f.x - cx, f.y - cy) > 0.85 * TILE_SIZE) continue;
        eliminateFighter(f, null, true, 'airdrop');
        spawnParticles(f.x, f.y, '#fbbf24', 18, 170, 0.6);
      }
      if (inBounds(c, r) && (grid[r][c] === CELL.FLOOR || grid[r][c] === CELL.BUSH)) {
        grid[r][c] = CELL.AIRDROP_CRATE; markGridDirty();
        const wx = (c + 0.5) * TILE_SIZE, wy = (r + 0.5) * TILE_SIZE;
        spawnParticles(wx, wy, '#fbbf24', 22, 160, 0.5);
        triggerShake(4, wx, wy);
      }
      activeAirdrop = null;
    }
  }
}

function spawnAirdropBeacon() {
  const ring = clamp(match.safeRing, 1, MAX_RING - 1);
  const minC = ring + 1, maxC = GRID_SIZE - 2 - ring;
  const spots = [];
  for (let r = minC; r <= maxC; r++) {
    for (let c = minC; c <= maxC; c++) {
      if (!inBounds(c, r)) continue;
      if (grid[r][c] !== CELL.FLOOR && grid[r][c] !== CELL.BUSH) continue;
      const occupied = fighters.some(f => f.alive && worldToGrid(f.x, f.y).c === c && worldToGrid(f.x, f.y).r === r);
      if (!occupied) spots.push({ c, r });
    }
  }
  if (!spots.length) { match.airdropTimer = 20; return; }
  const pick = spots[Math.floor(Math.random() * spots.length)];
  activeAirdrop = { c: pick.c, r: pick.r, timer: 7, landed: false };
  UI.airdropBanner.classList.remove('hidden');
  SFX.playWarning();
}

function crushRing(ring) {
  const min = ring, max = GRID_SIZE - 1 - ring;
  triggerShake(4.5);
  for (let r = min; r <= max; r++) {
    for (let c = min; c <= max; c++) {
      if (!(r === min || r === max || c === min || c === max)) continue;
      const tile = grid[r][c];
      if (tile === CELL.CRUSHED) continue;
      grid[r][c] = CELL.CRUSHED;
      cryoTiles.delete(`${c},${r}`);
      powerups = powerups.filter(p => { const g = worldToGrid(p.x, p.y); return !(g.c === c && g.r === r); });
      spawnParticles((c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, '#7f1d1d', 7, 100, 0.55);
    }
  }
  bombs = bombs.filter(b => {
    const { c, r } = worldToGrid(b.x, b.y);
    if (inBounds(c, r) && grid[r][c] === CELL.CRUSHED) {
      const owner = fighters.find(f => f.id === b.ownerId);
      if (owner && b.type === 'NORMAL') owner.activeBombs = Math.max(0, owner.activeBombs - 1);
      spawnParticles(b.x, b.y, '#f97316', 10, 120, 0.4);
      return false;
    }
    return true;
  });
  markGridDirty();
  fighters.forEach(f => {
    if (!f.alive) return;
    const { c, r } = worldToGrid(f.x, f.y);
    if (!inBounds(c, r) || grid[r][c] !== CELL.CRUSHED) return;
    if (f.shield) {
      f.shield = false; f.invulnTimer = 1.5;
      f.x = (GRID_MID + (Math.random() - 0.5) * 2) * TILE_SIZE;
      f.y = (GRID_MID + (Math.random() - 0.5) * 2) * TILE_SIZE;
      addFloatingLabel('SHIELD WARP!', f.x, f.y - 20, '#22d3ee');
      if (isMyFighter(f)) updateHUD();
    } else {
      const spot = stormRescueSpot(f, ring);
      damageFighter(f, 1, null, true);
      if (!f.alive) return;
      if (spot) {
        spawnParticles(f.x, f.y, '#f43f5e', 14, 130, 0.4);
        f.x = spot.x; f.y = spot.y;
        f.vx = 0; f.vy = 0; f.kbX = 0; f.kbY = 0;
        f.ai.targetX = null; f.ai.targetY = null;
        f.ai.stepX = spot.x; f.ai.stepY = spot.y;
        f.ai.lastX = spot.x; f.ai.lastY = spot.y;
        f.ai.pathTimer = 0;
        addFloatingLabel('ZONA!', spot.x, spot.y - 22, '#f43f5e');
      }
      f.invulnTimer = Math.max(f.invulnTimer, 1.2);
      if (isMyFighter(f)) { match.hitFlash = 0.45; triggerShake(7); updateHUD(); }
    }
  });
}

function stormRescueSpot(f, ring) {
  const lo = ring + 1, hi = GRID_SIZE - 2 - ring;
  if (lo > hi) return null;
  const { c: fc, r: fr } = worldToGrid(f.x, f.y);
  let best = null, bestD = Infinity;
  for (let r = lo; r <= hi; r++) {
    for (let c = lo; c <= hi; c++) {
      if (!isTileWalkable(c, r, f)) continue;
      if (fighters.some(o => o !== f && o.alive && Math.floor(o.x / TILE_SIZE) === c && Math.floor(o.y / TILE_SIZE) === r)) continue;
      const d = (c - fc) ** 2 + (r - fr) ** 2;
      if (d < bestD) { bestD = d; best = tileCenter(c, r); }
    }
  }
  return best;
}

function checkMatchEnd(dt) {
  const alive = fighters.filter(f => f.alive);
  const cfg = MODE_CONFIG[match.mode] || MODE_CONFIG.SOLO;

  if (match.mode === 'TUTORIAL') {
    if (!match.demoMode && !match.ended && tutorial.active) checkTutorialEnd();
    return;
  }

  if (match.demoMode) {
    // Mini-arena de aquecimento: reinicia de tempos em tempos e quando sobra
    // só um vivo (o dano é zero no demo, então o relógio é a rede de segurança).
    if (alive.length <= 1 || match.elapsedTime > 24) {
      match.demoRestart += dt;
      if (match.demoRestart > 1.2) initArena(true, match.mode, match.mapId);
    } else match.demoRestart = 0;
    return;
  }
  if (cfg.duel) { updateDuel(dt); return; }
  if (match.ended) return;
  if (match.netRole === 'guest') return;

  // Teto de 3:30: decide por corações e depois por abates.
  if (match.elapsedTime >= (match.timeLimit || 210) && !match.ended) {
    const alive = fighters.filter(f => f.alive && !f.downed);
    if (alive.length > 1) {
      alive.sort((a, b) => (b.hp - a.hp) || ((b.kills || 0) - (a.kills || 0)));
      const best = alive[0];
      const tied = alive.filter(f => f.hp === best.hp && (f.kills || 0) === (best.kills || 0)).length > 1;
      const human = getHuman();
      // Colocação real de quem está vivo: se sobrou 4 vivos e o humano está
      // entre eles, ele pode ser #1..#4 (nunca #16 pelo valor inicial).
      const humanAliveIdx = human ? alive.indexOf(human) : -1;
      if (humanAliveIdx >= 0) match.humanRank = humanAliveIdx + 1;
      const win = tied ? false : (cfg.teamMode ? !!(human && best.team === human.team) : !!best.isHuman);
      endMatch(win, !!cfg.teamMode, { draw: tied, timeUp: true, humanAlive: humanAliveIdx >= 0 });
      return;
    }
  }
  
  // 🆕 Modo de time: vitória quando um time é eliminado
  if (cfg.teamMode) {
    const team1Alive = fighters.filter(f => f.team === 1 && f.alive).length;
    const team2Alive = fighters.filter(f => f.team === 2 && f.alive).length;
    
    updateTeamsHUD(team1Alive, team2Alive);
    
    if (team1Alive === 0) {
      endMatch(false, true);
      return;
    }
    if (team2Alive === 0) {
      endMatch(true, true);
      return;
    }
    return;
  }
  
  // Modo normal (Battle Royale)
  const humans = getHumans();
  if (!humans.length) return;
  const localHumans = humans.filter(f => controlOf(f.device) !== null);
  // Empate por duplo KO: ninguém sobrou vivo ao mesmo tempo.
  if (alive.length === 0 && localHumans.length) {
    endMatch(false, false, { draw: true });
    return;
  }
  if (localHumans.length && localHumans.every(f => !f.alive) && alive.length <= 1) {
    endMatch(false, false);
    return;
  }
  if (alive.length === 1) {
    const last = alive[0];
    endMatch(last.isHuman && controlOf(last.device) !== null, false);
  }
}

function updateTeamsHUD(team1Alive, team2Alive) {
  const hudTeams = document.getElementById('hudTeams');
  const t1El = document.getElementById('team1Alive');
  const t2El = document.getElementById('team2Alive');
  if (!hudTeams || !t1El || !t2El) return;
  
  const cfg = MODE_CONFIG[match.mode] || MODE_CONFIG.SOLO;
  if (cfg.teamMode) {
    hudTeams.classList.remove('hidden');
    t1El.textContent = team1Alive;
    t2El.textContent = team2Alive;
  } else {
    hudTeams.classList.add('hidden');
  }
}

function renderPodium(win) {
  const box = document.getElementById('endPodium');
  if (!box) return;
  const alive = fighters.filter(f => f.alive);
  const list = fighters.slice().sort((a, b) => {
    const aWin = alive.includes(a) ? 1 : 0, bWin = alive.includes(b) ? 1 : 0;
    if (aWin !== bWin) return bWin - aWin;
    return (b.kills || 0) - (a.kills || 0);
  }).slice(0, 3);
  if (!list.length) { box.classList.add('hidden'); return; }
  // Medalhas automáticas.
  const topKills = fighters.reduce((m, f) => Math.max(m, f.kills || 0), 0);
  const reviveName = (net && net.reviveCounts) ? Object.keys(net.reviveCounts).sort((a, b) => net.reviveCounts[b] - net.reviveCounts[a])[0] : null;
  const survivor = alive.find(f => f.isHuman) || alive[0] || null;
  const medalsFor = (f) => {
    const out = [];
    if (f === survivor && alive.length) out.push('🛡️ Sobrevivente');
    if (topKills > 0 && (f.kills || 0) === topKills) out.push('👑 Rei das Explosões');
    if (reviveName && f.name === reviveName) out.push('⚕️ Médico do Time');
    if (f.isHuman) out.push(win ? '🏆 Campeão' : '💀 Guerreiro');
    return out.slice(0, 2).join(' · ');
  };
  box.innerHTML = list.map((f, i) => {
    const cls = i === 0 ? 'p1' : i === 1 ? 'p2' : 'p3';
    return `<div class="podium-slot ${cls}">
      <span class="podium-ava">${f.isHuman ? (GameState.state.profile.avatar || '🐍') : (f.avatar || '🤖')}</span>
      <span class="podium-name">${escapeHtml(f.name || 'BOT')}</span>
      <span class="podium-medal">${medalsFor(f)}</span>
      <span class="podium-block">${i + 1}º</span>
    </div>`;
  }).join('');
  box.classList.remove('hidden');
}

function renderEndRankedLine(win) {
  const el = document.getElementById('endRankedLine');
  if (!el) return;
  let paintRaf = null;
  // 🪙 Animação de pontos: o número "conta" de 0 até o delta com efeito de
  // pop (verde para ganho, vermelho para perda) e mostra o antes → depois.
  const paint = (delta, animate = true) => {
    const d = Number(delta) || 0;
    const after = (match.rankedResult && Number.isFinite(Number(match.rankedResult.points)))
      ? Number(match.rankedResult.points) : null;
    const before = after != null ? after - d : null;
    const arrow = (before != null && d !== 0) ? ` · ${before} → ${after}` : '';
    const tone = d > 0 ? 'up' : d === 0 ? 'neutral' : 'down';
    el.className = 'end-ranked ' + tone;
    void el.offsetWidth;
    if (d !== 0) el.classList.add(d > 0 ? 'pop-up' : 'pop-down');
    if (!animate || d === 0) {
      el.textContent = (d > 0 ? `+${d} PTS` : d === 0 ? '0 PTS' : `${d} PTS`) + arrow;
      return;
    }
    if (paintRaf) cancelAnimationFrame(paintRaf);
    const started = performance.now();
    const dur = 650;
    const step = (now) => {
      const k = Math.min(1, (now - started) / dur);
      const eased = 1 - Math.pow(1 - k, 3);
      const shown = Math.round(d * eased);
      el.textContent = (shown > 0 ? `+${shown}` : `${shown}`) + ' PTS';
      if (k < 1) {
        paintRaf = requestAnimationFrame(step);
      } else {
        el.textContent = (d > 0 ? `+${d} PTS` : `${d} PTS`) + arrow;
        paintRaf = null;
      }
    };
    paintRaf = requestAnimationFrame(step);
  };
  if (match.rankedResult) {
    if (match.rankedResult.eligible === false) {
      el.textContent = currentLang === 'en' ? 'RANKED: GOOGLE ACCOUNT ONLY' : 'RANKED: SÓ CONTA GOOGLE';
      el.className = 'end-ranked neutral';
      return;
    }
    paint(Number(match.rankedResult.delta) || 0);
    return;
  }
  if (match.netRole || match.mode === 'TUTORIAL' || match.mode === 'DUEL') {
    el.classList.add('hidden');
    return;
  }
  // OFFLINE vs bots: o cliente NÃO calcula pontos. Envia a colocação ao
  // servidor, que é a fonte única, e apenas exibe o delta devolvido por ele.
  const F = window.FirebaseSync;
  if (!F || !F.isGoogle || !F.getIdToken) {
    el.textContent = currentLang === 'en' ? 'RANKED: GOOGLE ACCOUNT ONLY' : 'RANKED: SÓ CONTA GOOGLE';
    el.className = 'end-ranked neutral';
    return;
  }
  if (match.rankedPending) {
    el.textContent = '…';
    el.className = 'end-ranked neutral';
    return;
  }
  match.rankedPending = true;
  el.textContent = '…';
  el.className = 'end-ranked neutral';
  (async () => {
    try {
      const aliveNow = fighters.filter(f => f.alive).length;
      const placement = win ? 1 : Math.max(2, Math.min(fighters.length || 16, match.humanRank || (aliveNow + 1)));
      const idToken = await F.getIdToken();
      const base = String(window.BLAST_SERVER || location.origin || '').replace(/\/+$/, '');
      const matchId = match.matchId || (match.matchId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
      const duration = Math.round(match.elapsedTime || 0);
      const res = await fetch(base + '/api/ranked/offline', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          placement,
          matchId,
          duration,
          ticket: match.offlineTicket || undefined,
          name: GameState.state.profile.nick || '',
          uid: F.uid,
          idToken
        })
      });
      const data = await res.json().catch(() => ({}));
      match.rankedPending = false;
      const r = data && data.ranked;
      if (!r || r.eligible === false) {
        el.textContent = currentLang === 'en' ? 'RANKED: GOOGLE ACCOUNT ONLY' : 'RANKED: SÓ CONTA GOOGLE';
        el.className = 'end-ranked neutral';
        return;
      }
      // Teto diário de bots: a partida continua valendo XP/troféus, mas a
      // tabela não mexe depois das 15 do dia — o servidor devolve capped.
      if (r.capped) {
        const dict2 = I18N[currentLang] || I18N.pt;
        const comp2 = (window.GameState && GameState.applyRanked) ? GameState.applyRanked(r) : null;
        match.rankedResult = {
          eligible: true, delta: 0,
          points: comp2 ? comp2.leaguePoints : Number(r.points) || 0,
          placement: r.placement || placement, reason: 'bot', capped: true
        };
        el.className = 'end-ranked neutral';
        el.textContent = (dict2.botCapReached || '0 PTS • limite diário de bots ({n}) — jogue ONLINE para pontuar')
          .replace('{n}', r.limit || 15);
        if (typeof renderLeague === 'function') renderLeague();
        return;
      }
      const comp = (window.GameState && GameState.applyRanked) ? GameState.applyRanked(r) : null;
      match.rankedResult = {
        eligible: true, delta: Number(r.delta) || 0,
        points: comp ? comp.leaguePoints : Number(r.points) || 0,
        placement: r.placement || placement, reason: r.reason || 'bot'
      };
      if (window.FirebaseSync && FirebaseSync.saveRankedNow) {
        Promise.resolve(FirebaseSync.saveRankedNow(r)).catch(() => {});
      }
      paint(Number(r.delta) || 0);
      const elimRankedEl = document.getElementById('elimRanked');
      if (elimRankedEl) {
        const d = Number(r.delta) || 0;
        elimRankedEl.textContent = d > 0 ? `+${d} PTS` : d === 0 ? '0 PTS' : `${d} PTS`;
        elimRankedEl.style.color = d > 0 ? '#6ee7b7' : d === 0 ? '#cbd5e1' : '#fca5a5';
        elimRankedEl.classList.remove('hidden');
      }
      if (typeof renderLeague === 'function') renderLeague();
      if (typeof updateEndLeagueLine === 'function') {
        const ls = document.getElementById('endLeagueLine');
        if (ls && !ls.classList.contains('hidden')) {
          const d = Number(r.delta) || 0;
          const dict = I18N[currentLang] || I18N.pt;
          ls.textContent = (dict.endLeaguePts || '{n} PTS NA LIGA').replace('{n}', (d > 0 ? '+' : '') + d);
        }
      }
    } catch (e) {
      match.rankedPending = false;
      el.classList.add('hidden');
    }
  })();
}

/* 🔥 Fim de partida: mostra a sequência de vitórias ativa. */
function renderEndStreakLine() {
  const el = document.getElementById('endStreakLine');
  if (!el) return;
  const dict = I18N[currentLang] || I18N.pt;
  const streak = Number(prefs.winStreak) || 0;
  if (streak >= 2) {
    el.textContent = (dict.streakEnd || '🔥 SEQUÊNCIA: {n} VITÓRIAS').replace('{n}', streak)
      + ' · ' + (dict.streakBonus || '+15% moedas e XP');
    el.classList.remove('hidden');
  } else {
    el.textContent = '';
    el.classList.add('hidden');
  }
}

/* 🎖️ Fim de partida: XP de maestria do herói usado (e nível novo, se subiu). */
function renderEndMasteryLine(summary) {
  const el = document.getElementById('endMasteryLine');
  if (!el) return;
  const m = summary && summary.mastery;
  if (!m) {
    el.textContent = '';
    el.classList.add('hidden');
    return;
  }
  const dict = I18N[currentLang] || I18N.pt;
  const hero = (typeof CHARACTER_MAP !== 'undefined' && CHARACTER_MAP[m.charId])
    ? CHARACTER_MAP[m.charId].name : m.charId;
  el.className = 'end-mastery';
  if (m.leveledUp) {
    el.textContent = (dict.masteryLevelUp || '🎖️ {hero} — NÍVEL {n}! +{coins} 💰')
      .replace('{hero}', hero).replace('{n}', m.after.level).replace('{coins}', m.coins);
    el.classList.add('levelup');
    if (typeof SFX !== 'undefined' && SFX.playUnlock) SFX.playUnlock();
  } else {
    el.textContent = (dict.masteryEndLine || '🎖️ {hero} +{xp} XP')
      .replace('{hero}', hero).replace('{xp}', m.gain) + ' · Nv ' + m.after.level;
  }
  el.classList.remove('hidden');
}

/* A próxima partida é SEMPRE manual: o fim de partida mostra o botão
   "JOGAR NOVAMENTE" e nada inicia sozinho — o jogador decide quando
   entrar na próxima rodada. (Sem contagem automática.) */

function endMatch(win, isTeamMode = false, opts = {}) {
  if (typeof stopEliminationFlow === 'function') stopEliminationFlow();
  if (typeof stopEliminationSpectate === 'function') stopEliminationSpectate();
  if (match.ended) return;
  if (match.mode === 'DUEL' && duel.active && !duel.over && !opts.forceDuelEnd) return;
  // A voz é só da partida: encerra o microfone e esconde o painel.
  if (window.VoiceChat) window.VoiceChat.setVisible(false);
  const shouldRecord = opts.record !== false;
  if (!shouldRecord) match.lastXp = 0;
  match.ended = true; match.running = false; match.shake = 0;
  wakeLockSync();
  // 📊 Telemetria: fim de partida (usa winner/human declarados logo abaixo)
  setTimeout(() => {
    const w = fighters.find(f => f.alive) || null;
    telemetryMatchEnded(Math.round(match.elapsedTime), w ? w.id : 'none', match.mode);
  }, 0);
  resetJoystick();
  const endDoubleBtn = document.getElementById('btnDoubleReward');
  if (endDoubleBtn) endDoubleBtn.classList.add('hidden');
  const endEventEl = document.getElementById('endEventLine');
  if (endEventEl) { endEventEl.textContent = ''; endEventEl.classList.add('hidden'); }
  const endBracketEl = document.getElementById('endBracketLine');
  if (endBracketEl) { endBracketEl.textContent = ''; endBracketEl.className = 'end-bracket hidden'; }
  const human = getHuman();
  const winner = fighters.find(f => f.alive) || null;
  const total = fighters.length;
  const rank = win ? 1 : (match.humanRank || (fighters.filter(f => f.alive).length + 1));
  const dict = I18N[currentLang];
  // Em modos de time, a vitória é do time — mesmo que o último sobrevivente
  // seja um bot aliado. Em modos normais, só conta se o humano sobreviveu.
  // ⏱️ Tempo esgotado (v198): quem venceu já foi decidido em `win` (corações e
  // abates) — sem isso, um campeão por tempo era registrado como derrota.
  const ownerWon = match.mode === 'DUEL'
    ? !!win
    : (isTeamMode ? !!win : (opts.timeUp ? !!win : (!!winner && winner === human)));
  // 📱 Fim de partida: vibração de vitória (padrão curto) / derrota (longa).
  if (!match.demoMode) haptic(ownerWon ? [36, 46, 36] : 140);
  const competitive = isCompetitiveEnd();
  // Confronto da chave não soma pontos de Liga: a tabela já definiu o G8 e
  // o mata-mata é eliminatório (só troféus/estatísticas contam).
  const league = isOnlineMode(match.mode) && (!!match.netRole || !!net.role) && !match.bracketSlot;
  const effort = competitive ? {
    roundsWon: match.mode === 'DUEL' ? (duel.wins[0] || 0) : 0,
    heartsTaken: match.mode === 'DUEL' ? (duel.heartsTaken || 0) : (match.humanHeartsTaken || 0),
    survived: match.mode === 'DUEL' ? (duel.seriesTime || 0) : (match.humanSurvived != null ? match.humanSurvived : match.elapsedTime),
    earlySelfKill: match.mode === 'DUEL' ? !!duel.earlySelfKill : !!match.selfKillEarly
  } : null;

  if (UI.btnPlayAgain) {
    const label = UI.btnPlayAgain.querySelector('span');
    if (label) label.textContent = net.role ? dict.rematchBtn : dict.playAgainBtn;
  }

  // Duelo local 1v1: mostra explicitamente qual jogador venceu
  if (match.mode === 'LOCAL' && !match.netRole) {
    const control = winner ? controlOf(winner.device) : null;
    const p2Won = control === 'p2';
    UI.endTrophy.textContent = winner ? '🏆' : '🤝';
    UI.endRank.textContent = dict.tagLocalDuel;
    UI.endRank.className = winner
      ? 'inline-block px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 font-display font-extrabold text-sm mb-1'
      : 'inline-block px-3 py-1 rounded-full bg-slate-500/20 border border-slate-400/50 text-slate-300 font-display font-extrabold text-sm mb-1';
    UI.endTitle.textContent = !winner ? dict.drawTitle : (p2Won ? dict.p2WinTitle : dict.p1WinTitle);
    UI.endSub.textContent = !winner ? dict.drawSub : (p2Won ? dict.p2Wins : dict.p1Wins);
    UI.endKills.textContent = winner ? winner.kills : 0;
    UI.endTime.textContent = formatTime(match.elapsedTime);
    renderPodium(!!winner);
    UI.endModal.classList.remove('hidden');
    renderEndRankedLine(!!winner);
    // 🎵 v196: resultado em silêncio total (sem fanfarra de vitória/derrota).
    let localSummary = null;
    if (shouldRecord) localSummary = recordCareer({ win: ownerWon, kills: human ? human.kills : 0, mode: match.mode, time: match.elapsedTime, competitive: false, league: false });
    updateEndLeagueLine(localSummary);
    applyEndButtons(false);
    updateEndXpLine();
    renderEndStreakLine();
    renderEndMasteryLine(localSummary);
    return;
  }

  // Empate por duplo KO: ninguém sobrou vivo.
  if (opts.draw) {
    UI.endTrophy.textContent = '🤝';
    UI.endRank.textContent = `#${match.humanRank || fighters.length} / ${total}`;
    UI.endRank.className = 'inline-block px-3 py-1 rounded-full bg-slate-500/20 border border-slate-400/50 text-slate-300 font-display font-extrabold text-sm mb-1';
    UI.endTitle.textContent = dict.drawTitle;
    UI.endSub.textContent = dict.drawSub;
    UI.endKills.textContent = human ? human.kills : 0;
    UI.endTime.textContent = formatTime(match.elapsedTime);
    renderPodium(false);
    UI.endModal.classList.remove('hidden');
    renderEndRankedLine(false);
    const drawSummary = opts.record !== false
      ? recordCareer({ win: false, draw: true, kills: human ? human.kills : 0, mode: match.mode, time: match.elapsedTime, competitive: false, league: false })
      : null;
    updateEndLeagueLine(null);
    applyEndButtons(false);
    updateEndXpLine();
    renderEndStreakLine();
    renderEndMasteryLine(drawSummary);
    return;
  }

  UI.endTrophy.textContent = win ? '🏆' : '💀';
  UI.endRank.textContent = isTeamMode ? (win ? dict.teamWinBadge : dict.teamLoseBadge) : `#${rank} / ${total}`;
  UI.endRank.className = win
    ? 'inline-block px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 font-display font-extrabold text-sm mb-1'
    : 'inline-block px-3 py-1 rounded-full bg-rose-500/20 border border-rose-400/50 text-rose-300 font-display font-extrabold text-sm mb-1';
  
  let subtitle = win ? dict.winSub : dict.loseSub;
  if (isTeamMode) {
    subtitle = win ? dict.teamWinSub : dict.teamLoseSub;
    UI.endTitle.textContent = win ? dict.teamWinTitle : dict.teamLoseTitle;
  } else if (isOnlineMode(match.mode)) {
    subtitle = win ? dict.onlineWinSub : dict.onlineLoseSub;
    UI.endTitle.textContent = win ? dict.onlineWinTitle : dict.onlineLoseTitle;
  } else if (win && winner) {
    if (match.mode === 'TEAM1v1') subtitle = dict.duelWinSub;
    UI.endTitle.textContent = dict.winTitle;
  } else {
    UI.endTitle.textContent = win ? dict.winTitle : dict.loseTitle;
  }
  if (!win && !isTeamMode && match.mode !== 'LOCAL' && !isOnlineMode(match.mode) && match.lastDeath) {
    const ld = match.lastDeath;
    if (ld.hazard === 'lava') subtitle = dict.deathByLava;
    else if (ld.storm || (!ld.killer && !ld.self)) subtitle = dict.deathByStorm;
    else if (ld.self) subtitle = dict.deathBySelf;
    else subtitle = dict.deathByBomb.replace('{name}', ld.killer);
  }
  
  if (opts && opts.timeUp && opts.humanAlive && !win && !isOnlineMode(match.mode)) {
    UI.endTrophy.textContent = '⏱️';
    UI.endTitle.textContent = dict.timeUpTitle || 'TEMPO ESGOTADO!';
    subtitle = dict.timeUpSub || 'A arena chegou ao limite de tempo. Veja sua colocação!';
  }
  UI.endSub.textContent = subtitle;
  if (match.mode === 'DUEL') {
    UI.endTitle.textContent = win ? (dict.duelSeriesWon || 'SÉRIE VENCIDA!') : (dict.duelSeriesLost || 'SÉRIE PERDIDA');
    UI.endRank.textContent = `MD${duel.best} · ${duel.wins[0]} × ${duel.wins[1]}`;
    UI.endSub.textContent = (dict.duelSeriesSub || '{a} × {b} — {bo}')
      .replace('{a}', duel.wins[0]).replace('{b}', duel.wins[1]).replace('{bo}', `MD${duel.best}`);
  }
  // O placar pessoal mostra sempre as eliminações do jogador humano,
  // nunca as do bot aliado que porventura tenha sobrevivido.
  UI.endKills.textContent = human ? human.kills : 0;
  UI.endTime.textContent = formatTime(match.elapsedTime);
  renderPodium(win);
  UI.endModal.classList.remove('hidden');
  renderEndRankedLine(win);
  
  // 🎵 v196: sem fanfarra no resultado (silêncio total).
  const myKills = human ? human.kills : 0;
  let leagueSummary = null;
  if (shouldRecord) {
    leagueSummary = recordCareer({
      win: ownerWon,
      kills: myKills,
      mode: match.mode,
      time: match.elapsedTime,
      competitive,
      league,
      effort
    });
    if (match.mode === 'DUEL' && duel.kind === 'copa') {
      copaApplyResult(ownerWon);
      if (GameState.state.copa.status === 'champion') {
        UI.endTitle.textContent = dict.copaWinTitle || 'CAMPEÃO DA COPA!';
        UI.endSub.textContent = dict.copaWinSub || 'Você venceu as três partidas da Copa Relâmpago!';
      }
    }
    if (match.mode === 'DUEL' && duel.kind === 'bracket' && duel.bracketId) {
      GameState.setBracketResult(duel.bracketId, ownerWon ? 'won' : 'lost');
      duel.bracketId = null;
    }
    // Mata-mata online: o resultado é decidido pelo servidor a partir do
    // estado final da partida. Até o registro oficial, a chave local não avança.
    if (isOnlineMode(match.mode) && match.bracketSlot) {
      bracketReportResult(match.bracketSlot);
    }
  }
  // Evento rotativo: 2 vitórias no mesmo ciclo de 3h pagam +35 moedas e
  // +25 XP (+50 na Hora do Passe). XP é fixo, sem multiplicador de missão.
  if (shouldRecord && match.eventMode) {
    const evDict = I18N[currentLang] || {};
    const prog = GameState.eventProgress();
    if (ownerWon) {
      const reward = GameState.registerEventWin();
      if (reward && reward.first) {
        endEventEl.textContent = evDict.eventFirstReward || '🎪 Evento: 1ª vitória! +10 moedas. Mais 1 para +35 moedas e +25 XP.';
      } else if (reward) {
        const gained = addXp(reward.xp, 'Evento', { raw: true });
        match.lastXp = (match.lastXp || 0) + gained;
        endEventEl.textContent = (evDict.eventRewardGranted || '🎪 Evento: +35 moedas e +{x} XP pela 2ª vitória!').replace('{x}', gained);
      } else {
        endEventEl.textContent = (evDict.eventProgressLine || '🎪 Evento: vitória {n}/2 — mais {m} para a recompensa.')
          .replace('{n}', GameState.eventProgress().wins).replace('{m}', Math.max(0, 2 - GameState.eventProgress().wins));
      }
    } else {
      endEventEl.textContent = (evDict.eventLossLine || '🎪 Evento: {n}/2 vitórias neste ciclo.').replace('{n}', prog.wins);
    }
    endEventEl.classList.remove('hidden');
    updateEndXpLine();
  }
  updateEndLeagueLine(leagueSummary);
  renderEndStreakLine();
  renderEndMasteryLine(leagueSummary);
  // Revanche não existe em confronto eliminatório: repetir a partida não
  // pode reabrir a chave já confirmada.
  applyEndButtons(competitive, competitive && isOnlineMode(match.mode) && !!net.role && !match.bracketSlot);
  // Dobrar a recompensa: só vitória ONLINE 1v1 válida, 2x por dia.
  if (endDoubleBtn && shouldRecord && ownerWon && isOnlineMode(match.mode) && league) {
    if (!ADS_ENABLED) {
      endDoubleBtn.classList.add('hidden');
    } else {
      const st = GameState.adStatus('double');
      endDoubleBtn.classList.toggle('hidden', !st.ok);
      endDoubleBtn.disabled = !st.ok;
    }
  }
  updateEndXpLine();
  updateRotateGate();
}

/* ========================================================================
   12.1 PAUSA & RETORNO AO LOBBY
   ======================================================================== */
function pauseGame(fromHidden = false) {
  if (spectate.active) return;
  if (!match.running || match.demoMode || match.ended) return;
  if (match.netRole) return; // pausar online congelaria o outro jogador
  if (match.paused) return;
  match.paused = true;
  if (UI.pauseSubtitle) {
    UI.pauseSubtitle.textContent = fromHidden
      ? 'O jogo foi para segundo plano. Toque em continuar quando estiver pronto.'
      : 'Respire. A arena espera por você.';
  }
  if (UI.pauseModal) UI.pauseModal.classList.remove('hidden');
  resetJoystick();
}

function resumeGame() {
  match.paused = false;
  match.pausedByRotate = false;
  if (UI.pauseModal) UI.pauseModal.classList.add('hidden');
  resetJoystick();
  lastTime = performance.now() / 1000;
}

/* 📤 Cartão de resultado compartilhável (WhatsApp/redes): desenha o
   resultado da última partida num cartão bonito e abre o compartilhar
   nativo; sem suporte (ou cancelado), baixa a imagem. Tudo local — nada
   sai do aparelho sem o jogador tocar em compartilhar. */
function buildResultCardCanvas() {
  const W = 1080, H = 1350;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const human = (typeof getHuman === 'function') ? getHuman() : null;
  const win = !!(human && human.alive);
  const rank = win ? 1 : (match.humanRank || 2);
  const total = (typeof fighters !== 'undefined' && fighters.length) || 16;
  const kills = human ? (human.kills || 0) : 0;
  const survived = match.humanSurvived != null ? match.humanSurvived : (match.elapsedTime || 0);
  const dict = I18N[currentLang] || I18N.pt;
  const accent = win ? '#fbbf24' : '#38bdf8';
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#0b1220');
  grad.addColorStop(0.55, '#0f172a');
  grad.addColorStop(1, '#111c33');
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  g.fillStyle = win ? 'rgba(251,191,36,0.10)' : 'rgba(56,189,248,0.08)';
  g.beginPath(); g.arc(W / 2, 430, 380, 0, Math.PI * 2); g.fill();
  g.strokeStyle = accent; g.lineWidth = 10;
  g.strokeRect(34, 34, W - 68, H - 68);
  g.textAlign = 'center';
  g.fillStyle = '#34d399';
  g.font = '900 74px "Chakra Petch", Arial, sans-serif';
  g.fillText('BLAST ROYALE', W / 2, 168);
  g.fillStyle = '#475569';
  g.font = '700 30px Arial, sans-serif';
  g.fillText('💣 TACTICAL BOMB ARENA', W / 2, 218);
  g.font = '185px Arial, sans-serif';
  g.fillText(win ? '🏆' : '💣', W / 2, 520);
  g.fillStyle = accent;
  g.font = '900 82px "Chakra Petch", Arial, sans-serif';
  g.fillText(win
    ? (dict.shareCardWin || 'VITÓRIA ROYALE!')
    : (dict.shareCardRank || '#{n} de {t}').replace('{n}', rank).replace('{t}', total), W / 2, 662);
  const nick = String((GameState.state.profile && GameState.state.profile.nick) || 'JOGADOR').slice(0, 15);
  const avatar = (GameState.state.profile && GameState.state.profile.avatar) || '🐍';
  g.fillStyle = '#e2e8f0';
  g.font = '900 62px Arial, sans-serif';
  g.fillText(`${avatar} ${nick}`, W / 2, 792);
  g.fillStyle = '#94a3b8';
  g.font = '700 44px Arial, sans-serif';
  g.fillText((dict.shareCardKills || '💥 {n} eliminações').replace('{n}', kills), W / 2, 902);
  const mm = Math.floor(survived / 60), ss = Math.floor(survived % 60);
  g.fillText((dict.shareCardTime || '⏱ sobreviveu {t}').replace('{t}', `${mm}:${String(ss).padStart(2, '0')}`), W / 2, 972);
  g.fillStyle = '#64748b';
  g.font = '700 34px Arial, sans-serif';
  g.fillText(String(match.mode || 'SOLO') + ' • ' + new Date().toLocaleDateString(), W / 2, 1054);
  g.fillStyle = '#34d399';
  g.font = '800 40px Arial, sans-serif';
  g.fillText(dict.shareCardTagline || 'Jogue de graça no navegador', W / 2, 1186);
  g.fillStyle = '#e2e8f0';
  g.font = '700 46px "Chakra Petch", Arial, sans-serif';
  g.fillText(location.host, W / 2, 1246);
  return c;
}

function resultCardDataUrl() {
  return buildResultCardCanvas().toDataURL('image/png');
}

async function shareMatchResult() {
  if (match.demoMode) return;
  const dict = I18N[currentLang] || I18N.pt;
  let dataUrl = '';
  try { dataUrl = resultCardDataUrl(); }
  catch (e) {
    if (typeof showToast === 'function') showToast(dict.shareError || 'Não foi possível gerar a imagem.');
    return;
  }
  const url = location.origin + location.pathname;
  const nick = (GameState.state.profile && GameState.state.profile.nick) || 'Blast Royale';
  const text = `${nick} no Blast Royale! ${url}`;
  try {
    const b64 = dataUrl.split(',')[1] || '';
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    const file = new File([arr], 'blast-royale.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], text, url });
      return;
    }
    if (navigator.share) {
      await navigator.share({ title: 'Blast Royale', text, url });
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
  }
  // Fallback (PC/desktop): baixa a imagem pronta pra postar.
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = 'blast-royale.png';
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (typeof showToast === 'function') showToast(dict.shareSaved || '📥 Imagem baixada! Poste onde quiser.');
}

function leaveMatchToLobby() {
  if (window.VoiceChat) window.VoiceChat.setVisible(false);
  if (net.role) { netLeaveRoom(); return; }
  // Se saiu da partida contra bots enquanto ainda estava vivo, conta como abandono (último lugar).
  if (!match.netRole && match.mode !== 'TUTORIAL' && match.mode !== 'DUEL' && !match.demoMode && match.running && !match.rankedResult && !match.rankedPending) {
    match.humanRank = fighters.length || 16;
    renderEndRankedLine(false);
  }
  applyEndButtons(false);
  tutorial.active = false; tutorial.finished = false; tutorial.busy = false;
  clearTimeout(tutorial.completeTimer);
  hideTutorialLayer();
  const again = UI.btnPlayAgain && UI.btnPlayAgain.querySelector('span');
  if (again) again.textContent = I18N[currentLang].playAgainBtn;
  UI.endModal.classList.add('hidden');
  UI.hud.classList.add('hidden');
  UI.startScreen.classList.remove('hidden');
  renderProgress();
  renderSkins();
  refreshLobbyScreens();
  match.running = false; match.ended = false; match.paused = false; match.pausedByRotate = false;
  wakeLockSync();
  duel.active = false; duel.over = false; duel.roundOver = false; duel.roundTimer = 0;
  clearTimeout(duel.bannerTimer);
  const banner = document.getElementById('duelBanner');
  if (banner) banner.classList.remove('show');
  updateDuelHUD();
  resetJoystick();
  const hudTeams = document.getElementById('hudTeams');
  if (hudTeams) hudTeams.classList.add('hidden');
  match.netRole = null;
  initArena(true, selectedMode, selectedMap);
}

function pauseToLobby() {
  resumeGame();
  leaveMatchToLobby();
}

/* ========================================================================
   12.2 TUTORIAL DE PRIMEIRA PARTIDA
   ======================================================================== */
const TUTORIAL_STEPS = [
  {
    id: 'move', anchor: 'player', pointer: { pt: 'MOVER', en: 'MOVE' },
    keys: ['WASD', 'JOYSTICK'],
    title: { pt: '1. MOVIMENTO', en: '1. MOVEMENT' },
    text: {
      pt: 'Use WASD (ou arraste o joystick) para se mover pela arena. O objetivo é ser o último de pé!',
      en: 'Use WASD (or drag the joystick) to move around the arena. Your goal is to be the last one standing!'
    }
  },
  {
    id: 'bomb', anchor: 'player', pointer: { pt: 'ESPAÇO', en: 'SPACE' },
    keys: ['ESPAÇO', 'BOTÃO 💣'],
    title: { pt: '2. SOLTE UMA BOMBA', en: '2. DROP A BOMB' },
    text: {
      pt: 'Pressione ESPAÇO (ou o botão 💣) para soltar uma bomba. Ela explode em 2 segundos — saia do alcance!',
      en: 'Press SPACE (or the 💣 button) to drop a bomb. It blows up in 2 seconds — get out of range!'
    }
  },
  {
    id: 'crate', anchor: 'crate', pointer: { pt: 'CAIXA', en: 'CRATE' },
    keys: ['ESPAÇO', 'ANDAR'],
    title: { pt: '3. DESTRUA UMA CAIXA', en: '3. BREAK A CRATE' },
    text: {
      pt: 'Bombas destroem caixas e revelam itens. Solte uma bomba ao lado da caixa destacada e saia correndo!',
      en: 'Bombs break crates and reveal items. Drop a bomb next to the highlighted crate and run away!'
    }
  },
  {
    id: 'pickup', anchor: 'pickup', pointer: { pt: 'ITEM', en: 'ITEM' },
    keys: ['ANDAR'],
    title: { pt: '4. COLETE PODERES', en: '4. GRAB POWER-UPS' },
    text: {
      pt: 'Passe por cima dos itens brilhantes para ganhar mais bombas, alcance e velocidade.',
      en: 'Walk over the glowing items to gain extra bombs, range and speed.'
    }
  },
  {
    id: 'dash', anchor: 'dash', pointer: { pt: 'DASH', en: 'DASH' },
    keys: ['SHIFT', 'BOTÃO ⚡'],
    title: { pt: '5. ESQUIVA DASH', en: '5. DASH DODGE' },
    text: {
      pt: 'O dash é um impulso rápido com breve invulnerabilidade. Use SHIFT ou o botão ⚡ para escapar de explosões.',
      en: 'Dash is a quick burst with brief invulnerability. Use SHIFT or the ⚡ button to escape explosions.'
    }
  },
  {
    id: 'tactical', anchor: 'tactical', pointer: { pt: 'TÁTICA', en: 'TACTICAL' },
    keys: ['E', 'Q'],
    title: { pt: '6. BOMBA TÁTICA', en: '6. TACTICAL BOMB' },
    text: {
      pt: 'Sua bomba tática tem um efeito especial. Pressione E para usar (ou o botão 🌀) e Q para trocar de tipo.',
      en: 'Your tactical bomb has a special effect. Press E to use it (or the 🌀 button) and Q to switch types.'
    }
  },
  {
    id: 'fight', anchor: 'bot', pointer: { pt: 'RIVAL', en: 'RIVAL' },
    keys: ['TUDO'],
    title: { pt: '7. ÚLTIMO DESAFIO', en: '7. FINAL CHALLENGE' },
    text: {
      pt: 'O rival fica parado esperando você treinar. Solte uma bomba ao lado dele para concluir o treinamento!',
      en: 'The rival stands still while you practice. Drop a bomb next to him to finish training!'
    }
  }
];

const tutorial = {
  active: false, finished: false, step: -1, busy: false,
  startPos: null, completeTimer: null
};

function startTutorial() {
  SFX.init();
  clearTimeout(tutorial.completeTimer);
  tutorial.active = false; tutorial.finished = false; tutorial.busy = false;
  UI.endModal.classList.add('hidden');
  UI.startScreen.classList.add('hidden');
  UI.hud.classList.remove('hidden');
  initArena(false, 'TUTORIAL', selectedMap);
  setupTutorialArena();
  tutorial.active = true;
  tutorial.step = -1;
  tutorial.startPos = null;
  document.getElementById('tutorialLayer').classList.remove('hidden');
  tutorialSetStep(0);
}

function setupTutorialArena() {
  const sp = SPAWN_P1;
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const c = sp.c + dc, r = sp.r + dr;
      if (inBounds(c, r)) grid[r][c] = CELL.FLOOR;
    }
  }
  [[2, -1], [2, 1], [3, 0]].forEach(([dc, dr]) => {
    const c = sp.c + dc, r = sp.r + dr;
    if (inBounds(c, r)) grid[r][c] = CELL.CRATE;
  });
  markGridDirty();
  fighters.forEach((f, i) => {
    if (f.isHuman) return;
    const spot = nearestWalkablePoint(sp.c + 9, sp.r + (i === 0 ? -4 : 4));
    if (spot) {
      f.x = spot.x; f.y = spot.y;
      f.netX = spot.x; f.netY = spot.y;
      f.ai.stepX = spot.x; f.ai.stepY = spot.y;
      f.ai.lastX = spot.x; f.ai.lastY = spot.y;
    }
    f.ai.tutorialDormant = true;
    f.ai.tutorialPractice = false;
  });
  updateHUD();
}

function nearestWalkablePoint(c0, r0) {
  for (let radius = 0; radius <= 12; radius++) {
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) !== radius) continue;
        const c = c0 + dc, r = r0 + dr;
        if (!inBounds(c, r) || grid[r][c] !== CELL.FLOOR) continue;
        if (fighters.some(f => Math.floor(f.x / TILE_SIZE) === c && Math.floor(f.y / TILE_SIZE) === r)) continue;
        return tileCenter(c, r);
      }
    }
  }
  return null;
}

function tutorialCrate() {
  const h = getHuman();
  if (!h) return null;
  let best = null, bestD = Infinity;
  for (let r = 1; r < GRID_SIZE - 1; r++) {
    for (let c = 1; c < GRID_SIZE - 1; c++) {
      if (grid[r][c] !== CELL.CRATE) continue;
      const d = Math.hypot((c + 0.5) * TILE_SIZE - h.x, (r + 0.5) * TILE_SIZE - h.y);
      if (d < bestD) { bestD = d; best = { c, r }; }
    }
  }
  return best;
}

function ensureTutorialCrate() {
  const h = getHuman();
  if (!h) return;
  const { c, r } = worldToGrid(h.x, h.y);
  const spots = [[2, 0], [0, 2], [-2, 0], [0, -2], [2, 2], [-2, -2], [2, -2], [-2, 2]];
  for (const [dc, dr] of spots) {
    const cc = c + dc, rr = r + dr;
    if (!inBounds(cc, rr) || grid[rr][cc] !== CELL.FLOOR) continue;
    if (bombs.some(b => !b.exploded && b.c === cc && b.r === rr)) continue;
    grid[rr][cc] = CELL.CRATE;
    markGridDirty();
    return;
  }
}

function tutorialSpawnPickups() {
  const h = getHuman();
  if (!h) return;
  const { c, r } = worldToGrid(h.x, h.y);
  const types = ['BOMB', 'RANGE', 'SPEED'];
  const spots = [[1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [-1, 0], [2, 0], [0, 2]];
  let placed = 0;
  for (const [dc, dr] of spots) {
    if (placed >= types.length) break;
    const cc = c + dc, rr = r + dr;
    if (!inBounds(cc, rr)) continue;
    const t = grid[rr][cc];
    if (t !== CELL.FLOOR && t !== CELL.BUSH) continue;
    if (powerups.some(p => { const g = worldToGrid(p.x, p.y); return g.c === cc && g.r === rr; })) continue;
    const center = tileCenter(cc, rr);
    powerups.push({ type: types[placed], x: center.x, y: center.y, bobPhase: Math.random() * 6 });
    placed++;
  }
}

function tutorialSetStep(i) {
  if (!tutorial.active) return;
  if (i >= TUTORIAL_STEPS.length) { finishTutorial(); return; }
  tutorial.step = i;
  const step = TUTORIAL_STEPS[i];
  tutorial.startPos = null;
  if (step.id === 'move') {
    const h = getHuman();
    if (h) tutorial.startPos = { x: h.x, y: h.y };
  } else if (step.id === 'crate') {
    if (!tutorialCrate()) ensureTutorialCrate();
  } else if (step.id === 'pickup') {
    tutorialSpawnPickups();
  } else if (step.id === 'tactical') {
    const h = getHuman();
    if (h) h.tacticalAmmo[h.tacticalType] = Math.max(1, h.tacticalAmmo[h.tacticalType]);
    updateHUD();
  } else if (step.id === 'fight') {
    fighters.forEach(f => {
      if (f.isHuman) return;
      // Tutorial é para APRENDER: o rival fica PARADO como alvo de treino
      // (sem andar e sem soltar bombas), mas agora pode ser destruído.
      // 1 HP para cair com uma única bomba.
      f.ai.tutorialDormant = true;
      f.ai.tutorialPractice = true;
      f.maxHp = 1; f.hp = 1;
      // Alvo imediatamente destrutível: sem invulnerabilidade de spawn.
      f.invulnTimer = 0;
    });
    const h = getHuman();
    if (h) { h.hp = h.maxHp = 3; h.invulnTimer = Math.max(h.invulnTimer, 1.0); } // jogador com 3 HP e invuln maior
    addFloatingLabel(currentLang === 'en' ? 'FINAL TEST!' : 'TESTE FINAL!', h ? h.x : WORLD_PX / 2, (h ? h.y : WORLD_PX / 2) - 52, '#f43f5e');
    updateHUD();
  }
  renderTutorialCard();
}

function renderTutorialCard() {
  const step = TUTORIAL_STEPS[tutorial.step];
  if (!step) return;
  const dict = I18N[currentLang];
  const title = document.getElementById('tutorialTitle');
  const text = document.getElementById('tutorialText');
  const keys = document.getElementById('tutorialKeys');
  const counter = document.getElementById('tutorialStepCounter');
  const skip = document.querySelector('#btnTutorialSkip span');
  const badge = document.querySelector('#tutorialCard .tut-badge span');
  if (title) title.textContent = step.title[currentLang] || step.title.pt;
  if (text) text.textContent = step.text[currentLang] || step.text.pt;
  if (counter) counter.textContent = `${tutorial.step + 1}/${TUTORIAL_STEPS.length}`;
  if (keys) keys.innerHTML = step.keys.map(k => `<span class="tut-key">${escapeHtml(k)}</span>`).join('');
  if (skip) skip.textContent = dict.tutorialSkip;
  if (badge) badge.textContent = dict.tutorialBadge;
  const pointer = document.getElementById('tutorialPointer');
  const label = document.getElementById('tutorialPointerLabel');
  if (pointer) pointer.classList.add('show');
  if (label) label.textContent = step.pointer[currentLang] || step.pointer.pt;
}

function tutorialEvent(kind) {
  if (!tutorial.active || match.paused || match.ended) return;
  const step = TUTORIAL_STEPS[tutorial.step];
  if (!step) return;
  if (step.id === kind) tutorialCompleteStep();
}

function tutorialCompleteStep() {
  if (!tutorial.active || tutorial.busy) return;
  tutorial.busy = true;
  SFX.playPickup();
  const card = document.getElementById('tutorialCard');
  if (card) card.classList.add('tut-step-done');
  clearTimeout(tutorial.completeTimer);
  tutorial.completeTimer = setTimeout(() => {
    if (card) card.classList.remove('tut-step-done');
    tutorial.busy = false;
    if (!tutorial.active) return;
    tutorialSetStep(tutorial.step + 1);
  }, 420);
}

function updateTutorial() {
  if (!tutorial.active || match.paused || match.ended) return;
  const step = TUTORIAL_STEPS[tutorial.step];
  if (!step) return;
  if (step.id === 'move') {
    const h = getHuman();
    if (h && tutorial.startPos && Math.hypot(h.x - tutorial.startPos.x, h.y - tutorial.startPos.y) > TILE_SIZE * 1.5) {
      tutorialCompleteStep();
    }
  }
  updateTutorialUI();
}

function tutorialAnchorTarget(step) {
  if (step.anchor === 'dash' || step.anchor === 'tactical') {
    const el = document.getElementById(step.anchor === 'dash' ? 'btnDash' : 'btnTactical');
    if (el) {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top - 4 };
    }
  }
  const h = getHuman();
  let wx = h ? h.x : WORLD_PX / 2, wy = h ? h.y : WORLD_PX / 2;
  if (step.anchor === 'crate') {
    const c = tutorialCrate();
    if (c) { wx = (c.c + 0.5) * TILE_SIZE; wy = (c.r + 0.5) * TILE_SIZE; }
  } else if (step.anchor === 'pickup') {
    let best = null, bestD = Infinity;
    for (const pu of powerups) {
      const d = h ? Math.hypot(pu.x - h.x, pu.y - h.y) : 0;
      if (d < bestD) { bestD = d; best = pu; }
    }
    if (best) { wx = best.x; wy = best.y; }
  } else if (step.anchor === 'bot') {
    const bots = fighters.filter(f => !f.isHuman && f.alive);
    let best = null, bestD = Infinity;
    for (const b of bots) {
      const d = h ? Math.hypot(b.x - h.x, b.y - h.y) : 0;
      if (d < bestD) { bestD = d; best = b; }
    }
    if (best) { wx = best.x; wy = best.y; }
  }
  const lift = step.anchor === 'player' ? 30 : step.anchor === 'bot' ? 18 : 0;
  return { x: viewW / 2 + (wx - cam.x) * cam.zoom, y: viewH / 2 + (wy - cam.y) * cam.zoom - lift };
}

function updateTutorialUI() {
  if (!tutorial.active) return;
  const pointer = document.getElementById('tutorialPointer');
  if (!pointer) return;
  const visible = !match.paused && !match.ended && UI.endModal.classList.contains('hidden') && UI.startScreen.classList.contains('hidden');
  if (!visible) { pointer.classList.remove('show'); return; }
  const step = TUTORIAL_STEPS[tutorial.step];
  if (!step) { pointer.classList.remove('show'); return; }
  const target = tutorialAnchorTarget(step);
  if (!target) { pointer.classList.remove('show'); return; }
  pointer.classList.add('show');
  const x = clamp(target.x, 34, viewW - 34);
  const y = clamp(target.y, 130, viewH - 20);
  pointer.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
}

function checkTutorialEnd() {
  if (!tutorial.active) return;
  const botsAlive = fighters.filter(f => !f.isHuman && f.alive).length;
  if (botsAlive === 0) finishTutorial();
}

function hideTutorialLayer() {
  const layer = document.getElementById('tutorialLayer');
  if (layer) layer.classList.add('hidden');
  const card = document.getElementById('tutorialCard');
  if (card) card.classList.remove('tut-step-done');
  const pointer = document.getElementById('tutorialPointer');
  if (pointer) pointer.classList.remove('show');
}

function finishTutorial() {
  if (!tutorial.active) return;
  tutorial.active = false; tutorial.finished = true; tutorial.busy = false;
  clearTimeout(tutorial.completeTimer);
  match.ended = true; match.running = false; match.paused = false;
  resetJoystick();
  hideTutorialLayer();
  savePrefs({ tutorialDone: true });
  updateTutorialButton();
  const dict = I18N[currentLang];
  UI.endTrophy.textContent = '🎓';
  UI.endRank.textContent = dict.tutorialBadge;
  UI.endRank.className = 'end-rank-tut';
  UI.endTitle.textContent = dict.tutorialDoneTitle;
  UI.endSub.textContent = dict.tutorialDoneSub;
  UI.endKills.textContent = getHuman() ? getHuman().kills : 0;
  UI.endTime.textContent = formatTime(match.elapsedTime);
  const label = UI.btnPlayAgain && UI.btnPlayAgain.querySelector('span');
  if (label) label.textContent = dict.tutorialPlayNow;
  // Tutorial não conta maestria: garante que a linha não fique com texto antigo.
  if (typeof renderEndMasteryLine === 'function') renderEndMasteryLine(null);
  UI.endModal.classList.remove('hidden');
  // 🎵 v196: tutorial também termina em silêncio (música volta só no lobby).
}

function exitTutorial() {
  tutorial.active = false; tutorial.finished = false; tutorial.busy = false;
  clearTimeout(tutorial.completeTimer);
  hideTutorialLayer();
  UI.endModal.classList.add('hidden');
  leaveMatchToLobby();
}

function updateTutorialButton() {
  const btn = document.getElementById('btnTutorial');
  if (!btn) return;
  // Esconde completamente o botão após concluir o tutorial
  btn.classList.toggle('hidden', !!prefs.tutorialDone);
  btn.classList.toggle('is-new', !prefs.tutorialDone);
}

