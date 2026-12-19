'use strict';
/* =========================================================================
   BLAST ROYALE — servidor de jogo e transporte WebSocket puro
   - Serve o jogo (arquivos estáticos) em http://localhost:8123
   - Cria salas com código curto; partidas online passam pelo WebSocket /ws
   - Nenhum dado de partida é guardado: o servidor só retransmite para o
     adversário da mesma sala em tempo real (latência baixa) e mede o ping
   - Transporte único: WebSocket persistente em /ws (path novo, com join pelo
     primeiro frame). O legado /api/rooms/:code/ws e o relay HTTP (signal+poll)
     continuam existindo apenas para clientes antigos.
   - Dependência: ws
   ========================================================================= */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

let WebSocketServer = null;
try { ({ WebSocketServer } = require('ws')); }
catch (err) { console.warn('pacote ws ausente: relay usa apenas HTTP'); }

/* Simulador autoritativo do online. Se o módulo faltar, o servidor continua
   retransmitindo mensagens (clientes antigos), mas não há partida autoritativa. */
let createArena = null;
try { ({ createArena } = require('./arena-server')); }
catch (err) { console.warn('arena-server indisponível:', err.message); }

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 8123);
const HOST = process.env.HOST || '0.0.0.0';
const ROOM_TTL_MS = Number(process.env.ROOM_TTL_MINUTES || 120) * 60 * 1000;
const MAX_BODY = 256 * 1024;
// A fila guarda lotes de relay (~até 12 mensagens cada), então 240 cobre
// vários segundos de partida mesmo com o polling do outro lado oscilando.
const MAX_QUEUE = 240;
const POLL_TIMEOUT_MS = 4000;

/* ----------------------------- SEGURANÇA ------------------------------- */
/* Cabeçalhos aplicados a todo conteúdo servido. A CSP libera só o que o jogo
   realmente usa: o SDK do Firebase (www.gstatic.com) e as fontes do Google;
   permite estilos/handlers inline (há style= e um script inline de flag no
   index.html) e conexões https/wss (sinalização do próprio host, um servidor
   alternativo via ?server= e o Realtime Database do Firebase). */
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy':
    "default-src 'self'; " +
    "script-src 'self' 'unsafe-inline' https://www.gstatic.com https://*.firebaseio.com https://*.googleapis.com https://apis.google.com https://accounts.google.com; " +
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
    "font-src 'self' data: https:; " +
    "img-src 'self' data: blob: https:; " +
    "media-src 'self' data: blob:; " +
    "connect-src 'self' https: wss: ws: blob:; " +
    "worker-src 'self' blob:; " +
    // Login Google: o popup/redirect do Firebase Auth abre a página do
    // projeto em *.firebaseapp.com e fala com accounts.google.com.
    "frame-src 'self' https://*.firebaseio.com https://*.googleapis.com https://*.firebaseapp.com https://accounts.google.com; " +
    "object-src 'none'; base-uri 'self'; " +
    "form-action 'self' https://*.firebaseapp.com https://accounts.google.com; frame-ancestors 'self'"
};

/* Rate limit simples por IP, em janela fixa. Não é para punir jogo normal
   (o relay HTTP manda ~15 requisições por segundo por jogador): os limites
   amplos servem de trava contra flood, e os apertados protegem as rotas
   caras (criar sala, entrar na fila). */
const rateBuckets = new Map();

/* IP do cliente. Atrás de um proxy gerenciado (Render/Railway/Fly/Nginx) o
   X-Forwarded-For é preenchido pelo proxy — o ÚLTIMO item é o que ele anexou
   e não pode ser forjado pelo cliente; os anteriores são controláveis. Nunca
   use o primeiro item, senão o rate limit vira letra morta (cada requisição
   inventa um IP novo). TRUST_PROXY=0 desliga o cabeçalho (servidor exposto
   direto na internet), caindo no IP do socket. */
const TRUST_PROXY = !/^(0|false|no|off)$/i.test(String(process.env.TRUST_PROXY || ''));

function clientIp(req) {
  if (TRUST_PROXY) {
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd) {
      const parts = fwd.split(',').map(s => s.trim()).filter(Boolean);
      if (parts.length) return parts[parts.length - 1];
    }
  }
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

/* Origens autorizadas a abrir o WebSocket de partida. Por padrão só a própria
   origem do servidor (e localhost, para desenvolvimento) — assim um site
   terceiro não consegue falar com a sala do jogador (cross-site WebSocket
   hijacking). Se o jogo é servido em OUTRO domínio e aponta para cá com
   ?server=..., liste-o em ALLOWED_ORIGINS (separado por vírgula). */
const ALLOWED_ORIGINS = new Set(
  String(process.env.ALLOWED_ORIGINS || '')
    .split(',').map(s => s.trim()).filter(Boolean)
);

function originAllowed(req) {
  const origin = req.headers.origin;
  // Sem Origin (apps nativos, ferramentas, clientes antigos): não bloqueia.
  if (!origin) return true;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  try {
    const o = new URL(origin);
    const host = String(req.headers.host || '').toLowerCase();
    if (o.host.toLowerCase() === host) return true;            // mesma origem
    if (o.hostname === 'localhost' || o.hostname === '127.0.0.1') return true; // dev
  } catch (err) { /* Origin malformado: cai no deny abaixo */ }
  return false;
}

function rateLimit(bucket, limit, windowMs) {
  const now = Date.now();
  let entry = rateBuckets.get(bucket);
  if (!entry || now >= entry.reset) {
    entry = { count: 0, reset: now + windowMs };
    rateBuckets.set(bucket, entry);
  }
  entry.count += 1;
  return entry.count <= limit;
}

setInterval(() => {
  const now = Date.now();
  rateBuckets.forEach((entry, key) => { if (now >= entry.reset) rateBuckets.delete(key); });
}, 60000).unref();

/* O nick chega do cliente e é repassado ao oponente (e aparece no painel do
   servidor): tira caracteres de controle e de marcação, colapsa espaços e
   limita o tamanho. */
function sanitizeName(raw, fallback) {
  const cleaned = String(raw == null ? '' : raw)
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
  return cleaned || fallback;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8'
};

/* Pastas e arquivos internos que nunca devem ser servidos ao navegador. */
const BLOCKED_DIRS = new Set([
  'node_modules', 'data', 'api', '_backup-v6', 'backup-v160-lobby', 'neon-rivals',
  'tools', 'art-recon', '.git', '.screenshots', '.trae-html-share-packages', '.vercel'
]);
const BLOCKED_FILES = new Set([
  'server.js', 'arena-server.js', 'sa.json', 'package.json', 'package-lock.json', 'vercel.json',
  'dockerfile', 'procfile', 'render.yaml', 'readme-servidor.md',
  'deploy.md', 'firebase-ranking.md', 'tailwind.config.cjs', 'tailwind.input.css',
  'test-ranking-rules.js'
]);
function isBlockedStatic(segments) {
  if (!segments.length) return false;
  // Case-insensitive: no Windows o fs é case-insensitive, então /Data/... ou
  // /Node_Modules/... alcançariam a mesma pasta. Normaliza antes de comparar.
  if (segments.some(s => BLOCKED_DIRS.has(s.toLowerCase()) || s.startsWith('.'))) return true;
  const fileName = segments[segments.length - 1].toLowerCase();
  if (BLOCKED_FILES.has(fileName)) return true;
  // Bloqueia qualquer arquivo de credencial, segredo ou script de servidor/build
  if (/\.(json|key|pem|env|sh|bat|md)$/i.test(fileName)) return true;
  return false;
}

/* Compressão sob demanda com cache em memória (um binário por arquivo). */
const compressedCache = new Map();
const COMPRESSIBLE = /\.(html|js|mjs|css|json|webmanifest|svg|txt|map)$/i;
function pickEncoding(req) {
  const ae = String(req.headers['accept-encoding'] || '');
  if (/\bbr\b/.test(ae)) return 'br';
  if (/\bgzip\b/.test(ae)) return 'gzip';
  return '';
}
function compressBuffer(buf, encoding) {
  return new Promise(resolve => {
    const done = (err, out) => resolve(err ? null : out);
    if (encoding === 'br') zlib.brotliCompress(buf, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6 }
    }, done);
    else zlib.gzip(buf, { level: 6 }, done);
  });
}

/* ----------------------------- ICE / TURN ------------------------------ */
function iceServers() {
  // Formato aceito: ICE_SERVERS='[{"urls":"turn:host:3478","username":"u","credential":"p"}]'
  if (process.env.ICE_SERVERS) {
    try {
      const parsed = JSON.parse(process.env.ICE_SERVERS);
      if (Array.isArray(parsed) && parsed.length) return parsed;
    } catch (err) {
      console.warn('ICE_SERVERS inválido:', err.message);
    }
  }
  const list = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    { urls: 'stun:stun.cloudflare.com:3478' }
  ];
  // TURN obrigatório para redes CGNAT / corporativas / firewall. Configure via
  // variáveis de ambiente: TURN_URL, TURN_USERNAME, TURN_CREDENTIAL.
  // Exemplo: TURN_URL=turn:seu-servidor:3478 TURN_USERNAME=usuario TURN_CREDENTIAL=senha
  if (process.env.TURN_URL) {
    list.push({
      urls: process.env.TURN_URL,
      username: process.env.TURN_USERNAME || '',
      credential: process.env.TURN_CREDENTIAL || ''
    });
  } else {
    console.warn('TURN_URL não configurado: WebRTC P2P pode falhar em redes restritas (CGNAT, Wi-Fi corporativo). O relé HTTP funciona como fallback.');
  }
  return list;
}

/* ----------------------------- MÉTRICAS (TELEMETRIA) ------------------ */
const metrics = {
  matchesStarted: 0,
  matchesEnded: 0,
  matchesByMode: {},
  playerDeaths: {},
  matchDurations: [],
  bombPlacements: 0,
  powerupPickups: 0,
  dashUses: 0,
  tacticalUses: {},
  errors: [],
  activeRooms: 0,
  connectedPlayers: 0,
  hostMigrations: 0,
  rejoins: 0,
  queueJoins: 0,
  queueMatches: 0
};

function recordMetric(key, value = 1) {
  if (metrics[key] !== undefined) {
    if (typeof metrics[key] === 'number') metrics[key] += value;
    else if (typeof metrics[key] === 'object' && metrics[key] !== null) metrics[key][value] = (metrics[key][value] || 0) + 1;
    else if (Array.isArray(metrics[key])) metrics[key].push(value);
  }
}

// Telemetria enviada pelo CLIENTE (POST /api/metrics): agrega por nome de evento.
function recordClientMetric(body) {
  const ev = String((body && (body.event || body.type)) || '').slice(0, 40);
  if (!ev) return;
  metrics.clientEvents = metrics.clientEvents || {};
  metrics.clientEvents[ev] = (metrics.clientEvents[ev] || 0) + 1;
  if (ev === 'bomb_placed') metrics.bombPlacements += 1;
  else if (ev === 'powerup_pickup') metrics.powerupPickups += 1;
  else if (ev === 'dash_use') metrics.dashUses += 1;
  else if (ev === 'match_ended') metrics.matchesEnded += 1;
  if (metrics.clientEvents[ev] > 1000000) metrics.clientEvents[ev] = 1000000;
}

function getMetricsSnapshot() {
  const now = Date.now();
  const recentDurations = metrics.matchDurations.filter(d => now - d.ts < 3600000);
  const avgDuration = recentDurations.length
    ? Math.round(recentDurations.reduce((s, d) => s + d.duration, 0) / recentDurations.length)
    : 0;
  return {
    ts: now,
    matchesStarted: metrics.matchesStarted,
    matchesEnded: metrics.matchesEnded,
    matchesByMode: { ...metrics.matchesByMode },
    avgMatchDurationSec: avgDuration,
    bombPlacements: metrics.bombPlacements,
    powerupPickups: metrics.powerupPickups,
    dashUses: metrics.dashUses,
    tacticalUses: { ...metrics.tacticalUses },
    errorsCount: metrics.errors.length,
    activeRooms: rooms.size,
    connectedPlayers: countAllPlayers(),
    hostMigrations: metrics.hostMigrations,
    rejoins: metrics.rejoins,
    queueJoins: metrics.queueJoins,
    queueMatches: metrics.queueMatches,
    uptimeSec: Math.floor((now - (metrics.startedAt || now)) / 1000)
  };
}

function countAllPlayers() {
  let n = 0;
  rooms.forEach(r => { n += countPresent(r); });
  return n;
}

metrics.startedAt = Date.now();

/* ------------------------------- SALAS -------------------------------- */
const rooms = new Map();

function roomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let tries = 0; tries < 50; tries++) {
    const bytes = crypto.randomBytes(4);
    let code = '';
    for (let i = 0; i < 4; i++) code += alphabet[bytes[i] % alphabet.length];
    if (!rooms.has(code)) return code;
  }
  return String(Date.now()).slice(-5);
}

/* Papéis de uma sala: host + guest (1v1) e M3..M6 para 2v2/3v3. As estruturas
   por papel (sockets/filas/polls/peers) usam essas strings como chave, então a
   lógica de 1v1, busca rápida e mata-mata continua idêntica — só cresce o nº de
   cadeiras conforme a capacidade do modo de time. */
const ROLE_ORDER = ['host', 'guest', 'M3', 'M4', 'M5', 'M6'];

/* =========================================================================
   RANKING AUTORITATIVO (servidor)
   - Pontos calculados SOMENTE aqui; o cliente nunca envia delta.
   - Persistido em data/ranked-points.json (fallback local) e gravado DIRETAMENTE
     no Firestore pelo Admin SDK (fonte única autoritativa).
   - Só conta Google (verificada via Identity Toolkit) e fila pública.
   ========================================================================= */
const FIREBASE_API_KEY = 'AIzaSyCH9HIOfvcsL5eoCBt0BmscW-cBQwF_Q9Q';
const RANKED_FILE = path.join(__dirname, 'data', 'ranked-points.json');
const RANKED_BAK = RANKED_FILE + '.bak';

let adminDb = null;
try {
  let adminModule = null;
  try { adminModule = require('firebase-admin'); }
  catch (e) {
    try { adminModule = require('/root/cleanup/node_modules/firebase-admin'); } catch (e2) {}
  }
  if (adminModule) {
    let sa = null;
    if (process.env.FIREBASE_SERVICE_ACCOUNT) {
      try {
        sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
      } catch (e) {
        try { sa = JSON.parse(Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT, 'base64').toString('utf8')); } catch (e2) {}
      }
    }
    if (!sa) {
      const saPath = [
        path.join(__dirname, 'sa.json'),
        '/root/jogo/sa.json',
        '/root/cleanup/sa.json'
      ].find(p => fs.existsSync(p));
      if (saPath) {
        try { sa = JSON.parse(fs.readFileSync(saPath, 'utf8')); } catch (e) {}
      }
    }
    if (sa) {
      const adminApp = adminModule.apps && adminModule.apps.length
        ? adminModule.app()
        : adminModule.initializeApp({ credential: adminModule.credential.cert(sa) });
      adminDb = adminApp.firestore();
      console.log('  🔥 Firebase Admin conectado com sucesso ao Firestore (' + (sa.project_id || 'ok') + ')');
    } else {
      console.warn('  ⚠️ Credenciais do Firebase Admin não encontradas (sa.json ou env FIREBASE_SERVICE_ACCOUNT)');
    }
  } else {
    console.warn('  ⚠️ Módulo firebase-admin não encontrado');
  }
} catch (err) {
  console.error('  ⚠️ Falha ao inicializar Firebase Admin no servidor:', err.message);
}

function cleanNameForDocId(nome) {
  let s = String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  s = s.replace(/[\\/]/g, ' ').replace(/[^\p{L}\p{N} _-]/gu, '');
  s = s.replace(/\s+/g, ' ').trim().replace(/ /g, '_');
  s = s.replace(/_+/g, '_').replace(/^[_.]+|[_.]+$/g, '');
  return s.slice(0, 40) || 'jogador';
}
function serverRankingDocId(nome, uid) {
  const base = cleanNameForDocId(nome);
  const suffix = String(uid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 6);
  return suffix ? `${base}_${suffix}` : base;
}

async function serverSaveToFirestore(uid, meta, row) {
  if (!adminDb) {
    console.warn('[RANK_SKIP]', { roomId: meta.roomId, uid, nome: meta.nome, motivo: 'firebaseNotInitialized' });
    return false;
  }
  const userRef = adminDb.collection('users').doc(uid);
  const rankDocId = serverRankingDocId(meta.nome, uid);
  const rankRef = adminDb.collection('ranking').doc(rankDocId);
  const userData = {
    nome: meta.nome,
    email: meta.email || '',
    uid,
    competitive: {
      leaguePoints: row.points,
      rankedWins: row.wins,
      rankedLosses: Math.max(0, row.matches - row.wins),
      rankedMatches: row.matches,
      // Temporada (Tabela do mês): pontos podem ser negativos (piso -30).
      seasonMonth: String(row.seasonMonth || ''),
      seasonPoints: Math.max(SEASON_MIN, Math.floor(Number(row.seasonPoints) || 0)),
      seasonWins: Math.max(0, Math.floor(Number(row.seasonWins) || 0)),
      seasonLosses: Math.max(0, Math.floor(Number(row.seasonMatches) || 0) - Math.max(0, Math.floor(Number(row.seasonWins) || 0))),
      seasonMatches: Math.max(0, Math.floor(Number(row.seasonMatches) || 0))
    },
    rankedAt: new Date()
  };
  const rankingData = {
    nome: meta.nome,
    email: meta.email || '',
    uid,
    pontos: row.points,
    vitorias: row.wins,
    derrotas: Math.max(0, row.matches - row.wins),
    mes: String(row.seasonMonth || ''),
    pontosMes: Math.max(SEASON_MIN, Math.floor(Number(row.seasonPoints) || 0)),
    vitoriasMes: Math.max(0, Math.floor(Number(row.seasonWins) || 0)),
    derrotasMes: Math.max(0, Math.floor(Number(row.seasonMatches) || 0) - Math.max(0, Math.floor(Number(row.seasonWins) || 0))),
    atualizadoEm: new Date()
  };
  try {
    const batch = adminDb.batch();
    batch.set(userRef, userData, { merge: true });
    batch.set(rankRef, rankingData, { merge: true });
    await batch.commit();
    console.log('[RANK_SAVE_OK]', {
      roomId: meta.roomId,
      uid,
      nome: meta.nome,
      placement: meta.placement,
      aliveAfterDeath: meta.aliveAfterDeath,
      antes: meta.antes,
      delta: meta.delta,
      depois: row.points,
      docPath: 'users/' + uid
    });
    return true;
  } catch (err) {
    console.error('[RANK_SAVE_ERROR]', {
      roomId: meta.roomId,
      uid,
      docPath: 'users/' + uid,
      error: err.message,
      code: err.code || 'UNKNOWN'
    });
    return false;
  }
}

// Idempotência dos resultados de partidas OFFLINE (contra bots): cada matchId
// só pontua uma vez por uid, mesmo que o cliente reenvie após queda de rede.
const offlineRankedSeen = new Map();
function readRankedFile(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch (e) { return null; }
}
// Se o arquivo principal sumir, o backup evita perder todo o ranking.
let rankedStore = readRankedFile(RANKED_FILE) || readRankedFile(RANKED_BAK) || {};
let rankedDirty = false;
let rankedSaveTimer = null;
function persistRankedStore() {
  try {
    fs.mkdirSync(path.dirname(RANKED_FILE), { recursive: true });
    const json = JSON.stringify(rankedStore);
    fs.writeFileSync(RANKED_FILE + '.tmp', json);
    fs.renameSync(RANKED_FILE + '.tmp', RANKED_FILE);
    fs.writeFileSync(RANKED_BAK, json);
    rankedDirty = false;
  } catch (e) {
    console.error('[RANKING_STORE] falha ao persistir data/ranked-points.json:', e && e.message);
  }
}
function saveRankedStore() {
  rankedDirty = true;
  clearTimeout(rankedSaveTimer);
  rankedSaveTimer = setTimeout(persistRankedStore, 800);
  if (rankedSaveTimer.unref) rankedSaveTimer.unref();
}
// Se o arquivo for apagado com o servidor rodando, recria a partir da memória.
const rankedPersistTimer = setInterval(() => {
  if (rankedDirty || !fs.existsSync(RANKED_FILE)) persistRankedStore();
}, 60000);
if (rankedPersistTimer.unref) rankedPersistTimer.unref();
function rankedRowOf(uid) {
  const row = rankedStore[uid] || { points: 0, wins: 0, matches: 0, name: '', updated: 0 };
  return {
    points: Math.max(0, Math.floor(Number(row.points) || 0)),
    wins: Math.max(0, Math.floor(Number(row.wins) || 0)),
    matches: Math.max(0, Math.floor(Number(row.matches) || 0)),
    name: String(row.name || '').slice(0, 24),
    updated: Number(row.updated) || 0,
    seasonMonth: String(row.seasonMonth || ''),
    seasonPoints: Math.max(SEASON_MIN, Math.floor(Number(row.seasonPoints) || 0)),
    seasonWins: Math.max(0, Math.floor(Number(row.seasonWins) || 0)),
    seasonMatches: Math.max(0, Math.floor(Number(row.seasonMatches) || 0))
  };
}
function applyRankedDelta(uid, delta, opts = {}) {
  if (!uid) return null;
  const row = rankedRowOf(uid);
  const d = Math.floor(Number(delta) || 0);
  // Virada de temporada (dia 1º, UTC-3): zera a corrida do mês; a carreira
  // continua. Na 1ª temporada, linha antiga migra com o total (dez/26).
  const mk = seasonKeyNow();
  if (row.seasonMonth !== mk) {
    const migrate = !row.seasonMonth && mk === SEASON_EPOCH;
    row.seasonMonth = mk;
    row.seasonPoints = migrate ? Math.max(0, row.points) : 0;
    row.seasonWins = migrate ? row.wins : 0;
    row.seasonMatches = migrate ? row.matches : 0;
  }
  row.points = Math.max(0, row.points + d);                       // carreira: piso 0 (v152)
  row.seasonPoints = Math.max(SEASON_MIN, row.seasonPoints + d);  // temporada: aceita negativo (piso -30)
  if (opts.win) { row.wins += 1; row.seasonWins += 1; }
  row.matches += 1;
  row.seasonMatches += 1;
  if (opts.name) row.name = String(opts.name).slice(0, 24);
  row.updated = Date.now();
  rankedStore[uid] = row;
  saveRankedStore();
  return { ...row, delta: d };
}
// Teto diário de partidas contra bots que pontuam na tabela (campeonato com
// prêmio real): as primeiras BOT_DAILY_CAP do dia valem pontos; da
// (BOT_DAILY_CAP+1)ª em diante, só ONLINE pontua. Contador por uid, dia em
// UTC-3 (horário de Brasília) e persistido em disco — restart não zera.
const BOT_DAILY_CAP = 15;
const BOT_CAP_FILE = path.join(__dirname, 'data', 'bot-cap.json');
let botCapStore = readRankedFile(BOT_CAP_FILE) || {};
let botCapDirty = false;
let botCapSaveTimer = null;
function persistBotCapStore() {
  try {
    fs.mkdirSync(path.dirname(BOT_CAP_FILE), { recursive: true });
    const json = JSON.stringify(botCapStore);
    fs.writeFileSync(BOT_CAP_FILE + '.tmp', json);
    fs.renameSync(BOT_CAP_FILE + '.tmp', BOT_CAP_FILE);
    botCapDirty = false;
  } catch (e) {
    console.error('[BOT_CAP] falha ao persistir data/bot-cap.json:', e && e.message);
  }
}
function saveBotCapStore() {
  botCapDirty = true;
  clearTimeout(botCapSaveTimer);
  botCapSaveTimer = setTimeout(persistBotCapStore, 800);
  if (botCapSaveTimer.unref) botCapSaveTimer.unref();
}
const botCapPersistTimer = setInterval(() => {
  if (botCapDirty || !fs.existsSync(BOT_CAP_FILE)) persistBotCapStore();
}, 60000);
if (botCapPersistTimer.unref) botCapPersistTimer.unref();
function botCapDayKey() {
  return new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
function botCapInfo(uid) {
  const day = botCapDayKey();
  const row = botCapStore[uid];
  const count = row && row.day === day ? Math.max(0, Math.floor(Number(row.count) || 0)) : 0;
  return { day, count };
}
function botCapConsume(uid) {
  const info = botCapInfo(uid);
  if (info.count >= BOT_DAILY_CAP) return { day: info.day, count: info.count, allowed: false };
  const count = info.count + 1;
  botCapStore[uid] = { day: info.day, count };
  saveBotCapStore();
  return { day: info.day, count, allowed: true };
}
/* ------------------- ESTATÍSTICAS DIÁRIAS (painel /admin) --------------- */
/* Contadores por dia (UTC-3): partidas (bots×online), jogadores únicos e
   novos. Persistido em data/stats.json — o organizador acompanha o D1. */
const STATS_FILE = path.join(__dirname, 'data', 'stats.json');
let statsStore = readRankedFile(STATS_FILE) || { seen: {}, days: {} };
if (!statsStore.days || typeof statsStore.days !== 'object') statsStore.days = {};
if (!statsStore.seen || typeof statsStore.seen !== 'object') statsStore.seen = {};
let statsDirty = false;
let statsSaveTimer = null;
function persistStatsStore() {
  try {
    fs.mkdirSync(path.dirname(STATS_FILE), { recursive: true });
    const json = JSON.stringify(statsStore);
    fs.writeFileSync(STATS_FILE + '.tmp', json);
    fs.renameSync(STATS_FILE + '.tmp', STATS_FILE);
    statsDirty = false;
  } catch (e) {
    console.error('[STATS] falha ao persistir data/stats.json:', e && e.message);
  }
}
function saveStatsStore() {
  statsDirty = true;
  clearTimeout(statsSaveTimer);
  statsSaveTimer = setTimeout(persistStatsStore, 800);
  if (statsSaveTimer.unref) statsSaveTimer.unref();
}
const statsPersistTimer = setInterval(() => {
  if (statsDirty || !fs.existsSync(STATS_FILE)) persistStatsStore();
}, 60000);
if (statsPersistTimer.unref) statsPersistTimer.unref();
function statsDayKey() { return botCapDayKey(); }
function statsEnsureDay(day) {
  let d = statsStore.days[day];
  if (!d) d = statsStore.days[day] = { matches: 0, online: 0, bots: 0, uids: 0, uidsSet: {}, newUids: 0 };
  if (!d.uidsSet || typeof d.uidsSet !== 'object') d.uidsSet = {};
  return d;
}
function statsTouchUid(d, uid, day) {
  if (!uid) return;
  if (!statsStore.seen[uid]) { statsStore.seen[uid] = day; d.newUids += 1; }
  if (!d.uidsSet[uid]) { d.uidsSet[uid] = 1; d.uids += 1; }
}
function statsActivity(uid) {
  const day = statsDayKey();
  const d = statsEnsureDay(day);
  statsTouchUid(d, uid, day);
  statsDirty = true;
  saveStatsStore();
}
function statsMatch(uid, kind) {
  const day = statsDayKey();
  const d = statsEnsureDay(day);
  d.matches += 1;
  if (kind === 'online') d.online += 1;
  else d.bots += 1;
  statsTouchUid(d, uid, day);
  statsDirty = true;
  saveStatsStore();
}
// Mantém ~90 dias de histórico (o mapa de "visto" fica para sempre).
(function pruneStatsOnce() {
  const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  let removed = 0;
  Object.keys(statsStore.days).forEach(k => { if (k < cutoff) { delete statsStore.days[k]; removed++; } });
  if (removed) saveStatsStore();
})();

/* Chave do painel: env ADMIN_KEY ou data/admin-key.txt (criado no 1º boot).
   Só o organizador vê as estatísticas — nunca fica exposta no repositório. */
const ADMIN_KEY_FILE = path.join(__dirname, 'data', 'admin-key.txt');
let ADMIN_KEY = String(process.env.ADMIN_KEY || '').trim();
if (!ADMIN_KEY) {
  try { ADMIN_KEY = fs.readFileSync(ADMIN_KEY_FILE, 'utf8').trim(); } catch (e) { /* primeiro boot */ }
}
if (!ADMIN_KEY) {
  ADMIN_KEY = crypto.randomBytes(9).toString('base64url');
  try {
    fs.mkdirSync(path.dirname(ADMIN_KEY_FILE), { recursive: true });
    fs.writeFileSync(ADMIN_KEY_FILE, ADMIN_KEY);
  } catch (e) {
    console.warn('[ADMIN] não consegui salvar a chave em data/admin-key.txt:', e && e.message);
  }
}

/* Segredo interno para tickets anti-cheat e tokens de sessão do admin */
const SERVER_SECRET = process.env.SERVER_SECRET || crypto.createHmac('sha256', ADMIN_KEY || 'blast').update('blast-server-secret-salt').digest('hex');
const lastOfflineByUid = new Map();
const usedOfflineTickets = new Set();



// ---------------------------------------------------------------------------
// TEMPORADA DA LIGA (campeonato mensal com prêmio real): a Tabela exibe os
// pontos DO MÊS. A carreira (points) mantém o piso 0 da v152; a temporada
// pode ficar negativa (piso SEASON_MIN) — perder para bot também custa.
// Virada preguiçosa no dia 1º (UTC-3): a primeira pontuação do mês novo zera
// a temporada de quem jogar; a 1ª temporada (dez/26) migra com o total.
// ---------------------------------------------------------------------------
const SEASON_MIN = -30;
const SEASON_EPOCH = '2026-12';
function seasonKeyNow() { return bracketPeriodKey(); }
function seasonOf(row) {
  const mk = seasonKeyNow();
  const sm = String((row && row.seasonMonth) || '');
  const nn = v => Math.max(0, Math.floor(Number(v) || 0));
  const signed = v => Math.max(SEASON_MIN, Math.floor(Number(v) || 0));
  if (sm === mk) {
    return { month: mk, points: signed(row.seasonPoints), wins: nn(row.seasonWins), matches: nn(row.seasonMatches) };
  }
  if (!sm && mk === SEASON_EPOCH) {
    // 1ª temporada: linha/doc ainda sem carimbo = os pontos de sempre são a temporada.
    return { month: mk, points: Math.max(0, Math.floor(Number(row.points) || 0)), wins: nn(row.wins), matches: nn(row.matches) };
  }
  return { month: mk, points: 0, wins: 0, matches: 0 };
}
function rankedSeasonFields(row) {
  const s = seasonOf(row);
  return { seasonMonth: s.month, seasonPoints: s.points, seasonWins: s.wins, seasonMatches: s.matches };
}
// Migração da 1ª temporada: linhas antigas nascem com o total em dez/26
// (nada muda em dezembro; a primeira virada de verdade é em 01/01).
(function migrateSeasonOnce() {
  let migrated = 0;
  Object.keys(rankedStore).forEach(uid => {
    const row = rankedStore[uid];
    if (!row || typeof row !== 'object' || row.seasonMonth) return;
    row.seasonMonth = SEASON_EPOCH;
    row.seasonPoints = Math.max(0, Math.floor(Number(row.points) || 0));
    row.seasonWins = Math.max(0, Math.floor(Number(row.wins) || 0));
    row.seasonMatches = Math.max(0, Math.floor(Number(row.matches) || 0));
    migrated++;
  });
  if (migrated) {
    saveRankedStore();
    console.log('[SEASON_MIGRATE]', { month: SEASON_EPOCH, rows: migrated });
  }
})();
const identityCache = new Map();
async function verifyIdentity(body) {
  const rawUid = String((body && body.uid) || '').slice(0, 64);
  const token = String((body && body.idToken) || '').slice(0, 4096);
  if (token && typeof fetch === 'function') {    const cached = identityCache.get(token);
    if (cached && cached.exp > Date.now()) return cached;
    try {
      const res = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_API_KEY, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: token })
      });
      const data = await res.json();
      const user = data && Array.isArray(data.users) ? data.users[0] : null;
      if (user && user.localId) {
        const providers = (user.providerUserInfo || []).map(p => p.providerId);
        const out = {
          uid: user.localId,
          google: providers.includes('google.com'),
          email: String(user.email || '').slice(0, 160),
          exp: Date.now() + 600000
        };
        identityCache.set(token, out);
        return out;
      }
    } catch (e) { /* token inválido/offline: cai no modo anônimo */ }
  }
  if (!token && process.env.RANKED_TRUST_CLIENT === '1' && body && body.google && rawUid) {
    return { uid: rawUid, google: true, email: String((body && body.email) || '').slice(0, 160) };
  }
  return { uid: rawUid, google: false, email: '' };
}
/* Registra os humanos elegíveis no instante em que a partida começa.
   Bots nunca entram; salas privadas e convidados anônimos ficam fora. */
function registerRankedPlayers(room) {
  if (!room || !room.ranked) return;
  room.rankedPlayers = {};
  room.scoredUids = new Set();
  for (const r in room.peers) {
    const peer = room.peers[r];
    if (peer && peer.uid && peer.google) {
      room.rankedPlayers[r] = {
        uid: peer.uid, google: true, email: String(peer.email || '').slice(0, 160),
        name: peer.name || '', alive: true, left: false
      };
    }
  }
  if (process.env.RANKED_DEBUG === '1') console.log('[ranked] start', room.code, Object.keys(room.rankedPlayers));
}

function rankedPointsForPlacement(placement, humanCount) {
  if (placement === 1) return humanCount > 1 ? 4 : 3;
  // Tabela oficial: pódio (2º-3º) não perde ponto; 4º-8º -1; 9º+ -2.
  if (placement <= 3) return 0;
  if (placement <= 8) return -1;
  return -2;
}
function sendRankedSync(room, role) {
  const peer = room && room.peers ? room.peers[role] : null;
  if (!peer) return;
  const payload = { t: 'ranked', sync: true };
  if (!room.ranked) {
    payload.eligible = false;
    payload.reason = 'private';
  } else if (peer.uid && peer.google) {
    const row = rankedRowOf(peer.uid);
    payload.eligible = true;
    payload.points = row.points;
    payload.wins = row.wins;
    payload.matches = row.matches;
    Object.assign(payload, rankedSeasonFields(row));
    payload.uid = peer.uid;
    payload.nome = peer.name || row.name || '';
    payload.email = String(peer.email || '').slice(0, 160);
  } else {
    payload.eligible = false;
    payload.reason = 'anonymous';
  }
  sendToPeer(room, role, { ranked: payload });
}
function applyRankedResults(room, snap) {
  if (!room || !room.ranked) {
    console.warn('[RANK_SKIP]', { roomId: room ? room.code : 'unknown', uid: null, nome: null, motivo: 'isPrivate' });
    return;
  }
  if (room.rankedApplied) {
    console.warn('[RANK_SKIP]', { roomId: room.code, uid: null, nome: null, motivo: 'alreadyApplied' });
    return;
  }
  room.rankedApplied = true;
  if (process.env.RANKED_DEBUG === '1') console.log('[ranked] apply', room.code, Object.keys(room.rankedPlayers || {}));
  const st = room.arena && room.arena.state;
  if (!st) return;
  if (!(room.scoredUids instanceof Set)) room.scoredUids = new Set();
  const elimByFighter = new Map();
  (st.eliminations || []).forEach(ev => elimByFighter.set(ev.victimId, ev.placement));
  const finalPlacements = st.placements || {};
  const alive = st.fighters.filter(f => f.alive && !f.downed);
  const winnerTeam = snap && snap.w;
  const humanCount = Object.keys(room.rankedPlayers).filter(role => {
    const rp = room.rankedPlayers[role];
    return rp && rp.uid && rp.google;
  }).length;
  Object.keys(room.rankedPlayers).forEach(role => {
    const rp = room.rankedPlayers[role];
    if (!rp) return;
    if (!rp.uid) {
      console.warn('[RANK_SKIP]', { roomId: room.code, uid: null, nome: rp.name, motivo: 'noUid' });
      return;
    }
    if (!rp.google) {
      console.warn('[RANK_SKIP]', { roomId: room.code, uid: rp.uid, nome: rp.name, motivo: 'isAnonymous' });
      return;
    }
    if (room.scoredUids.has(rp.uid)) {
      console.warn('[RANK_SKIP]', { roomId: room.code, uid: rp.uid, nome: rp.name, motivo: 'alreadyScored' });
      return;
    }
    const idx = indexByRole(role);
    const f = st.fighters[idx];
    if (!f) return;
    const aliveAfterDeath = st.fighters.filter(x => x.alive && !x.downed && x.id !== f.id).length;
    let placement = null;
    if (finalPlacements[f.id]) placement = finalPlacements[f.id];
    else if (elimByFighter.has(f.id)) placement = elimByFighter.get(f.id);
    else if (f.alive && !f.downed && f.team === winnerTeam) placement = 1;
    else placement = Math.max(2, aliveAfterDeath + 1);
    const delta = rankedPointsForPlacement(placement, humanCount);
    const antes = rankedRowOf(rp.uid).points;
    const row = applyRankedDelta(rp.uid, delta, { win: placement === 1, name: rp.name });
    if (!row) return;
    // 🎟️ Convites: partida pontuada conta pro bônus de quem convidou este jogador.
    inviteCountMatch(rp.uid, rp.name);
    room.scoredUids.add(rp.uid);
    // 📊 Painel: conta a partida ONLINE uma vez por sala.
    if (!room.statsCounted) { room.statsCounted = true; statsMatch(rp.uid, 'online'); }
    rp.points = row.points;
    rp.delta = delta;
    rp.placement = placement;
    const meta = {
      roomId: room.code,
      uid: rp.uid,
      nome: rp.name || row.name || '',
      email: String(rp.email || '').slice(0, 160),
      placement,
      aliveAfterDeath,
      antes,
      delta,
      depois: row.points
    };
    serverSaveToFirestore(rp.uid, meta, row).catch(err => {
      console.error('[RANK_SAVE_ERROR]', { roomId: room.code, uid: rp.uid, docPath: 'users/' + rp.uid, error: err && err.message, code: err && err.code });
    });
    const seasonFields = rankedSeasonFields(row);
    const payload = {
      t: 'ranked', type: 'rankingUpdated', delta, points: row.points, wins: row.wins, matches: row.matches,
      ...seasonFields,
      placement, reason: 'match', eligible: true,
      uid: rp.uid, nome: rp.name || row.name || '', email: String(rp.email || '').slice(0, 160)
    };
    sendToPeer(room, role, { ranked: payload, ...payload });
    broadcastSockets(room, { type: 'rankingUpdated', uid: rp.uid, pontos: row.points, pontosMes: seasonFields.seasonPoints, delta, placement });
  });
}
function rankedQuit(room, role, reason) {
  if (!room || !room.ranked) {
    console.warn('[RANK_SKIP]', { roomId: room ? room.code : 'unknown', uid: null, nome: null, motivo: 'isPrivate' });
    return null;
  }
  if (room.state !== 'playing') {
    console.warn('[RANK_SKIP]', { roomId: room.code, uid: null, nome: null, motivo: 'notPlaying' });
    return null;
  }
  const rp = room.rankedPlayers ? room.rankedPlayers[role] : null;
  if (!rp || !rp.uid) {
    console.warn('[RANK_SKIP]', { roomId: room.code, uid: null, nome: rp ? rp.name : null, motivo: 'noUid' });
    return null;
  }
  if (!rp.google) {
    console.warn('[RANK_SKIP]', { roomId: room.code, uid: rp.uid, nome: rp.name, motivo: 'isAnonymous' });
    return null;
  }
  if (!(room.scoredUids instanceof Set)) room.scoredUids = new Set();
  if (room.scoredUids.has(rp.uid)) {
    console.warn('[RANK_SKIP]', { roomId: room.code, uid: rp.uid, nome: rp.name, motivo: 'alreadyScored' });
    return null;
  }
  const idx = indexByRole(role);
  const st = room.arena && room.arena.state ? room.arena.state : null;
  const f = st ? st.fighters[idx] : null;
  // Anti-quit SOMENTE se ainda está vivo. Já morto/espectador: zero extra.
  if (!f || !f.alive || f.downed || f.eliminated) {
    console.warn('[RANK_SKIP]', { roomId: room.code, uid: rp.uid, nome: rp.name, motivo: 'alreadyEliminated' });
    return null;
  }
  rp.left = true;
  const antes = rankedRowOf(rp.uid).points;
  const delta = -2;
  const row = applyRankedDelta(rp.uid, delta, { name: rp.name });
  if (!row) return null;
  room.scoredUids.add(rp.uid);
  const aliveAfterDeath = st ? st.fighters.filter(x => x.alive && !x.downed && x.id !== f.id).length : null;
  const meta = {
    roomId: room.code,
    uid: rp.uid,
    nome: rp.name || row.name || '',
    email: String(rp.email || '').slice(0, 160),
    placement: null,
    aliveAfterDeath,
    antes,
    delta,
    depois: row.points
  };
  serverSaveToFirestore(rp.uid, meta, row).catch(err => {
    console.error('[RANK_SAVE_ERROR]', { roomId: room.code, uid: rp.uid, docPath: 'users/' + rp.uid, error: err && err.message, code: err && err.code });
  });
  rp.points = row.points;
  rp.delta = delta;
  const seasonFields = rankedSeasonFields(row);
  const payload = {
    t: 'ranked', type: 'rankingUpdated', delta: -2, points: row.points, wins: row.wins, matches: row.matches,
    ...seasonFields,
    placement: null, reason: reason || 'quit', eligible: true,
    uid: rp.uid, nome: rp.name || row.name || '', email: String(rp.email || '').slice(0, 160)
  };
  sendToPeer(room, role, { ranked: payload, ...payload });
  broadcastSockets(room, { type: 'rankingUpdated', uid: rp.uid, pontos: row.points, pontosMes: seasonFields.seasonPoints, delta: -2, placement: null });
  return payload;
}


function roleByIndex(i) { return ROLE_ORDER[i] || ('M' + (i + 1)); }
function indexByRole(r) {
  if (r === 'host') return 0;
  if (r === 'guest') return 1;
  const m = /^M(\d+)$/.exec(r);
  return m ? (Number(m[1]) - 1) : -1;
}

function newRoom(name, mode = '1v1', opts = {}) {
  const capacity = mode === '2v2' ? 4 : mode === '3v3' ? 6 : 2;
  const code = roomCode();
  const roleNames = ROLE_ORDER.slice(0, capacity);
  const peers = {}, sockets = {}, messages = {}, polls = {}, goneTimers = {};
  roleNames.forEach(r => {
    peers[r] = null; sockets[r] = new Set();
    messages[r] = []; polls[r] = new Set(); goneTimers[r] = null;
  });
  const room = {
    code, mode, capacity,
    created: Date.now(), updated: Date.now(), seq: 0,
    state: 'lobby', countdownEndsAt: 0, countdownRemaining: 0, lastCountdownSnap: 0,
    ranked: !!opts.ranked, private: !!opts.private,
    rankedPlayers: {}, rankedApplied: false, scoredUids: new Set(),
    peers, sockets, messages, polls, goneTimers,
    closed: false
  };
  const host = { token: crypto.randomBytes(16).toString('hex'), name: sanitizeName(name, 'Host'), since: Date.now() };
  peers.host = host;
  rooms.set(code, room);
  return room;
}

function peerRole(room, token) {
  if (!room || !token) return null;
  for (const r in room.peers) {
    if (room.peers[r] && room.peers[r].token === token) return r;
  }
  return null;
}

function firstFreeRole(room) {
  for (const r of ROLE_ORDER.slice(0, room.capacity || 2)) {
    if (!room.peers[r]) return r;
  }
  return null;
}
function countPresent(room) {
  let n = 0;
  for (const r in room.peers) if (room.peers[r]) n++;
  return n;
}
function teamForIndex(i, cap) { const half = Math.floor((cap || 2) / 2); return i < half ? 1 : 2; }
function sanitizeAvatar(raw) { const s = String(raw == null ? '' : raw).trim(); if (!s) return '🐍'; return s.slice(0, 3); }

function peersInfo(room) {
  const cap = room.capacity || 2;
  const mode = room.mode || '1v1';
  const members = ROLE_ORDER.slice(0, cap).map(role => {
    const m = room.peers[role];
    const idx = indexByRole(role);
    return { role, index: idx, team: teamForIndex(idx, cap), name: m ? String(m.name) : '', av: m ? (m.avatar || '🐍') : '', present: !!m, ready: !!(m && m.ready), ping: (m && typeof m.ping === 'number') ? m.ping : 0 };
  });
  const present = members.filter(x => x.present);
  return {
    host: !!room.peers.host, guest: !!room.peers.guest,
    mode, capacity: cap, count: present.length, members,
    allReady: present.length > 0 && present.every(x => x.ready)
  };
}

function sendJson(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(data),
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN'
  });
  res.end(data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('body-too-large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch (err) { reject(new Error('invalid-json')); }
    });
    req.on('error', reject);
  });
}

function flushPolls(room, role) {
  const set = room.polls[role];
  if (!set || !set.size) return;
  const entries = Array.from(set);
  set.clear();
  entries.forEach(entry => respondPoll(room, role, entry));
}

function respondPoll(room, role, entry) {
  if (entry.done) return;
  entry.done = true;
  clearTimeout(entry.timer);
  const since = Number(entry.since) || 0;
  const list = (room.messages[role] || []).filter(m => m.seq > since);
  // Remove da fila o que já foi entregue para não crescer sem limite.
  const lastSeq = list.length ? list[list.length - 1].seq : since;
  room.messages[role] = (room.messages[role] || []).filter(m => m.seq > lastSeq);
  try {
    sendJson(entry.res, 200, {
      ok: true,
      seq: lastSeq,
      messages: list.map(m => ({ seq: m.seq, data: m.data })),
      peers: peersInfo(room),
      closed: !!room.closed,
      empty: list.length === 0
    });
  } catch (err) { /* cliente desconectou */ }
}

/* Promove um guest/M3..M6 para host quando o host sai (host migration).
   Mantém a sala viva e a partida continua no novo host. */
function promoteNewHost(room) {
  const cap = room.capacity || 2;
  const roleOrder = ROLE_ORDER.slice(0, cap);
  for (const r of roleOrder) {
    if (r === 'host') continue;
    if (room.peers[r]) {
      // Move o peer para o papel de host
      const oldHost = room.peers.host;
      room.peers.host = room.peers[r];
      room.peers[r] = null;
      room.peers.host.token = crypto.randomBytes(16).toString('hex'); // novo token de host
      // Move também os SOCKETS para o assento novo — sem isso os broadcasts iam
      // para sockets['host'] (vazio) e o host promovido nunca recebia nada: a
      // sala virava "zumbi" e os sobreviventes ficavam presos.
      if (room.sockets) {
        room.sockets.host = room.sockets[r] || new Set();
        room.sockets[r] = new Set();
        for (const ws of room.sockets.host) { if (ws.__game) ws.__game.role = 'host'; }
      }
      room.updated = Date.now();
      metrics.hostMigrations++;
      broadcastSockets(room, {
        hostMigrated: true,
        newHost: room.peers.host.name,
        newHostToken: room.peers.host.token,
        peers: peersInfo(room)
      });
      return true;
    }
  }
  return false; // ninguém para promover
}

function closeRoom(room, reason) {
  if (!room) return;
  // Se o host saiu mas há outros jogadores, tenta host migration
  if ((reason === 'host-left' || reason === 'host-gone') && !room.closed) {
    const otherPlayers = countPresent(room) - (room.peers.host ? 1 : 0);
    if (otherPlayers > 0 && promoteNewHost(room)) {
      return; // sala continua viva com novo host
    }
  }
  for (const r in room.goneTimers) cancelPeerGone(room, r);
  room.closed = true;
  room.updated = Date.now();
  broadcastSockets(room, { closed: true, peers: peersInfo(room), reason: reason || 'left' });
  for (const r in room.peers) {
    room.sockets[r].forEach(ws => { try { ws.close(); } catch (err) {} });
    room.sockets[r].clear();
    const entries = Array.from(room.polls[r] || []);
    room.polls[r].clear();
    entries.forEach(entry => {
      if (entry.done) return;
      entry.done = true;
      clearTimeout(entry.timer);
      try {
        sendJson(entry.res, 200, {
          ok: true, seq: room.seq, messages: [], peers: peersInfo(room), closed: true, reason: reason || 'left'
        });
      } catch (err) { /* ignore */ }
    });
  }
  rooms.delete(room.code);
}

/* Um jogador pode sumir sem mandar /leave: aba morta, navegador travado,
   queda de rede. Sem isso o adversário ficaria preso para sempre — a sala
   não expira porque ele continua enviando snapshots e renovando o TTL.
   Aqui a ausência de transporte (socket E long-poll) por alguns segundos
   conta como saída, igual ao /leave. O valor fica acima da janela de
   reconexão do cliente (NET_GRACE_MS = 12s) para não encerrar uma partida
   que o próprio jogo ainda está tentando salvar. */
const PEER_GONE_MS = 15000;

function peerHasTransport(room, role) {
  if (room.sockets[role] && room.sockets[role].size) return true;
  if (room.polls[role] && room.polls[role].size) return true;
  return false;
}

function cancelPeerGone(room, role) {
  const timer = room && room.goneTimers && room.goneTimers[role];
  if (timer) { clearTimeout(timer); room.goneTimers[role] = null; }
}

function schedulePeerCheck(room, role) {
  if (!room || room.closed) return;
  cancelPeerGone(room, role);
  const timer = setTimeout(() => {
    room.goneTimers[role] = null;
    if (room.closed) return;
    if (!room.peers[role]) return;            // já saiu via /leave
    if (peerHasTransport(room, role)) return; // reconectou dentro da janela
    rankedQuit(room, role, 'disconnect');
    room.peers[role] = null;
    room.updated = Date.now();
    broadcastSockets(room, { peers: peersInfo(room) });
    if (role === 'host') closeRoom(room, 'host-gone');
    else { flushPolls(room, 'host'); if (!room.peers.host) closeRoom(room, 'empty'); }
  }, PEER_GONE_MS);
  if (timer.unref) timer.unref();
  room.goneTimers[role] = timer;
}

/* ------------------------------ WEBSOCKET ------------------------------- */
/* Cada jogador pode abrir um socket na sala. Com socket, as mensagens vão
   direto (sem requisição por lote); sem socket, a rota /signal + /poll
   continua funcionando como fallback. */
function sendToSockets(room, role, payload) {
  const set = room.sockets[role];
  if (!set || !set.size) return false;
  const data = JSON.stringify(payload);
  let sent = false;
  set.forEach(ws => {
    if (ws.readyState === 1) {
      try { ws.send(data); sent = true; } catch (err) { /* ignore */ }
    }
  });
  return sent;
}

/* Entrega para socket quando existir; senão enfileira para o /poll legado. */
function sendToPeer(room, role, payload) {
  if (sendToSockets(room, role, payload)) return true;
  const queue = room.messages[role];
  if (!queue) return false;
  room.seq += 1;
  queue.push({ seq: room.seq, data: JSON.stringify(payload), ts: Date.now() });
  if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE);
  flushPolls(room, role);
  return true;
}

function broadcastSockets(room, payload) {
  for (const r in room.peers) {
    if (room.peers[r]) sendToSockets(room, r, payload);
  }
}

/* -------------------------------------------------------------------------
   PARTIDA AUTORITATIVA NO SERVIDOR
   -------------------------------------------------------------------------
   O host manda um `init` com o mapa e o elenco; o servidor cria o simulador e
   passa a transmitir snapshots (`t:'s'`) a TODOS os jogadores da sala. Inputs
   (`t:'i'`) são aplicados pelo índice do assento autenticado, nunca pelo `si`
   que o cliente mandou. */
/* Monta o snapshot já com o estado autoritativo da sala. Todos os sockets
   (inclusive eliminados/espectadores) recebem estes campos. */
function roomArenaSnapshot(room) {
  const snap = room.arena.snapshot();
  snap.rs = room.state || 'playing';
  snap.cd = room.state === 'countdown' ? Math.max(0, room.countdownRemaining | 0) : 0;
  return snap;
}

function broadcastArena(room, msg) {
  if (!msg) return;
  room.seq += 1;
  const seq = room.seq;
  const item = { seq, data: JSON.stringify(msg), ts: Date.now() };
  for (const r in room.peers) {
    if (!room.peers[r]) continue;    if (sendToSockets(room, r, { m: msg, seq })) continue;
    const queue = room.messages[r];
    if (!queue) continue;
    queue.push(item);
    if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE);
    flushPolls(room, r);
  }
}

/* Retorna true quando a mensagem foi tratada e não deve ser retransmitida.
   `hi` (nome/cosméticos do convidado) atualiza o simulador, mas continua sendo
   retransmitido para o host como antes. */
function handleArenaMessage(room, fromRole, msg) {
  if (!msg || typeof msg !== 'object') return false;
  const role = String(fromRole || '');
  if (msg.t === 'init') {
    // Só o host define a arena. Qualquer outro jogador não pode sequestrar a
    // simulação mandando um mapa/elenco falso.
    if (role !== 'host' || !createArena) return true;
    try {
      room.arena = createArena(msg);
      room.arena.lastTick = Date.now();
      room.updated = Date.now();
      // CONTAGEM AUTORITATIVA: arena criada, mas todo mundo fica congelado
      // por 3 s. Só no 0 o estado vira 'playing' e a simulação começa.
      room.state = 'countdown';
      room.countdownEndsAt = Date.now() + 3000;
      room.countdownRemaining = 3;
      room.lastCountdownSnap = 0;
      room.rankedApplied = false;
      room.rankedPlayers = {};
      room.scoredUids = new Set();
      // Partida começou: zera os PRONTOs para a revanche exigir de novo.
      for (const r in room.peers) if (room.peers[r]) room.peers[r].ready = false;
      broadcastSockets(room, { peers: peersInfo(room) });
      broadcastArena(room, roomArenaSnapshot(room));
      recordMetric('arenaStarted');
    } catch (err) {
      room.arena = null;
      console.error('arena init:', err.message);
    }
    return true;
  }
  if (msg.t === 'i') {
    // Durante countdown NENHUM input entra: nada de fila de comandos, bombas
    // ou habilidades antes do 0.
    if (room.arena && room.state === 'playing') room.arena.input(indexByRole(role), msg);
    return true;
  }
  if (msg.t === 'hi' && room.arena) {
    room.arena.hello(indexByRole(role), msg);
    return false;
  }
  // Snapshots de host antigo (cliente em cache) não podem competir com os do
  // servidor: descarta para o convidado não aplicar dois estados diferentes.
  if (msg.t === 's' && room.arena) return true;
  return false;
}

if (createArena) {
  const arenaTimer = setInterval(() => {
    const now = Date.now();
    rooms.forEach(room => {
      const arena = room.arena;
      if (!arena || room.closed) return;
      // CONTAGEM: simulação completamente congelada (bots, bombas, zona,
      // airdrop, cronômetro). Só transmitimos o estado e o número atual.
      if (room.state === 'countdown') {
        if (now >= room.countdownEndsAt) {
          room.state = 'playing';
          room.countdownRemaining = 0;
          arena.lastTick = now;
          registerRankedPlayers(room);
          try { broadcastArena(room, roomArenaSnapshot(room)); }
          catch (err) { console.error('arena countdown end:', err.message); }
          return;
        }
        const remaining = Math.max(1, Math.ceil((room.countdownEndsAt - now) / 1000));
        if (remaining !== room.countdownRemaining || now - (room.lastCountdownSnap || 0) >= 220) {
          room.countdownRemaining = remaining;
          room.lastCountdownSnap = now;
          try { broadcastArena(room, roomArenaSnapshot(room)); }
          catch (err) { console.error('arena countdown snapshot:', err.message); }
        }
        return;
      }
      if (room.state !== 'playing') return;
      const dt = Math.min(0.1, Math.max(0.001, (now - (arena.lastTick || now)) / 1000));
      arena.lastTick = now;
      try { arena.tick(dt); }
      catch (err) { console.error('arena tick:', err.message); return; }
      let snap = null;
      try { snap = roomArenaSnapshot(room); broadcastArena(room, snap); }
      catch (err) { console.error('arena snapshot:', err.message); }
      if (snap && snap.e) {
        try { applyRankedResults(room, snap); }
        catch (err) {
          console.error('ranked:', err.message);
          console.log('[RANKING_UPDATE]', {
            roomId: room.code, uid: null, nome: null, placement: null, aliveAfterDeath: null,
            motivo: 'error', antes: null, delta: 0, depois: null, erro: err && err.message
          });
        }
      }
      // MATA-MATA: o servidor decide o resultado lendo o SEU próprio snapshot
      // final (o host não envia mais snapshots — antes o observer nunca rodava
      // e a chave nunca avançava de rodada).
      if (snap && snap.e && typeof bracketRooms !== 'undefined' && bracketRooms.has(room.code)) {
        try { bracketObserveRelay(room, 'host', snap); } catch (err) {}
      }
    });
  }, 20);
  if (arenaTimer.unref) arenaTimer.unref();
}

/* Entrega uma mensagem de jogo a TODOS os outros jogadores presentes na sala
   (socket quando existe, senão fila do long-poll). Sempre com seq para nunca
   duplicar. Em 1v1 o "outro" é um só; em 2v2/3v3 retransmite para cada um.
   `msg` pode ser null (sinal antigo em base64): aí vai como está. */
function relayMessage(room, fromRole, msg, raw) {
  if (msg && typeof msg === 'object') bracketObserveRelay(room, fromRole, msg);
  // Carimba o remetente com o índice do SEU assento (vindo do papel autenticado),
  // nunca do cliente. Sem isso um convidado mandava si=0 e controlava o lutador
  // do host. Se o carimbo mudou o JSON, re-serializa (ignora o `raw` original).
  let stamped = false;
  if (msg && typeof msg === 'object') {
    const idx = indexByRole(fromRole);
    if (idx >= 0 && msg.si !== idx) { msg.si = idx; stamped = true; }
  }
  room.seq += 1;
  const seq = room.seq;
  room.updated = Date.now();
  const data = (typeof raw === 'string' && !stamped) ? raw : JSON.stringify(msg);
  for (const r in room.peers) {
    if (r === fromRole || !room.peers[r]) continue;
    if (msg && typeof msg === 'object' && sendToSockets(room, r, { m: msg, seq })) continue;
    room.messages[r].push({ seq, data, ts: Date.now() });
    if (room.messages[r].length > MAX_QUEUE) {
      room.messages[r].splice(0, room.messages[r].length - MAX_QUEUE);
    }
    flushPolls(room, r);
  }
  return seq;
}

/* ---------------------------- FILA PÚBLICA ---------------------------- */
/* Busca rápida 1v1: dois jogadores esperando viram uma sala normal, com
   host/convite já definidos. A partida em si segue P2P/relay como sempre. */
const queue = new Map();
const QUEUE_STALE_MS = 12000;
const MATCH_TTL_MS = 60000;
/* Sem humanos suficientes, o jogador cai numa sala contra BOTS autoritativos
   (o assento vazio vira bot no cliente). 8s de espera é o equilíbrio entre
   "dá tempo de achar alguém" e "não deixa ninguém plantado na fila". */
const MM_BOT_FILL_MS = 8000;

function queuePrune() {
  const now = Date.now();
  queue.forEach((entry, id) => {
    if (entry.matched) {
      if (now - entry.matchedAt > MATCH_TTL_MS) {
        if (entry.botTimer) { clearTimeout(entry.botTimer); entry.botTimer = null; }
        queue.delete(id);
      }
    } else if (now - entry.lastSeen > QUEUE_STALE_MS) {
      if (entry.botTimer) { clearTimeout(entry.botTimer); entry.botTimer = null; }
      queue.delete(id);
    }
  });
}

function queueWaiting() {
  let n = 0;
  queue.forEach(e => { if (!e.matched) n++; });
  return n;
}

function queuePayload(entry) {
  if (entry.matched) return { ok: true, state: 'matched', room: entry.matched };
  return {
    ok: true,
    state: 'waiting',
    waited: Math.round((Date.now() - entry.since) / 1000),
    queued: queueWaiting()
  };
}

function queueFlush(entry) {
  if (!entry || !entry.waiters) return;
  const list = Array.from(entry.waiters);
  entry.waiters.clear();
  list.forEach(w => {
    if (w.done) return;
    w.done = true;
    clearTimeout(w.timer);
    try { sendJson(w.res, 200, queuePayload(entry)); } catch (err) { /* cliente saiu */ }
  });
}

/* O primeiro da fila vira host; um jogador nunca pareia consigo mesmo
   (mesmo nick em duas abas) nem com um ticket morto. */
function matchmake(ticket) {
  const now = Date.now();
  const other = Array.from(queue.values()).find(e =>
    e !== ticket && !e.matched && now - e.lastSeen < QUEUE_STALE_MS && e.name !== ticket.name
  );
  if (!other) return false;
  const room = newRoom(other.name, '1v1', { ranked: true });
  room.peers.host.uid = other.uid || '';
  room.peers.host.google = !!other.google;
  room.peers.host.email = String(other.email || '').slice(0, 160);
  room.peers.guest = {
    token: crypto.randomBytes(16).toString('hex'),
    name: ticket.name,
    uid: ticket.uid || '',
    google: !!ticket.google,
    email: String(ticket.email || '').slice(0, 160),
    since: now
  };
  ticket.matched = { code: room.code, role: 'guest', token: room.peers.guest.token, peers: peersInfo(room) };
  other.matched = { code: room.code, role: 'host', token: room.peers.host.token, peers: peersInfo(room) };
  ticket.matchedAt = other.matchedAt = now;
  if (ticket.botTimer) { clearTimeout(ticket.botTimer); ticket.botTimer = null; }
  if (other.botTimer) { clearTimeout(other.botTimer); other.botTimer = null; }
  queueFlush(other);
  queueFlush(ticket);
  recordMetric('queueMatches');
  recordMetric('matchesByMode', room.mode);
  recordMetric('matchesStarted');
  return true;
}

/* Tempo de espera estourou: cria uma sala solo. O cliente entra como host e
   o assento vazio vira um bot AUTORITATIVO (netServer.botFill) — a partida
   roda no mesmo motor ranked do 1v1 normal. */
function matchmakeBots(ticket) {
  if (!ticket || ticket.matched) return false;
  if (ticket.botTimer) { clearTimeout(ticket.botTimer); ticket.botTimer = null; }
  const room = newRoom(ticket.name, '1v1', { ranked: true });
  room.peers.host.uid = ticket.uid || '';
  room.peers.host.google = !!ticket.google;
  room.peers.host.email = String(ticket.email || '').slice(0, 160);
  room.botsOnly = true;
  ticket.matched = {
    code: room.code,
    role: 'host',
    token: room.peers.host.token,
    peers: peersInfo(room),
    bots: true
  };
  ticket.matchedAt = Date.now();
  queueFlush(ticket);
  recordMetric('queueMatches');
  recordMetric('matchesByMode', room.mode);
  recordMetric('matchesStarted');
  return true;
}

/* --------------------- MATA-MATA DO MÊS (PvP ONLINE) ------------------- */
/* Cada confronto da chave tem um slot (qf1..f1). O pareamento só acontece
   com os dois nomes da chave: um ticket declara o rival e o outro precisa
   declarar o primeiro. O resultado só é oficial quando os dois lados
   reportam, e lados opostos confirmam o vencedor. */
const bracketQueue = new Map();   // ticket id -> entrada da fila do mata-mata
const bracketRooms = new Map();   // code -> { slot, tokens, names, period, created }
const bracketResults = new Map(); // code -> { slot, reports, confirmed, winner, created }
const bracketPeriods = new Map(); // mês "YYYY-MM" -> { created, seeds, frozenAt, winners }
const BRACKET_RESULT_TTL_MS = 60 * 60 * 1000;
const BRACKET_PERIOD_TTL_MS = 60 * 24 * 60 * 60 * 1000;
// Prêmios EM DINHEIRO da liga mensal (valores únicos no servidor; o cliente
// só exibe). Pagamento pelo organizador via Pix (Firestore `payouts`).
// `bracket` fica guardado para quando o mata-mata voltar.
const CHAMP_PRIZES = { table: 50, bracket: 50 };
function brtDateNow(d = new Date()) { return new Date(d.getTime() - 3 * 60 * 60 * 1000); }
// Dia do fechamento da tabela: dia 30 do mês (ou o último dia, em meses
// curtos). A partir daí o placar do mês congela e o 1º vira o premiado.
function champTableFreezeDue(d = new Date()) {
  const brt = brtDateNow(d);
  const day = brt.getUTCDate();
  const last = new Date(Date.UTC(brt.getUTCFullYear(), brt.getUTCMonth() + 1, 0)).getUTCDate();
  return day >= Math.min(30, last);
}

/* Estado do mês em disco: congelamento, vencedores e resgates do prêmio
   sobrevivem a um restart. O disco é efêmero num deploy, mas nada disso se
   perde num crash ou reinício simples do processo. */
const BRACKET_DISK_FILE = path.join(ROOT, 'data', 'bracket-state.json');
let bracketSaveTimer = null;

function bracketDiskLoad() {
  try {
    const data = JSON.parse(fs.readFileSync(BRACKET_DISK_FILE, 'utf8'));
    (Array.isArray(data.periods) ? data.periods : []).forEach(pair => {
      const period = String((pair && pair[0]) || '');
      const st = pair && pair[1];
      if (!period || !st) return;
      bracketPeriods.set(period, {
        created: Number(st.created) || Date.now(),
        seeds: Array.isArray(st.seeds) ? st.seeds.map(String).slice(0, 8) : null,
        seedUids: Array.isArray(st.seedUids) ? st.seedUids.map(String).slice(0, 8) : null,
        frozenAt: Number(st.frozenAt) || 0,
        winners: st.winners && typeof st.winners === 'object' ? st.winners : {},
        winnerUids: st.winnerUids && typeof st.winnerUids === 'object' ? st.winnerUids : {},
        claims: st.claims && typeof st.claims === 'object' ? st.claims : {},
        paid: st.paid && typeof st.paid === 'object' ? st.paid : {}
      });
    });
    (Array.isArray(data.results) ? data.results : []).forEach(pair => {
      const code = String((pair && pair[0]) || '');
      const entry = pair && pair[1];
      if (!code || !entry) return;
      bracketResults.set(code, {
        slot: String(entry.slot || ''),
        reports: {},
        confirmed: !!entry.confirmed,
        winner: entry.winner || null,
        source: String(entry.source || ''),
        created: Number(entry.created) || Date.now()
      });
    });
  } catch (err) {
    // Primeiro boot ou arquivo corrompido: começa vazio.
  }
}

function bracketDiskWrite() {
  try {
    fs.mkdirSync(path.dirname(BRACKET_DISK_FILE), { recursive: true });
    const tmp = BRACKET_DISK_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({
      periods: Array.from(bracketPeriods.entries()),
      results: Array.from(bracketResults.entries())
    }));
    fs.renameSync(tmp, BRACKET_DISK_FILE);
  } catch (err) {
    console.warn('mata-mata: falha ao gravar estado em disco:', err.message);
  }
}

function bracketDiskSave() {
  if (bracketSaveTimer) return;
  bracketSaveTimer = setTimeout(() => {
    bracketSaveTimer = null;
    bracketDiskWrite();
  }, 300);
  if (bracketSaveTimer.unref) bracketSaveTimer.unref();
}

function bracketDiskFlush() {
  if (bracketSaveTimer) {
    clearTimeout(bracketSaveTimer);
    bracketSaveTimer = null;
  }
  bracketDiskWrite();
}

/* Mês da chave no horário de Brasília (UTC-3). É o servidor que manda:
   o cliente adota o mês devolvido em vez de calcular o seu. */
function bracketPeriodKey(d = new Date()) {
  const brt = new Date(d.getTime() - 3 * 60 * 60 * 1000);
  const mm = String(brt.getUTCMonth() + 1).padStart(2, '0');
  return `${brt.getUTCFullYear()}-${mm}`;
}

function bracketPeriodStore(period) {
  let st = bracketPeriods.get(period);
  if (!st) {
    st = { created: Date.now(), seeds: null, seedUids: null, frozenAt: 0, winners: {}, winnerUids: {}, claims: {} };
    bracketPeriods.set(period, st);
  }
  return st;
}

/* Congelamento SERVIDOR-SIDE do Top 8 (dia 30+, ou o último dia do mês): a fonte autoritativa é a
   coleção `ranking` do Firestore — a mesma que o servidor grava no fim de
   cada partida pontuada. Com dinheiro real em jogo, o envio do cliente vira
   só fallback (Firestore fora do ar). Sementes por UID: nick é exibição. */
const BRACKET_FREEZE_RETRY_MS = 60000;
let bracketFreezeTriedAt = 0;
/* Linhas do G8 a partir da FONTE única dos pontos (placar do servidor),
   já normalizadas pela temporada (pontos do mês). */
function champSeedRowsFromStore() {
  const rows = [];
  Object.keys(rankedStore).forEach(uid => {
    const row = rankedStore[uid];
    if (!row || typeof row !== 'object') return;
    const name = String(row.name || '').trim().slice(0, 24);
    if (!name || !uid) return;
    const sv = seasonOf(row);
    rows.push({ uid, name, points: sv.points, wins: sv.wins, losses: Math.max(0, sv.matches - sv.wins) });
  });
  return rows;
}
/* Fallback histórico: coleção `ranking` do Firestore, normalizada pelo mês
   carimbado (docs antigos sem carimbo = temporada de dez/26). */
async function champSeedRowsFromFirestore() {
  const snap = await adminDb.collection('ranking').orderBy('pontos', 'desc').limit(60).get();
  const byUid = new Map();
  const mk = seasonKeyNow();
  snap.forEach(doc => {
    const d = doc.data() || {};
    const uid = String(d.uid || '').trim();
    if (!uid || byUid.has(uid)) return;
    const name = String(d.nome || '').trim().slice(0, 24);
    if (!name) return;
    const sm = String(d.mes || '');
    let points = 0, wins = 0, losses = 0;
    if (sm === mk) {
      points = Math.max(SEASON_MIN, Math.floor(Number(d.pontosMes) || 0));
      wins = Math.max(0, Math.floor(Number(d.vitoriasMes) || 0));
      losses = Math.max(0, Math.floor(Number(d.derrotasMes) || 0));
    } else if (!sm && mk === SEASON_EPOCH) {
      points = Math.max(0, Math.floor(Number(d.pontos) || 0));
      wins = Math.max(0, Math.floor(Number(d.vitorias) || 0));
      losses = Math.max(0, Math.floor(Number(d.derrotas) || 0));
    }
    byUid.set(uid, { uid, name, points, wins, losses });
  });
  return Array.from(byUid.values());
}
async function bracketFreezeServer(period, st) {
  if (!st || st.seeds) return false;
  if (Date.now() - bracketFreezeTriedAt < BRACKET_FREEZE_RETRY_MS) return false;
  bracketFreezeTriedAt = Date.now();
  try {
    let rows = champSeedRowsFromStore();
    if (rows.length < 2 && adminDb) {
      try { rows = await champSeedRowsFromFirestore(); } catch (err) {
        console.warn('[BRACKET_FREEZE_FS_ERROR]', err && err.message);
      }
    }
    rows.sort((a, b) =>
      b.points - a.points || b.wins - a.wins || a.losses - b.losses || a.name.localeCompare(b.name));
    if (rows.length < 2) return false;
    const top = rows.slice(0, 8);
    st.seeds = top.map(r => r.name);
    st.seedUids = top.map(r => r.uid);
    st.frozenAt = Date.now();
    st.frozenBy = 'server';
    bracketDiskSave();
    console.log('[BRACKET_FREEZE_OK]', { period, seeds: st.seeds });
    return true;
  } catch (err) {
    console.warn('[BRACKET_FREEZE_ERROR]', err && err.message);
    return false;
  }
}

/* Quem está online AGORA (em sala ou esperando na fila). Serve só para a
   bolinha verde do chaveamento — nunca decide resultado nem prêmio. */
function champOnlineLists() {
  const now = Date.now();
  const uids = new Set();
  const names = new Set();
  const add = (u, n) => {
    const uid = String(u || '').trim();
    const name = String(n || '').trim().slice(0, 24);
    if (uid) uids.add(uid);
    if (name) names.add(name);
  };
  rooms.forEach(room => {
    for (const r in room.peers) {
      const p = room.peers[r];
      if (p) add(p.uid, p.name);
    }
  });
  queue.forEach(e => { if (e && !e.matched && now - e.lastSeen < QUEUE_STALE_MS) add(e.uid, e.name); });
  bracketQueue.forEach(e => { if (e && !e.matched && now - e.lastSeen < QUEUE_STALE_MS) add(e.uid, e.name); });
  return { uids: Array.from(uids).slice(0, 64), names: Array.from(names).slice(0, 64) };
}

/* Resgate público (sem a chave Pix!): o cliente só precisa saber QUE o
   prêmio do mês já foi resgatado e por quem. O Pix fica no Firestore. */
function champClaimsPublic(st) {
  const out = {};
  const src = st && st.claims && typeof st.claims === 'object' ? st.claims : {};
  const paid = st && st.paid && typeof st.paid === 'object' ? st.paid : {};
  Object.keys(src).forEach(k => {
    const c = src[k];
    if (!c || typeof c !== 'object') return;
    out[k] = {
      uid: String(c.uid || ''),
      nome: String(c.nome || '').slice(0, 24),
      amount: Number(c.amount) || 0,
      at: Number(c.at) || 0,
      paidAt: Number(paid[k]) || 0
    };
  });
  return out;
}

/* ------------------- CONVITES: R$ 1,50 POR AMIGO ---------------------- */
/* Cada conta Google ganha um código próprio. O amigo usa o código no app e,
   quando completa 3 partidas pontuadas, o convidador ganha R$ 1,50 — no
   máximo 10 bônus por mês (R$ 15). O pagamento é manual, via Pix, igual ao
   prêmio do mês: o jogador solicita, o organizador paga no painel /admin. */
const INVITE_BONUS = 1.5;
const INVITE_MAX_PER_MONTH = 10;
const INVITE_MIN_MATCHES = 3;
const INVITE_MIN_PAYOUT = 5; // mínimo (R$) pra solicitar o saque dos convites
const INVITE_NEW_MAX_MATCHES = 3; // só "jogador novo" (carreira com < 3 partidas) usa código
const INVITE_FILE = path.join(ROOT, 'data', 'invites.json');
const INVITE_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
let inviteStore = { users: {}, codes: {} };
let inviteSaveTimer = null;

function inviteDiskLoad() {
  try {
    const data = JSON.parse(fs.readFileSync(INVITE_FILE, 'utf8'));
    if (data && data.users && data.codes) inviteStore = { users: data.users, codes: data.codes };
  } catch (err) { /* primeiro boot: começa vazio */ }
}
function inviteDiskWrite() {
  try {
    fs.mkdirSync(path.dirname(INVITE_FILE), { recursive: true });
    const tmp = INVITE_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(inviteStore));
    fs.renameSync(tmp, INVITE_FILE);
  } catch (err) {
    console.warn('convites: falha ao gravar em disco:', err && err.message);
  }
}
function inviteSave() {
  if (inviteSaveTimer) return;
  inviteSaveTimer = setTimeout(() => { inviteSaveTimer = null; inviteDiskWrite(); }, 300);
  if (inviteSaveTimer.unref) inviteSaveTimer.unref();
}
function inviteGenCode() {
  for (let tries = 0; tries < 50; tries++) {
    let code = '';
    for (let i = 0; i < 6; i++) code += INVITE_CODE_CHARS[Math.floor(Math.random() * INVITE_CODE_CHARS.length)];
    if (!inviteStore.codes[code]) return code;
  }
  return 'X' + Date.now().toString(36).toUpperCase().slice(-5);
}
function inviteUser(uid, name) {
  const key = String(uid || '').slice(0, 64);
  if (!key) return null;
  let u = inviteStore.users[key];
  if (!u) {
    u = { code: inviteGenCode(), name: '', invitedBy: '', matches: 0, credited: false, bonuses: [], requests: [], friends: [] };
    inviteStore.users[key] = u;
    inviteStore.codes[u.code] = key;
  }
  if (!Array.isArray(u.bonuses)) u.bonuses = [];
  if (!Array.isArray(u.requests)) u.requests = [];
  if (!Array.isArray(u.friends)) u.friends = [];
  if (name) u.name = String(name).slice(0, 24);
  return u;
}
function inviteUidByCode(code) {
  const key = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  return key ? String(inviteStore.codes[key] || '') : '';
}
function inviteTotals(u) {
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const bonuses = u && Array.isArray(u.bonuses) ? u.bonuses : [];
  const requests = u && Array.isArray(u.requests) ? u.requests : [];
  const earned = r2(bonuses.reduce((s, b) => s + (Number(b.amount) || 0), 0));
  const requested = r2(requests.reduce((s, x) => s + (Number(x.amount) || 0), 0));
  const pending = r2(requests.reduce((s, x) => s + (x.paidAt ? 0 : Number(x.amount) || 0), 0));
  const paid = r2(requests.reduce((s, x) => s + (x.paidAt ? Number(x.amount) || 0 : 0), 0));
  const month = bracketPeriodKey();
  const monthEarned = r2(bonuses.reduce((s, b) => s + (bracketPeriodKey(new Date(Number(b.at) || 0)) === month ? Number(b.amount) || 0 : 0), 0));
  return { earned, requested, pending, paid, available: r2(Math.max(0, earned - requested)), monthEarned };
}
/* Chamado quando uma partida pontuada termina (online ou vs bots): conta a
   partida do convidado e libera o bônus do convidador na 3ª. */
function inviteCountMatch(uid, name) {
  const key = String(uid || '');
  const u = key ? inviteStore.users[key] : null;
  if (!u || !u.invitedBy || u.credited) return;
  u.matches = Math.max(0, Number(u.matches) || 0) + 1;
  if (name) u.name = String(name).slice(0, 24);
  const inviter = inviteStore.users[u.invitedBy];
  if (inviter) {
    const f = Array.isArray(inviter.friends) ? inviter.friends.find(x => x && String(x.uid) === key) : null;
    if (f) { f.matches = u.matches; if (u.name) f.name = u.name; }
    if (u.matches >= INVITE_MIN_MATCHES) {
      u.credited = true;
      // 🎁 Bônus dos DOIS lados (v196): o convidado também ganha R$ 1,50 pelas
      // mesmas 3 partidas — independe do teto do convidado (ele fez a parte dele).
      if (!u.ownBonus) {
        u.ownBonus = true;
        u.bonuses.push({ fromUid: '', fromName: 'Bônus de boas-vindas', amount: INVITE_BONUS, at: Date.now() });
        console.log('[INVITE_OWN_BONUS]', { friend: key, amount: INVITE_BONUS });
      }
      const totals = inviteTotals(inviter);
      if (totals.monthEarned + INVITE_BONUS <= INVITE_MAX_PER_MONTH + 1e-9) {
        inviter.bonuses.push({ fromUid: key, fromName: u.name || (f && f.name) || '', amount: INVITE_BONUS, at: Date.now() });
        if (f) f.credited = true;
        console.log('[INVITE_BONUS]', { inviter: u.invitedBy, friend: key, amount: INVITE_BONUS });
      } else {
        if (f) f.capped = true;
        console.log('[INVITE_CAPPED]', { inviter: u.invitedBy, friend: key, month: bracketPeriodKey() });
      }
    }
  }
  inviteSave();
}

function bracketPeriodPrune() {
  const now = Date.now();
  let removed = false;
  bracketPeriods.forEach((st, period) => {
    if (now - st.created > BRACKET_PERIOD_TTL_MS) { bracketPeriods.delete(period); removed = true; }
  });
  return removed;
}

function bracketPrune() {
  const now = Date.now();
  let persisted = false;
  bracketQueue.forEach((entry, id) => {
    if (entry.matched) {
      if (now - entry.matchedAt > MATCH_TTL_MS) bracketQueue.delete(id);
    } else if (now - entry.lastSeen > QUEUE_STALE_MS) {
      bracketQueue.delete(id);
    }
  });
  bracketRooms.forEach((entry, code) => {
    if (now - entry.created > BRACKET_RESULT_TTL_MS) bracketRooms.delete(code);
  });
  bracketResults.forEach((entry, code) => {
    if (now - entry.created > BRACKET_RESULT_TTL_MS) { bracketResults.delete(code); persisted = true; }
  });
  if (bracketPeriodPrune()) persisted = true;
  if (persisted) bracketDiskSave();
}

function bracketPayload(entry) {
  if (entry.matched) return { ok: true, state: 'matched', room: entry.matched };
  return {
    ok: true,
    state: 'waiting',
    slot: entry.slot,
    waited: Math.round((Date.now() - entry.since) / 1000)
  };
}

function bracketFlush(entry) {
  if (!entry || !entry.waiters) return;
  const list = Array.from(entry.waiters);
  entry.waiters.clear();
  list.forEach(w => {
    if (w.done) return;
    w.done = true;
    clearTimeout(w.timer);
    try { sendJson(w.res, 200, bracketPayload(entry)); } catch (err) { /* cliente saiu */ }
  });
}

function bracketMatchmake(ticket) {
  const now = Date.now();
  const mine = ticket.name.toLowerCase();
  const rival = String(ticket.opponent || '').toLowerCase();
  if (!rival || rival === mine) return false;
  const other = Array.from(bracketQueue.values()).find(e =>
    e !== ticket && !e.matched && e.slot === ticket.slot &&
    now - e.lastSeen < QUEUE_STALE_MS &&
    e.name.toLowerCase() === rival &&
    String(e.opponent || '').toLowerCase() === mine
  );
  if (!other) return false;
  const room = newRoom(other.name, '1v1', { ranked: true });
  room.bracketSlot = ticket.slot;
  room.peers.host.uid = other.uid || '';
  room.peers.host.google = !!other.google;
  room.peers.host.email = String(other.email || '').slice(0, 160);
  room.peers.guest = {
    token: crypto.randomBytes(16).toString('hex'),
    name: ticket.name,
    uid: ticket.uid || '',
    google: !!ticket.google,
    email: String(ticket.email || '').slice(0, 160),
    since: now
  };
  bracketRooms.set(room.code, {
    slot: ticket.slot,
    tokens: { host: room.peers.host.token, guest: room.peers.guest.token },
    names: { host: room.peers.host.name, guest: room.peers.guest.name },
    uids: { host: room.peers.host.uid || '', guest: room.peers.guest.uid || '' },
    period: bracketPeriodKey(),
    created: now
  });
  ticket.matched = { code: room.code, role: 'guest', token: room.peers.guest.token, peers: peersInfo(room), slot: ticket.slot };
  other.matched = { code: room.code, role: 'host', token: room.peers.host.token, peers: peersInfo(room), slot: ticket.slot };
  ticket.matchedAt = other.matchedAt = now;
  bracketFlush(other);
  bracketFlush(ticket);
  recordMetric('queueMatches');
  recordMetric('matchesByMode', 'bracket-' + ticket.slot);
  recordMetric('matchesStarted');
  return true;
}

function bracketResultPayload(code) {
  const entry = bracketResults.get(code);
  if (!entry) return { ok: true, confirmed: false, winner: null, source: '', reports: { host: null, guest: null } };
  return {
    ok: true,
    confirmed: !!entry.confirmed,
    winner: entry.winner || null,
    source: entry.source || '',
    slot: entry.slot,
    reports: {
      host: entry.reports.host ? !!entry.reports.host.won : null,
      guest: entry.reports.guest ? !!entry.reports.guest.won : null
    }
  };
}

/* Devolve o papel (host/guest) de quem está chamando, mesmo que a sala já
   tenha sido fechada (o resultado não pode se perder por causa disso). */
function bracketRoleOf(code, token) {
  const info = bracketRooms.get(code);
  if (!info || !token) return null;
  if (info.tokens.host === token) return 'host';
  if (info.tokens.guest === token) return 'guest';
  return null;
}

/* Resultado automático do mata-mata: ninguém declara vitória/derrota.
   A partida da chave passa toda pelo servidor (relay), e o servidor lê o
   estado final autoritativo (snapshot do host) para saber quem sobrou vivo.
   Só o host simula a partida, então snapshots do convidado são ignorados. */
function bracketObserveRelay(room, fromRole, msg) {
  if (!room || fromRole !== 'host' || !msg || typeof msg !== 'object') return;
  const info = bracketRooms.get(room.code);
  if (!info) return;
  const batch = msg.t === 'rb' && Array.isArray(msg.m) ? msg.m : [msg];
  for (const m of batch) {
    if (!m || typeof m !== 'object' || m.t !== 's' || !m.e) continue;
    const list = Array.isArray(m.f) ? m.f : [];
    const alive = list.filter(f => f && f.al);
    // Exatamente um de pé = vencedor. Empate (dois ou nenhum) não avança.
    if (alive.length !== 1) continue;
    const dev = alive[0].d;
    const winner = dev === 'p1' ? 'host' : dev === 'p2' ? 'guest' : null;
    if (!winner) continue;
    let entry = bracketResults.get(room.code);
    if (!entry) {
      entry = { slot: info.slot, reports: {}, confirmed: false, winner: null, source: '', created: Date.now() };
      bracketResults.set(room.code, entry);
    }
    if (entry.confirmed) return;
    entry.confirmed = true;
    entry.winner = winner;
    entry.source = 'match';
    const st = bracketPeriodStore(info.period || bracketPeriodKey());
    const name = info.names && info.names[winner];
    if (name && !st.winners[info.slot]) st.winners[info.slot] = String(name);
    const uid = info.uids && info.uids[winner];
    if (!st.winnerUids || typeof st.winnerUids !== 'object') st.winnerUids = {};
    if (uid && !st.winnerUids[info.slot]) st.winnerUids[info.slot] = String(uid);
    bracketDiskSave();
    return;
  }
}

/* ------------------------------- ROTAS -------------------------------- */
async function handleApi(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean); // api, rooms, CODE, action

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    return res.end();
  }

  // Trava global por IP contra flood. O limite é folgado de propósito: o
  // relay HTTP pode mandar ~15 requisições por segundo por jogador. As rotas
  // caras (criar sala, entrar na fila) têm limites apertados próprios.
  const ip = clientIp(req);
  if (!rateLimit('api:' + ip, 3000, 60000)) {
    return sendJson(res, 429, { ok: false, error: 'rate-limited' });
  }

  if (parts[1] === 'health' && req.method === 'GET') {
    return sendJson(res, 200, {
      ok: true,
      name: 'blast-royale-server',
      version: 1,
      rooms: rooms.size,
      queue: queueWaiting(),
      uptime: Math.round(process.uptime()),
      iceServers: iceServers()
    });
  }

  if (parts[1] === 'ice' && req.method === 'GET') {
    return sendJson(res, 200, { iceServers: iceServers() });
  }

  if (parts[1] === 'matchmaking' && parts[2] === 'join' && req.method === 'POST') {
    if (!rateLimit('queue:' + ip, 20, 60000)) return sendJson(res, 429, { ok: false, error: 'rate-limited' });
    queuePrune();
    const body = await readBody(req);
    const name = sanitizeName(body.name, 'Jogador');
    const ident = await verifyIdentity(body);
    const ticket = {
      id: crypto.randomBytes(12).toString('hex'),
      name,
      uid: ident.uid,
      google: ident.google,
      email: ident.email || '',
      since: Date.now(),
      lastSeen: Date.now(),
      matched: null,
      matchedAt: 0,
      waiters: new Set()
    };
    queue.set(ticket.id, ticket);
    matchmake(ticket);
    // Timer do preenchimento com bots: se ninguém aparecer em MM_BOT_FILL_MS,
    // o ticket vira uma sala solo (o cliente entra e joga contra o bot).
    ticket.botTimer = setTimeout(() => {
      ticket.botTimer = null;
      if (!queue.has(ticket.id) || ticket.matched) return;
      matchmakeBots(ticket);
    }, MM_BOT_FILL_MS);
    return sendJson(res, 200, Object.assign({ ticket: ticket.id }, queuePayload(ticket)));
  }

  if (parts[1] === 'matchmaking' && parts[2] === 'poll' && req.method === 'POST') {
    queuePrune();
    const body = await readBody(req);
    const entry = queue.get(String(body.ticket || ''));
    if (!entry) return sendJson(res, 410, { ok: false, error: 'ticket-expired' });
    entry.lastSeen = Date.now();
    // Rede de segurança do timer (ex.: evento perdido): passou do tempo de
    // espera sem par humano → preenche com bot na hora do poll.
    if (!entry.matched && Date.now() - entry.since >= MM_BOT_FILL_MS) matchmakeBots(entry);
    if (entry.matched) return sendJson(res, 200, queuePayload(entry));
    const waiter = { res, done: false, timer: null };
    entry.waiters.add(waiter);
    waiter.timer = setTimeout(() => {
      entry.waiters.delete(waiter);
      if (waiter.done) return;
      waiter.done = true;
      try { sendJson(res, 200, queuePayload(entry)); } catch (err) { /* cliente saiu */ }
    }, POLL_TIMEOUT_MS);
    req.on('close', () => {
      waiter.done = true;
      clearTimeout(waiter.timer);
      entry.waiters.delete(waiter);
    });
    return;
  }

  if (parts[1] === 'matchmaking' && parts[2] === 'leave' && req.method === 'POST') {
    const body = await readBody(req);
    const entry = queue.get(String(body.ticket || ''));
    if (entry) {
      // Se a pessoa cancelou já pareada, a sala não pode ficar esperando
      // um convidado que nunca vai chegar (o host começaria sozinho).
      if (entry.matched) {
        const room = rooms.get(entry.matched.code);
        const role = peerRole(room, entry.matched.token);
        if (room && !room.closed && role) {
          cancelPeerGone(room, role);
          room.peers[role] = null;
          room.updated = Date.now();
          broadcastSockets(room, { peers: peersInfo(room) });
          if (role === 'host') closeRoom(room, 'host-left');
          else { flushPolls(room, 'host'); if (!room.peers.host) closeRoom(room, 'empty'); }
        }
      }
      entry.waiters.forEach(waiter => {
        if (waiter.done) return;
        waiter.done = true;
        clearTimeout(waiter.timer);
        try { sendJson(waiter.res, 200, { ok: true, state: 'left' }); } catch (err) { /* ignore */ }
      });
      if (entry.botTimer) { clearTimeout(entry.botTimer); entry.botTimer = null; }
      queue.delete(entry.id);
    }
    return sendJson(res, 200, { ok: true });
  }

  // Emite ticket assinado de partida offline (anti-cheat: valida início e fim)
  if (parts[1] === 'ranked' && parts[2] === 'offline' && parts[3] === 'ticket' && req.method === 'POST') {
    if (!rateLimit('ranked-ticket:' + ip, 60, 60000)) return sendJson(res, 429, { ok: false, error: 'rate-limited' });
    const body = await readBody(req);
    const uid = String((body && body.uid) || '').trim().slice(0, 64);
    const now = Date.now();
    const sig = crypto.createHmac('sha256', SERVER_SECRET).update(`${uid}|${now}`).digest('hex').slice(0, 32);
    const ticket = `${now.toString(36)}.${sig}`;
    return sendJson(res, 200, { ok: true, ticket, issuedAt: now });
  }

  // Partida OFFLINE contra bots: o cliente só informa a colocação final; o
  // servidor calcula e grava os pontos (fonte única) com idempotência.
  if (parts[1] === 'ranked' && parts[2] === 'offline' && req.method === 'POST') {
    if (!rateLimit('ranked-offline:' + ip, 80, 60000)) return sendJson(res, 429, { ok: false, error: 'rate-limited' });
    const body = await readBody(req);
    const placement = Number(body.placement);
    if (!Number.isInteger(placement) || placement < 1 || placement > 64) {
      return sendJson(res, 400, { ok: false, error: 'bad-placement' });
    }
    const matchId = String(body.matchId || '').trim().slice(0, 80);
    if (!matchId) return sendJson(res, 400, { ok: false, error: 'missing-match-id' });
    const ident = await verifyIdentity(body);
    if (!ident.uid || !ident.google) {
      console.warn('[RANK_SKIP]', { roomId: 'offline', uid: body.uid || null, nome: body.name || null, motivo: !ident.uid ? 'noUid' : 'isAnonymous' });
      return sendJson(res, 200, { ok: true, ranked: { t: 'ranked', eligible: false, reason: 'anonymous' } });
    }
    if (body.uid && String(body.uid) !== ident.uid) {
      console.warn('[RANK_SKIP]', { roomId: 'offline', uid: ident.uid, nome: body.name, motivo: 'uidMismatch' });
      return sendJson(res, 403, { ok: false, error: 'uid-mismatch' });
    }

    // 🛡️ ANTI-CHEAT: impede envio em sequência rápida (< 18s) e vitórias instantâneas
    const now = Date.now();
    const lastSub = lastOfflineByUid.get(ident.uid) || 0;
    if (now - lastSub < 18000) {
      console.warn('[RANK_CHEAT_THROTTLE]', { uid: ident.uid, intervalMs: now - lastSub });
      return sendJson(res, 429, { ok: false, error: 'match-too-fast' });
    }
    const duration = Number(body.duration);
    if (Number.isFinite(duration) && placement === 1 && duration < 18) {
      console.warn('[RANK_CHEAT_DURATION]', { uid: ident.uid, placement, duration });
      return sendJson(res, 400, { ok: false, error: 'impossible-duration' });
    }
    if (body.ticket) {
      const tStr = String(body.ticket);
      if (usedOfflineTickets.has(tStr)) {
        return sendJson(res, 400, { ok: false, error: 'ticket-already-used' });
      }
      const [tsHex, sig] = tStr.split('.');
      const issuedAt = parseInt(tsHex || '0', 36);
      if (!issuedAt || now - issuedAt > 1800000) {
        return sendJson(res, 400, { ok: false, error: 'ticket-expired' });
      }
      const expectedSigWithUid = crypto.createHmac('sha256', SERVER_SECRET).update(`${ident.uid}|${issuedAt}`).digest('hex').slice(0, 32);
      const expectedSigGeneric = crypto.createHmac('sha256', SERVER_SECRET).update(`|${issuedAt}`).digest('hex').slice(0, 32);
      if (sig !== expectedSigWithUid && sig !== expectedSigGeneric) {
        return sendJson(res, 403, { ok: false, error: 'invalid-ticket' });
      }
      if (now - issuedAt < 18000 && placement === 1) {
        return sendJson(res, 400, { ok: false, error: 'match-too-fast' });
      }
      usedOfflineTickets.add(tStr);
      if (usedOfflineTickets.size > 3000) usedOfflineTickets.clear();
    }
    lastOfflineByUid.set(ident.uid, now);
    const name = sanitizeName(body.name, ident.uid.slice(0, 6));
    const key = ident.uid + '|' + matchId;
    const prev = offlineRankedSeen.get(key);
    if (prev) {
      console.warn('[RANK_SKIP]', { roomId: 'offline', uid: ident.uid, nome: name, motivo: 'alreadyScored' });
      return sendJson(res, 200, { ok: true, duplicate: true, ranked: prev.ranked });
    }
    // 📊 Painel: a partida aconteceu (mesmo se for capped depois).
    statsMatch(ident.uid, 'bots');
    // Teto diário de bots (prêmio real em jogo): passou das 15 do dia, a
    // partida segue valendo para XP/troféus, mas NÃO pontua na tabela. O
    // matchId fica marcado com o payload capped (idempotência intacta).
    const cap = botCapConsume(ident.uid);
    if (!cap.allowed) {
      const row0 = rankedRowOf(ident.uid);
      const ranked = {
        t: 'ranked', type: 'rankingUpdated', delta: 0, points: row0.points, wins: row0.wins, matches: row0.matches,
        ...rankedSeasonFields(row0),
        placement, reason: 'bot', eligible: true, capped: true, limit: BOT_DAILY_CAP, used: cap.count,
        uid: ident.uid, nome: name, email: String(ident.email || body.email || '').slice(0, 160)
      };
      offlineRankedSeen.set(key, { ts: Date.now(), ranked });
      console.log('[RANK_CAP]', { uid: ident.uid, nome: name, used: cap.count, limit: BOT_DAILY_CAP });
      return sendJson(res, 200, { ok: true, ranked });
    }
    const antes = rankedRowOf(ident.uid).points;
    const delta = rankedPointsForPlacement(placement, 1);
    const row = applyRankedDelta(ident.uid, delta, { win: placement === 1, name });
    if (!row) return sendJson(res, 500, { ok: false, error: 'ranked-failed' });
    // 🎟️ Convites: partida pontuada conta pro bônus de quem convidou este jogador.
    inviteCountMatch(ident.uid, name);
    const ranked = {
      t: 'ranked', type: 'rankingUpdated', delta, points: row.points, wins: row.wins, matches: row.matches,
      ...rankedSeasonFields(row),
      placement, reason: 'bot', eligible: true,
      uid: ident.uid, nome: name, email: String(ident.email || body.email || '').slice(0, 160)
    };
    offlineRankedSeen.set(key, { ts: Date.now(), ranked });
    const meta = {
      roomId: 'offline',
      uid: ident.uid,
      nome: name,
      email: String(ident.email || body.email || '').slice(0, 160),
      placement,
      aliveAfterDeath: placement > 1 ? placement - 1 : 0,
      antes,
      delta,
      depois: row.points
    };
    serverSaveToFirestore(ident.uid, meta, row).catch(err => {
      console.error('[RANK_SAVE_ERROR]', { roomId: 'offline', uid: ident.uid, docPath: 'users/' + ident.uid, error: err && err.message, code: err && err.code });
    });
    return sendJson(res, 200, { ok: true, ranked });
  }

  // Reconciliação: devolve o placar autoritativo do servidor para o cliente
  // espelhar no Firestore ao logar/abrir o jogo (cobre anti-quit por
  // disconnect/beacon e qualquer write anterior que tenha falhado).
  if (parts[1] === 'ranked' && parts[2] === 'sync' && req.method === 'POST') {
    if (!rateLimit('ranked-sync:' + ip, 60, 60000)) return sendJson(res, 429, { ok: false, error: 'rate-limited' });
    const body = await readBody(req);
    const ident = await verifyIdentity(body);
    if (!ident.uid || !ident.google) {
      return sendJson(res, 200, { ok: true, ranked: { t: 'ranked', sync: true, eligible: false, reason: 'anonymous' } });
    }
    statsActivity(ident.uid);
    const row = rankedRowOf(ident.uid);
    const name = sanitizeName(body.name, ident.uid.slice(0, 6));
    return sendJson(res, 200, { ok: true, ranked: {
      t: 'ranked', sync: true, eligible: true,
      points: row.points, wins: row.wins, matches: row.matches,
      ...rankedSeasonFields(row),
      uid: ident.uid, nome: row.name || name,
      email: String(ident.email || body.email || '').slice(0, 160)
    } });
  }

  if (parts[1] === 'bracket' && parts[2] === 'state' && req.method === 'POST') {
    bracketPrune();
    const body = await readBody(req);
    const period = bracketPeriodKey();
    const st = bracketPeriodStore(period);
    // Congelamento do Top 8: o SERVIDOR tenta primeiro, lendo a fonte
    // autoritativa (Firestore) no dia 30+. O envio do cliente virou apenas
    // fallback — envios seguintes recebem a lista já congelada.
    if (!st.seeds && champTableFreezeDue()) {
      await bracketFreezeServer(period, st);
    }
    if (!st.seeds && Array.isArray(body.seeds)) {
      const seen = new Set();
      const list = [];
      body.seeds.forEach(raw => {
        const name = String(raw || '').trim().slice(0, 24);
        const key = name.toLowerCase();
        if (!name || seen.has(key)) return;
        seen.add(key);
        list.push(name);
      });
      if (list.length >= 2) {
        st.seeds = list.slice(0, 8);
        st.seedUids = null; // origem cliente: sem UID verificado no congelamento
        st.frozenAt = Date.now();
        st.frozenBy = 'client';
        bracketDiskSave();
      }
    }
    const online = champOnlineLists();
    return sendJson(res, 200, {
      ok: true,
      period,
      seeds: st.seeds,
      seedUids: st.seedUids || null,
      frozenAt: st.frozenAt,
      winners: st.winners,
      winnerUids: st.winnerUids || {},
      claims: champClaimsPublic(st),
      online: online.uids,
      onlineNames: online.names,
      prizes: CHAMP_PRIZES
    });
  }

  // Redefinir o torneio (limpa seeds congeladas, vencedores e salas da chave).
  // 🛡️ Ação destrutiva GLOBAL: exige a chave do organizador (ADMIN_KEY), via
  // header Authorization: Bearer <chave> ou campo "key" no corpo. Sem isso,
  // qualquer jogador poderia apagar o campeonato inteiro.
  if (parts[1] === 'bracket' && parts[2] === 'reset' && req.method === 'POST') {
    if (!rateLimit('bracket-reset:' + ip, 10, 60000)) return sendJson(res, 429, { ok: false, error: 'rate-limited' });
    const body = await readBody(req);
    const headerKey = String(req.headers['authorization'] || '').replace(/^Bearer\s+/i, '').trim();
    const provided = headerKey || String((body && body.key) || '').trim();
    if (!ADMIN_KEY || provided !== ADMIN_KEY) {
      return sendJson(res, 403, { ok: false, error: 'forbidden' });
    }
    const period = bracketPeriodKey();
    const st = bracketPeriods.get(period);
    if (st) {
      st.seeds = null;
      st.seedUids = null;
      st.frozenAt = 0;
      st.frozenBy = null;
      st.winners = {};
      st.claims = {};
    }
    bracketResults.clear();
    bracketRooms.clear();
    bracketQueue.clear();
    bracketDiskFlush();
    console.log('[BRACKET_RESET] Torneio redefinido para o período:', period);
    return sendJson(res, 200, { ok: true, reset: true, period });
  }

  // Cadastro de chave Pix do jogador. 🛡️ Só conta Google VERIFICADA (idToken
  // validado no identitytoolkit) pode gravar: o uid do token manda, nunca o
  // uid do corpo — senão qualquer um sequestraria a Pix de outro jogador.
  if (parts[1] === 'profile' && parts[2] === 'pix' && req.method === 'POST') {
    if (!rateLimit('profile-pix:' + ip, 30, 60000)) return sendJson(res, 429, { ok: false, error: 'rate-limited' });
    const body = await readBody(req);
    const pix = String((body && body.pix) || '').trim().slice(0, 140);
    const ident = await verifyIdentity(body);
    if (!ident.uid || !ident.google) {
      return sendJson(res, 403, { ok: false, error: 'auth-required' });
    }
    if (adminDb) {
      try {
        await adminDb.collection('users').doc(ident.uid).set({ pix, pixUpdatedAt: new Date() }, { merge: true });
      } catch (e) {
        console.warn('[PIX_SAVE_FIRESTORE]', e && e.message);
      }
    }
    return sendJson(res, 200, { ok: true, pix });
  }

  if (parts[1] === 'bracket' && parts[2] === 'join' && req.method === 'POST') {
    if (!rateLimit('bracket:' + ip, 20, 60000)) return sendJson(res, 429, { ok: false, error: 'rate-limited' });
    bracketPrune();
    const body = await readBody(req);
    const slot = String(body.slot || '').trim().toLowerCase().slice(0, 8);
    if (!/^[a-z0-9]{2,8}$/.test(slot)) return sendJson(res, 400, { ok: false, error: 'bad-slot' });
    const name = String(body.name || '').trim().slice(0, 24) || 'Jogador';
    const opponent = String(body.opponent || '').trim().slice(0, 24);
    if (!opponent) return sendJson(res, 400, { ok: false, error: 'missing-opponent' });
    // Só quem está no Top 8 congelado deste mês entra no mata-mata. O
    // servidor não confia na checagem do cliente: sem seeds congeladas ou
    // com o nome fora delas, o ticket não abre.
    const periodSt = bracketPeriods.get(bracketPeriodKey());
    const seeds = periodSt && Array.isArray(periodSt.seeds) ? periodSt.seeds : null;
    if (!seeds || seeds.length < 2) return sendJson(res, 409, { ok: false, error: 'seeds-not-frozen' });
    const bracketIdent = await verifyIdentity(body);
    // Mês com sementes por UID (congelamento do servidor): a vaga é do dono
    // do UID — nick é só exibição. Sem UIDs (fallback antigo), vale o nick.
    const seedUids = periodSt && Array.isArray(periodSt.seedUids) ? periodSt.seedUids.filter(Boolean) : [];
    if (seedUids.length) {
      if (!bracketIdent.google || !bracketIdent.uid
        || !seedUids.some(u => String(u) === String(bracketIdent.uid))) {
        return sendJson(res, 403, { ok: false, error: 'not-qualified' });
      }
    } else if (!seeds.some(s => String(s).trim().toLowerCase() === name.trim().toLowerCase())) {
      return sendJson(res, 403, { ok: false, error: 'not-qualified' });
    }
    const ticket = {
      id: crypto.randomBytes(12).toString('hex'),
      slot,
      name,
      opponent,
      uid: bracketIdent.uid,
      google: bracketIdent.google,
      email: bracketIdent.email || '',
      since: Date.now(),
      lastSeen: Date.now(),
      matched: null,
      matchedAt: 0,
      waiters: new Set()
    };
    bracketQueue.set(ticket.id, ticket);
    bracketMatchmake(ticket);
    return sendJson(res, 200, Object.assign({ ticket: ticket.id }, bracketPayload(ticket)));
  }

  if (parts[1] === 'bracket' && parts[2] === 'poll' && req.method === 'POST') {
    bracketPrune();
    const body = await readBody(req);
    const entry = bracketQueue.get(String(body.ticket || ''));
    if (!entry) return sendJson(res, 410, { ok: false, error: 'ticket-expired' });
    entry.lastSeen = Date.now();
    if (entry.matched) return sendJson(res, 200, bracketPayload(entry));
    const waiter = { res, done: false, timer: null };
    entry.waiters.add(waiter);
    waiter.timer = setTimeout(() => {
      entry.waiters.delete(waiter);
      if (waiter.done) return;
      waiter.done = true;
      try { sendJson(res, 200, bracketPayload(entry)); } catch (err) { /* cliente saiu */ }
    }, POLL_TIMEOUT_MS);
    req.on('close', () => {
      waiter.done = true;
      clearTimeout(waiter.timer);
      entry.waiters.delete(waiter);
    });
    return;
  }

  if (parts[1] === 'bracket' && parts[2] === 'leave' && req.method === 'POST') {
    const body = await readBody(req);
    const entry = bracketQueue.get(String(body.ticket || ''));
    if (entry) {
      if (entry.matched) {
        const room = rooms.get(entry.matched.code);
        const role = peerRole(room, entry.matched.token);
        if (room && !room.closed && role) {
          cancelPeerGone(room, role);
          room.peers[role] = null;
          room.updated = Date.now();
          broadcastSockets(room, { peers: peersInfo(room) });
          if (role === 'host') closeRoom(room, 'host-left');
          else { flushPolls(room, 'host'); if (!room.peers.host) closeRoom(room, 'empty'); }
        }
      }
      entry.waiters.forEach(waiter => {
        if (waiter.done) return;
        waiter.done = true;
        clearTimeout(waiter.timer);
        try { sendJson(waiter.res, 200, { ok: true, state: 'left' }); } catch (err) { /* ignore */ }
      });
      bracketQueue.delete(entry.id);
    }
    return sendJson(res, 200, { ok: true });
  }

  // O resultado NÃO vem do jogador. Esta rota existe só para clientes antigos:
  // ela devolve o que o servidor já deduziu do estado final da partida.
  if (parts[1] === 'bracket' && parts[2] === 'report' && req.method === 'POST') {
    bracketPrune();
    const body = await readBody(req);
    const code = String(body.code || '').toUpperCase();
    if (!bracketRoleOf(code, String(body.token || ''))) {
      return sendJson(res, 404, { ok: false, error: 'match-not-found' });
    }
    return sendJson(res, 200, bracketResultPayload(code));
  }

  if (parts[1] === 'bracket' && parts[2] === 'result' && req.method === 'POST') {
    bracketPrune();
    const body = await readBody(req);
    const code = String(body.code || '').toUpperCase();
    if (!bracketRoleOf(code, String(body.token || ''))) {
      return sendJson(res, 404, { ok: false, error: 'match-not-found' });
    }
    return sendJson(res, 200, bracketResultPayload(code));
  }

  // Resgate do prêmio EM DINHEIRO do campeonato (mensal, acumulável). Só o
  // ganhador oficial resgata: 1º do G8 congelado (prêmio da TABELA) ou o
  // campeão da final da chave (prêmio do MATA-MATA). Verificação SEMPRE por
  // UID (conta Google) — sem impostor. Grava a chave Pix no Firestore
  // (`payouts/{period}-{type}`), a única fonte que o organizador lê pra pagar.
  if (parts[1] === 'champ' && parts[2] === 'claim' && req.method === 'POST') {
    if (!rateLimit('champ:' + ip, 10, 60000)) return sendJson(res, 429, { ok: false, error: 'rate-limited' });
    const body = await readBody(req);
    const type = body.type === 'table' ? 'table' : body.type === 'bracket' ? 'bracket' : '';
    if (!type) return sendJson(res, 400, { ok: false, error: 'bad-type' });
    const ident = await verifyIdentity(body);
    if (!ident.uid || !ident.google) return sendJson(res, 403, { ok: false, error: 'google-only' });
    const period = bracketPeriodKey();
    const st = bracketPeriodStore(period);
    let won = false;
    if (type === 'table') {
      const firstUid = st.seedUids && st.seedUids[0];
      if (firstUid) won = String(firstUid) === String(ident.uid);
      else {
        const firstName = st.seeds && st.seeds[0];
        won = !!firstName && String(firstName).trim().toLowerCase() === String(body.name || '').trim().toLowerCase();
      }
    } else {
      const champUid = st.winnerUids && st.winnerUids.f1;
      if (champUid) won = String(champUid) === String(ident.uid);
      else {
        const champName = st.winners && st.winners.f1;
        won = !!champName && String(champName).trim().toLowerCase() === String(body.name || '').trim().toLowerCase();
      }
    }
    if (!won) return sendJson(res, 403, { ok: false, error: 'not-winner' });
    st.claims = st.claims && typeof st.claims === 'object' ? st.claims : {};
    if (st.claims[type]) {
      return sendJson(res, 200, { ok: true, duplicate: true, amount: Number(st.claims[type].amount) || CHAMP_PRIZES[type], period });
    }
    const pix = String(body.pix || '').trim().slice(0, 140);
    if (!pix) return sendJson(res, 400, { ok: false, error: 'missing-pix' });
    const claim = {
      period, type, uid: ident.uid,
      nome: sanitizeName(body.name, ident.uid.slice(0, 6)),
      pix,
      amount: CHAMP_PRIZES[type],
      at: Date.now()
    };
    st.claims[type] = claim;
    bracketDiskSave();
    if (adminDb) {
      try {
        const ref = adminDb.collection('payouts').doc(period + '-' + type);
        const doc = await ref.get();
        if (!doc.exists) await ref.set(claim);
      } catch (err) {
        console.warn('[CHAMP_CLAIM_DB_ERROR]', err && err.message);
      }
    }
    console.log('[CHAMP_CLAIM]', { period, type, uid: ident.uid, nome: claim.nome, amount: claim.amount });
    return sendJson(res, 200, { ok: true, amount: claim.amount, period, nome: claim.nome });
  }

  /* 🎟️ Convites: estado do jogador (código, bônus, histórico). */
  if (parts[1] === 'invite' && parts[2] === 'state' && req.method === 'POST') {
    if (!rateLimit('invite:' + ip, 60, 60000)) return sendJson(res, 429, { ok: false, error: 'rate-limited' });
    const body = await readBody(req);
    const ident = await verifyIdentity(body);
    if (!ident.uid || !ident.google) return sendJson(res, 403, { ok: false, error: 'google-only' });
    const name = sanitizeName(body.name, ident.uid.slice(0, 6));
    const u = inviteUser(ident.uid, name);
    const totals = inviteTotals(u);
    // Mantém o nome do convidado atualizado no painel do convidador.
    const inviter = u.invitedBy ? inviteStore.users[u.invitedBy] : null;
    if (inviter) {
      const f = (inviter.friends || []).find(x => x && String(x.uid) === String(ident.uid));
      if (f) { f.name = u.name || f.name || ''; f.matches = Number(u.matches) || 0; }
    }
    inviteSave();
    const canApply = rankedRowOf(ident.uid).matches < INVITE_NEW_MAX_MATCHES;
    return sendJson(res, 200, {
      ok: true,
      code: u.code,
      canApply,
      ownBonus: !!u.ownBonus,
      invitedBy: u.invitedBy ? { name: (inviter && inviter.name) || String(u.invitedBy).slice(0, 6) } : null,
      matches: Number(u.matches) || 0,
      minMatches: INVITE_MIN_MATCHES,
      bonusPerFriend: INVITE_BONUS,
      maxPerMonth: INVITE_MAX_PER_MONTH,
      minPayout: INVITE_MIN_PAYOUT,
      monthEarned: totals.monthEarned,
      totals: { earned: totals.earned, available: totals.available, pending: totals.pending, paid: totals.paid },
      friends: (u.friends || []).slice(-20).map(f => ({ name: String(f.name || '').slice(0, 24), matches: Number(f.matches) || 0, credited: !!f.credited, capped: !!f.capped, at: Number(f.at) || 0 })),
      bonuses: (u.bonuses || []).slice(-20).map(b => ({ fromName: String(b.fromName || '').slice(0, 24), amount: Number(b.amount) || 0, at: Number(b.at) || 0 })),
      requests: (u.requests || []).slice(-10).map(x => ({ amount: Number(x.amount) || 0, at: Number(x.at) || 0, paidAt: Number(x.paidAt) || 0 }))
    });
  }

  /* 🎟️ Convites: usar o código de um amigo (uma única vez por conta). */
  if (parts[1] === 'invite' && parts[2] === 'apply' && req.method === 'POST') {
    if (!rateLimit('invite:' + ip, 20, 60000)) return sendJson(res, 429, { ok: false, error: 'rate-limited' });
    const body = await readBody(req);
    const ident = await verifyIdentity(body);
    if (!ident.uid || !ident.google) return sendJson(res, 403, { ok: false, error: 'google-only' });
    const name = sanitizeName(body.name, ident.uid.slice(0, 6));
    const me = inviteUser(ident.uid, name);
    if (me.invitedBy) return sendJson(res, 200, { ok: false, error: 'already' });
    // 🎟️ Só jogador NOVO pode usar código (anti-farm): conta com 3+ partidas
    // na carreira não entra como convidada.
    if (rankedRowOf(ident.uid).matches >= INVITE_NEW_MAX_MATCHES) {
      return sendJson(res, 200, { ok: false, error: 'not-new' });
    }
    const inviterUid = inviteUidByCode(body.code);
    if (!inviterUid) return sendJson(res, 200, { ok: false, error: 'invalid' });
    if (inviterUid === String(ident.uid)) return sendJson(res, 200, { ok: false, error: 'self' });
    const inviter = inviteStore.users[inviterUid];
    if (!inviter) return sendJson(res, 200, { ok: false, error: 'invalid' });
    me.invitedBy = inviterUid;
    me.matches = 0;
    me.credited = false;
    if (!inviter.friends.some(f => f && String(f.uid) === String(ident.uid))) {
      inviter.friends.push({ uid: String(ident.uid), name: me.name || name, matches: 0, credited: false, at: Date.now() });
    }
    inviteSave();
    console.log('[INVITE_APPLY]', { inviter: inviterUid, friend: ident.uid });
    return sendJson(res, 200, { ok: true, invitedBy: inviter.name || '—', minMatches: INVITE_MIN_MATCHES, bonus: INVITE_BONUS });
  }

  /* 🎟️ Convites: solicitar o pagamento do saldo acumulado via Pix. */
  if (parts[1] === 'invite' && parts[2] === 'claim' && req.method === 'POST') {
    if (!rateLimit('invite:' + ip, 20, 60000)) return sendJson(res, 429, { ok: false, error: 'rate-limited' });
    const body = await readBody(req);
    const ident = await verifyIdentity(body);
    if (!ident.uid || !ident.google) return sendJson(res, 403, { ok: false, error: 'google-only' });
    const name = sanitizeName(body.name, ident.uid.slice(0, 6));
    const u = inviteUser(ident.uid, name);
    const totals = inviteTotals(u);
    if (totals.available < 0.01) return sendJson(res, 200, { ok: false, error: 'nothing' });
    if (totals.available < INVITE_MIN_PAYOUT - 1e-9) {
      return sendJson(res, 200, { ok: false, error: 'below-min', min: INVITE_MIN_PAYOUT, available: totals.available });
    }
    const pix = String(body.pix || '').trim().slice(0, 140);
    if (!pix) return sendJson(res, 200, { ok: false, error: 'missing-pix' });
    const entry = { id: Date.now(), amount: totals.available, pix, at: Date.now(), paidAt: 0 };
    u.requests.push(entry);
    inviteSave();
    if (adminDb) {
      try {
        await adminDb.collection('payouts').doc('invite-' + u.code + '-' + entry.id).set({
          period: bracketPeriodKey(), type: 'invite', uid: ident.uid,
          nome: u.name || name, pix, amount: entry.amount, at: new Date(entry.at)
        });
      } catch (err) { console.warn('[INVITE_CLAIM_DB_ERROR]', err && err.message); }
    }
    console.log('[INVITE_CLAIM]', { uid: ident.uid, nome: u.name || name, amount: entry.amount });
    return sendJson(res, 200, { ok: true, amount: entry.amount });
  }

  if (parts[1] === 'rooms' && parts.length === 2 && req.method === 'POST') {
    if (!rateLimit('rooms:' + ip, 12, 60000)) return sendJson(res, 429, { ok: false, error: 'rate-limited' });
    const body = await readBody(req);
    const mode = body.mode === '2v2' || body.mode === '3v3' ? body.mode : '1v1';
    const room = newRoom(body.name, mode, { private: true, ranked: false });
    const ident = await verifyIdentity(body);
    room.peers.host.uid = ident.uid;
    room.peers.host.google = ident.google;
    room.peers.host.email = String(ident.email || '').slice(0, 160);
    room.peers.host.avatar = sanitizeAvatar(body.avatar);
    sendRankedSync(room, 'host');
    return sendJson(res, 201, {
      ok: true,
      code: room.code,
      mode: room.mode, capacity: room.capacity,
      role: 'host', index: 0, team: 1,
      token: room.peers.host.token,
      peers: peersInfo(room)
    });
  }

  if (parts[1] === 'rooms' && parts[3] === 'join' && req.method === 'POST') {
    const room = rooms.get(String(parts[2] || '').toUpperCase());
    if (!room || room.closed) return sendJson(res, 404, { ok: false, error: 'room-not-found' });
    if (!firstFreeRole(room)) return sendJson(res, 409, { ok: false, error: 'room-full' });
    const body = await readBody(req);
    // Recalcula depois do await: a leitura do corpo libera o event loop e outra
    // requisição pode ter ocupado a cadeira nesse meio-tempo (evita sobrescrever
    // o token de um jogador que acabou de entrar).
    const freeRole = firstFreeRole(room);
    if (!freeRole) return sendJson(res, 409, { ok: false, error: 'room-full' });
    const index = indexByRole(freeRole);
    const ident = await verifyIdentity(body);
    room.peers[freeRole] = {
      token: crypto.randomBytes(16).toString('hex'),
      name: sanitizeName(body.name, freeRole === 'guest' ? 'Guest' : 'Player'),
      avatar: sanitizeAvatar(body.avatar),
      uid: ident.uid,
      google: ident.google,
      email: String(ident.email || '').slice(0, 160),
      since: Date.now()
    };
    room.updated = Date.now();
    cancelPeerGone(room, freeRole);
    flushPolls(room, 'host');
    broadcastSockets(room, { peers: peersInfo(room) });
    sendRankedSync(room, freeRole);
    return sendJson(res, 200, {
      ok: true, code: room.code, mode: room.mode, capacity: room.capacity,
      role: freeRole, index, team: teamForIndex(index, room.capacity),
      token: room.peers[freeRole].token, peers: peersInfo(room)
    });
  }

  if (parts[1] === 'rooms' && parts[3] === 'signal' && req.method === 'POST') {
    const room = rooms.get(String(parts[2] || '').toUpperCase());
    if (!room || room.closed) return sendJson(res, 404, { ok: false, error: 'room-not-found' });
    const body = await readBody(req);
    const role = peerRole(room, body.token);
    if (!role) return sendJson(res, 403, { ok: false, error: 'invalid-token' });
    cancelPeerGone(room, role);
    if (typeof body.data !== 'string' || !body.data) return sendJson(res, 400, { ok: false, error: 'missing-data' });
    // Oferta/resposta antigas viajam em base64 puro; o relay usa JSON.
    let msg = null;
    try { msg = JSON.parse(body.data); } catch (err) { msg = null; }
    if (handleArenaMessage(room, role, msg)) return sendJson(res, 200, { ok: true, seq: room.seq });
    const seq = relayMessage(room, role, msg, body.data);
    return sendJson(res, 200, { ok: true, seq });
  }

  if (parts[1] === 'rooms' && parts[3] === 'poll' && req.method === 'GET') {
    const room = rooms.get(String(parts[2] || '').toUpperCase());
    if (!room || room.closed) return sendJson(res, 404, { ok: false, error: 'room-not-found' });
    const token = url.searchParams.get('token') || '';
    const role = peerRole(room, token);
    if (!role) return sendJson(res, 403, { ok: false, error: 'invalid-token' });
    cancelPeerGone(room, role);
    const since = Number(url.searchParams.get('since') || 0) || 0;
    const entry = { res, role, since, done: false, timer: null };
    const pending = (room.messages[role] || []).some(m => m.seq > since);
    if (pending) return respondPoll(room, role, entry);
    room.polls[role].add(entry);
    entry.timer = setTimeout(() => {
      room.polls[role].delete(entry);
      respondPoll(room, role, entry);
    }, POLL_TIMEOUT_MS);
    req.on('close', () => {
      entry.done = true;
      clearTimeout(entry.timer);
      room.polls[role].delete(entry);
      // No relay HTTP esta era a única prova de vida do jogador. Sem socket
      // e sem novo poll, ele precisa ser marcado como ausente para o
      // adversário não ficar preso para sempre.
      if (!peerHasTransport(room, role)) schedulePeerCheck(room, role);
    });
    return;
  }

  if (parts[1] === 'rooms' && parts[3] === 'leave' && req.method === 'POST') {
    const room = rooms.get(String(parts[2] || '').toUpperCase());
    if (!room) return sendJson(res, 200, { ok: true });
    const body = await readBody(req);
    const role = peerRole(room, body.token);
    if (!role) return sendJson(res, 403, { ok: false, error: 'invalid-token' });
    cancelPeerGone(room, role);
    const quitRanked = rankedQuit(room, role, 'quit');
    room.peers[role] = null;
    room.updated = Date.now();
    broadcastSockets(room, { peers: peersInfo(room) });
    const other = role === 'host' ? 'guest' : 'host';
    if (role === 'host') {
      closeRoom(room, 'host-left');
    } else {
      flushPolls(room, 'host');
      if (!room.peers.host) closeRoom(room, 'empty');
    }
    return sendJson(res, 200, { ok: true, other, ranked: quitRanked || null });
  }

  if (parts[1] === 'rooms' && parts.length === 3 && req.method === 'GET') {
    const room = rooms.get(String(parts[2] || '').toUpperCase());
    if (!room || room.closed) return sendJson(res, 404, { ok: true, exists: false });
    return sendJson(res, 200, { ok: true, exists: true, peers: peersInfo(room) });
  }

  /* ----------- NOVOS ENDPOINTS ----------- */

  // GET /api/metrics  → telemetria do servidor
  if (parts[1] === 'metrics' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, data: getMetricsSnapshot() });
  }
  // POST /api/metrics → telemetria do CLIENTE (aceita e descarta). Sem isso o
  // cliente tomava 404 e todas as métricas dele eram perdidas.
  if (parts[1] === 'metrics' && req.method === 'POST') {
    readBody(req).then(body => {
      try { if (body && typeof body === 'object') recordClientMetric(body); } catch (e) {}
      sendJson(res, 200, { ok: true });
    }).catch(() => sendJson(res, 200, { ok: true }));
    return;
  }

  // GET /api/rooms/:code/state  → estado da partida para rejoin
  if (parts[1] === 'rooms' && parts.length === 4 && parts[3] === 'state' && req.method === 'GET') {
    const room = rooms.get(String(parts[2] || '').toUpperCase());
    if (!room || room.closed) return sendJson(res, 404, { ok: false, error: 'room-not-found' });
    const token = url.searchParams.get('token') || '';
    const role = peerRole(room, token);
    if (!role) return sendJson(res, 403, { ok: false, error: 'invalid-token' });
    // Retorna estado mínimo para o cliente reconectar: seq atual, peers, modo
    return sendJson(res, 200, {
      ok: true,
      code: room.code,
      mode: room.mode,
      capacity: room.capacity,
      seq: room.seq,
      role,
      peers: peersInfo(room),
      hostMigrated: !!room.hostMigrated
    });
  }

  // GET /api/queue/status  → status da fila de matchmaking
  if (parts[1] === 'queue' && parts[2] === 'status' && req.method === 'GET') {
    queuePrune();
    const waiting = queueWaiting();
    return sendJson(res, 200, {
      ok: true,
      waiting,
      queued: waiting,
      estimatedWaitSec: waiting > 0 ? Math.round(waiting * 15) : 0 // estimativa rough
    });
  }

  return sendJson(res, 404, { ok: false, error: 'not-found' });
}

/* ---------------------------- ESTÁTICOS ------------------------------- */
/* ---------------------------- PAINEL ADMIN ---------------------------- */
function parseCookies(req) {
  const list = {};
  const rc = req.headers.cookie;
  if (!rc) return list;
  rc.split(';').forEach(c => {
    const parts = c.split('=');
    const name = parts.shift().trim();
    if (name) list[name] = decodeURIComponent(parts.join('='));
  });
  return list;
}

function getAdminToken() {
  return crypto.createHmac('sha256', SERVER_SECRET).update('admin:' + (ADMIN_KEY || '')).digest('hex');
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > 64 * 1024) { reject(new Error('body-too-large')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function renderAdminLogin(res, errorMsg = '') {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Blast Royale — Login Admin</title>
<style>
  body { background:#0b0f19; color:#e2e8f0; font:14px/1.5 system-ui, sans-serif; display:flex; align-items:center; justify-content:center; min-height:100vh; margin:0; padding:16px; box-sizing:border-box; }
  .box { background:#0f172a; border:1px solid #1e293b; border-radius:16px; padding:28px 32px; width:100%; max-width:360px; box-shadow:0 20px 25px -5px rgba(0,0,0,0.5); }
  h1 { font-size:18px; color:#34d399; margin:0 0 8px; }
  p { font-size:12px; color:#64748b; margin:0 0 18px; }
  input { width:100%; background:#1e293b; border:1px solid #334155; border-radius:8px; padding:10px 12px; color:#fff; font-size:14px; box-sizing:border-box; margin-bottom:14px; }
  input:focus { outline:none; border-color:#34d399; }
  button { width:100%; background:#059669; color:#fff; border:none; border-radius:8px; padding:10px; font-weight:bold; cursor:pointer; font-size:14px; transition:background .15s; }
  button:hover { background:#10b981; }
  .err { background:#450a0a; border:1px solid #991b1b; color:#fca5a5; padding:8px 12px; border-radius:8px; font-size:12px; margin-bottom:14px; }
</style></head>
<body>
  <div class="box">
    <h1>🔐 Painel do Organizador</h1>
    <p>Acesso restrito. A chave fica em data/admin-key.txt no servidor.</p>
    ${errorMsg ? `<div class="err">${esc(errorMsg)}</div>` : ''}
    <form method="POST" action="/admin">
      <input type="password" name="key" placeholder="Chave de acesso" required autofocus autocomplete="current-password" />
      <button type="submit">Entrar no Painel</button>
    </form>
  </div>
</body></html>`;
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    ...SECURITY_HEADERS
  });
  res.end(html);
}

/* Painel do organizador: /admin — agora protegido com cookie HttpOnly e formulário seguro.
   Evita vazamento da chave em URLs, histórico e logs de proxy. */
async function serveAdmin(req, res, url) {
  const adminCookies = parseCookies(req);
  const adminAuthHeader = String(req.headers.authorization || '');
  const adminAuthed = !!((adminCookies.blast_admin_session && adminCookies.blast_admin_session === getAdminToken())
    || (adminAuthHeader.startsWith('Bearer ') && adminAuthHeader.slice(7).trim() === ADMIN_KEY));

  // Logout
  if (url.searchParams.get('action') === 'logout') {
    res.writeHead(302, {
      'Location': '/admin',
      'Set-Cookie': 'blast_admin_session=; HttpOnly; SameSite=Strict; Path=/admin; Max-Age=0',
      'Cache-Control': 'no-store'
    });
    return res.end();
  }

  // Redefinir congelamento do mês via admin. Os resgates do prêmio (claims)
  // NUNCA são apagados por aqui: são o registro do que foi prometido/pago.
  if (url.searchParams.get('action') === 'reset_bracket') {
    if (adminAuthed) {
      const period = bracketPeriodKey();
      const st = bracketPeriods.get(period);
      if (st) {
        st.seeds = null;
        st.seedUids = null;
        st.frozenAt = 0;
        st.frozenBy = null;
        st.winners = {};
      }
      bracketResults.clear();
      bracketRooms.clear();
      bracketQueue.clear();
      bracketDiskFlush();
      console.log('[ADMIN] Congelamento/resultados redefinidos via painel:', period);
      res.writeHead(302, { 'Location': '/admin?reset=ok', 'Cache-Control': 'no-store' });
      return res.end();
    }
  }

  // Resgate do prêmio: marcar como pago / desfazer (só o organizador)
  if (url.searchParams.get('action') === 'mark_paid') {
    if (adminAuthed) {
      const per = String(url.searchParams.get('period') || bracketPeriodKey());
      const type = url.searchParams.get('type') === 'bracket' ? 'bracket' : 'table';
      const undo = url.searchParams.get('undo') === '1';
      const st = bracketPeriods.get(per);
      if (st) {
        st.paid = st.paid && typeof st.paid === 'object' ? st.paid : {};
        if (undo) delete st.paid[type];
        else st.paid[type] = Date.now();
        bracketDiskFlush();
        console.log('[ADMIN] Resgate', per, type, undo ? 'reaberto' : 'marcado como pago');
      }
      res.writeHead(302, { 'Location': '/admin?paid=ok', 'Cache-Control': 'no-store' });
      return res.end();
    }
  }

  // Bônus de convites: marcar pagamento / desfazer (só o organizador)
  if (url.searchParams.get('action') === 'invite_paid') {
    if (adminAuthed) {
      const uid = String(url.searchParams.get('uid') || '').slice(0, 64);
      const rid = Number(url.searchParams.get('id') || 0);
      const undo = url.searchParams.get('undo') === '1';
      const u = inviteStore.users[uid];
      if (u && Array.isArray(u.requests)) {
        const r = u.requests.find(x => x && Number(x.id) === rid);
        if (r) {
          r.paidAt = undo ? 0 : Date.now();
          inviteSave();
          console.log('[ADMIN] Convite', uid, rid, undo ? 'reaberto' : 'marcado como pago');
        }
      }
      res.writeHead(302, { 'Location': '/admin?paid=ok', 'Cache-Control': 'no-store' });
      return res.end();
    }
  }

  // Login via POST (formulário ou JSON)
  if (req.method === 'POST') {
    let submittedKey = '';
    try {
      const raw = await readRawBody(req);
      try {
        const parsed = JSON.parse(raw);
        submittedKey = String(parsed.key || '').trim();
      } catch (e) {
        const params = new URLSearchParams(raw);
        submittedKey = String(params.get('key') || '').trim();
      }
    } catch (e) {}

    if (ADMIN_KEY && submittedKey === ADMIN_KEY) {
      res.writeHead(302, {
        'Location': '/admin',
        'Set-Cookie': `blast_admin_session=${getAdminToken()}; HttpOnly; SameSite=Strict; Path=/admin; Max-Age=86400`,
        'Cache-Control': 'no-store'
      });
      return res.end();
    }
    return renderAdminLogin(res, 'Chave incorreta. Verifique data/admin-key.txt no servidor.');
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Method not allowed');

  // Suporte legado a ?key=... mas limpa da URL imediatamente via redirecionamento 302 + Cookie HttpOnly
  const keyParam = String(url.searchParams.get('key') || '').trim();
  if (keyParam) {
    if (ADMIN_KEY && keyParam === ADMIN_KEY) {
      res.writeHead(302, {
        'Location': '/admin',
        'Set-Cookie': `blast_admin_session=${getAdminToken()}; HttpOnly; SameSite=Strict; Path=/admin; Max-Age=86400`,
        'Cache-Control': 'no-store'
      });
      return res.end();
    }
    return renderAdminLogin(res, 'Chave inválida fornecida na URL.');
  }

  // Validação de sessão por Cookie ou Authorization Bearer
  if (!adminAuthed) {
    return renderAdminLogin(res);
  }

  // Dashboard autenticado
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = statsStore.days[statsDayKey()] || { matches: 0, online: 0, bots: 0, uids: 0, newUids: 0 };
  const days = Object.keys(statsStore.days).sort().reverse().slice(0, 21);
  const dayRows = days.map(day => {
    const d = statsStore.days[day] || {};
    return `<tr><td>${esc(day)}</td><td>${d.matches || 0}</td><td>${d.online || 0}</td><td>${d.bots || 0}</td><td>${d.uids || 0}</td><td>${d.newUids || 0}</td></tr>`;
  }).join('');
  let seasonTop = [];
  try {
    seasonTop = champSeedRowsFromStore()
      .sort((a, b) => b.points - a.points || b.wins - a.wins || a.losses - b.losses || a.name.localeCompare(b.name))
      .slice(0, 10);
  } catch (e) { /* sem placar ainda */ }
  const seasonRows = seasonTop.map((r, i) => `<tr><td>${i + 1}º</td><td>${esc(r.name)}</td><td>${r.points}</td><td>${r.wins}</td><td>${r.losses}</td></tr>`).join('');
  // 💰 Premiação da Liga do mês: status do congelamento + resgates do prêmio.
  const prizePeriod = bracketPeriodKey();
  const prizeSt = bracketPeriods.get(prizePeriod) || null;
  const prizeFrozen = !!(prizeSt && Array.isArray(prizeSt.seeds) && prizeSt.seeds.length >= 2);
  const prizeWinner = prizeFrozen ? String(prizeSt.seeds[0]) : (seasonTop[0] ? seasonTop[0].name : '—');
  const brtNow = brtDateNow();
  const brtLastDay = new Date(Date.UTC(brtNow.getUTCFullYear(), brtNow.getUTCMonth() + 1, 0)).getUTCDate();
  const freezeDay = Math.min(30, brtLastDay);
  const daysLeft = Math.max(0, freezeDay - brtNow.getUTCDate());
  const fmtWhen = ts => ts ? new Date(Number(ts) - 3 * 60 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' BRT' : '—';
  const claimList = [];
  bracketPeriods.forEach((st, per) => {
    const cl = st && st.claims;
    if (!cl || typeof cl !== 'object') return;
    Object.keys(cl).forEach(type => {
      if (!cl[type]) return;
      claimList.push({ period: per, type, c: cl[type], paidAt: Number(st.paid && st.paid[type]) || 0 });
    });
  });
  claimList.sort((a, b) => (Number(b.c.at) || 0) - (Number(a.c.at) || 0));
  const claimRows = claimList.slice(0, 20).map(({ period, type, c, paidAt }) => {
    const pix = c.pix ? esc(String(c.pix)) : '—';
    const paidTxt = paidAt ? `✅ pago ${fmtWhen(paidAt).slice(0, 10)}` : '⬜ em aberto';
    const btn = paidAt
      ? `<a href="/admin?action=mark_paid&period=${period}&type=${type}&undo=1" style="color:#94a3b8">desfazer</a>`
      : `<a href="/admin?action=mark_paid&period=${period}&type=${type}" style="color:#34d399">marcar pago</a>`;
    return `<tr><td>${esc(period)}</td><td>${type === 'table' ? '1º da tabela' : 'Campeão da chave'}</td><td>${esc(c.nome || '')}</td><td>R$ ${Number(c.amount) || 0}</td><td>${fmtWhen(c.at)}</td><td style="font-family:monospace; word-break:break-all">${pix}</td><td>${paidTxt} · ${btn}</td></tr>`;
  }).join('');
  // 🎟️ Bônus de convites: pedidos de Pix feitos pelos convidadores.
  const inviteReq = [];
  let invitePendingTotal = 0;
  try {
    Object.keys(inviteStore.users).forEach(uid => {
      const u = inviteStore.users[uid] || {};
      (Array.isArray(u.requests) ? u.requests : []).forEach(r => {
        const paidAt = Number(r.paidAt) || 0;
        if (!paidAt) invitePendingTotal += Number(r.amount) || 0;
        inviteReq.push({ uid, u, r, paidAt });
      });
    });
  } catch (e) { /* sem convites ainda */ }
  inviteReq.sort((a, b) => (Number(b.r.at) || 0) - (Number(a.r.at) || 0));
  invitePendingTotal = Math.round(invitePendingTotal * 100) / 100;
  const inviteRows = inviteReq.slice(0, 30).map(({ uid, u, r, paidAt }) => {
    const pix = r.pix ? esc(String(r.pix)) : '—';
    const paidTxt = paidAt ? `✅ pago ${fmtWhen(paidAt).slice(0, 10)}` : '⬜ em aberto';
    const btn = paidAt
      ? `<a href="/admin?action=invite_paid&uid=${esc(uid)}&id=${Number(r.id) || 0}&undo=1" style="color:#94a3b8">desfazer</a>`
      : `<a href="/admin?action=invite_paid&uid=${esc(uid)}&id=${Number(r.id) || 0}" style="color:#34d399">marcar pago</a>`;
    return `<tr><td>${esc(u.name || String(uid).slice(0, 6))}</td><td>R$ ${(Number(r.amount) || 0).toFixed(2)}</td><td>${fmtWhen(r.at)}</td><td style="font-family:monospace; word-break:break-all">${pix}</td><td>${paidTxt} · ${btn}</td></tr>`;
  }).join('');
  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Blast Royale — Painel</title>
<style>
  body { background:#0b0f19; color:#e2e8f0; font:14px/1.5 system-ui, sans-serif; margin:0; padding:20px; }
  .header { display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:4px; }
  h1 { font-size:20px; margin:0; color:#34d399; }
  .btn-logout { color:#f87171; font-size:12px; text-decoration:none; padding:5px 12px; border:1px solid #7f1d1d; border-radius:8px; background:#450a0a; font-weight:600; transition:background .15s; }
  .btn-logout:hover { background:#7f1d1d; }
  h2 { font-size:15px; margin:26px 0 8px; color:#94a3b8; text-transform:uppercase; letter-spacing:.06em; }
  .cards { display:flex; flex-wrap:wrap; gap:10px; margin-top:14px; }
  .card { background:#0f172a; border:1px solid #1e293b; border-radius:12px; padding:12px 16px; min-width:130px; }
  .card b { display:block; font-size:26px; color:#fbbf24; }
  .card span { font-size:11px; color:#64748b; text-transform:uppercase; letter-spacing:.05em; }
  table { border-collapse:collapse; width:100%; max-width:680px; }
  th, td { text-align:left; padding:6px 10px; border-bottom:1px solid #1e293b; font-size:13px; }
  th { color:#64748b; font-size:11px; text-transform:uppercase; }
  .muted { color:#475569; font-size:12px; margin-top:20px; }
</style></head><body>
<div class="header">
  <h1>💥 Blast Royale — Painel</h1>
  <div style="display:flex; align-items:center; gap:8px;">
    <a href="/admin?action=reset_bracket" onclick="return confirm('Zerar o congelamento e os resultados deste mês? Os resgates do prêmio (Pix) são mantidos.')" style="color:#fcd34d; font-size:12px; text-decoration:none; padding:5px 12px; border:1px solid #78350f; border-radius:8px; background:#451a03; font-weight:600;">🔄 Resetar congelamento</a>
    <a href="/admin?action=logout" class="btn-logout">Sair 🚪</a>
  </div>
</div>
<div class="muted">Atualizado em ${new Date().toISOString()} · reinicia os contadores do dia à meia-noite (BRT)</div>
<div class="cards">
  <div class="card"><b>${today.matches || 0}</b><span>Partidas hoje</span></div>
  <div class="card"><b>${today.uids || 0}</b><span>Jogadores hoje</span></div>
  <div class="card"><b>${today.newUids || 0}</b><span>Novos hoje</span></div>
  <div class="card"><b>${Object.keys(statsStore.seen).length}</b><span>Jogadores total</span></div>
  <div class="card"><b>${Object.keys(rankedStore).length}</b><span>Na liga</span></div>
</div>
<h2>💰 Premiação da Liga — ${esc(prizePeriod)}</h2>
<div class="cards">
  <div class="card"><b>${prizeFrozen ? '✅' : '⏳'}</b><span>${prizeFrozen ? 'Tabela congelada' : (daysLeft > 0 ? `Congela em ${daysLeft} dia(s)` : 'Congela hoje')}</span></div>
  <div class="card"><b>${esc(prizeWinner)}</b><span>${prizeFrozen ? 'Vencedor do mês (1º)' : '1º lugar agora'}</span></div>
  <div class="card"><b>R$ ${CHAMP_PRIZES.table}</b><span>Prêmio via Pix</span></div>
  <div class="card"><b>R$ ${invitePendingTotal.toFixed(2)}</b><span>Convites a pagar</span></div>
</div>
<div class="muted" style="margin-top:8px">${prizeFrozen
  ? `Tabela congelada em ${fmtWhen(prizeSt.frozenAt)}. O vencedor resgata pelo app (botão RESGATAR PRÊMIO na Tabela da Liga) e a chave Pix aparece em "Resgates do prêmio" abaixo.`
  : `A tabela congela no dia ${freezeDay} (BRT). Quem estiver em 1º nesse dia leva R$ ${CHAMP_PRIZES.table} via Pix.`}</div>
<h2>💸 Resgates do prêmio</h2>
<table><tr><th>Mês</th><th>Prêmio</th><th>Jogador</th><th>Valor</th><th>Resgatado em</th><th>Chave Pix</th><th>Situação</th></tr>${claimRows || '<tr><td colspan="7">Ninguém resgatou ainda. Depois do congelamento, o vencedor vê o botão RESGATAR PRÊMIO no app.</td></tr>'}</table>
<h2>🎟️ Bônus de convites (R$ 1,50 por amigo que joga 3 partidas)</h2>
<table><tr><th>Convidante</th><th>Valor</th><th>Pedido em</th><th>Chave Pix</th><th>Situação</th></tr>${inviteRows || '<tr><td colspan="5">Nenhum pedido de bônus ainda. O bônus libera quando o amigo convidado completa 3 partidas pontuadas.</td></tr>'}</table>
<h2>Últimos dias</h2>
<table><tr><th>Dia</th><th>Partidas</th><th>Online</th><th>Bots</th><th>Jogadores</th><th>Novos</th></tr>${dayRows || '<tr><td colspan="6">Sem dados ainda.</td></tr>'}</table>
<h2>🏆 Top da Liga do mês (PTS do mês)</h2>
<table><tr><th>#</th><th>Jogador</th><th>PTS do mês</th><th>V</th><th>D</th></tr>${seasonRows || '<tr><td colspan="5">Sem partidas pontuadas ainda.</td></tr>'}</table>
<div class="muted">Sessão protegida por cookie HttpOnly. A chave nunca fica visível na URL.</div>
</body></html>`;
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    ...SECURITY_HEADERS
  });
  if (req.method === 'HEAD') return res.end();
  res.end(html);
}

function serveStatic(req, res, url) {
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); }
  catch (err) { return sendText(res, 400, 'Bad request'); }

  if (pathname === '/' || pathname === '') pathname = '/index.html';
  const relSegments = pathname.replace(/\\/g, '/').split('/').filter(Boolean);
  // Nunca expor código-fonte, dados locais, dotfiles e pastas de build.
  if (isBlockedStatic(relSegments)) return sendText(res, 404, 'Not found');

  const target = path.resolve(ROOT, '.' + pathname);
  if (target !== ROOT && !target.startsWith(ROOT + path.sep)) {
    return sendText(res, 403, 'Forbidden');
  }

  fs.stat(target, (err, stat) => {
    if (err || !stat.isFile()) return sendText(res, 404, 'Not found');
    const ext = path.extname(target).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const noCache = /\.(html|js|css|webmanifest)$/i.test(target) || path.basename(target) === 'sw.js';
    const cacheControl = noCache ? 'no-cache' : 'public, max-age=86400';
    const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
    const headers = {
      'Content-Type': type,
      'Cache-Control': cacheControl,
      'ETag': etag,
      'Last-Modified': stat.mtime.toUTCString(),
      'Vary': 'Accept-Encoding',
      ...SECURITY_HEADERS
    };

    // Revalidação: 304 evita rebaixar 587 KB de script.js a cada visita.
    const inm = String(req.headers['if-none-match'] || '');
    const ims = Date.parse(String(req.headers['if-modified-since'] || ''));
    if ((inm && inm === etag) || (!inm && Number.isFinite(ims) && Math.floor(stat.mtimeMs / 1000) <= Math.floor(ims / 1000))) {
      res.writeHead(304, headers);
      return res.end();
    }

    const encoding = COMPRESSIBLE.test(target) ? pickEncoding(req) : '';
    const writeBody = (body, extra) => {
      res.writeHead(200, { ...headers, ...extra, 'Content-Length': body.length });
      if (req.method === 'HEAD') return res.end();
      res.end(body);
    };

    // O HTML recebe a flag do servidor de salas antes de sair.
    if (path.basename(target) === 'index.html') {
      return fs.readFile(target, 'utf8', async (readErr, html) => {
        if (readErr) return sendText(res, 500, 'Read error');
        const flag = '<script>window.__BLAST_SERVER__=true;</script>';
        const out = html.includes('</head>') ? html.replace('</head>', flag + '</head>') : flag + html;
        const raw = Buffer.from(out);
        if (!encoding) return writeBody(raw);
        const compressed = await compressBuffer(raw, encoding);
        if (!compressed) return writeBody(raw);
        writeBody(compressed, { 'Content-Encoding': encoding });
      });
    }

    if (!encoding) {
      res.writeHead(200, { ...headers, 'Content-Length': stat.size });
      if (req.method === 'HEAD') return res.end();
      return fs.createReadStream(target).pipe(res);
    }

    const key = `${target}:${stat.mtimeMs}:${stat.size}:${encoding}`;
    const cached = compressedCache.get(key);
    if (cached) return writeBody(cached, { 'Content-Encoding': encoding });
    fs.readFile(target, async (readErr, raw) => {
      if (readErr) return sendText(res, 500, 'Read error');
      const compressed = await compressBuffer(raw, encoding);
      if (!compressed) return writeBody(raw);
      if (compressedCache.size > 40) compressedCache.clear();
      compressedCache.set(key, compressed);
      writeBody(compressed, { 'Content-Encoding': encoding });
    });
  });
}

function sendText(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(text);
}

/* ------------------------------- SERVIDOR ----------------------------- */
const server = http.createServer((req, res) => {
  let url;
  try { url = new URL(req.url, `http://${req.headers.host || 'localhost'}`); }
  catch (err) { return sendText(res, 400, 'Bad request'); }

  if (url.pathname === '/admin') {
    serveAdmin(req, res, url).catch(err => {
      sendText(res, 500, 'Admin error: ' + (err && err.message));
    });
    return;
  }

  if (url.pathname.startsWith('/api/')) {
    handleApi(req, res, url).catch(err => {
      const status = err.message === 'body-too-large' ? 413 : err.message === 'invalid-json' ? 400 : 500;
      sendJson(res, status, { ok: false, error: err.message || 'server-error' });
    });
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Method not allowed');
  serveStatic(req, res, url);
});

/* --------------------------- WEBSOCKET: UPGRADE ------------------------- */
function drainQueue(room, role, ws) {
  const pending = (room.messages[role] || []).splice(0);
  pending.forEach(item => {
    let msg = null;
    try { msg = JSON.parse(item.data); } catch (err) { return; }
    try { ws.send(JSON.stringify({ m: msg, seq: item.seq })); } catch (err) { /* ignore */ }
  });
}

if (WebSocketServer) {
  // maxPayload limita o tamanho de cada frame: um cliente malicioso não pode
  // mandar mensagens gigantes para estourar memória/CPU do relay.
  const wss = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024 });   // /api/rooms/:code/ws (legado)
  const wssWs = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024 });  // /ws (protocolo novo)

  /* Cada socket novo guarda a sala/papel. Antes do primeiro frame de join ele
     não pertence a nenhuma sala. */
  function gameWsMeta(ws) {
    if (!ws.__game) ws.__game = {};
    return ws.__game;
  }

  /* Associa o socket à sala pelo frame de join:
     { type:'join', roomId, playerId, isHost, token? }.
     O token decide o papel — sem token válido não há cadeira (antes havia um
     fallback que deixava qualquer um com o código assumir o assento de host,
     sequestrando a sala e a sinalização). */
  function gameWsJoin(ws, frame) {
    const meta = gameWsMeta(ws);
    if (meta.room) return;
    const code = String(frame.roomId || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    const room = rooms.get(code);
    if (!room || room.closed) { ws.close(4001, 'invalid-room'); return; }
    const role = peerRole(room, frame.token);
    if (!role) { ws.close(4001, 'invalid-role'); return; }
    meta.room = room; meta.role = role; meta.playerId = String(frame.playerId || '').slice(0, 64);
    room.sockets[role].add(ws);
    room.updated = Date.now();
    cancelPeerGone(room, role);
    try { ws.send(JSON.stringify({ peers: peersInfo(room), role, joined: true })); } catch (err) { /* ignore */ }
    sendRankedSync(room, role);
    drainQueue(room, role, ws);
  }

  /* Roteia as mensagens de jogo em tempo real para o adversário da mesma
     sala, junto com o ping/pong do protocolo. */
  function gameWsRoute(ws, frame) {
    const meta = gameWsMeta(ws);
    const room = meta.room, role = meta.role;
    if (!room || room.closed) return;
    if (frame.type === 'ping') {
      try { ws.send(JSON.stringify({ type: 'pong', ts: Number(frame.ts) || Date.now(), roomId: room.code })); } catch (err) { /* ignore */ }
      return;
    }
    if (frame.type === 'leave') { gameWsLeave(ws); return; }
    // Lobby: cada jogador marca/desmarca PRONTO. O servidor guarda e avisa a
    // todos para a UI do lobby refletir na hora (host só inicia com todos prontos).
    if (frame.type === 'ready') {
      if (room.peers[role]) {
        room.peers[role].ready = !!frame.ready;
        room.updated = Date.now();
        broadcastSockets(room, { peers: peersInfo(room) });
      }
      return;
    }
    // CHAT DE TEXTO: roteia para a sala INTEIRA (inclusive o autor, para ele ver
    // a mensagem confirmada). Sanitiza (< > removidos), limita a 120 chars e
    // aplica cooldown de 1 s por jogador contra spam.
    if (frame.type === 'chat') {
      const text = String(frame.text || '')
        .replace(/[<>]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120);
      if (!text) return;
      const now = Date.now();
      if (now - (meta.lastChat || 0) < 1000) return;
      meta.lastChat = now;
      const peer = room.peers[role];
      broadcastSockets(room, {
        chat: { from: role, name: peer ? String(peer.name || '').slice(0, 24) : '', text, at: now }
      });
      room.updated = now;
      return;
    }
    // PING por jogador (medido no cliente) para o card do lobby.
    if (frame.type === 'stat') {
      const peer = room.peers[role];
      if (peer) {
        peer.ping = Math.max(0, Math.min(999, Math.round(Number(frame.ping) || 0)));
        const pings = {};
        for (const r in room.peers) if (room.peers[r]) pings[r] = room.peers[r].ping || 0;
        broadcastSockets(room, { pings });
      }
      return;
    }
    // EMOTE do lobby: balãozinho animado sobre o card do jogador.
    if (frame.type === 'emote') {
      const id = String(frame.id || '').slice(0, 12);
      if (!id) return;
      broadcastSockets(room, { emote: { from: role, id } });
      return;
    }
    // PING TÁTICO: para aliados na partida em modo time.
    if (frame.type === 'tacping') {
      const x = Number(frame.x) || 0, y = Number(frame.y) || 0;
      const kind = String(frame.kind || 'alert').slice(0, 16);
      const mRole = role;
      const myTeam = teamForIndex(indexByRole(mRole), room.capacity || 2);
      for (const r in room.peers) {
        if (r === mRole || !room.peers[r]) continue;
        if (teamForIndex(indexByRole(r), room.capacity || 2) !== myTeam) continue;
        sendToSockets(room, r, { tacping: { x, y, kind, from: mRole } });
      }
      return;
    }
    if (!frame.m || typeof frame.m !== 'object') return;
    if (handleArenaMessage(room, role, frame.m)) return;
    relayMessage(room, role, frame.m);
  }

  function gameWsLeave(ws) {
    const meta = gameWsMeta(ws);
    const room = meta.room, role = meta.role;
    meta.room = null; meta.role = null;
    if (room && role && room.sockets[role]) {
      room.sockets[role].delete(ws);
      room.updated = Date.now();
      // Socket caiu: se o outro (reconexão) não assumir logo, o jogador saiu.
      if (room.sockets[role].size === 0 && !peerHasTransport(room, role)) {
        schedulePeerCheck(room, role);
      }
    }
  }

  server.on('upgrade', (req, socket, head) => {
    // Bloqueia WebSocket cross-site (CSWSH): só a própria origem do jogo fala
    // com as salas. Origens extras se cadastram em ALLOWED_ORIGINS.
    if (!originAllowed(req)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    let url = null;
    try { url = new URL(req.url || '/', 'http://localhost'); }
    catch (err) { socket.destroy(); return; }
    const parts = url.pathname.split('/').filter(Boolean); // ws | api rooms CODE ws

    // Protocolo novo das salas: caminho único /ws, join pelo primeiro frame.
    if (parts[0] === 'ws') {
      wssWs.handleUpgrade(req, socket, head, ws => {
        ws.isAlive = true;
        ws.on('pong', () => { ws.isAlive = true; });
        ws.on('message', raw => {
          let frame = null;
          try { frame = JSON.parse(String(raw)); } catch (err) { return; }
          if (!frame || typeof frame !== 'object') return;
          if (!gameWsMeta(ws).room) {
            if (frame.type !== 'join' || !frame.roomId) { ws.close(4000, 'join-required'); return; }
            gameWsJoin(ws, frame);
            return;
          }
          gameWsRoute(ws, frame);
        });
        ws.on('close', () => gameWsLeave(ws));
        ws.on('error', () => gameWsLeave(ws));
      });
      return;
    }

    // Legado: /api/rooms/:code/ws (token na query) — mantido p/ clientes antigos.
    if (parts[0] !== 'api' || parts[1] !== 'rooms' || parts[3] !== 'ws') { socket.destroy(); return; }
    const room = rooms.get(String(parts[2] || '').toUpperCase());
    const role = peerRole(room, url.searchParams.get('token') || '');
    if (!room || !role) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, ws => {
      room.sockets[role].add(ws);
      room.updated = Date.now();
      cancelPeerGone(room, role);
      ws.isAlive = true;
      try { ws.send(JSON.stringify({ peers: peersInfo(room), role })); } catch (err) { /* ignore */ }
      drainQueue(room, role, ws);
      ws.on('pong', () => { ws.isAlive = true; });
      ws.on('message', raw => {
        let frame = null;
        try { frame = JSON.parse(String(raw)); } catch (err) { return; }
        if (!frame || typeof frame !== 'object' || !frame.m || room.closed) return;
        relayMessage(room, role, frame.m);
      });
      ws.on('close', () => {
        room.sockets[role].delete(ws);
        room.updated = Date.now();
        // Socket caiu: se o long-poll também não voltar, o jogador saiu.
        schedulePeerCheck(room, role);
      });
      ws.on('error', () => {
        room.sockets[role].delete(ws);
      });
    });
  });

  setInterval(() => {
    wss.clients.forEach(ws => {
      if (!ws.isAlive) return ws.terminate();
      ws.isAlive = false;
      try { ws.ping(); } catch (err) { /* ignore */ }
    });
  }, 30000).unref();

  setInterval(() => {
    wssWs.clients.forEach(ws => {
      if (!ws.isAlive) return ws.terminate();
      ws.isAlive = false;
      try { ws.ping(); } catch (err) { /* ignore */ }
    });
  }, 30000).unref();
}

setInterval(() => {
  const now = Date.now();
  rooms.forEach(room => {
    if (now - room.updated > ROOM_TTL_MS) closeRoom(room, 'expired');
  });
  queuePrune();
  bracketPrune();
}, 60 * 1000).unref();

bracketDiskLoad();
inviteDiskLoad();
bracketPrune();

server.on('error', err => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(`\n  ⚠️  A porta ${PORT} já está em uso.`);
    console.error(`  → Encerre o processo antigo, ou rode em outra porta:  PORT=8124 node server.js\n`);
  } else {
    console.error('\n  ❌ Erro ao iniciar o servidor:', err.message || err);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  const shown = HOST === '0.0.0.0' ? 'localhost' : HOST;
  console.log(`\n  Blast Royale server`);
  console.log(`  ➜  http://${shown}:${PORT}`);
  console.log(`  ➜  Partidas online: WebSocket puro em /ws`);
  console.log(`  ➜  Health: /api/health`);
  console.log(`  🔐 Admin:  /admin?key=${ADMIN_KEY}`);
});

process.on('SIGINT', () => {
  persistRankedStore();
  rooms.forEach(room => closeRoom(room, 'shutdown'));
  bracketDiskFlush();
  server.close(() => process.exit(0));
});

process.on('SIGTERM', () => {
  persistRankedStore();
  bracketDiskFlush();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
});
