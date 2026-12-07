/* ========================================================================
   2ª PARTE DO JOGO — script2.js (carregar DEPOIS de script.js)
   Contém: Online Multiplayer (Socket.IO autoritativo), loop do jogo e boot.
   - Cliente envia inputs (20Hz max), recebe estado autoritativo (20Hz)
   - Ping/pong a cada 2s para RTT real
   - Voice WebRTC desligado por padrão (só ativa no botão)
   ======================================================================== */

const NET_LOCAL_HOST = /^(?:localhost|\[::1\]|(?:127|10)\.(?:\d{1,3}\.){2}\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|.+\.(?:localhost|local))$/i.test(location.hostname);
window.BLAST_SERVER ??= window.__BLAST_SERVER__ && NET_LOCAL_HOST ? '' : 'https://177-52-161-107.sslip.io';
const NET_SERVER_OVERRIDE = (new URLSearchParams(location.search).get('server') || '').replace(/\/+$/, '');

const netServer = {
  base: (() => {
    try {
      if (NET_SERVER_OVERRIDE) return NET_SERVER_OVERRIDE;
      const online = String(window.BLAST_SERVER || '').replace(/\/+$/, '');
      if (online && /^https?:\/\//.test(online)) return online;
      if (window.__BLAST_SERVER__) {
        const origin = String(location.origin || '').replace(/\/+$/, '');
        if (origin && /^https?:\/\//.test(origin)) return origin;
      }
      return 'https://177-52-161-107.sslip.io';
    } catch (e) { return 'https://177-52-161-107.sslip.io'; }
  })(),
  available: false, checked: false, serverless: false, code: '', token: '', role: null,
  since: 0, busy: false, roomToken: '',
  quick: false, bracketSlot: '', bracketRival: '',
  peers: { host: false, guest: false },
  mode: '1v1', capacity: 2, playerIndex: 0, team: 1,
  ws: null, wsConnected: false,
  checking: false, checkPromise: null, lastCheck: 0, failCount: 0, retryTimer: null
};

function capForMode(m) { return m === '2v2' ? 4 : m === '3v3' ? 6 : 2; }
function onlineModeId(cap) { return (cap || 2) >= 6 ? 'ONLINE3v3' : (cap || 2) >= 4 ? 'ONLINE2v2' : 'ONLINE'; }
function netApiUrl(p) { return netServer.base + p; }
function netServerLikely() {
  if (window.__BLAST_SERVER__ || netServer.base) return true;
  try { return /\.(vercel\.app|letscloud\.io)$/i.test(location.hostname) || new URLSearchParams(location.search).has('room'); } catch (e) { return false; }
}

async function netApi(p, body, method = 'POST', timeoutMs = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(netApiUrl(p), {
      method, headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined, cache: 'no-store', signal: ctrl.signal
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const err = new Error(data.error || ('HTTP ' + res.status)); err.status = res.status; err.data = data; throw err; }
    return data;
  } finally { clearTimeout(timer); }
}

const NET_GRACE_MS = 12000;
const NET_REMATCH_WAIT_MS = 15000;

const net = {
  role: null, connected: false, started: false, preparing: false, hold: false,
  closing: false, sendAccum: 0, inputAccum: 0, pingAccum: 0, ping: 0, lastReceive: 0,
  gridSentRev: -1, feedSeq: 0, feedSentSeq: 0, seenExplosions: new Set(), pending: {},
  lastGridRev: -1,
  pickupSeq: 0, pickupQueue: [], pickupSentSeq: 0, lastPickupSeq: 0,
  graceDeadline: 0, rematchPending: false, rematchTimer: null,
  dropped: false,
  relay: false, relayOut: [], relayPosting: false, relayPump: null,
  relayFallbackTimer: null, relayWatch: 0, relayFails: 0,
  // Socket.IO
  socket: null,
  // Input throttling
  lastInputDir: { x: 0, y: 0 },
  lastInputTime: 0,
  // Ping
  pingSamples: [],
  pingTimer: null,
  lastPingSent: 0
};

function netRelayStop() {
  net.relay = false; net.relayOut = []; net.relayPosting = false; net.relayFails = 0;
  clearInterval(net.relayPump); net.relayPump = null;
  clearTimeout(net.relayFallbackTimer); net.relayFallbackTimer = null;
  netServerSocketClose();
}

function netCanSend() {
  return net.socket?.connected === true;
}

function netSend(obj) {
  if (!net.socket?.connected) return false;
  net.socket.emit('player_input', obj);
  return true;
}

function netSetStatus(key, kind = 'idle') {
  const el = document.getElementById('netStatus');
  if (!el) return;
  el.className = 'net-status ' + kind;
  el.textContent = key;
}

// ==========================================
// SOCKET.IO CONNECTION
// ==========================================
async function netEnterSocketIO(opts = {}) {
  if (net.socket?.connected) return true;
  if (!netServer.code || !netServer.token) return false;

  // Carrega Socket.IO client dinamicamente se não estiver disponível
  if (typeof io === 'undefined') {
    await loadSocketIO();
  }

  const serverUrl = netServer.base;
  net.socket = io(serverUrl, {
    transports: ['websocket', 'polling'],
    auth: { token: netServer.token },
    query: { room: netServer.code },
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    timeout: 10000,
    autoConnect: true
  });

  const socket = net.socket;

  socket.on('connect', () => {
    console.log('[Socket.IO] Conectado', socket.id);
    net.socket = socket;
    net.relay = true; // Usa relay flag para compatibilidade
    net.connected = true;
    net.closing = false;
    net.dropped = false;
    net.hold = false;
    net.lastReceive = performance.now();

    // Join room
    socket.emit('join_room', {
      code: netServer.code,
      token: netServer.token,
      role: netServer.role,
      name: netServer.peers?.host?.name || netServer.peers?.guest?.name || 'Player',
      avatar: netServer.peers?.host?.avatar || netServer.peers?.guest?.avatar || '🐍',
      playerId: netServerPlayerId()
    });
  });

  socket.on('disconnect', (reason) => {
    console.log('[Socket.IO] Desconectado:', reason);
    net.connected = false;
    netShowReconnect(true);
    netSetStatus('netLost', 'err');
    if (net.relay && net.started && !net.closing) netHandleDrop();
  });

  socket.on('connect_error', (err) => {
    console.error('[Socket.IO] Erro de conexão:', err.message);
    netShowReconnect(true);
  });

  // Recebe estado da sala
  socket.on('room_state', (state) => {
    net.lastReceive = performance.now();
    netApplyRoomState(state);
  });

  socket.on('joined', (data) => {
    netServer.role = data.role;
    net.role = data.role;
    netServer.playerIndex = indexByRole(data.role);
    netServer.team = teamForIndex(netServer.playerIndex, netServer.capacity);
    netServerUI();
    netServerHint(data.role === 'host' ? 'serverWaitGuest' : 'serverRelayWait');
  });

  socket.on('match_start', (data) => {
    console.log('[Socket.IO] Partida iniciada');
    netServer.code = data.code;
    netServer.mode = data.mode;
    netServer.capacity = data.capacity;
    net.matchStartTime = performance.now();
    net.started = true;
    net.hold = false;

    // Inicializa arena local com grid estático
    initArena(true, data.mode, netServer.mapId || 'NEON');
    loadStaticGrid(data.staticGrid);

    // Spawn players
    for (const role in data.players) {
      const pd = data.players[role];
      spawnPlayerFromServer(role, pd);
    }

    netEnterRelay({ quiet: true });
    netServerUI();
    netSetStatus('netPlaying', 'ok');
    startPingLoop();
  });

  socket.on('bomb_planted', (data) => {
    onBombPlanted(data);
  });

  socket.on('bomb_exploded', (data) => {
    onBombExploded(data);
  });

  socket.on('item_picked', (data) => {
    onItemPicked(data);
  });

  socket.on('player_hit', (data) => {
    onPlayerHit(data);
  });

  socket.on('player_eliminated', (data) => {
    onPlayerEliminated(data);
  });

  socket.on('player_dash', (data) => {
    onPlayerDash(data);
  });

  socket.on('c4_detonated', (data) => {
    onC4Detonated(data);
  });

  socket.on('tactical_cycled', (data) => {
    onTacticalCycled(data);
  });

  socket.on('emote', (data) => {
    onEmote(data);
  });

  socket.on('player_joined', (data) => {
    netServer.peers[data.role] = { name: data.name };
    netServerMembersUI();
  });

  socket.on('player_left', (data) => {
    netServer.peers[data.role] = false;
    netServerMembersUI();
  });

  socket.on('match_end', (data) => {
    onMatchEnd(data);
  });

  socket.on('pong_check', (data) => {
    const rtt = Math.max(0, performance.now() - (data?.timestamp || 0));
    if (rtt > 0) {
      net.pingSamples.push(rtt);
      if (net.pingSamples.length > 3) net.pingSamples.shift();
      net.ping = Math.round(net.pingSamples.reduce((a, b) => a + b, 0) / net.pingSamples.length);
      netUpdateBadge();
    }
  });

  socket.on('error', (data) => {
    showToast(data.message || 'Erro do servidor');
  });
}

function loadSocketIO() {
  return new Promise((resolve, reject) => {
    if (typeof io !== 'undefined') return resolve();
    const script = document.createElement('script');
    script.src = 'https://cdn.socket.io/4.7.5/socket.io.min.js';
    script.onload = () => { if (typeof io !== 'undefined') resolve(); else reject(new Error('Socket.IO failed to load')); };
    script.onerror = () => reject(new Error('Failed to load Socket.IO'));
    document.head.appendChild(script);
  });
}

function startPingLoop() {
  if (net.pingTimer) clearInterval(net.pingTimer);
  net.pingTimer = setInterval(() => {
    if (!net.socket?.connected) return;
    net.lastPingSent = performance.now();
    net.socket.emit('ping_check', { timestamp: net.lastPingSent });
    // Timeout: se não recebe pong em 4s, considera conexão perdida
    setTimeout(() => {
      if (net.socket?.connected && performance.now() - net.lastPingSent > 4000) {
        net.ping = 999;
        netUpdateBadge();
      }
    }, 4000);
  }, 2000);
}

function stopPingLoop() {
  if (net.pingTimer) { clearInterval(net.pingTimer); net.pingTimer = null; }
}

// ==========================================
// INPUT THROTTLING (20Hz max)
// ==========================================
function netSendInput(input) {
  const now = performance.now();
  // Throttle movimento: máx 20Hz (50ms)
  if (input.dir) {
    const dx = input.dir.x, dy = input.dir.y;
    const sameDir = Math.abs(dx - net.lastInputDir.x) < 0.01 && Math.abs(dy - net.lastInputDir.y) < 0.01;
    if (sameDir && now - net.lastInputTime < 50) {
      return; // Skip, muito rápido
    }
    net.lastInputDir = { x: dx, y: dy };
    net.lastInputTime = now;
  }
  // Ações instantâneas sempre enviam
  netSend(input);
}

// ==========================================
// STATE RECONCILIATION
// ==========================================
function netApplyRoomState(state) {
  if (!state || !state.players) return;

  // Atualiza jogadores
  for (const pData of state.players) {
    const p = fighters.find(f => f.id === pData.id);
    if (!p) continue;

    // Reconciliação suave (interpolação)
    const targetX = pData.x, targetY = pData.y;
    const lerpFactor = 0.3; // Suaviza correção do servidor
    p.x += (targetX - p.x) * lerpFactor;
    p.y += (targetY - p.y) * lerpFactor;
    p.dir = pData.dir;
    p.hp = pData.hp;
    p.alive = pData.alive;
    p.hidden = pData.hidden;
    p.maxBombs = pData.maxBombs;
    p.bombRange = pData.bombRange;
    p.tacticalType = pData.tacticalType;
    p.tacticalAmmo = { ...p.tacticalAmmo, [pData.tacticalType]: pData.tacticalAmmo };
  }

  // Bombas
  if (state.bombs) {
    // Sincroniza bombas ativas
    const serverBombIds = new Set(state.bombs.map(b => b.id));
    // Remove bombas que não existem mais no servidor
    for (let i = bombs.length - 1; i >= 0; i--) {
      if (!serverBombIds.has(bombs[i].id)) {
        bombs[i].exploded = true;
        bombs.splice(i, 1);
      }
    }
    // Atualiza/cria bombas
    for (const bData of state.bombs) {
      let bomb = bombs.find(b => b.id === bData.id);
      if (!bomb) {
        bomb = { id: bData.id, c: bData.c, r: bData.r, type: bData.type, timer: bData.timer, ownerId: bData.ownerId, exploded: false };
        bombs.push(bomb);
      }
      bomb.c = bData.c; bomb.r = bData.r; bomb.timer = bData.timer;
    }
  }

  // Powerups
  if (state.powerups) {
    // Similar sync para powerups
  }

  // Timer
  if (typeof state.timeLeft === 'number') {
    match.elapsedTime = MATCH_TIME_LIMIT - state.timeLeft;
    updateHUD();
  }
}

// ==========================================
// EVENT HANDLERS (delegam para lógica local)
// ==========================================
function onBombPlanted(data) {
  const owner = fighters.find(f => f.id === data.ownerId);
  if (!owner) return;
  const bomb = {
    id: data.bombId, c: data.c, r: data.r, type: data.type,
    range: data.range, timer: 2.35, ownerId: data.ownerId, exploded: false
  };
  bombs.push(bomb);
  if (data.type === 'NORMAL') owner.maxBombs = Math.max(0, owner.maxBombs - 1);
}

function onBombExploded(data) {
  const bomb = bombs.find(b => b.id === data.bombId);
  if (bomb) { bomb.exploded = true; bomb.explosionCells = data.cells; }
  // Dano local já calculado no servidor, mas feedback visual
  createExplosionEffect(data);
}

function onItemPicked(data) {
  const idx = powerups.findIndex(p => p.id === data.powerupId);
  if (idx >= 0) powerups.splice(idx, 1);
  if (data.playerId === getHuman()?.id) {
    applyPowerupLocal(data.kind);
  }
}

function onPlayerHit(data) {
  const p = fighters.find(f => f.id === data.playerId);
  if (p) { p.hp = data.hp; p.invuln = true; setTimeout(() => p.invuln = false, 2000); }
  if (data.playerId === getHuman()?.id) { match.hitFlash = 0.4; SFX.playHit(); triggerShake(6); updateHUD(); }
}

function onPlayerEliminated(data) {
  const victim = fighters.find(f => f.id === data.victimId);
  if (victim) { victim.alive = false; victim.hp = 0; }
  addKillFeed(data.killerId, data.victimId, data.cause);
}

function onPlayerDash(data) {
  const p = fighters.find(f => f.id === data.playerId);
  if (p) { p.dashing = true; p.dashDir = data.dir; setTimeout(() => p.dashing = false, 150); }
}

function onC4Detonated(data) {
  for (const b of bombs) { if (b.ownerId === data.playerId && b.type === 'C4') b.timer = 0.01; }
}

function onTacticalCycled(data) {
  const p = fighters.find(f => f.id === data.playerId);
  if (p) p.tacticalType = data.type;
}

function onEmote(data) {
  showEmote(data.playerId, data.type);
}

function onMatchEnd(data) {
  net.started = false; net.closing = true;
  stopPingLoop();
  showMatchEndScreen(data);
}

// ==========================================
// CREATE ROOM / JOIN ROOM (REST API)
// ==========================================
async function netServerCreateRoom() {
  const dict = netServerDict();
  if (!hasCompetitiveNick()) { openNickGate(netServerCreateRoom); return; }
  if (netServer.busy) return;
  if (!(await netServerCheck(!netServer.available))) { showToast(dict.serverErrorMsg); return; }
  netServer.busy = true;
  netServer.manualOpen = false;
  try {
    netServerStopPoll();
    net.role = 'host';
    const room = await netApi('/api/rooms', {
      name: (GameState.state.profile.nick || 'Host').slice(0, 24),
      mode: netServer.mode,
      avatar: GameState.state.profile.avatar || '🐍'
    });
    netServer.code = room.code;
    netServer.token = room.token;
    netServer.role = 'host';
    netServer.mode = room.mode || netServer.mode;
    netServer.capacity = room.capacity || capForMode(netServer.mode);
    netServer.playerIndex = typeof room.index === 'number' ? room.index : 0;
    netServer.team = typeof room.team === 'number' ? room.team : 1;
    netServer.since = 0;
    netServerUI();
    netServerHint('serverWaitGuest');
    // Conecta Socket.IO
    await netEnterSocketIO({ quiet: true, deferHostStart: true });
  } catch (err) {
    console.error(err);
    showToast(dict.serverErrorMsg);
    await netServerLeave(true);
  } finally { netServer.busy = false; }
}

async function netServerJoinRoom(rawCode) {
  const dict = netServerDict();
  const code = String(rawCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  if (code.length !== 4) { showToast(dict.serverBadCode); return; }
  if (!hasCompetitiveNick()) { openNickGate(() => netServerJoinRoom(code)); return; }
  if (netServer.busy) return;
  if (!(await netServerCheck(!netServer.available))) { showToast(dict.serverErrorMsg); return; }
  netServer.busy = true;
  netServer.manualOpen = false;
  try {
    netServerStopPoll();
    const joined = await netApi(`/api/rooms/${code}/join`, {
      name: (GameState.state.profile.nick || 'Guest').slice(0, 24),
      avatar: GameState.state.profile.avatar || '🐍'
    });
    netServer.code = joined.code;
    netServer.token = joined.token;
    netServer.role = 'guest';
    if (joined.mode || joined.capacity) {
      netServer.mode = joined.mode || netServer.mode;
      netServer.capacity = joined.capacity || capForMode(netServer.mode);
    } else {
      netServer.capacity = capForMode(netServer.mode);
    }
    netServer.playerIndex = typeof joined.index === 'number' ? joined.index : 1;
    netServer.team = typeof joined.team === 'number' ? joined.team : 2;
    netServer.since = 0;
    netServer.peers = joined.peers || { host: true, guest: true };
    net.role = 'guest';
    netServerUI();
    netServerHint('serverWaitOffer');
    await netEnterSocketIO({ quiet: true });
  } catch (err) {
    console.error(err);
    if (err.status === 404) showToast(dict.serverNoRoom);
    else if (err.status === 409) showToast(dict.serverFull);
    else showToast(dict.serverErrorMsg);
  } finally { netServer.busy = false; }
}

async function netServerLeave(silent = false) {
  const code = netServer.code;
  const token = netServer.token;
  netRelayStop();
  netServerStopPoll();
  if (net.socket) { net.socket.disconnect(); net.socket = null; }
  stopPingLoop();
  netServer.code = ''; netServer.token = ''; netServer.role = null;
  netServer.since = 0; netServer.busy = false; netServer.quick = false;
  netServer.bracketSlot = ''; netServer.bracketRival = '';
  netServer.mode = '1v1'; netServer.capacity = 2;
  netServer.playerIndex = 0; netServer.team = 1;
  quickMatchStatus('');
  if (code && token) {
    try {
      await fetch(netApiUrl(`/api/rooms/${code}/leave`), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }), cache: 'no-store', keepalive: true
      });
    } catch (e) { }
  }
  if (!net.started) {
    try { if (net.pc) net.pc.close(); } catch (e) { }
    net.pc = null; net.dc = null; net.connected = false; net.role = null;
  }
  if (!silent) { netServerUI(); netServerHint(''); setLobbySection('online'); }
}

// ==========================================
// QUICK MATCH (matchmaking)
// ==========================================
async function netServerQuickMatch() {
  const dict = netServerDict();
  if (!hasCompetitiveNick()) { openNickGate(netServerQuickMatch); return; }
  if (netServer.busy) return;
  if (!(await netServerCheck(!netServer.available))) { showToast(dict.serverErrorMsg); return; }
  netServer.busy = true;
  netServer.quick = true;
  netServer.manualOpen = false;
  try {
    netServerStopPoll();
    const room = await netApi('/api/queue/join', {
      name: (GameState.state.profile.nick || 'Player').slice(0, 24),
      mode: '1v1',
      avatar: GameState.state.profile.avatar || '🐍'
    });
    if (room.matched) {
      // Matched!
      netServer.code = room.matched.code;
      netServer.token = room.matched.token;
      netServer.role = room.matched.role;
      netServer.mode = '1v1';
      netServer.capacity = 2;
      netServer.playerIndex = room.matched.role === 'host' ? 0 : 1;
      netServer.team = netServer.role === 'host' ? 1 : 2;
      netServer.since = 0;
      netServerUI();
      await netEnterSocketIO({ quiet: true });
    } else {
      // Waiting
      netServerQuickPoll(room.ticket);
    }
  } catch (err) {
    console.error(err);
    showToast(dict.serverErrorMsg);
    netServer.busy = false;
  }
}

function netServerQuickPoll(ticketId) {
  netServer.polling = true;
  async function poll() {
    if (!netServer.polling) return;
    try {
      const res = await netApi(`/api/queue/poll`, { ticket: ticketId });
      if (res.matched) {
        netServer.polling = false;
        netServer.code = res.matched.code;
        netServer.token = res.matched.token;
        netServer.role = res.matched.role;
        netServer.mode = '1v1';
        netServer.capacity = 2;
        netServer.playerIndex = res.matched.role === 'host' ? 0 : 1;
        netServer.team = netServer.role === 'host' ? 1 : 2;
        netServer.since = 0;
        netServerUI();
        await netEnterSocketIO({ quiet: true });
      } else {
        quickMatchStatus(`Procurando... ${res.waited}s`);
        setTimeout(poll, 2000);
      }
    } catch (err) {
      netServer.polling = false;
      showToast('Erro na fila');
    }
  }
  poll();
}

// ==========================================
// HELPERS (existentes)
// ==========================================
function netServerDict() { try { return (typeof I18N !== 'undefined' && I18N[currentLang]) || {}; } catch (e) { return {}; } }
function netServerState(text, kind = '') { const el = document.getElementById('netServerState'); if (!el) return; el.textContent = text; el.className = 'net-status ' + kind; }
function netServerHint(key) { const el = document.getElementById('netServerHint'); if (el) el.textContent = netServerDict()[key] || key; }
function netServerUI() { /* ... existente ... */ }
function netServerMembersUI() { /* ... existente ... */ }
function netServerCheck(force) { /* ... existente ... */ return true; }
function netServerStopPoll() { netServer.polling = false; netServer.pollAbort?.abort(); }
function netServerSocketClose() { /* ... existente ... */ }
function netServerPlayerId() { return 'p' + Math.random().toString(36).slice(2, 8); }
function netUpdateBadge() { /* ... existente ... */ }
function netShowReconnect(show) { /* ... existente ... */ }
function netHandleDrop() { /* ... existente ... */ }
function netEnterRelay(opts) { /* fallback para relay HTTP se Socket.IO falhar */ net.relay = true; net.relayFails = 0; net.closing = false; net.dropped = false; net.connected = true; net.hold = false; net.lastReceive = performance.now(); clearInterval(netGraceInterval); netGraceInterval = null; clearTimeout(net.relayFallbackTimer); net.relayFallbackTimer = null; clearTimeout(netDropTimer); netDropTimer = null; try { if (net.dc) net.dc.close(); } catch (e) { } try { if (net.pc) net.pc.close(); } catch (e) { } net.dc = null; net.pc = null; if (window.VoiceChat) window.VoiceChat.setVisible(false); clearInterval(net.relayPump); net.relayPump = setInterval(netServerRelayPump, 20); netServer.wsTries = 0; netServer.wsWanted = true; netServerSocketOpen(); netShowReconnect(false); netSetStatus('netConnected', 'ok'); netUpdateBadge(); return true; }
function netServerRelayPump() { /* ... existente ... */ }
function netScheduleRelayFallback(delay) { /* ... existente ... */ }
function netRelayFallbackCheck() { /* ... existente ... */ }
function netServerPollLoop() { /* ... existente ... */ }

// ==========================================
// VOICE CHAT - DESLIGADO POR PADRÃO
// ==========================================
// O VoiceChat WebRTC só inicia se o jogador clicar no botão de microfone
// Nenhuma conexão P2P de voz é aberta automaticamente ao entrar na partida
function initVoiceChatIfNeeded() {
  // Não faz nada - aguarda interação do usuário
}

window.netServerCreateRoom = netServerCreateRoom;
window.netServerJoinRoom = netServerJoinRoom;
window.netServerLeave = netServerLeave;
window.netServerQuickMatch = netServerQuickMatch;
window.netServerCheck = netServerCheck;
window.netServerUI = netServerUI;
window.netServerHint = netServerHint;
window.netServerStopPoll = netServerStopPoll;
window.netEnterSocketIO = netEnterSocketIO;
window.netSendInput = netSendInput;