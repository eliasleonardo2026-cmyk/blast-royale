/* ========================================================================
   2ª PARTE DO JOGO — script2.js (carregar DEPOIS de script.js)
   Contém: Online Multiplayer, Chat de Voz, loop do jogo e boot.
   - Modos de Time (1v1, 2v2, 3v3)
   - Multiplayer (via WebSocket /ws)
   ======================================================================== */

/* ========================================================================
   17. ONLINE MULTIPLAYER (WebRTC)
   ======================================================================== */
// ICE: somente servidores STUN públicos embutidos no cliente. O TURN (quando
// necessário) é fornecido pelo servidor em /api/health e sobrescreve esta lista
// em tempo de execução (netServerCheck), nunca credenciais fixas expostas no
// código-fonte do cliente.
const NET_ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }] };

/* ---------- Servidor de salas (sinalização WebRTC) ---------- */
/* ⚙️ CONFIG ONLINE — onde ficam as PARTIDAS ONLINE (salas/WebSocket/movimento).
   - Preenchendo abaixo com a URL do LET'S CLOUD, o jogo manda o ONLINE pra lá,
     mesmo que a página seja servida pelo Render (que fica só p/ Solo/offline).
   - Em localhost ou na LAN, o servidor Node local é o padrão.
   - Defina '' antes deste script para usar a origem do servidor Node em produção.
   Ex.: window.BLAST_SERVER = 'https://SEU-APP.letscloud.io';   */
const NET_LOCAL_HOST = /^(?:localhost|\[::1\]|(?:127|10)\.(?:\d{1,3}\.){2}\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|.+\.(?:localhost|local))$/i.test(location.hostname);
window.BLAST_SERVER ??= window.__BLAST_SERVER__ && NET_LOCAL_HOST ? '' : 'https://177-52-161-107.sslip.io';
const NET_SERVER_OVERRIDE = (new URLSearchParams(location.search).get('server') || '').replace(/\/+$/, '');

// Versão real do cliente (lida do ?v= em index.html). Evita dúvida de
// "cache antigo" durante testes no celular.
const CLIENT_BUILD = (() => {
  try {
    const s = document.querySelector('script[src*="script2.js"]');
    const m = s && String(s.src).match(/[?&]v=(\d+)/);
    return m ? m[1] : '?';
  } catch (e) { return '?'; }
})();

// Quanto o ADVERSÁRIO é desenhado no passado. O buffer de snapshots cobre o
// jitter da rede; 80 ms (≈2,5 snapshots a 30 Hz) é o valor usado em jogos
// online de tiro. O jogador local continua 100% previsto (sem atraso).
const NET_INTERP_MS = 45;

const netServer = {
  base: (() => {
    try {
      // 1) ?server=... sobrescreve sempre (útil p/ apontar p/ outro servidor).
      if (NET_SERVER_OVERRIDE) return NET_SERVER_OVERRIDE;
      // 2) Servidor ONLINE dedicado (Let's Cloud) — usado pelo modo online.
      const online = String(window.BLAST_SERVER || '').replace(/\/+$/, '');
      if (online && /^https?:\/\//.test(online)) return online;
      // 3) Senão, usa a URL de onde a página veio (servidor único).
      if (window.__BLAST_SERVER__) {
        const origin = String(location.origin || '').replace(/\/+$/, '');
        if (origin && /^https?:\/\//.test(origin)) return origin;
      }
      // 4) Fallback final: o relé público do jogo.
      return 'https://bastleroyale.duckdns.org';
    } catch (e) { return 'https://bastleroyale.duckdns.org'; }
  })(),
  available: false, checked: false, serverless: false, code: '', token: '', role: null,
  since: 0, polling: false, pollAbort: null, busy: false, roomToken: '',
  quick: false,
  bracketSlot: '', bracketRival: '',
  peers: { host: false, guest: false },
  // Modo da sala online escolhido ao criar (1v1 | 2v2 | 3v3). O servidor monta
  // a capacidade (2 | 4 | 6) e define papel, índice e time de cada membro.
  mode: '1v1', capacity: 2, playerIndex: 0, team: 1,
  botFill: true,
  // Lobby pré-partida: cada jogador marca PRONTO; o host inicia quando todos
  // estão prontos e a sala está cheia.
  ready: false,
  // Salas por CÓDIGO usam lobby manual; partidas por BUSCA (quick match /
  // mata-mata) começam sozinhas assim que os dois estão conectados.
  autoStart: false,
  // Partidas por busca preenchidas com BOTS (sem humano na fila): o assento
  // vazio vira bot autoritativo e o host inicia sozinho logo após conectar.
  botsOnly: false, botsStartTimer: null,
  ws: null, wsWanted: false, wsTries: 0, wsConnected: false,
  wsPingTimer: null, wsReconnectTimer: null,
  // Health-check: cache só é confiável quando deu certo. Falha não fica
  // gravada para sempre — tenta de novo com backoff (Render free dorme).
  checking: false, checkPromise: null, lastCheck: 0, failCount: 0, retryTimer: null
};
function capForMode(m) { return m === '2v2' ? 4 : m === '3v3' ? 6 : 2; }
function onlineModeId(cap) { return (cap || 2) >= 6 ? 'ONLINE3v3' : (cap || 2) >= 4 ? 'ONLINE2v2' : 'ONLINE'; }
function netApiUrl(p) { return netServer.base + p; }
function netServerLikely() {
  if (window.__BLAST_SERVER__ || netServer.base) return true;
  try {
    if (/\.vercel\.app$/i.test(location.hostname)) return true;
    return new URLSearchParams(location.search).has('room');
  } catch (e) { return false; }
}
async function netApi(p, body, method = 'POST', timeoutMs = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(netApiUrl(p), {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: ctrl.signal
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || ('HTTP ' + res.status));
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function netIdentityPayload() {
  const fs = window.FirebaseSync;
  if (!fs) return {};
  try {
    const idToken = fs.getIdToken ? await fs.getIdToken() : null;
    return { uid: fs.uid || '', google: !!fs.isGoogle, idToken: idToken || '' };
  } catch (e) {
    return { uid: fs.uid || '', google: !!fs.isGoogle, idToken: '' };
  }
}

function netOnRanked(msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.sync) {
    if (msg.eligible !== false && window.GameState && GameState.applyRanked) GameState.applyRanked(msg);
    // Reconexão/login: espelha o estado autoritativo que ficou no servidor
    // (ex.: navegador fechou antes de gravar o fim da partida no Firestore).
    if (msg.eligible !== false && window.FirebaseSync && FirebaseSync.saveRankedNow) {
      Promise.resolve(FirebaseSync.saveRankedNow(msg)).catch(() => {});
    }
    return;
  }
  if (msg.eligible === false) {
    match.rankedResult = { eligible: false, reason: msg.reason || 'anonymous' };
    return;
  }
  const comp = (window.GameState && GameState.applyRanked) ? GameState.applyRanked(msg) : null;
  match.rankedResult = {
    eligible: true,
    delta: Number(msg.delta) || 0,
    points: comp ? comp.leaguePoints : Number(msg.points) || 0,
    placement: msg.placement || null,
    reason: msg.reason || 'match'
  };
  if (window.FirebaseSync && FirebaseSync.saveRankedNow) FirebaseSync.saveRankedNow(msg);
  if (typeof renderLeague === 'function') renderLeague();
  const endModal = document.getElementById('endModal');
  if (endModal && !endModal.classList.contains('hidden') && typeof renderEndRankedLine === 'function') renderEndRankedLine(false);
  if (typeof updateSpectateCard === 'function') updateSpectateCard();
  if (msg.delta) {
    const txt = (msg.delta > 0 ? '+' : '') + msg.delta + ' PTS';
    if (typeof showToast === 'function') showToast('🏆 ' + txt);
  }
}

const NET_GRACE_MS = 12000;
const NET_REMATCH_WAIT_MS = 15000;

const net = {
  role: null, pc: null, dc: null, connected: false, started: false, preparing: false, hold: false,
  // O servidor é a autoridade da partida online. O cliente só manda input e
  // desenha os snapshots; nenhum navegador simula a partida.
  authority: 'server',
  closing: false, sendAccum: 0, inputAccum: 0, pingAccum: 0, ping: 0, lastReceive: 0,
  gridSentRev: -1, feedSeq: 0, feedSentSeq: 0, seenExplosions: new Set(), pending: {},
  lastGridRev: -1,
  // Sincronização do efeito de coleta de power-up e estado de revanche.
  pickupSeq: 0, pickupQueue: [], pickupSentSeq: 0, lastPickupSeq: 0,
  graceDeadline: 0, rematchPending: false, rematchTimer: null,
  // Depois que a janela de reconexão expira, o canal não deve mais
  // ressuscitar a partida com snapshots atrasados.
  dropped: false,
  // Fallback de transporte: quando o P2P não abre (CGNAT, Wi-Fi
  // corporativo, firewall), a partida continua pelo servidor de salas.
  relay: false, relayOut: [], relayPosting: false, relayPump: null,
  relayFallbackTimer: null, relayWatch: 0, relayFails: 0,
  // Diagnóstico de rede visível no jogo (toque no 📶): RTT/jitter, taxa de
  // snapshots, FPS, inputs/s e erro de reconciliação. Serve para achar a
  // causa real de "lag" no aparelho do jogador, sem depender de palpite.
  rttHist: [], snapTimes: [], frameTimes: [], inputTimes: [],
  fps: 0, corrErr: 0, corrMax: 0, diagOpen: false, diagEl: null, diagAt: 0,
  // Gravador: últimos ~8 s de posição/erro do próprio lutador e do adversário,
  // para o jogador copiar e mandar. É a "caixa preta" da rede.
  netLog: [], netLogAt: 0
};

function netRelayStop() {
  if (!net.relay) return;
  net.relay = false;
  net.relayOut = [];
  net.relayPosting = false;
  net.relayFails = 0;
  clearInterval(net.relayPump); net.relayPump = null;
  clearTimeout(net.relayFallbackTimer); net.relayFallbackTimer = null;
  netServerSocketClose();
}

let netGraceInterval = null;

/* Transporte único: P2P quando o canal abriu, relay do servidor quando a
   rede bloqueou o WebRTC. Todo envio do jogo passa por aqui. */
function netCanSend() {
  if (net.relay) return !!(netServer.code && netServer.token);
  return !!(net.dc && net.dc.readyState === 'open');
}

function netSend(obj) {
  const raw = typeof obj === 'string' ? obj : JSON.stringify(obj);
  if (!net.relay && net.dc && net.dc.readyState === 'open') {
    try { net.dc.send(raw); return true; } catch (e) {}
  }
  if (net.relay && netServer.ws && netServer.ws.readyState === 1 && typeof obj !== 'string') {
    try { netServer.ws.send('{"m":' + raw + '}'); return true; } catch (e) {}
  }
  if (net.relay && netServer.code && netServer.token) {
    net.relayOut.push(raw);
    if (net.relayOut.length > 160) net.relayOut.splice(0, net.relayOut.length - 160);
    return true;
  }
  return false;
}

function netSetStatus(key, kind = 'idle') {
  const el = document.getElementById('netStatus');
  if (!el) return;
  const dict = I18N[currentLang];
  el.textContent = dict[key] || key;
  el.className = 'text-[10px] font-bold text-center rounded-xl px-2 py-1 border ' + (kind === 'ok' ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300' : kind === 'err' ? 'bg-rose-500/15 border-rose-500/50 text-rose-300' : 'bg-slate-800/70 border-slate-700 text-slate-400');
}

function netPickRole(role) {
  if (!hasCompetitiveNick()) { openNickGate(() => netPickRole(role)); return; }
  net.role = role;
  const hostBox = document.getElementById('netHostBox');
  const guestBox = document.getElementById('netGuestBox');
  if (hostBox) hostBox.style.display = role === 'host' ? 'flex' : 'none';
  if (guestBox) guestBox.style.display = role === 'guest' ? 'flex' : 'none';
  document.getElementById('btnHostRole').className = role === 'host' ? 'flex-1 py-2 rounded-xl bg-emerald-500/20 border-2 border-emerald-400 font-display font-bold text-xs text-emerald-300' : 'flex-1 py-2 rounded-xl bg-slate-800/70 border-2 border-slate-700 font-display font-bold text-xs text-slate-300';
  document.getElementById('btnGuestRole').className = role === 'guest' ? 'flex-1 py-2 rounded-xl bg-emerald-500/20 border-2 border-emerald-400 font-display font-bold text-xs text-emerald-300' : 'flex-1 py-2 rounded-xl bg-slate-800/70 border-2 border-slate-700 font-display font-bold text-xs text-slate-300';
  netSetStatus('netIdle', 'idle');
}

function b64FromBytes(bytes) {
  let out = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) out += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  return btoa(out);
}
function bytesFromB64(str) {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function encodeSignal(obj) {
  const text = JSON.stringify(obj);
  if (typeof CompressionStream === 'function') {
    try {
      const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
      const buf = await new Response(stream).arrayBuffer();
      return 'GZ:' + b64FromBytes(new Uint8Array(buf));
    } catch (e) {}
  }
  return 'B:' + btoa(text);
}

async function decodeSignal(raw) {
  let clean = String(raw || '').replace(/\s+/g, '');
  if (!clean) throw new Error('empty');
  const gzAt = clean.indexOf('GZ:');
  if (gzAt > 0) clean = clean.slice(gzAt);
  if (clean.startsWith('GZ:')) {
    if (typeof DecompressionStream !== 'function') throw new Error('no-decompress');
    const stream = new Blob([bytesFromB64(clean.slice(3))]).stream().pipeThrough(new DecompressionStream('gzip'));
    return JSON.parse(await new Response(stream).text());
  }
  const body = clean.startsWith('B:') ? clean.slice(2) : clean;
  const padded = body + '='.repeat((4 - (body.length % 4)) % 4);
  return JSON.parse(atob(padded));
}

function netShowReconnect(show) {
  const el = document.getElementById('netReconnect');
  if (!el) return;
  if (show) netRefreshReconnectUI();
  el.classList.toggle('hidden', !show);
}

function netReconnectRemaining() {
  return net.graceDeadline ? Math.max(0, Math.ceil((net.graceDeadline - performance.now()) / 1000)) : 0;
}

function netRefreshReconnectUI() {
  const dict = I18N[currentLang];
  const s = netReconnectRemaining();
  const title = document.getElementById('netReconnectTitle');
  const sub = document.getElementById('netReconnectSub');
  const cd = document.getElementById('netReconnectCountdown');
  if (title) title.textContent = dict.netReconnecting;
  if (sub) sub.textContent = (dict.netReconnectSubCount || dict.netReconnectSub).replace('{s}', s);
  if (cd) cd.textContent = `${s}s`;
}

function netEnterReconnectGrace() {
  if (!net.started || match.ended || net.closing) return;
  net.connected = false;
  net.ping = 0;
  // Renova a janela a cada oscilação para o jogador não perder a partida
  // por causa de um pico curto de rede.
  net.graceDeadline = performance.now() + NET_GRACE_MS;
  if (!net.hold) {
    net.hold = true;
    netShowReconnect(true);
    netSetStatus('netReconnecting', 'idle');
    resetJoystick();
  }
  netRefreshReconnectUI();
  clearInterval(netGraceInterval);
  netGraceInterval = setInterval(() => {
    if (!net.hold) { clearInterval(netGraceInterval); netGraceInterval = null; return; }
    if (netReconnectRemaining() <= 0) { clearInterval(netGraceInterval); netGraceInterval = null; netHandleDrop(); return; }
    netRefreshReconnectUI();
  }, 250);
  netUpdateBadge();
}

function netExitReconnectGrace() {
  clearInterval(netGraceInterval); netGraceInterval = null;
  net.graceDeadline = 0;
  net.connected = true;
  if (!net.hold) { netUpdateBadge(); return; }
  net.hold = false;
  net.dropped = false;
  net.lastReceive = performance.now();
  // Reenviar/aceitar o estado completo depois da queda, para os dois
  // lados voltarem exatamente ao mesmo ponto.
  net.gridSentRev = -1;
  net.lastGridRev = -1;
  net.pingAccum = 0;
  net.pending = {};
  netShowReconnect(false);
  netSetStatus('netConnected', 'ok');
  netUpdateBadge();
}

function netHandleDrop() {
  if (net.closing) return;
  netRelayStop();
  clearInterval(netGraceInterval); netGraceInterval = null;
  clearTimeout(netDropTimer); netDropTimer = null;
  clearTimeout(net.rematchTimer); net.rematchTimer = null;
  net.graceDeadline = 0;
  net.connected = false;
  net.hold = false;
  net.preparing = false;
  hideCountdownOverlay();
  net.ping = 0;
  net.pending = {};
  net.lastReceive = 0;
  net.dropped = true;
  net.rematchPending = false;
  netShowReconnect(false);
  resetJoystick();
  netSetStatus('netLost', 'err');
  if (!net.started) { netUpdateBadge(); return; }
  if (match.running && !match.ended) endMatch(false, false, { record: false });
  const dict = I18N[currentLang];
  UI.endTrophy.textContent = '📡';
  UI.endRank.textContent = 'ONLINE';
  UI.endRank.className = 'inline-block px-3 py-1 rounded-full bg-rose-500/20 border border-rose-400/50 text-rose-300 font-display font-extrabold text-sm mb-1';
  UI.endTitle.textContent = dict.netLostTitle;
  UI.endSub.textContent = dict.netLostSub;
  if (UI.btnPlayAgain) {
    const label = UI.btnPlayAgain.querySelector('span');
    if (label) label.textContent = dict.exitBtn;
  }
  UI.endModal.classList.remove('hidden');
  netUpdateBadge();
}

let netDropTimer = null;

function waitIceComplete(pc, ms = 6000) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise(resolve => {
    let finished = false;
    const finish = () => { if (finished) return; finished = true; clearTimeout(timer); pc.removeEventListener('icegatheringstatechange', check); resolve(); };
    const check = () => { if (pc.iceGatheringState === 'complete') finish(); };
    const timer = setTimeout(finish, ms);
    pc.addEventListener('icegatheringstatechange', check);
    pc.addEventListener('icecandidate', e => { if (!e.candidate) finish(); });
  });
}

function netCreatePeer() {
  const pc = new RTCPeerConnection(NET_ICE);
  pc.addEventListener('connectionstatechange', () => {
    if (net.relay) return;
    const st = pc.connectionState;
    if (st === 'connected') {
      clearTimeout(netDropTimer); netDropTimer = null;
      netExitReconnectGrace();
      net.connected = true;
    } else if (st === 'failed') {
      netHandleDrop();
    } else if (st === 'disconnected') {
      // Oscilação de rede: pausa a partida e abre uma janela de 12s
      // (com contagem regressiva visível) para a conexão voltar.
      netEnterReconnectGrace();
    }
  });
  net.pc = pc;
  return pc;
}

function netWireChannel(dc) {
  net.dc = dc;
  dc.addEventListener('open', () => {
    // A partida já migrou para o relay: este canal chegou tarde e não pode
    // duplicar mensagens.
    if (net.relay) { try { dc.close(); } catch (e) {} return; }
    net.closing = false;
    net.connected = true;
    net.lastReceive = performance.now();
    clearTimeout(net.relayFallbackTimer); net.relayFallbackTimer = null;
    netServerStopPoll();
    netSetStatus('netConnected', 'ok');
    // Sinais de voz que chegaram antes do canal abrir saem agora.
    if (window.VoiceChat) window.VoiceChat.flushSignals();
    if (net.role === 'host') netStartHostMatch();
    else {
      netSetStatus('netWaitingHost', 'ok');
      const fallback = (I18N[currentLang] || {}).nickFallback || 'JOGADOR';
      const name = (GameState.state.profile.nick || UI.nameInput.value || fallback).trim().slice(0, 15) || fallback;
      try { dc.send(JSON.stringify({ t: 'hi', n: name, cs: GameState.skinForCharacter(getMyCharacterId()), tr: GameState.state.cosmetics.trails.equipped, xs: GameState.state.cosmetics.explosions.equipped, bs: GameState.state.bombs.equipped, cid: getMyCharacterId(), av: GameState.state.profile.avatar })); } catch (e) {}
    }
  });
  dc.addEventListener('close', () => {
    if (net.closing || net.relay) return;
    // Um fechamento do canal normalmente é definitivo, mas ainda damos
    // uma janela curta caso seja só uma queda momentânea do transporte.
    if (net.started && !match.ended && net.pc && net.pc.connectionState !== 'closed' && net.pc.connectionState !== 'failed') {
      netEnterReconnectGrace();
      clearTimeout(netDropTimer);
      netDropTimer = setTimeout(() => { if (!net.connected) netHandleDrop(); }, NET_GRACE_MS);
    } else {
      netHandleDrop();
    }
  });
  dc.addEventListener('message', ev => {
    if (net.relay) return;
    let msg;
    try { msg = JSON.parse(ev.data); } catch (e) { return; }
    netHandleMessage(msg);
  });
}

/* Roteia uma mensagem da partida, venha ela do canal P2P ou do relay. */
function netHandleMessage(msg) {
  if (!msg || !msg.t) return;
  // Lote do relay HTTP. Quando um lado envia em lote e o outro está no
  // WebSocket, o servidor entrega o lote inteiro; sem desembrulhar aqui os
  // inputs/snapshots seriam descartados e a partida congelaria.
  if (msg.t === 'rb') {
    if (Array.isArray(msg.m)) for (const item of msg.m) netHandleMessage(item);
    else if (msg.m && typeof msg.m === 'object') netHandleMessage(msg.m);
    return;
  }
  net.lastReceive = performance.now();
  if (net.hold) netExitReconnectGrace();
  if (msg.t === 's') netApplySnapshot(msg);
  else if (msg.t === 'i') netOnRemoteInput(msg);
  else if (msg.t === 'hi') netOnHello(msg);
  // Ping entre jogadores (t:'p'/'o') foi aposentado: em servidor autoritativo
  // ele ia e voltava pelo mesmo WebSocket, dobrando o RTT exibido. O número
  // agora vem só do ping direto ao servidor (type:'ping'/'pong').
  else if (msg.t === 'rm') netOnRematchRequest();
  else if (msg.t === 'vs') { if (window.VoiceChat) window.VoiceChat.onSignalReceived(msg.k, msg.d); }
  else if (msg.t === 'focus') {
    const el = document.getElementById('focusStatus');
    const name = msg.n || 'Oponente';
    if (msg.v === false && el) {
      el.textContent = name + ' saiu do foco';
      el.classList.remove('hidden');
      showToast((I18N[currentLang] || {}).oppAway || name + ' está fora da tela');
    } else if (msg.v !== false && el) {
      el.classList.add('hidden');
    }
  }
  else if (msg.t === 'chat') {
    if (window.showChatMsg) window.showChatMsg(msg.text, 'opp');
  }
  else if (msg.t === 'start') {
    // Convidado sincroniza o countdown 3,2,1 pelo timestamp que o host mandou.
    if (net.role === 'guest') showCountdownOverlay(Number(msg.at) || (Date.now() + 3000));
  }
}

function autoCopySignal(id) {
  const el = document.getElementById(id);
  if (!el || !el.value) return;
  if (!navigator.clipboard || !navigator.clipboard.writeText) return;
  navigator.clipboard.writeText(el.value).then(() => netSetStatus('netAutoCopied', 'ok')).catch(() => {});
}

async function netBuildOfferSignal() {
  net.role = 'host';
  netSetStatus('netCreating', 'idle');
  try { if (net.pc) net.pc.close(); } catch (e) {}
  net.pc = null;
  const pc = netCreatePeer();
  const dc = pc.createDataChannel('blast', { ordered: true });
  netWireChannel(dc);
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  await waitIceComplete(pc);
  if (!/a=candidate:/.test(pc.localDescription.sdp)) { netSetStatus('netNoIce', 'err'); return null; }
  const signal = await encodeSignal({ t: 'offer', sdp: pc.localDescription.sdp });
  const out = document.getElementById('netOfferOut');
  if (out) out.value = signal;
  netSetStatus('netInviteReady', 'ok');
  return signal;
}

async function netHostCreateOffer() {
  if (!hasCompetitiveNick()) { openNickGate(netHostCreateOffer); return; }
  try {
    const signal = await netBuildOfferSignal();
    if (signal) autoCopySignal('netOfferOut');
  } catch (err) { console.error(err); netSetStatus('netError', 'err'); }
}

async function netAcceptAnswerSignal(raw) {
  try {
    if (!net.pc) { netSetStatus('netError', 'err'); return false; }
    if (net.pc.remoteDescription) return true;
    const desc = await decodeSignal(raw);
    if (!desc || desc.t !== 'answer' || !desc.sdp) throw new Error('bad answer');
    net.role = 'host';
    await net.pc.setRemoteDescription({ type: 'answer', sdp: desc.sdp });
    netSetStatus('netConnecting', 'idle');
    return true;
  } catch (err) { console.error(err); netSetStatus('netError', 'err'); return false; }
}

async function netHostAcceptAnswer() {
  const el = document.getElementById('netAnswerIn');
  await netAcceptAnswerSignal(el ? el.value : '');
}

async function netBuildAnswerSignal(rawOffer) {
  if (net.connected) return null;
  const desc = await decodeSignal(rawOffer);
  if (!desc || desc.t !== 'offer' || !desc.sdp) throw new Error('bad offer');
  net.role = 'guest';
  netSetStatus('netCreating', 'idle');
  try { if (net.pc) net.pc.close(); } catch (e) {}
  net.pc = null;
  const pc = netCreatePeer();
  pc.addEventListener('datachannel', ev => netWireChannel(ev.channel));
  await pc.setRemoteDescription({ type: 'offer', sdp: desc.sdp });
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  await waitIceComplete(pc);
  if (!/a=candidate:/.test(pc.localDescription.sdp)) { netSetStatus('netNoIce', 'err'); return null; }
  const signal = await encodeSignal({ t: 'answer', sdp: pc.localDescription.sdp });
  const out = document.getElementById('netAnswerOut');
  if (out) out.value = signal;
  netSetStatus('netAnswerReady', 'ok');
  return signal;
}

async function netGuestMakeAnswer() {
  if (!hasCompetitiveNick()) { openNickGate(netGuestMakeAnswer); return; }
  try {
    const el = document.getElementById('netOfferIn');
    const signal = await netBuildAnswerSignal(el ? el.value : '');
    if (signal) autoCopySignal('netAnswerOut');
  } catch (err) { console.error(err); netSetStatus('netError', 'err'); }
}

let autoConnectTimer = null, autoAnswerTimer = null;

async function tryAutoConnect() {
  if (net.role !== 'host' || !net.pc || net.connected || net.pc.remoteDescription) return;
  const el = document.getElementById('netAnswerIn');
  const v = el && el.value.trim();
  if (!v || v.length < 40) return;
  try { await decodeSignal(v); } catch (e) { return; }
  netHostAcceptAnswer();
}

async function tryAutoAnswer() {
  if (net.pc || net.connected || net.role !== 'guest') return;
  const el = document.getElementById('netOfferIn');
  const v = el && el.value.trim();
  if (!v || v.length < 40) return;
  try { await decodeSignal(v); } catch (e) { return; }
  netGuestMakeAnswer();
}

function scheduleAutoConnect() { clearTimeout(autoConnectTimer); autoConnectTimer = setTimeout(tryAutoConnect, 500); }
function scheduleAutoAnswer() { clearTimeout(autoAnswerTimer); autoAnswerTimer = setTimeout(tryAutoAnswer, 600); }

/* ---------- Servidor de salas: criar/entrar sem copiar códigos ---------- */
function netServerDict() { return I18N[currentLang] || I18N.pt; }

function netServerState(text, kind = '') {
  const el = document.getElementById('netServerState');
  if (!el) return;
  el.textContent = text;
  el.classList.remove('ok', 'err');
  if (kind) el.classList.add(kind);
}

function netServerHint(key) {
  const el = document.getElementById('netServerHint');
  if (el) el.textContent = netServerDict()[key] || key;
}

function netServerUI() {
  const dict = netServerDict();
  const box = document.getElementById('netServerBox');
  const toggle = document.getElementById('netManualToggle');
  const manual = document.getElementById('netManualArea');
  const showServer = netServer.checked && netServer.available;
  if (box) box.classList.toggle('hidden', !showServer);
  if (toggle) {
    toggle.classList.toggle('hidden', !showServer);
    toggle.textContent = dict[netServer.manualOpen ? 'serverManualHide' : 'serverManual'] || '';
  }
  if (manual) manual.classList.toggle('hidden', showServer && !netServer.manualOpen);
  if (showServer) {
    netServerState(netServer.available ? dict.serverOnline : dict.serverOffline, 'ok');
    const hint = document.querySelector('#onlinePanel [data-i18n="onlineHint"]');
    if (hint) hint.textContent = dict.onlineHintServer || dict.onlineHint;
  }
  netServerModeUI();
  netServerMembersUI();
  const lobby = document.getElementById('netServerLobby');
  const room = document.getElementById('netServerRoom');
  if (lobby) lobby.classList.toggle('hidden', !!netServer.code);
  if (room) room.classList.toggle('hidden', !netServer.code);
  const codeOut = document.getElementById('netServerCodeOut');
  if (codeOut) codeOut.textContent = netServer.code || '----';
  if (netServer.code) netServerHint(netServer.role === 'guest' ? 'serverWaitOffer' : 'serverWaitGuest');
  netServerLobbyUI();
  quickMatchUI();
}

function netServerModeUI() {
  const row = document.getElementById('netModeRow');
  if (row) {
    row.querySelectorAll('.net-mode-btn').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-online-mode') === netServer.mode);
    });
  }
  const createBtn = document.getElementById('btnServerCreate');
  if (createBtn && createBtn.firstChild) {
    const label = netServer.mode === '2v2' ? '➕ Criar sala 2v2' : netServer.mode === '3v3' ? '➕ Criar sala 3v3' : '➕ Criar sala 1v1';
    createBtn.firstChild.textContent = label;
  }
}

/* ---------- Painel da sala: membros + times ---------- */
function netServerPresent() {
  const p = netServer.peers;
  if (p && typeof p.count === 'number') return p.count;
  if (p && Array.isArray(p.members)) return p.members.filter(m => m.present).length;
  return 0;
}
function netServerRoomFull() {
  return netServerPresent() >= (netServer.capacity || 2);
}
function netServerMembersUI() {
  const el = document.getElementById('netServerMembers');
  const meta = document.getElementById('netServerMeta');
  const members = (netServer.peers && Array.isArray(netServer.peers.members)) ? netServer.peers.members : [];
  const cap = netServer.capacity || 2;
  if (el) {
    el.innerHTML = '';
    for (let i = 0; i < cap; i++) {
      const m = members.find(x => x.index === i);
      const present = !!(m && m.present);
      const card = document.createElement('div');
      card.className = 'lobby-card' + (present ? (' team' + ((m.team || 1))) : ' empty') + (present && m.ready ? ' is-ready' : '');
      card.setAttribute('data-slot', String(i));
      if (present) {
        if (m.role === 'host') {
          const crown = document.createElement('span');
          crown.className = 'lobby-crown';
          crown.textContent = '👑';
          crown.title = 'Líder da sala';
          card.appendChild(crown);
        }
        const av = document.createElement('div');
        av.className = 'lobby-av';
        av.textContent = m.av || '🐍';
        card.appendChild(av);
        const nm = document.createElement('div');
        nm.className = 'lobby-name';
        nm.textContent = m.name || ('Jogador ' + (i + 1));
        card.appendChild(nm);
        const tags = document.createElement('div');
        tags.className = 'lobby-tags';
        const tm = document.createElement('span');
        tm.className = 'lobby-team';
        tm.textContent = m.team === 2 ? '🔴 T2' : '🔵 T1';
        tags.appendChild(tm);
        const pg = document.createElement('span');
        const pv = Number(m.ping) || 0;
        pg.className = 'lobby-ping' + (!pv ? '' : pv < 80 ? ' ok' : pv < 160 ? ' mid' : ' bad');
        pg.textContent = '📶 ' + (pv ? (pv + ' ms') : '—');
        tags.appendChild(pg);
        card.appendChild(tags);
        const rd = document.createElement('div');
        rd.className = 'lobby-ready';
        rd.textContent = m.ready ? '✅ PRONTO' : 'aguardando';
        card.appendChild(rd);
      } else {
        const av = document.createElement('div');
        av.className = 'lobby-av empty';
        av.textContent = '…';
        card.appendChild(av);
        const nm = document.createElement('div');
        nm.className = 'lobby-name';
        nm.textContent = 'Aguardando…';
        card.appendChild(nm);
      }
      el.appendChild(card);
    }
  }
  if (meta) {
    const mode = String(netServer.mode || '1v1').toUpperCase();
    const pres = netServerPresent();
    const full = netServerRoomFull();
    const allReady = netServerAllReady();
    const bots = (netServer.botFill && cap > pres) ? cap - pres : 0;
    meta.textContent = netServer.code
      ? `Sala ${mode} • ${pres}/${cap} jogadores` + (netServer.team ? ` • Time ${netServer.team}` : '')
        + (bots ? ` • 🤖 ${bots} bot${bots > 1 ? 's' : ''}` : '')
        + (full && allReady ? ' • ✅ Todos prontos' : '')
      : '';
  }
  netServerLobbyUI();
}

/* ---------- Emotes do lobby: balãozinho sobre o card ---------- */
function netServerShowEmote(ev) {
  if (!ev || !ev.id) return;
  const members = (netServer.peers && Array.isArray(netServer.peers.members)) ? netServer.peers.members : [];
  const m = members.find(x => x && x.role === ev.from);
  const slot = m ? m.index : 0;
  const card = document.querySelector(`#netServerMembers [data-slot="${slot}"]`);
  if (!card) return;
  const b = document.createElement('div');
  b.className = 'lobby-emote';
  b.textContent = String(ev.id).slice(0, 8);
  card.appendChild(b);
  setTimeout(() => { try { b.remove(); } catch (e) {} }, 2600);
}
function netServerSendEmote(id) {
  if (!netServer.code) return;
  netServerWsSend({ type: 'emote', id: String(id || '').slice(0, 12) });
}

/* Anel de FALA (VAD) nos cards do lobby e um selo no HUD da partida. */
let netVoiceSpeakingAt = 0;
function netVoiceSpeakingUI() {
  const vc = window.VoiceChat;
  if (!vc || !vc.getLevels) return;
  const lv = vc.getLevels();
  const myIdx = netServer.playerIndex || 0;
  const micOn = !!(vc.isMicOn && vc.isMicOn());
  const cards = document.querySelectorAll('#netServerMembers .lobby-card');
  for (const c of cards) {
    const slot = Number(c.getAttribute('data-slot'));
    const on = (slot === myIdx) ? (micOn && lv.local > 0.16) : (lv.remote > 0.16);
    c.classList.toggle('speaking', !!on);
  }
  const tag = document.getElementById('voiceSpeakingTag');
  if (tag) tag.classList.toggle('hidden', !(lv.remote > 0.16));
  const micBtn = document.getElementById('btnLobbyMic');
  if (micBtn) micBtn.textContent = micOn ? '🎙️ Microfone ligado' : '🎤 Ativar microfone';
}

/* ---------- Lobby: PRONTO + INICIAR (host) ---------- */
function netServerAllReady() {
  const p = netServer.peers;
  const members = (p && Array.isArray(p.members)) ? p.members.filter(m => m.present) : [];
  if (!members.length) return false;
  if (typeof p.allReady === 'boolean') return p.allReady;
  return members.every(m => m.ready);
}
function netServerCanStart() {
  return netServer.role === 'host' && (netServerRoomFull() || netServer.botFill) && netServerAllReady();
}
function netServerLobbyHint(full) {
  const cap = netServer.capacity || 2;
  const pres = netServerPresent();
  if (!full) return `Aguardando jogadores (${pres}/${cap})…`;
  if (netServer.role === 'host') {
    return netServerAllReady() ? '✅ Todos prontos — toque em INICIAR PARTIDA.' : 'Aguardando todos marcarem PRONTO…';
  }
  return netServer.ready ? '✅ Você está pronto. Esperando o host iniciar…' : 'Toque em ESTOU PRONTO para o host liberar o início.';
}
function netServerLobbyUI() {
  const room = document.getElementById('netServerRoom');
  const inRoom = !!netServer.code && room && !room.classList.contains('hidden');
  const isHost = netServer.role === 'host';
  const readyBtn = document.getElementById('btnServerReady');
  const startBtn = document.getElementById('btnServerStart');
  if (readyBtn) {
    readyBtn.classList.toggle('hidden', !inRoom || net.started);
    readyBtn.textContent = netServer.ready ? '✖ CANCELAR PRONTO' : '✔ ESTOU PRONTO';
    readyBtn.classList.toggle('ready-on', !!netServer.ready);
  }
  if (startBtn) {
    startBtn.classList.toggle('hidden', !inRoom || !isHost || net.started);
    const can = netServerCanStart();
    startBtn.disabled = !can;
    startBtn.classList.toggle('opacity-40', !can);
    startBtn.classList.toggle('pointer-events-none', !can);
  }
  // Dica textual no rodapé da sala.
  if (inRoom && !net.started) netServerHint(netServerLobbyHint(netServerRoomFull() || netServer.botFill));
  // Configuração do LÍDER: mapa da arena (com prévia) — só antes de começar.
  const hostCfg = document.getElementById('lobbyHostCfg');
  if (hostCfg) hostCfg.classList.toggle('hidden', !inRoom || !isHost || net.started);
  const fillBotsBtn = document.getElementById('btnFillBots');
  if (fillBotsBtn) {
    fillBotsBtn.classList.toggle('active', !!netServer.botFill);
    fillBotsBtn.setAttribute('aria-pressed', netServer.botFill ? 'true' : 'false');
  }
  const mapRow = document.getElementById('lobbyMapRow');
  if (mapRow && inRoom && isHost && !net.started) {
    const maps = (typeof MAPS !== 'undefined') ? MAPS.slice(0, 4) : [];
    const cur = (typeof selectedMap !== 'undefined' && selectedMap) ? selectedMap : match.mapId;
    if (mapRow.children.length !== maps.length) {
      mapRow.innerHTML = '';
      maps.forEach(mp => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'net-mode-btn';
        b.setAttribute('data-map', mp.id);
        b.textContent = (mp.emoji || '') + ' ' + mp.name;
        b.addEventListener('click', () => {
          if (typeof selectedMap !== 'undefined') selectedMap = mp.id;
          match.mapId = mp.id;
          if (typeof match !== 'undefined' && match.theme !== undefined) match.theme = getMap(mp.id);
          netServerLobbyUI();
        });
        mapRow.appendChild(b);
      });
    }
    mapRow.querySelectorAll('.net-mode-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-map') === cur));
  }
  // Emotes: só no lobby.
  const emotes = document.getElementById('lobbyEmotes');
  if (emotes) emotes.classList.toggle('hidden', !inRoom || net.started);
  // Microfone do lobby: só no lobby.
  const micBtn = document.getElementById('btnLobbyMic');
  if (micBtn) micBtn.classList.toggle('hidden', !inRoom || net.started);
}
function netServerWsSend(frame) {
  try {
    if (netServer.ws && netServer.ws.readyState === 1) { netServer.ws.send(JSON.stringify(frame)); return true; }
  } catch (e) {}
  return false;
}
function netServerSetReady(v) {
  netServer.ready = !!v;
  // Otimista: reflete na hora mesmo antes do servidor confirmar.
  const me = (netServer.peers && Array.isArray(netServer.peers.members)) ? netServer.peers.members.find(m => m.index === netServer.playerIndex) : null;
  if (me) me.ready = !!v;
  netServerWsSend({ type: 'ready', ready: !!v });
  netServerMembersUI();
}
function netServerToggleReady() {
  if (!netServer.code || net.started) return;
  netServerSetReady(!netServer.ready);
}
function netServerStartMatch() {
  if (netServer.role !== 'host' || net.started) return;
  if (!netServerCanStart()) {
    netServerHint(netServerRoomFull()
      ? (netServerAllReady() ? 'Sala pronta — toque em INICIAR.' : 'Aguarde todos marcarem PRONTO.')
      : 'Aguardando jogadores completarem a sala.');
    return;
  }
  netStartCountdown();
}

/* ---------- Countdown pré-partida (3, 2, 1 + placar dos times) ---------- */
let netCountdownTimer = null;

function countdownTeamList(teamNum) {
  const members = (netServer.peers && Array.isArray(netServer.peers.members)) ? netServer.peers.members : [];
  return members.filter(m => m.team === teamNum && m.present);
}

function showCountdownOverlay(at) {
  const ov = document.getElementById('countdownOverlay');
  const numEl = document.getElementById('countdownNumber');
  const teamsEl = document.getElementById('countdownTeams');
  if (!ov || !numEl) return;
  if (teamsEl) {
    teamsEl.innerHTML = '';
    for (const t of [1, 2]) {
      const col = document.createElement('div');
      col.className = 'countdown-team t' + t;
      const title = document.createElement('div');
      title.className = 'team-title';
      title.textContent = 'TIME ' + t;
      col.appendChild(title);
      const list = countdownTeamList(t);
      if (!list.length) {
        const row = document.createElement('div');
        row.className = 'team-row';
        row.textContent = '—';
        col.appendChild(row);
      } else {
        list.forEach(m => {
          const row = document.createElement('div');
          row.className = 'team-row';
          row.textContent = (m.av || '🐍') + '  ' + (m.name || ('Jogador ' + (m.index + 1)));
          col.appendChild(row);
        });
      }
      teamsEl.appendChild(col);
    }
  }
  ov.classList.remove('hidden');
  clearInterval(netCountdownTimer); netCountdownTimer = null;
  const tick = () => {
    const rem = Math.max(0, Math.ceil((at - Date.now()) / 1000));
    numEl.textContent = rem > 0 ? rem : '⚔️';
    if (rem <= 0) { clearInterval(netCountdownTimer); netCountdownTimer = null; }
  };
  tick();
  netCountdownTimer = setInterval(tick, 180);
}

function hideCountdownOverlay() {
  clearInterval(netCountdownTimer); netCountdownTimer = null;
  const ov = document.getElementById('countdownOverlay');
  if (ov) ov.classList.add('hidden');
}

/* O host arma o countdown quando a sala está cheia; 2 s depois inicia. */
function netStartCountdown() {
  if (net.preparing || net.started) return;
  net.preparing = true;
  const at = Date.now() + 2000;
  // Avissa os convidados (timestamp) para o countdown dos dois lados bater.
  try { netSend({ t: 'start', at }); } catch (e) {}
  showCountdownOverlay(at);
  setTimeout(() => {
    net.preparing = false;
    if (net.closing || net.dropped) return;
    // Revalida nos 2 s: alguém pode ter DESMARCADO pronto ou saído da sala.
    // (Nas partidas por busca/autoStart não há PRONTO — inicia direto.)
    if (!netServer.autoStart && netServer.role === 'host' && !netServerCanStart()) {
      hideCountdownOverlay();
      netServerHint('Alguém saiu do PRONTO ou a sala esvaziou — confira e toque em INICIAR de novo.');
      return;
    }
    netStartHostMatch();
  }, 2000);
}

const NET_CHECK_OK_MS = 60000;
const NET_CHECK_BACKOFF_MS = [15000, 30000, 60000];

async function netServerCheck(force = false) {
  const now = Date.now();
  // Uma única requisição por vez: cliques durante o check reaproveitam a
  // mesma promessa em vez de falhar por causa de uma corrida.
  if (netServer.checkPromise) return netServer.checkPromise;
  if (!force && netServer.checked) {
    const ttl = netServer.available
      ? NET_CHECK_OK_MS
      : NET_CHECK_BACKOFF_MS[Math.min(netServer.failCount, NET_CHECK_BACKOFF_MS.length - 1)];
    if (now - (netServer.lastCheck || 0) < ttl) return netServer.available;
  }
  netServer.lastCheck = now;
  netServer.checking = true;
  const run = (async () => {
    try {
      const data = await netApi('/api/health', null, 'GET', 3500);
      netServer.available = !!data.ok;
      // Serverless não tem long-poll: o laço precisa respirar um pouco mais.
      netServer.serverless = data.mode === 'serverless';
      if (Array.isArray(data.iceServers) && data.iceServers.length) NET_ICE.iceServers = data.iceServers;
      if (netServer.available) {
        netServer.failCount = 0;
        clearTimeout(netServer.retryTimer); netServer.retryTimer = null;
      }
    } catch (e) {
      netServer.available = false;
      netServer.failCount = Math.min((netServer.failCount || 0) + 1, NET_CHECK_BACKOFF_MS.length);
    }
    netServer.checking = false;
    netServer.checkPromise = null;
    netServer.checked = true;
    netServerUI();
    // Sem sucesso, agenda a próxima tentativa sozinho (15s → 30s → 60s).
    if (!netServer.available) {
      const delay = NET_CHECK_BACKOFF_MS[Math.min(Math.max(0, netServer.failCount - 1), NET_CHECK_BACKOFF_MS.length - 1)];
      clearTimeout(netServer.retryTimer);
      netServer.retryTimer = setTimeout(() => { netServer.retryTimer = null; netServerCheck(true); }, delay);
    }
    return netServer.available;
  })();
  netServer.checkPromise = run;
  return run;
}

function netServerStopPoll() {
  netServer.polling = false;
  if (netServer.pollAbort) {
    try { netServer.pollAbort.abort(); } catch (e) {}
    netServer.pollAbort = null;
  }
}

async function netServerHandleSignal(data) {
  // O relay manda JSON puro ({t:'rb', m:[...]}); oferta/resposta seguem
  // compactadas (GZ:) como no fluxo P2P.
  if (typeof data === 'string' && data.charAt(0) === '{') {
    let raw = null;
    try { raw = JSON.parse(data); } catch (e) { return; }
    if (!raw || !raw.t) return;
    if (raw.t === 'offer' || raw.t === 'answer') { /* fluxo antigo em JSON puro */ }
    else {
      // JSON puro só chega pelo relay: promove os dois lados juntos.
      if (!net.relay) netEnterRelay({ quiet: true });
      if (raw.t === 'rb') {
        if (Array.isArray(raw.m)) raw.m.forEach(m => { if (m && m.t) netHandleMessage(m); });
      } else {
        netHandleMessage(raw);
      }
      return;
    }
  }
  if (net.relay) return;
  let msg = null;
  try { msg = await decodeSignal(data); } catch (e) { return; }
  if (!msg) return;
  if (msg.t === 'offer' && netServer.role === 'guest') {
    const answer = await netBuildAnswerSignal(data);
    if (answer) await netApi(`/api/rooms/${netServer.code}/signal`, { token: netServer.token, data: answer });
    netServerHint(answer ? 'serverGuestReady' : 'serverNoIce');
  } else if (msg.t === 'answer' && netServer.role === 'host') {
    if (await netAcceptAnswerSignal(data)) netServerHint('serverHostReady');
  }
}

/* ---------- Relay do servidor: WebSocket puro em /ws ---------- */
const NET_RELAY_DELAY_MS = 8000;

/* URL do WebSocket único do jogo: o mesmo host, caminho /ws. O cliente manda o
   join no primeiro frame (roomId/playerId/isHost) e o servidor retransmite
   todas as mensagens de jogo para o adversário da mesma sala. */
function netWsUrl() {
  const base = netServer.base || 'https://bastleroyale.duckdns.org';
  // wss para servidor https (produção); ws p/ http local (localhost sem TLS).
  const scheme = /^https/i.test(base) ? 'wss' : 'ws';
  return scheme + base.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '://') + '/ws';
}

function netServerPlayerId() {
  try {
    const fb = window.FirebaseSync && window.FirebaseSync.uid;
    if (fb) return fb;
  } catch (e) {}
  try {
    if (window.GameState && GameState.state.profile && GameState.state.profile.nick) {
      return 'nick:' + String(GameState.state.profile.nick).slice(0, 24);
    }
  } catch (e) {}
  return 'anon:' + String(Math.random().toString(36).slice(2, 10) + Date.now().toString(36)).slice(0, 20);
}

function netServerPingStart() {
  netServerPingStop();
  const send = () => {
    const ws = netServer.ws;
    if (ws && ws.readyState === 1) {
      try { ws.send(JSON.stringify({ type: 'ping', ts: performance.now() })); } catch (e) {}
    }
  };
  send();
  netServer.wsPingTimer = setInterval(send, 2000);
  if (netServer.wsPingTimer && netServer.wsPingTimer.unref) netServer.wsPingTimer.unref();
}

function netServerPingStop() {
  if (netServer.wsPingTimer) { clearInterval(netServer.wsPingTimer); netServer.wsPingTimer = null; }
}

function netServerSocketFrame(data) {
  let frame = null;
  try { frame = JSON.parse(data); } catch (e) { return; }
  if (!frame || typeof frame !== 'object') return;
  if (frame.type === 'pong') {
    // Ping real medido pelo WebSocket (ida e volta), a cada 2 s.
    const rtt = Math.max(0, performance.now() - Number(frame.ts || 0));
    if (rtt > 0) {
      // Mediana de uma janela curta: um pico isolado de jitter não "gruda" o
      // número exibido por vários segundos (era o que fazia o ping parecer
      // sempre acima de 200 mesmo quando a rede estava boa).
      net.rttHist.push(rtt);
      if (net.rttHist.length > 9) net.rttHist.shift();
      const sorted = [...net.rttHist].sort((a, b) => a - b);
      net.ping = Math.round(sorted[Math.floor(sorted.length / 2)]);
      // Compartilha o ping com a sala (card do lobby) a cada ~5 s.
      const nowP = performance.now();
      if (netServer.code && nowP - (netServer.lastStatSent || 0) > 5000) {
        netServer.lastStatSent = nowP;
        netServerWsSend({ type: 'stat', ping: net.ping });
      }
    }
    netUpdateBadge();
    return;
  }
  if (frame.peers) {
    netServer.peers = frame.peers;
    netServerMembersUI();
    const full = netServerRoomFull();
    // Partidas por busca começam sozinhas quando a sala enche.
    if (netServer.autoStart && net.role === 'host' && !net.started && !net.closing && full) netStartCountdown();
    // Durante a partida, se a sala deixa de estar cheia (alguém caiu), encerra —
    // para TODOS (antes só o host encerrava e os convidados seguiam jogando).
    // Sala de BOTS (matchmaking sem humano) nunca fica cheia por design.
    if (net.relay && net.started && !full && !net.closing && !netServer.botsOnly) netHandleDrop();
    if (!net.started) netServerHint(netServerLobbyHint(full));
  }
  if (frame.closed) {
    netServerHint('serverRoomClosed');
    netSetStatus('netLost', 'err');
    if (net.relay && net.started && !net.closing) netHandleDrop();
    return;
  }
  // 🔁 HOST MIGRATION: servidor avisa que houve troca de host
  if (frame.hostMigrated) {
    handleHostMigration(frame);
  }

  if (frame.tacping) { netOnTacPing(frame.tacping); }
  if (frame.ranked) { netOnRanked(frame.ranked); }
  if (frame.type === 'rankingUpdated') { netOnRanked(frame); }
  if (frame.chat) { netOnChat(frame.chat); }
  if (frame.pings) {
    netServer.pings = frame.pings;
    const ms = (netServer.peers && netServer.peers.members) || [];
    for (const m of ms) if (m && m.present && frame.pings[m.role] != null) m.ping = frame.pings[m.role];
    netServerMembersUI();
  }
  if (frame.emote) netServerShowEmote(frame.emote);

  if (frame.m && typeof frame.m === 'object') {
    // Partida por busca: o hello do convidado pode disparar o início do host
    // (a sala por código, com lobby, começa só pelo botão INICIAR).
    if (netServer.autoStart && frame.m.t === 'hi' && net.role === 'host' && !net.started && !net.closing && netServerRoomFull()) netStartCountdown();
    if (Number(frame.seq)) netServer.since = Number(frame.seq);
    netHandleMessage(frame.m);
  }
}

/* ---------- Chat de TEXTO (lobby + partida) ---------- */
/* ---------- Pings Táticos (2v2/3v3) ---------- */
let netTacPings = [];
function netSendTacPing(x, y, kind) {
  if (!netServer.code || !MODE_CONFIG[match.mode] || !MODE_CONFIG[match.mode].teamMode) return;
  netServerWsSend({ type: 'tacping', x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, kind: String(kind).slice(0, 16) });
  netTacPings.push({ x, y, kind, at: performance.now(), me: true });
  if (netTacPings.length > 30) netTacPings.shift();
}
function netOnTacPing(msg) {
  if (!msg || !msg.x) return;
  const cfg = MODE_CONFIG[match.mode];
  if (!cfg || !cfg.teamMode) return;
  // Só aliados veem o ping.
  const members = (netServer.peers && netServer.peers.members) || [];
  const me = members.find(m => m && m.role === netServer.role);
  const them = members.find(m => m && m.role === msg.from);
  if (me && them && me.team && them.team && me.team !== them.team) return;
  netTacPings.push({ x: msg.x, y: msg.y, kind: msg.kind || 'alert', at: performance.now(), me: false });
  if (netTacPings.length > 30) netTacPings.shift();
  spawnParticles(msg.x, msg.y, '#22d3ee', 4, 90, 0.5);
  if (typeof SFX !== 'undefined' && SFX.playBeep) SFX.playBeep();
}
// Render dos pings no HUD (chamado de dentro de draw no render mais tarde)

function netSendChat(text) {
  const t = String(text || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!t) return false;
  const sent = netServerWsSend({ type: 'chat', text: t });
  // Se o socket não aceitou (raro), mostra localmente pra não "sumir".
  if (!sent) netChatAppend({ from: netServer.role || 'me', name: (GameState.state.profile.nick || 'Você'), text: t });
  return sent;
}
function netOnChat(msg) {
  if (!msg || !msg.text) return;
  netChatAppend(msg);
  // Chat in-game fechado → aviso rápido (toast) pra pessoa não perder a mensagem.
  const panel = document.getElementById('hudChatPanel');
  const open = panel && !panel.classList.contains('hidden');
  const fromMe = msg.from === netServer.role;
  if (!open && !fromMe && window.showChatMsg) window.showChatMsg(msg.text, 'opp');
}
function netChatAppend(msg) {
  const isMe = msg.from === netServer.role || msg.from === 'me';
  const name = String(msg.name || (isMe ? 'Você' : 'Jogador')).slice(0, 24);
  for (const id of ['netChatLog', 'hudChatLog']) {
    const el = document.getElementById(id);
    if (!el) continue;
    const row = document.createElement('div');
    row.className = 'chat-line' + (isMe ? ' me' : '');
    const b = document.createElement('b');
    b.textContent = name + ': ';
    b.style.color = isMe ? '#6ee7b7' : '#67e8f9';
    const span = document.createElement('span');
    span.textContent = String(msg.text).slice(0, 120);
    row.appendChild(b); row.appendChild(span);
    el.appendChild(row);
    while (el.children.length > 60) el.removeChild(el.firstChild);
    el.scrollTop = el.scrollHeight;
  }
}

function netServerSocketOpen() {
  if (netServer.ws || !netServer.wsWanted) return;
  if (typeof WebSocket === 'undefined') return;
  if (!netServer.code) return;
  const url = netWsUrl();
  if (!url) return;
  let ws = null;
  try { ws = new WebSocket(url); } catch (e) { return; }
  ws.onopen = () => {
    if (!netServer.wsWanted || !netServer.code) { try { ws.close(); } catch (e) {} return; }
    netServer.ws = ws;
    netServer.wsTries = 0;
    netServer.wsConnected = true;
    // Com o socket aberto, o transporte HTTP lento de reserva não roda mais.
    netServerStopPoll();
    // Join do protocolo novo: /ws com roomId/playerId/isHost.
    try {
      ws.send(JSON.stringify({
        type: 'join',
        roomId: netServer.code,
        playerId: netServerPlayerId(),
        isHost: netServer.role === 'host',
        token: netServer.token
      }));
    } catch (e) {}
    // Ressincroniza o PRONTO ao (re)conectar (o toque pode ter ocorrido antes
    // do socket abrir).
    if (netServer.ready) netServerWsSend({ type: 'ready', ready: true });
    netServerPingStart();
  };
  ws.onmessage = ev => netServerSocketFrame(ev.data);
  ws.onclose = ev => {
    if (netServer.ws !== ws) return;
    netServer.ws = null;
    netServer.wsConnected = false;
    netServerPingStop();
    clearTimeout(netServer.wsReconnectTimer); netServer.wsReconnectTimer = null;
    if (!netServer.wsWanted || net.closing || net.dropped) return;
    // Sala encerrada/inválida no servidor: não faz sentido reconectar.
    if (ev && typeof ev.code === 'number' && ev.code >= 4000 && ev.code < 4200) {
      if (net.relay && net.started && !net.closing) netHandleDrop();
      return;
    }
    // Oscilação de rede: reconecta sozinho com backoff até a sala expirar.
    netServer.wsTries = (netServer.wsTries || 0) + 1;
    const delay = Math.min(1000 * Math.pow(1.5, netServer.wsTries - 1), 8000);
    netServer.wsReconnectTimer = setTimeout(() => { netServer.wsReconnectTimer = null; netServerSocketOpen(); }, delay);
  };
  ws.onerror = () => { try { ws.close(); } catch (e) {} };
}

function netServerSocketClose() {
  netServer.wsWanted = false;
  netServer.wsTries = 0;
  netServer.wsConnected = false;
  netServerPingStop();
  clearTimeout(netServer.wsReconnectTimer); netServer.wsReconnectTimer = null;
  if (netServer.ws) {
    const ws = netServer.ws;
    netServer.ws = null;
    try { ws.close(); } catch (e) {}
  }
}

/* Migra a partida para o relay do servidor de salas. É o caminho que
   garante partida quando o WebRTC é bloqueado (4G, CGNAT, Wi-Fi
   corporativo). Quando o P2P abre, ele continua sendo o transporte rápido. */
function netEnterRelay(opts = {}) {
  if (net.relay || !netServer.code || !netServer.token) return false;
  if (!net.role) net.role = netServer.role || null;
  if (!net.role) return false;
  net.relay = true;
  net.relayFails = 0;
  net.closing = false;
  net.dropped = false;
  net.connected = true;
  net.hold = false;
  net.graceDeadline = 0;
  net.lastReceive = performance.now();
  net.ping = 0;
  clearInterval(netGraceInterval); netGraceInterval = null;
  clearTimeout(net.relayFallbackTimer); net.relayFallbackTimer = null;
  clearTimeout(netDropTimer); netDropTimer = null;
  // O canal P2P (se ainda estava negociando) não pode mais entregar nada.
  try { if (net.dc) net.dc.close(); } catch (e) {}
  try { if (net.pc) net.pc.close(); } catch (e) {}
  net.dc = null; net.pc = null;
  if (window.VoiceChat) window.VoiceChat.setVisible(false);
  clearInterval(net.relayPump);
  net.relayPump = setInterval(netServerRelayPump, 20);
  netServer.wsTries = 0;
  netServer.wsWanted = true;
  netServerSocketOpen();
  netShowReconnect(false);
  netSetStatus('netConnected', 'ok');
  netUpdateBadge();
  if (net.role === 'host') {
    // O host usa o WebSocket como transporte único. Ele inicia a simulação
    // quando o convidado aparece na sala (aviso de peers/hello via /ws), a
    // menos que o caso de uso já garanta os dois jogadores (ex.: mata-mata).
    if (!opts.deferHostStart && !net.started) netStartHostMatch();
  } else {
    netSetStatus('netWaitingHost', 'ok');
    const fallback = (I18N[currentLang] || {}).nickFallback || 'JOGADOR';
    const name = (GameState.state.profile.nick || UI.nameInput.value || fallback).trim().slice(0, 15) || fallback;
    netSend({ t: 'hi', si: netServer.playerIndex || Math.max(0, (netServer.capacity || 2) > 2 ? 1 : 1), n: name, cs: GameState.skinForCharacter(getMyCharacterId()), tr: GameState.state.cosmetics.trails.equipped, xs: GameState.state.cosmetics.explosions.equipped, bs: GameState.state.bombs.equipped, cid: getMyCharacterId(), av: GameState.state.profile.avatar });
  }
  return true;
}

/* Um envio por mensagem via WebSocket (sem requisição HTTP por lote):
   snapshots e inputs saem na ordem pela conexão persistente de /ws, com o
   HTTP de fallback eliminado. A fila só existe enquanto o socket ainda está
   reconectando e é drenada assim que ele volta a abrir. */
function netServerRelayPump() {
  if (!net.relay || !net.relayOut.length) return;
  const ws = netServer.ws;
  if (ws && ws.readyState === 1) {
    const raw = net.relayOut.splice(0, 64);
    raw.forEach(s => {
      try { ws.send('{"m":' + s + '}'); } catch (e) { net.relayOut.unshift(s); }
    });
  }
}

function netScheduleRelayFallback(delay = NET_RELAY_DELAY_MS) {
  if (!netServer.code || !netServer.token) return;
  clearTimeout(net.relayFallbackTimer);
  net.relayFallbackTimer = setTimeout(netRelayFallbackCheck, delay);
}

function netRelayFallbackCheck() {
  net.relayFallbackTimer = null;
  if (net.relay || net.connected) return;
  if (net.dc && net.dc.readyState === 'open') return;
  if (!netServer.code || !netServer.token) return;
  const peer = netServer.role === 'host' ? !!(netServer.peers && netServer.peers.guest) : true;
  if (!peer) {
    // Sala ainda vazia: continua vigiando sem atrasar a entrada do amigo.
    net.relayFallbackTimer = setTimeout(netRelayFallbackCheck, 2000);
    return;
  }
  netEnterRelay();
}

async function netServerPollLoop() {
  while (netServer.polling) {
    const ctrl = new AbortController();
    netServer.pollAbort = ctrl;
    const timer = setTimeout(() => ctrl.abort(), 32000);
    let data = null;
    try {
      const res = await fetch(
        netApiUrl(`/api/rooms/${netServer.code}/poll?token=${encodeURIComponent(netServer.token)}&since=${netServer.since}`),
        { cache: 'no-store', signal: ctrl.signal }
      );
      data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 404) {
          clearTimeout(timer);
          netServer.pollAbort = null;
          netServerStopPoll();
          netServerHint('serverRoomClosed');
          netSetStatus('netLost', 'err');
          showToast(netServerDict().serverRoomClosed);
          if (net.relay && net.started && !net.closing) netHandleDrop();
          break;
        }
        throw new Error(data.error || ('HTTP ' + res.status));
      }
    } catch (err) {
      clearTimeout(timer);
      netServer.pollAbort = null;
      if (!netServer.polling || err.name === 'AbortError') break;
      netServerHint('serverErrorMsg');
      await new Promise(r => setTimeout(r, 1500));
      continue;
    }
    clearTimeout(timer);
    netServer.pollAbort = null;
    if (!netServer.polling) break;
    netServer.since = Number(data.seq) || netServer.since;
    for (const msg of data.messages || []) {
      try { await netServerHandleSignal(msg.data); } catch (e) { console.warn('sinal', e); }
    }
    if (data.peers) {
      netServer.peers = data.peers;
      // O amigo entrou: vigia o P2P e cai no relay se ele não abrir.
      if (data.peers.guest && !net.relay && !net.connected && netServer.role === 'host' && !net.relayFallbackTimer) {
        netScheduleRelayFallback();
      }
      // No relay o convidado pode fechar a aba sem fechar canal algum:
      // a ausência dele na sala encerra a partida — exceto na sala de bots,
      // onde o assento vazio é o preenchimento.
      if (net.relay && net.started && !data.peers.guest && netServer.role === 'host' && !net.closing && !netServer.botsOnly) {
        netHandleDrop();
      }
    }
    if (netServer.role === 'host' && data.peers) {
      netServerHint(data.peers.guest ? 'serverHostReady' : 'serverWaitGuest');
    }
    if (data.closed) {
      netServerStopPoll();
      netServerHint('serverRoomClosed');
      netSetStatus('netLost', 'err');
      showToast(netServerDict().serverRoomClosed);
      if (net.relay && net.started && !net.closing) netHandleDrop();
      break;
    }
    // Servidor serverless responde na hora com a fila vazia: sem esta
    // pausa o laço martelaria a API sem necessidade.
    if (data.empty && !(data.messages || []).length) {
      await new Promise(r => setTimeout(r, netServer.serverless ? 480 : 320));
      if (!netServer.polling) break;
    } else if (netServer.serverless) {
      await new Promise(r => setTimeout(r, 120));
      if (!netServer.polling) break;
    }
  }
}

function netServerStartPoll() {
  netServerStopPoll();
  netServer.polling = true;
  netServerPollLoop();
}

async function netServerCreateRoom() {
  const dict = netServerDict();
  if (!requireOnlineAccess(netServerCreateRoom)) return;
  if (netServer.busy) return;
  if (!(await netServerCheck(!netServer.available))) { showToast(dict.serverErrorMsg); return; }
  netServer.busy = true;
  netServer.manualOpen = false;
  try {
    netServerStopPoll();
    net.role = 'host';
    const ident = await netIdentityPayload();
    const room = await netApi('/api/rooms', { name: (GameState.state.profile.nick || 'Host').slice(0, 24), mode: netServer.mode, avatar: GameState.state.profile.avatar || '🐍', ...ident });
    netServer.code = room.code;
    netServer.token = room.token;
    netServer.role = 'host';
    netServer.mode = room.mode || netServer.mode;
    netServer.autoStart = false;  // sala por código: lobby manual (PRONTO + iniciar)
    netServer.ready = false;
    // Servidor novo informa capacity; servidor antigo (pré-2v2/3v3) não:
    // nesse caso deriva do modo escolhido para a sala não "voltar pra 1v1".
    netServer.capacity = room.capacity || capForMode(netServer.mode);
    netServer.playerIndex = typeof room.index === 'number' ? room.index : 0;
    netServer.team = typeof room.team === 'number' ? room.team : 1;
    netServer.since = 0;
    // 🔁 Salva info de rejoin
    saveRejoinInfo(room.code, room.token, 'host');
    netServerUI();
    netServerHint(net.role === 'host' ? 'serverWaitGuest' : 'serverRelayWait');
    // Transporte único: WebSocket persistente em /ws. O host inicia a
    // simulação quando o convidado aparece na sala (sem WebRTC/STUN/TURN).
    netEnterRelay({ quiet: true, deferHostStart: true });
  } catch (err) {
    console.error(err);
    showToast(dict.serverErrorMsg);
    await netServerLeave(true);
  } finally {
    netServer.busy = false;
  }
}

async function netServerJoinRoom(rawCode) {
  const dict = netServerDict();
  const code = String(rawCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  if (code.length !== 4) { showToast(dict.serverBadCode); return; }
  if (!requireOnlineAccess(() => netServerJoinRoom(code))) return;
  if (netServer.busy) return;
  if (!(await netServerCheck(!netServer.available))) { showToast(dict.serverErrorMsg); return; }
  netServer.busy = true;
  netServer.manualOpen = false;
  try {
    netServerStopPoll();
    const joined = await netApi(`/api/rooms/${code}/join`, { name: (GameState.state.profile.nick || 'Guest').slice(0, 24), avatar: GameState.state.profile.avatar || '🐍', ...(await netIdentityPayload()) });
    netServer.code = joined.code;
    netServer.token = joined.token;
    netServer.role = 'guest';
    netServer.autoStart = false;  // sala por código: lobby manual (PRONTO + iniciar)
    netServer.ready = false;
    // Modo/capacidade vêm do servidor da sala (novos); se o servidor antigo
    // não os informar, mantém o laço atual e deriva a capacidade.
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
    // 🔁 Salva info de rejoin
    saveRejoinInfo(joined.code, joined.token, 'guest');
    netServerUI();
    netServerHint('serverWaitOffer');
    // Transporte único: WebSocket persistente em /ws (guest envia o hello e
    // espera o snapshot do host).
    netEnterRelay({ quiet: true });
  } catch (err) {
    console.error(err);
    if (err.status === 404) showToast(dict.serverNoRoom);
    else if (err.status === 409) showToast(dict.serverFull);
    else showToast(dict.serverErrorMsg);
  } finally {
    netServer.busy = false;
  }
}

async function netServerLeave(silent = false) {
  const code = netServer.code;
  const token = netServer.token;
  netRelayStop();
  netServerStopPoll();
  netServer.code = '';
  netServer.token = '';
  netServer.role = null;
  netServer.since = 0;
  netServer.busy = false;
  clearRejoinInfo(); // limpa info de rejoin ao sair
  netServer.quick = false;
  netServer.ready = false;
  netServer.autoStart = false;
  net.rejoined = false;
  netServer.bracketSlot = '';
  netServer.bracketRival = '';
  netServer.mode = '1v1'; netServer.capacity = 2;
  netServer.playerIndex = 0; netServer.team = 1;
  quickMatchStatus('');
  if (code && token) {
    try {
      const res = await fetch(netApiUrl(`/api/rooms/${code}/leave`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
        cache: 'no-store',
        keepalive: true
      });
      // Anti-quit (-2) vem na resposta HTTP; antes era ignorado e o Firestore
      // ficava com o valor antigo. Aplica e espelha o valor do servidor.
      let data = null;
      try { data = await res.json(); } catch (e) {}
      const ranked = data && data.ranked;
      if (ranked && ranked.eligible !== false) {
        try {
          if (window.GameState && GameState.applyRanked) GameState.applyRanked(ranked);
          if (window.FirebaseSync && FirebaseSync.saveRankedNow) await FirebaseSync.saveRankedNow(ranked);
          if (typeof renderLeague === 'function') renderLeague();
        } catch (e) {
          console.error('[Ranking] Falha ao aplicar resultado de saída da sala', { ranked, erro: e && e.message });
        }
      }
    } catch (e) { /* sala expira sozinha */ }
  }
  if (!net.started) {
    try { if (net.pc) net.pc.close(); } catch (e) {}
    net.pc = null;
    net.dc = null;
    net.connected = false;
    net.role = null;
  }
  netServerUI();
  if (!silent) netSetStatus('netIdle', 'idle');
}

async function netServerCopyLink() {
  if (!netServer.code) return;
  const dict = netServerDict();
  const invite = new URL(location.pathname, location.origin);
  invite.searchParams.set('room', netServer.code);
  if (NET_SERVER_OVERRIDE) invite.searchParams.set('server', NET_SERVER_OVERRIDE);
  const url = invite.href;
  try {
    await navigator.clipboard.writeText(url);
    showToast(dict.serverCopied);
  } catch (e) {
    const el = document.getElementById('netServerCodeOut');
    if (el) el.textContent = netServer.code;
    showToast(url);
  }
}

/* 📤 Convite por link com o compartilhar NATIVO (WhatsApp e cia). Sem suporte,
   cai no copiar-e-colar — o link `?room=` abre o jogo já na sala. */
async function netServerShareLink() {
  if (!netServer.code) return;
  const dict = netServerDict();
  const invite = new URL(location.pathname, location.origin);
  invite.searchParams.set('room', netServer.code);
  if (NET_SERVER_OVERRIDE) invite.searchParams.set('server', NET_SERVER_OVERRIDE);
  const url = invite.href;
  const text = (dict.serverShareText || 'Bora jogar Blast Royale? Entra na minha sala {code}!').replace('{code}', netServer.code);
  if (navigator.share) {
    try { await navigator.share({ title: 'Blast Royale', text, url }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(text + ' ' + url);
    showToast(dict.serverCopied || 'Link copiado!');
  } catch (e) {
    showToast(url);
  }
}

function netServerToggleManual() {
  netServer.manualOpen = !netServer.manualOpen;
  netServerUI();
}

/* ---------- Busca rápida 1v1 (fila pública do servidor) ---------- */
const matchmaking = { ticket: '', polling: false, startedAt: 0, tick: null };

function quickMatchUI() {
  const idle = document.querySelector('#btnQuickMatch .qm-idle');
  const busy = document.querySelector('#btnQuickMatch .qm-busy');
  const btn = document.getElementById('btnQuickMatch');
  if (!btn) return;
  // Fila em memória não existe no modo serverless (Vercel).
  btn.classList.toggle('hidden', netServer.serverless);
  const quick = document.querySelector('.net-quick');
  if (quick) quick.dataset.searching = matchmaking.polling ? '1' : '';
  if (idle) idle.classList.toggle('hidden', matchmaking.polling);
  if (busy) busy.classList.toggle('hidden', !matchmaking.polling);
  const el = document.getElementById('quickMatchStatus');
  if (!el) return;
  if (matchmaking.polling) el.classList.remove('hidden');
  else if (!el.dataset.keep) { el.classList.add('hidden'); el.textContent = ''; }
}

function quickMatchStatus(text, keep = false) {
  const el = document.getElementById('quickMatchStatus');
  if (!el) return;
  if (!text) { el.classList.add('hidden'); el.textContent = ''; el.removeAttribute('data-keep'); return; }
  el.classList.remove('hidden');
  el.textContent = text;
  if (keep) el.dataset.keep = '1';
}

function quickMatchStop(statusText) {
  matchmaking.polling = false;
  matchmaking.ticket = '';
  clearInterval(matchmaking.tick); matchmaking.tick = null;
  quickMatchStatus(statusText || '', !!statusText);
  quickMatchUI();
}

async function quickMatchCancel(silent = false) {
  const ticket = matchmaking.ticket;
  const dict = netServerDict();
  if (!ticket && !matchmaking.polling) return;
  quickMatchStop('');
  if (ticket) {
    try {
      await fetch(netApiUrl('/api/matchmaking/leave'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket }),
        cache: 'no-store',
        keepalive: true
      });
    } catch (e) { /* o servidor descarta o ticket ocioso */ }
  }
  if (!silent) showToast(dict.quickMatchCancelled || 'Busca cancelada.');
}

function quickMatchEnter(room, meta = {}) {
  const dict = netServerDict();
  quickMatchStop(meta.foundText || (dict.quickMatchFound || 'Partida encontrada! Conectando…'));
  netServerStopPoll();
  netServer.code = room.code;
  netServer.token = room.token;
  netServer.role = room.role === 'guest' ? 'guest' : 'host';
  netServer.since = 0;
  netServer.peers = room.peers || { host: true, guest: true };
  // O matchmake NÃO manda index/team: deriva do papel no elenco da sala. Sem
  // isso o convidado controlava o lutador do host e via vitória/derrota trocada.
  {
    const myRole = netServer.role;
    const ms = (netServer.peers && Array.isArray(netServer.peers.members)) ? netServer.peers.members : [];
    const mem = ms.find(m => m && m.role === myRole);
    netServer.playerIndex = (mem && typeof mem.index === 'number') ? mem.index : (myRole === 'guest' ? 1 : 0);
    netServer.team = (mem && typeof mem.team === 'number') ? mem.team : (myRole === 'guest' ? 2 : 1);
    if (netServer.peers && netServer.peers.mode) netServer.mode = netServer.peers.mode;
    netServer.capacity = (netServer.peers && netServer.peers.capacity) || capForMode(netServer.mode);
  }
  netServer.autoStart = true;   // partida por busca: começa sozinha
  netServer.ready = false;
  netServer.quick = !meta.slot;
  netServer.bracketSlot = meta.slot || '';
  netServer.bracketRival = meta.rival || '';
  // Sala preenchida com bots (matchmaking sem humano): liga o preenchimento
  // e o início automático — o assento vazio vira um bot no servidor.
  netServer.botsOnly = !!room.bots;
  if (netServer.botsOnly) { netServer.botFill = true; netServer.hintBots = true; }
  net.role = netServer.role;
  netServerUI();
  netServerHint(netServer.botsOnly ? 'quickMatchBotFill' : (netServer.role === 'guest' ? 'serverWaitOffer' : 'serverWaitGuest'));
  if (netServer.bracketSlot) {
    // Confronto do mata-mata: a partida inteira passa pelo servidor (relay).
    // Assim o servidor vê o estado final e decide o vencedor sozinho — o
    // jogador não declara vitória/derrota.
    netEnterRelay({ quiet: true, deferHostStart: true });
    return;
  }
  if (netServer.role === 'host') {
    // Transporte único: WebSocket em /ws. Host inicia quando o convidado
    // aparece (o ack de join do /ws traz peers com guest presente).
    netEnterRelay({ quiet: true, deferHostStart: true });
    if (netServer.botsOnly) {
      // Sem convidado humano não existe 'hi' para destravar o início:
      // o host arma o countdown sozinho depois de conectar.
      clearTimeout(netServer.botsStartTimer);
      netServer.botsStartTimer = setTimeout(() => {
        netServer.botsStartTimer = null;
        if (net.started || net.closing || !netServer.botsOnly) return;
        netStartCountdown();
      }, 1500);
    }
  } else {
    netEnterRelay({ quiet: true });
  }
}

async function quickMatchPollLoop() {
  const dict = netServerDict();
  while (matchmaking.polling && matchmaking.ticket) {
    const ticket = matchmaking.ticket;
    let data = null;
    try {
      data = await netApi('/api/matchmaking/poll', { ticket }, 'POST', 14000);
    } catch (err) {
      if (!matchmaking.polling || matchmaking.ticket !== ticket) return;
      if (err.status === 410) {
        quickMatchStop('');
        showToast(dict.quickMatchExpired || 'A busca expirou. Tente de novo.');
        return;
      }
      // Token inválido (sala/busca recriada ou limpa): insistir só martela a API.
      if (err.status === 403 || err.status === 401) {
        quickMatchStop('');
        showToast(dict.serverErrorMsg || 'Sessão expirada. Tente de novo.');
        return;
      }
      await new Promise(r => setTimeout(r, 1500));
      continue;
    }
    if (!matchmaking.polling || matchmaking.ticket !== ticket) return;
    if (data.state === 'matched' && data.room) {
      quickMatchEnter(data.room, data.room.bots
        ? { foundText: dict.quickMatchBotFill || '🤖 Ninguém na fila — partida contra bots! Iniciando…' }
        : {});
      return;
    }
  }
}

async function quickMatchSearch() {
  const dict = netServerDict();
  if (matchmaking.polling) { quickMatchCancel(); return; }
  if (!requireOnlineAccess(quickMatchSearch)) return;
  if (bracketDuel.polling) { showToast(dict.quickMatchInBracket || 'Você está na busca da chave. Cancele antes de buscar partida.'); return; }
  if (netServer.code) { showToast(dict.quickMatchLeaveRoom || ''); return; }
  if (!(await netServerCheck(!netServer.available))) { showToast(dict.serverErrorMsg || ''); return; }
  if (netServer.serverless) { showToast(dict.quickMatchUnavailable || ''); return; }
  const name = String(GameState.state.profile.nick || '').trim().slice(0, 24);
  if (!name) return;
  matchmaking.polling = true;
  matchmaking.startedAt = Date.now();
  const tickText = () => {
    const secs = Math.round((Date.now() - matchmaking.startedAt) / 1000);
    let text = (dict.quickMatchSearching || 'Procurando jogador… {t}s').replace('{t}', secs);
    // Avisa cedo que, se ninguém aparecer, a partida vem contra bots (o
    // servidor preenche após ~8s — tempo real do MM_BOT_FILL_MS).
    if (secs >= 3) {
      const left = Math.max(0, 8 - secs);
      text += ' · ' + (dict.quickMatchBotsSoon || 'contra bots em {r}s').replace('{r}', left);
    }
    quickMatchStatus(text);
  };
  tickText();
  clearInterval(matchmaking.tick);
  matchmaking.tick = setInterval(tickText, 1000);
  quickMatchUI();
  try {
    const data = await netApi('/api/matchmaking/join', { name, ...(await netIdentityPayload()) });
    if (!matchmaking.polling) return;
    matchmaking.ticket = data.ticket || '';
    if (data.state === 'matched' && data.room) { quickMatchEnter(data.room); return; }
    quickMatchPollLoop();
  } catch (err) {
    quickMatchStop('');
    showToast(dict.serverErrorMsg || '');
  }
}

/* ---------- Mata-mata do mês: PvP online com resultado confirmado ---------- */
/* O pareamento acontece por confronto da chave (qf1..f1) e o servidor só
   junta os dois jogadores se cada um declarar o outro como adversário.
   O confronto só avança quando OS DOIS lados reportam o resultado. */
const bracketDuel = { ticket: '', polling: false, slot: '', rival: '', startedAt: 0, tick: null };

function bracketDuelTick() {
  const el = document.getElementById('bracketDuelStatus');
  if (!el || !bracketDuel.polling) return;
  const dict = netServerDict();
  const secs = Math.round((Date.now() - bracketDuel.startedAt) / 1000);
  el.textContent = (dict.bracketSearching || '🔎 Procurando {rival}… {t}s')
    .replace('{rival}', bracketDuel.rival || '?').replace('{t}', secs);
}

function bracketDuelStop() {
  bracketDuel.polling = false;
  bracketDuel.ticket = '';
  bracketDuel.slot = '';
  bracketDuel.rival = '';
  clearInterval(bracketDuel.tick);
  bracketDuel.tick = null;
}

async function bracketDuelCancel(silent = false) {
  const ticket = bracketDuel.ticket;
  const dict = netServerDict();
  if (!ticket && !bracketDuel.polling) return;
  bracketDuelStop();
  renderBracket();
  if (ticket) {
    try {
      await fetch(netApiUrl('/api/bracket/leave'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket }),
        cache: 'no-store',
        keepalive: true
      });
    } catch (e) { /* o servidor descarta o ticket ocioso */ }
  }
  if (!silent) showToast(dict.bracketCancelled || 'Busca da chave cancelada.');
}

function bracketDuelEnter(room) {
  const dict = netServerDict();
  const slot = bracketDuel.slot;
  const rival = bracketDuel.rival;
  bracketDuelStop();
  renderBracket();
  quickMatchEnter(room, { slot, rival, foundText: dict.bracketFound || '⚔️ Adversário da chave encontrado! Conectando…' });
}

async function bracketDuelPollLoop() {
  const dict = netServerDict();
  while (bracketDuel.polling && bracketDuel.ticket) {
    const ticket = bracketDuel.ticket;
    let data = null;
    try {
      data = await netApi('/api/bracket/poll', { ticket }, 'POST', 14000);
    } catch (err) {
      if (!bracketDuel.polling || bracketDuel.ticket !== ticket) return;
      if (err.status === 410) {
        bracketDuelStop();
        renderBracket();
        showToast(dict.bracketExpired || 'A busca da chave expirou. Tente de novo.');
        return;
      }
      // Ticket inválido: encerra o laço em vez de repetir a cada 1,5s.
      if (err.status === 403 || err.status === 401) {
        bracketDuelStop();
        renderBracket();
        showToast(dict.serverErrorMsg || 'Sessão expirada. Tente de novo.');
        return;
      }
      await new Promise(r => setTimeout(r, 1500));
      continue;
    }
    if (!bracketDuel.polling || bracketDuel.ticket !== ticket) return;
    if (data.state === 'matched' && data.room) { bracketDuelEnter(data.room); return; }
  }
}

async function bracketDuelSearch(slot, rival) {
  const dict = netServerDict();
  const name = String(GameState.state.profile.nick || '').trim().slice(0, 24);
  bracketDuel.polling = true;
  bracketDuel.slot = slot;
  bracketDuel.rival = rival;
  bracketDuel.startedAt = Date.now();
  clearInterval(bracketDuel.tick);
  bracketDuel.tick = setInterval(bracketDuelTick, 1000);
  renderBracket();
  bracketDuelTick();
  showToast((dict.bracketWaitRival || '⏳ {rival} também precisa tocar em Jogar a Chave.').replace('{rival}', rival));
  try {
    const join = async () => netApi('/api/bracket/join', { slot, name, opponent: rival, ...(await netIdentityPayload()) });
    let data;
    try {
      data = await join();
    } catch (err) {
      // Top 8 ainda não chegou ao servidor (ex.: primeiro boot do mês):
      // publica a lista congelada deste aparelho e tenta mais uma vez.
      if (err.status !== 409) throw err;
      showToast(dict.bracketSeedsPending || '⏳ A chave está fechando o Top 8. Tente de novo em instantes.');
      bracketLockSeeds();
      await new Promise(r => setTimeout(r, 1200));
      data = await join();
    }
    if (!bracketDuel.polling || bracketDuel.slot !== slot) return;
    bracketDuel.ticket = data.ticket || '';
    if (data.state === 'matched' && data.room) { bracketDuelEnter(data.room); return; }
    bracketDuelPollLoop();
  } catch (err) {
    bracketDuelStop();
    renderBracket();
    if (err.status === 403) showToast(dict.bracketNotQualified || '🔒 Só o Top 8 congelado do mês pode jogar o mata-mata.');
    else if (err.status === 409) showToast(dict.bracketNeedEight || '🔒 O mata-mata fecha quando a Liga tiver 8 jogadores ranqueados no mês.');
    else showToast(dict.serverErrorMsg || 'Falha no servidor. Tente novamente.');
  }
}

/* Publica o resultado da partida e espera a confirmação do adversário.
   Só grava a vitória/derrota da chave quando o servidor confirma. */
async function bracketReportResult(slot) {
  const dict = netServerDict();
  const note = document.getElementById('endBracketLine');
  const mark = (text, tone) => {
    if (!note) return;
    note.textContent = text;
    note.className = `end-bracket ${tone || ''}`.trim();
    note.classList.remove('hidden');
  };
  const code = netServer.code;
  const token = netServer.token;
  const role = netServer.role || net.role;
  if (!code || !token || !role) {
    mark(dict.bracketNoConfirm || '⚠️ Resultado não registrado pelo servidor.', 'warn');
    return;
  }
  // O jogador não declara nada: a chave inteira passa pelo servidor, que lê
  // o estado final transmitido pela partida e decide o vencedor sozinho.
  // Aqui só esperamos essa decisão aparecer.
  mark(dict.bracketWaitConfirm || '⏳ Registrando o resultado no servidor…', 'wait');
  for (let i = 0; i < 12; i++) {
    let data = null;
    try { data = await netApi('/api/bracket/result', { code, token }, 'POST', 8000); } catch (err) { data = null; }
    if (data && data.confirmed) {
      if (!data.winner) { mark(dict.bracketVoid || '⚠️ Resultado inconclusivo. O confronto não avançou.', 'warn'); return; }
      const advanced = data.winner === role;
      GameState.setBracketResult(slot, advanced ? 'won' : 'lost');
      mark(advanced
        ? (dict.bracketConfirmedWin || '✅ Resultado oficial: você avançou na chave!')
        : (dict.bracketConfirmedLoss || '❌ Resultado oficial: você foi eliminado.'),
        advanced ? 'win' : 'loss');
      renderBracket();
      refreshBracketServerState(true);
      return;
    }
    await new Promise(r => setTimeout(r, 1000));
  }
  mark(dict.bracketNoConfirm || '⚠️ Resultado não registrado pelo servidor.', 'warn');
  refreshBracketServerState(true);
}

// Fecha a sala no servidor se o jogador fechar/recarregar a aba antes da partida.
window.addEventListener('pagehide', (event) => {
  // bfcache: o navegador guarda a página e pode voltar pelo botão "voltar".
  // Nesse caso a sala NÃO deve ser encerrada.
  if (event && event.persisted) return;
  if (matchmaking.ticket) {
    try {
      const body = new Blob([JSON.stringify({ ticket: matchmaking.ticket })], { type: 'application/json' });
      navigator.sendBeacon(netApiUrl('/api/matchmaking/leave'), body);
    } catch (e) { /* o TTL do servidor limpa depois */ }
  }
  if (bracketDuel.ticket) {
    try {
      const body = new Blob([JSON.stringify({ ticket: bracketDuel.ticket })], { type: 'application/json' });
      navigator.sendBeacon(netApiUrl('/api/bracket/leave'), body);
    } catch (e) { /* o TTL do servidor limpa depois */ }
  }
  if (!netServer.code || !netServer.token) return;
  try {
    const body = new Blob([JSON.stringify({ token: netServer.token })], { type: 'application/json' });
    navigator.sendBeacon(netApiUrl(`/api/rooms/${netServer.code}/leave`), body);
  } catch (e) { /* o TTL do servidor limpa depois */ }
});


/* ========================================================================
   13.5 CHAT DE VOZ OPCIONAL (WebRTC — sempre desligado ao entrar)
   ======================================================================== */
const VOICE_ICE = {
  iceServers: NET_ICE.iceServers
};
const VOICE_REPORT_KEY = 'blastVoiceReports';

const VoiceChat = (() => {
  const state = {
    micOn: false, oppMuted: false, visible: false,
    stream: null, pc: null, remoteAudio: null,
    makingOffer: false, ignoreOffer: false, polite: false,
    pendingSignals: [],
    // VAD: nível de áudio (0..1) do meu mic e do adversário, para o anel de fala.
    level: { local: 0, remote: 0 },
    localAnalyser: null, remoteAnalyser: null, levelTicker: null, audioCtx: null,
    // O transporte dos sinais SDP/ICE é o datachannel do jogo até o Firebase
    // entrar. Para migrar: VoiceChat.transport = (kind, data) => db.ref(...).
    transport: null
  };

  /* ---------- VAD (Voice Activity Detection) ---------- */
  function readLevel(an) {
    if (!an) return 0;
    try {
      const buf = new Uint8Array(an.fftSize);
      an.getByteTimeDomainData(buf);
      let peak = 0;
      for (let i = 0; i < buf.length; i++) { const v = Math.abs(buf[i] - 128); if (v > peak) peak = v; }
      return Math.min(1, peak / 38);
    } catch (e) { return 0; }
  }
  function attachAnalyser(stream, which) {
    if (!stream) return;
    try {
      if (!state.audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        state.audioCtx = new AC();
      }
      if (state.audioCtx.state === 'suspended') state.audioCtx.resume().catch(() => {});
      const src = state.audioCtx.createMediaStreamSource(stream);
      const an = state.audioCtx.createAnalyser();
      an.fftSize = 512;
      an.smoothingTimeConstant = 0.55;
      src.connect(an);
      if (which === 'local') state.localAnalyser = an; else state.remoteAnalyser = an;
      if (!state.levelTicker) {
        state.levelTicker = setInterval(() => {
          state.level.local = readLevel(state.localAnalyser);
          state.level.remote = readLevel(state.remoteAnalyser);
        }, 120);
      }
    } catch (e) { /* sem AudioContext: VAD fica inativo, voz segue normal */ }
  }
  function getLevels() { return state.level; }
  function isMicOn() { return state.micOn; }

  function dict() { return I18N[currentLang] || {}; }

  function remoteAudioEl() {
    if (!state.remoteAudio) state.remoteAudio = document.getElementById('voiceRemoteAudio');
    return state.remoteAudio;
  }

  function opponentName() {
    if (net.role) {
      const other = fighters.find(f => f.device === (net.role === 'host' ? 'p2' : 'p1'));
      if (other && other.name) return other.name;
      return net.role === 'host' ? 'Jogador 2' : 'Host';
    }
    if (match.mode === 'DUEL' && duel.botFighter) return duel.botFighter.name;
    return duel.opponent || 'Rival';
  }

  function sendSignal(kind, payload) {
    const msg = { t: 'vs', k: kind, d: payload };
    // Nunca envia sinal do jogo sozinho fora do canal aberto: fica na fila.
    if (typeof VoiceChat.transport === 'function') {
      try { VoiceChat.transport(kind, payload); return; } catch (e) {}
    }
    // No relay o chat de voz também viaja pelo canal de dados do jogo
    // (netSend já suporta relay WebSocket), não apenas P2P direto.
    if (netSend(msg)) { flushSignals(); return; }
    if (state.pendingSignals.length < 40) state.pendingSignals.push(msg);
  }

  function flushSignals() {
    if (!netCanSend() || !state.pendingSignals.length) return;
    const queue = state.pendingSignals.splice(0);
    queue.forEach(msg => { if (!netSend(msg)) state.pendingSignals.push(msg); });
  }

  function ensurePeer() {
    if (state.pc) return state.pc;
    const pc = new RTCPeerConnection(VOICE_ICE);
    state.polite = net.role === 'guest';
    pc.addEventListener('track', ev => {
      const audio = remoteAudioEl();
      const rstream = ev.streams[0] || new MediaStream([ev.track]);
      attachAnalyser(rstream, 'remote');
      if (!audio) return;
      audio.srcObject = rstream;
      audio.muted = state.oppMuted;
      const p = audio.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    });
    pc.addEventListener('icecandidate', ev => {
      if (ev.candidate) sendSignal('ice', ev.candidate.toJSON());
    });
    // Negociação perfeita (padrão W3C): se os dois ligarem o mic quase juntos,
    // o host (impolite) ignora a oferta concorrente e o convidado dá rollback.
    pc.addEventListener('negotiationneeded', async () => {
      try {
        state.makingOffer = true;
        await pc.setLocalDescription(await pc.createOffer());
        sendSignal('description', pc.localDescription.toJSON());
      } catch (err) {
      } finally {
        state.makingOffer = false;
      }
    });
    state.pc = pc;
    return pc;
  }

  async function onSignalReceived(kind, payload) {
    if (!payload || (kind !== 'description' && kind !== 'ice')) return;
    const pc = ensurePeer();
    try {
      if (kind === 'description') {
        const desc = payload;
        const collision = desc.type === 'offer' && (state.makingOffer || pc.signalingState !== 'stable');
        state.ignoreOffer = !state.polite && collision;
        if (state.ignoreOffer) return;
        if (collision && state.polite) {
          await Promise.all([
            pc.setLocalDescription({ type: 'rollback' }).catch(() => {}),
            pc.setRemoteDescription(desc)
          ]);
        } else {
          await pc.setRemoteDescription(desc);
        }
        if (desc.type === 'offer') {
          await pc.setLocalDescription(await pc.createAnswer());
          sendSignal('description', pc.localDescription.toJSON());
        }
      } else {
        try { await pc.addIceCandidate(payload); } catch (err) { if (!state.ignoreOffer) throw err; }
      }
    } catch (err) {}
  }

  async function toggleMic() {
    const d = dict();
    if (state.micOn) {
      state.micOn = false;
      if (state.stream) state.stream.getAudioTracks().forEach(t => { t.enabled = false; });
      updateUI();
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast(d.voiceMicUnavailable || 'Microfone indisponível neste dispositivo.');
      updateUI();
      return;
    }
    try {
      // Permissão só é pedida aqui, no toque do jogador — nunca ao abrir o jogo.
      if (!state.stream) {
        state.stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
        });
      }
      attachAnalyser(state.stream, 'local');
      const pc = ensurePeer();
      const track = state.stream.getAudioTracks()[0];
      if (track) {
        track.enabled = true;
        if (!pc.getSenders().some(s => s.track === track)) pc.addTrack(track, state.stream);
      }
      state.micOn = true;
    } catch (err) {
      state.micOn = false;
      showToast(d.voiceMicDenied || 'Permissão de microfone negada. Voz desligada.');
    }
    updateUI();
  }

  function toggleMuteOpponent() {
    state.oppMuted = !state.oppMuted;
    const audio = remoteAudioEl();
    if (audio) audio.muted = state.oppMuted;
    updateUI();
  }

  function updateUI() {
    const d = dict();
    const mic = document.getElementById('btnVoiceMic');
    const opp = document.getElementById('btnVoiceMuteOpp');
    const rep = document.getElementById('btnVoiceReport');
    const panel = document.getElementById('voicePanel');
    if (panel) panel.title = d.voicePanel || 'Chat de voz';
    if (mic) {
      mic.textContent = state.micOn ? '🎙️' : '🎤';
      mic.classList.toggle('on', state.micOn);
      mic.setAttribute('aria-pressed', state.micOn ? 'true' : 'false');
      mic.title = state.micOn ? (d.voiceMicOff || 'Desligar microfone') : (d.voiceMicOn || 'Ativar microfone');
    }
    if (opp) {
      opp.textContent = state.oppMuted ? '🔇' : '🔊';
      opp.classList.toggle('muted', state.oppMuted);
      opp.setAttribute('aria-pressed', state.oppMuted ? 'true' : 'false');
      opp.title = state.oppMuted ? (d.voiceUnmuteOpp || 'Ouvir adversário') : (d.voiceMuteOpp || 'Mutar adversário');
    }
    if (rep) rep.title = d.voiceReport || 'Denunciar adversário';
  }

  function openReport() {
    const modal = document.getElementById('voiceReportModal');
    const sub = document.getElementById('voiceReportSub');
    if (sub) {
      const tpl = dict().voiceReportSub || 'Denunciar {name} por voz imprópria ou comportamento abusivo?';
      sub.textContent = tpl.replace('{name}', opponentName());
    }
    if (modal) modal.classList.remove('hidden');
  }

  function closeReport() {
    const modal = document.getElementById('voiceReportModal');
    if (modal) modal.classList.add('hidden');
  }

  function confirmReport() {
    // Registro local + fila da nuvem (Realtime Database) quando conectada.
    const entry = { ts: Date.now(), opponent: opponentName(), mode: match.mode, role: net.role || 'local' };
    try {
      const raw = JSON.parse(localStorage.getItem(VOICE_REPORT_KEY) || '[]');
      raw.push(entry);
      localStorage.setItem(VOICE_REPORT_KEY, JSON.stringify(raw.slice(-50)));
    } catch (e) {}
    if (window.FirebaseSync && window.FirebaseSync.reportPlayer) {
      try { window.FirebaseSync.reportPlayer(entry); } catch (e) {}
    }
    closeReport();
    showToast(dict().voiceReportSent || 'Denúncia enviada para análise.');
  }

  function destroy() {
    state.micOn = false;
    state.oppMuted = false;
    state.makingOffer = false;
    state.ignoreOffer = false;
    state.pendingSignals = [];
    if (state.stream) {
      state.stream.getTracks().forEach(t => { try { t.stop(); } catch (e) {} });
      state.stream = null;
    }
    if (state.pc) {
      try { state.pc.close(); } catch (e) {}
      state.pc = null;
    }
    const audio = remoteAudioEl();
    if (audio) {
      try { audio.pause(); } catch (e) {}
      audio.srcObject = null;
      audio.muted = false;
    }
    updateUI();
  }

  function setVisible(show) {
    state.visible = !!show;
    const panel = document.getElementById('voicePanel');
    if (panel) panel.classList.toggle('hidden', !state.visible);
    if (!state.visible) destroy();
    else updateUI();
  }

  return {
    toggleMic, toggleMuteOpponent, sendSignal, onSignalReceived, destroy,
    flushSignals, setVisible, openReport, closeReport, confirmReport, updateUI,
    getLevels, isMicOn,
    get micOn() { return state.micOn; },
    get oppMuted() { return state.oppMuted; },
    get visible() { return state.visible; },
    get signalQueue() { return state.pendingSignals.length; },
    get transport() { return state.transport; },
    set transport(fn) { state.transport = typeof fn === 'function' ? fn : null; }
  };
})();
window.VoiceChat = VoiceChat;

async function pasteInto(id, after) {
  try {
    const text = await navigator.clipboard.readText();
    const el = document.getElementById(id);
    if (el && text) el.value = text.trim();
  } catch (e) {
    const el = document.getElementById(id);
    if (el) el.focus();
  }
  if (after) after();
}

async function shareSignal(id) {
  const el = document.getElementById(id);
  if (!el || !el.value) return;
  const text = `Blast Royale\n${el.value}`;
  if (navigator.share) {
    try { await navigator.share({ title: 'Blast Royale', text }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  copyFrom(id);
}

function netStartHostMatch() {
  if (net.started) return;
  hideCountdownOverlay();
  net.started = true; net.role = 'host'; match.netRole = 'host';
  match.myControl = 'p1'; match.localControls = ['p1'];
  UI.startScreen.classList.add('hidden'); UI.hud.classList.remove('hidden');
  netResetRoundState();
  net.lastReceive = performance.now();
  initArena(false, onlineModeId(netServer.capacity), selectedMap);
  match.netRole = 'host'; match.myControl = 'p1'; match.localControls = ['p1'];
  match.bracketSlot = netServer.bracketSlot || '';
  match.bracketRival = netServer.bracketRival || '';
  // Entrega o mapa/elenco gerados localmente ao servidor, que assume a
  // simulação e passa a mandar os snapshots para os dois lados.
  netPublishArena();
  netUpdateBadge();
}

function netStartGuestMatch(roleArg) {
  if (net.started) return;
  // Chamado no primeiro snapshot. No rejoin do HOST, ele também adota o estado
  // do servidor (a arena já existe) — por isso o papel é parametrizável.
  const r = (roleArg === 'host') ? 'host' : 'guest';
  hideCountdownOverlay();
  net.started = true; net.role = r; match.netRole = r;
  match.myControl = 'p1'; match.localControls = ['p1'];
  UI.startScreen.classList.add('hidden'); UI.hud.classList.remove('hidden');
  netResetRoundState();
  net.lastReceive = performance.now();
  initArena(false, onlineModeId(netServer.capacity), selectedMap);
  match.netRole = r; match.myControl = 'p1'; match.localControls = ['p1'];
  match.bracketSlot = netServer.bracketSlot || '';
  match.bracketRival = netServer.bracketRival || '';
  netUpdateBadge();
}

// Zera tudo que é específico de uma partida (menos a conexão em si),
// para a revanche começar limpa dos dois lados.
function netResetRoundState() {
  net.sendAccum = 0; net.inputAccum = 0; net.pingAccum = 0; net.ping = 0;
  net.seenExplosions.clear();
  net.gridSentRev = -1; net.lastGridRev = -1;
  net.feed = []; net.feedSeq = 0; net.feedSentSeq = 0;
  net.pickupSeq = 0; net.pickupQueue = []; net.pickupSentSeq = 0; net.lastPickupSeq = 0;
  net.pending = {};
  net.inputSeq = 0; net.inputHistory = [];
  net.ghosts = []; net.seenBombIds = new Set(); net.ghostSeq = 0;
  net.rttHist = []; net.snapTimes = []; net.frameTimes = []; net.inputTimes = [];
  net.netLog = []; net.netLogAt = 0;
  net.corrErr = 0; net.corrMax = 0;
  net.helloArenaSent = false;
  net.rematchPending = false;
  // Lobby: nova partida/rodada volta a exigir PRONTO.
  netServer.ready = false;
  net.hold = false;
  net.dropped = false;
  clearTimeout(net.rematchTimer); net.rematchTimer = null;
  clearInterval(netGraceInterval); netGraceInterval = null;
  net.graceDeadline = 0;
  netShowReconnect(false);
  const label = UI.btnPlayAgain && UI.btnPlayAgain.querySelector('span');
  if (label) label.textContent = I18N[currentLang].rematchBtn;
}

function netUpdateBadge() {
  const el = document.getElementById('netBadge');
  if (el) {
    const online = !!match.netRole && !match.demoMode;
    const sig = online ? (net.hold ? 'hold' : (!net.connected ? 'offline' : (net.relay ? 'relay' : (match.netRole || 'host')))) : 'lobby';
    if (net.badgeSig !== sig) {
      net.badgeSig = sig;
      el.style.display = online ? 'block' : 'none';
      if (online) {
        if (net.hold) {
          el.textContent = '🌐 ⏳';
          el.className = 'text-[9px] font-display font-bold text-amber-300 bg-slate-950/85 border border-amber-500/50 px-2 py-0.5 rounded-lg text-center';
        } else if (!net.connected) {
          el.textContent = '🌐 OFFLINE';
          el.className = 'text-[9px] font-display font-bold bg-slate-950/85 border px-2 py-0.5 rounded-lg text-center text-rose-300 border-rose-500/50';
        } else if (net.relay) {
          el.textContent = '🖥️ ONLINE';
          el.title = (I18N[currentLang] || {}).netRelay || 'servidor';
          el.className = 'text-[9px] font-display font-bold bg-slate-950/85 border px-2 py-0.5 rounded-lg text-center text-amber-300 border-amber-500/50';
        } else {
          el.textContent = '🖥️ ONLINE';
          el.className = 'text-[9px] font-display font-bold bg-slate-950/85 border px-2 py-0.5 rounded-lg text-center text-cyan-300 border-cyan-500/40';
        }
      }
    }
  }
  netUpdatePing();
}

function netUpdatePing() {
  const el = document.getElementById('netPing');
  if (!el) return;
  netBindDiag();
  const show = !!match.netRole && !match.demoMode && net.started && net.connected;
  const ms = net.ping ? Math.min(999, Math.round(net.ping)) : 0;
  // netUpdateBadge roda a 30 Hz: só toca no DOM quando o valor muda.
  const sig = `${show ? 1 : 0}:${ms}`;
  if (net.pingSig !== sig) {
    net.pingSig = sig;
    el.classList.toggle('hidden', !show);
    if (show) {
      const base = 'text-[9px] font-display font-bold bg-slate-950/85 border px-2 py-0.5 rounded-lg text-center ';
      if (!ms) {
        el.textContent = '📶 -- ms';
        el.className = base + 'text-slate-400 border-slate-700/60';
      } else {
        const tone = ms < 70 ? 'text-emerald-300 border-emerald-500/40' : ms < 150 ? 'text-cyan-300 border-cyan-500/40' : 'text-amber-300 border-amber-500/40';
        el.textContent = `📶 ${ms} ms`;
        el.className = base + tone;
      }
    }
  }
  if (net.diagEl && !net.diagEl.classList.contains('hidden')) {
    const t = performance.now();
    if (t - net.diagAt > 250) { net.diagAt = t; netRenderDiag(); }
  }
}

/* Cria o painel (uma vez) e liga o toque no 📶 para abrir/fechar. */
function netBindDiag() {
  if (net.diagBound) return;
  net.diagBound = true;
  const toggle = (ev) => { if (ev) { ev.preventDefault(); ev.stopPropagation(); } netToggleDiag(); };
  document.querySelectorAll('#netPing').forEach(el => {
    el.style.cursor = 'pointer';
    el.addEventListener('click', toggle);
  });
  document.addEventListener('click', (ev) => {
    const el = net.diagEl;
    if (!el || el.classList.contains('hidden')) return;
    if (el.contains(ev.target)) return;
  }, true);
}

function netToggleDiag() {
  if (!net.diagEl) {
    const d = document.createElement('div');
    d.id = 'netDiagPanel';
    d.style.cssText = [
      'position:fixed', 'z-index:99999', 'top:64px', 'right:8px', 'max-width:240px',
      'padding:8px 10px', 'border-radius:10px', 'font:11px/1.45 ui-monospace,monospace',
      'color:#e2e8f0', 'background:rgba(2,6,23,0.94)', 'border:1px solid rgba(34,211,238,0.45)',
      'box-shadow:0 6px 20px rgba(0,0,0,0.55)', 'pointer-events:auto'
    ].join(';');
    d.addEventListener('click', (ev) => { ev.stopPropagation(); });
    const txt = document.createElement('div');
    txt.id = 'netDiagText';
    txt.style.cssText = 'white-space:pre;';
    d.appendChild(txt);
    const btn = document.createElement('button');
    btn.id = 'netDiagCopy';
    btn.type = 'button';
    btn.textContent = '📋 copiar diagnóstico';
    btn.style.cssText = 'margin-top:6px;width:100%;padding:5px;border-radius:6px;border:1px solid rgba(34,211,238,0.5);background:rgba(34,211,238,0.15);color:#67e8f9;font:bold 10px ui-monospace,monospace;cursor:pointer;';
    btn.addEventListener('click', (ev) => { ev.stopPropagation(); netCopyDiag(); });
    d.appendChild(btn);
    document.body.appendChild(d);
    net.diagEl = d;
  }
  net.diagEl.classList.toggle('hidden');
  if (!net.diagEl.classList.contains('hidden')) { net.corrMax = 0; netRenderDiag(); }
}

/* Monta um texto com as métricas + a "caixa preta" (posições/erro dos últimos
   segundos) e copia para a área de transferência. O jogador cola e manda. */
function netCopyDiag() {
  const lines = [];
  lines.push('BLAST DIAG v' + CLIENT_BUILD + ' role=' + (match.netRole || '-') + ' relay=' + (net.relay ? 1 : 0));
  lines.push('ping=' + Math.round(net.ping || 0) + ' rttHist=' + net.rttHist.slice(-15).map(x => Math.round(x)).join(','));
  lines.push('fps=' + (net.fps || 0) + ' adv=' + NET_INTERP_MS + ' build=' + CLIENT_BUILD);
  const gaps = [];
  for (let i = 1; i < net.snapTimes.length; i++) gaps.push(Math.round(net.snapTimes[i] - net.snapTimes[i - 1]));
  lines.push('snapGaps=' + gaps.slice(-25).join(','));
  const fgaps = [];
  for (let i = 1; i < net.frameTimes.length; i++) fgaps.push(Math.round(net.frameTimes[i]));
  lines.push('frameMs(last20)=' + fgaps.slice(-20).join(','));
  lines.push('--- log t,x,y,err,sx,sy,rx,ry (20/s) ---');
  (net.netLog || []).forEach(s => lines.push([s.t, s.x, s.y, s.e, s.sx, s.sy, s.rx, s.ry].join(',')));
  const text = lines.join('\n');
  const ok = () => showToast('✅ Diagnóstico copiado! É só colar e me mandar.');
  const fallback = () => {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); ok(); } catch (e) { showToast('Copie do console (F12).'); }
    ta.remove();
  };
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok).catch(fallback);
    else fallback();
  } catch (e) { fallback(); }
  console.log(text);
}

function netRenderDiag() {
  const d = net.diagEl;
  if (!d) return;
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
  const rtt = net.rttHist.slice(-20);
  const rttAvg = avg(rtt);
  let jit = 0;
  if (rtt.length > 1) {
    for (let i = 1; i < rtt.length; i++) jit += Math.abs(rtt[i] - rtt[i - 1]);
    jit /= (rtt.length - 1);
  }
  const now = performance.now();
  const recent = net.snapTimes.filter(t => now - t < 2000);
  const snapRate = recent.length / 2;
  let snapGapMax = 0, snapGapAvg = 0;
  if (recent.length > 1) {
    for (let i = 1; i < recent.length; i++) {
      const g = recent[i] - recent[i - 1];
      if (g > snapGapMax) snapGapMax = g;
      snapGapAvg += g;
    }
    snapGapAvg /= (recent.length - 1);
  }
  const frames = net.frameTimes.slice(-120).sort((a, b) => a - b);
  const frameP95 = frames.length ? frames[Math.floor(frames.length * 0.95)] : 0;
  const inpRate = net.inputTimes.filter(t => now - t < 1000).length;
  const ms = Math.round(net.ping || rttAvg || 0);
  // Velocidade AO VIVO do próprio lutador (px/s), da última amostra da caixa
  // preta. Normal ~118–150; se pular pra 220+ é o "dispara".
  let vel = 0;
  const lg = net.netLog || [];
  if (lg.length >= 2) {
    const a = lg[lg.length - 2], b = lg[lg.length - 1];
    const sdt = (b.t - a.t) / 1000;
    if (sdt > 0) vel = Math.round(Math.hypot(b.x - a.x, b.y - a.y) / sdt);
  }
  const txtEl = document.getElementById('netDiagText') || d;
  txtEl.textContent =
`📶 DIAGNÓSTICO  v${CLIENT_BUILD}
ping ${ms} ms  (mín ${rtt.length ? Math.round(Math.min(...rtt)) : 0} / máx ${rtt.length ? Math.round(Math.max(...rtt)) : 0})
jitter ${Math.round(jit)} ms  ·  adv ${NET_INTERP_MS} ms
snapshots ${snapRate.toFixed(1)}/s  gap ${Math.round(snapGapAvg)} ms
pior gap ${Math.round(snapGapMax)} ms
fps ${net.fps || 0}  p95 ${Math.round(frameP95)} ms
▶ velocidade ${vel} px/s   (normal ~120)
inputs ${inpRate}/s
correção ${Math.round(net.corrErr)} px  pico ${Math.round(net.corrMax)} px
papel ${match.netRole || '-'}  ${net.relay ? 'relay' : 'ws'}`;
}

function netStartRematch() {
  if (net.role !== 'host') return;
  // Sem conexão não há revanche possível: volta ao lobby em vez de
  // deixar o botão "morto" sem feedback.
  if (!net.connected) { netLeaveRoom(); return; }
  netResetRoundState();
  UI.endModal.classList.add('hidden');
  match.ended = false; match.paused = false;
  initArena(false, onlineModeId(netServer.capacity), match.mapId);
  netPublishArena();
  netUpdateBadge();
}

function netGuestRematch() {
  netResetRoundState();
  UI.endModal.classList.add('hidden');
  netShowReconnect(false);
  net.hold = false; net.connected = true;
  match.ended = false; match.paused = false; match.running = true;
  match.humanRank = 12; match.lastDeath = null; match.hitFlash = 0;
  wakeLockSync();
  match.humanSurvived = null; match.elapsedTime = 0;
  bombs = []; explosions = []; powerups = []; particles = []; floatingLabels = [];
  cryoTiles = new Map(); activeAirdrop = null; smokeZones = [];
  if (UI.killFeed) UI.killFeed.innerHTML = '';
  if (UI.stormBanner) UI.stormBanner.classList.add('hidden');
  if (UI.airdropBanner) UI.airdropBanner.classList.add('hidden');
  netUpdateBadge();
  net.reviveCounts = {};
}

function netOnRematchRequest() {
  if (net.role !== 'host' || !net.started) return;
  if (!net.connected || net.hold) return;
  if (match.ended) netStartRematch();
}

function netQueuePickup(fighter, type) {
  if (net.role !== 'host' || !fighter || !POWERUP_TYPES[type]) return;
  net.pickupSeq++;
  net.pickupQueue.push({
    sq: net.pickupSeq, ty: type,
    x: Math.round(fighter.x * 10) / 10,
    y: Math.round(fighter.y * 10) / 10,
    d: fighter.device
  });
  if (net.pickupQueue.length > 60) net.pickupQueue.shift();
}

function netQueueAction(action) {
  net.pending[action] = true;
  // A bomba NÃO é mais prevista localmente ("fantasma"). O fantasma era posto
  // na célula PREVISTA do cliente, que às vezes caía numa célula diferente da
  // do servidor (a bomba "aparecia num lugar e ia para outro"), e trocava a
  // skin. Agora a bomba aparece só quando o servidor confirma: sempre na
  // célula certa e com a skin certa. O atraso (~30 ms) é imperceptível.
}

/* Cria uma bomba "fantasma" na célula prevista do jogador local. Ela entra
   na lista normal de bombas (colide, renderiza e pisca), mas é removida assim
   que o servidor confirma a bomba real. Se o servidor recusar (limite de
   bombas), o fantasma some sozinho após GHOST_BOMB_MS. */
const GHOST_BOMB_MS = 1200;
function netPredictBomb() {
  if ((net.role !== 'guest' && net.role !== 'host') || match.demoMode) return;
  if (!match.running || match.ended || net.hold || net.dropped) return;
  const h = getHuman();
  if (!h || !h.alive) return;
  if (bombs.length > 70) return;
  const { c, r } = worldToGrid(h.x, h.y);
  if (!inBounds(c, r)) return;
  const tile = grid[r][c];
  if (tile !== CELL.FLOOR && tile !== CELL.BUSH) return;
  if (bombs.some(b => !b.exploded && b.c === c && b.r === r)) return;
  const mine = bombs.filter(b => !b.ghost && b.ownerId === h.id).length;
  if (mine >= h.maxBombs) return;
  net.ghostSeq = (net.ghostSeq || 0) + 1;
  const ghost = {
    id: 'G_' + net.ghostSeq, type: 'NORMAL', ghost: true,
    x: (c + 0.5) * TILE_SIZE, y: (r + 0.5) * TILE_SIZE, c, r,
    ownerId: h.id, range: h.bombRange,
    skinId: h.bombSkinId || 'classic',
    fuse: 2.35, bornAt: performance.now(), vx: 0, vy: 0,
    passThroughPlayers: new Set(), exploded: false, seed: Math.random() * 10
  };
  bombs.push(ghost);
  net.ghosts = net.ghosts || [];
  net.ghosts.push(ghost);
  SFX.playPlaceBomb();
  haptic(12);
}

function netOnRemoteInput(msg) {
  if (match.netRole !== 'host' || match.demoMode) return;
  // Cada convidado envia o próprio slot (si); aplica no dispositivo correspondente.
  const si = (msg.si != null) ? msg.si : 1;
  const f = fighters.find(x => x.device === deviceOfIndex(si));
  if (!f) return;
  f.netInX = clamp(Number(msg.x) || 0, -1, 1);
  f.netInY = clamp(Number(msg.y) || 0, -1, 1);
  f.netInTime = nowT;
  if (msg.b) performAction(f, 'bomb');
  if (msg.d) performAction(f, 'dash');
  if (msg.q) performAction(f, 'tactical');
  if (msg.c) performAction(f, 'cycle');
}

function netOnHello(msg) {
  if (match.netRole !== 'host' || !msg.n) return;
  const si = (msg.si != null) ? msg.si : 1;
  const f = fighters.find(x => x.device === deviceOfIndex(si));
  if (!f) return;
  f.name = String(msg.n).slice(0, 14);
  // Cosméticos do convidado: a aura/rastro dele é desenhada no host e
  // chega de volta pelo snapshot para os dois lados verem igual.
  if (msg.cs && cosmeticCatalog('skins').some(s => s.id === msg.cs)) f.cosmeticSkin = msg.cs;
  if (msg.tr && cosmeticCatalog('trails').some(t => t.id === msg.tr)) f.trailId = msg.tr;
  if (msg.xs && cosmeticCatalog('explosions').some(x => x.id === msg.xs)) f.explosionSkin = msg.xs;
  if (msg.av) f.avatar = String(msg.av).slice(0, 8);
  if (msg.cid) f.characterId = String(msg.cid).slice(0, 12);
}

function netFeedEvent(killer, victim, mode) {
  if (net.role !== 'host') return;
  net.feedSeq++;
  net.feed = net.feed || [];
  net.feed.push({ sq: net.feedSeq, k: killer ? killer.name : '', kc: killer ? killer.color : '', v: victim ? victim.name : '', vc: victim ? victim.color : '', m: mode });
  if (net.feed.length > 40) net.feed.shift();
}

/* Estado inicial da arena: o host gera o mapa no navegador (os 9 geradores
   são client-side), manda uma vez e o servidor assume daí em diante. */
function netBuildArenaInit() {
  const cfg = MODE_CONFIG[match.mode] || {};
  net.arenaRev = (net.arenaRev || 0) + 1;
  // Nomes/avatares oficiais vêm da sala (o hello do convidado pode ter
  // chegado antes de initArena recriar os lutadores e seria perdido).
  const members = (netServer.peers && Array.isArray(netServer.peers.members))
    ? netServer.peers.members : [];
  return {
    t: 'init',
    rv: net.arenaRev,
    size: GRID_SIZE,
    grid,
    map: match.mapId,
    mode: match.mode,
    sr: match.safeRing,
    si: match.stormInterval,
    st: match.stormTimer,
    wd: match.warningDuration,
    at: match.airdropTimer,
    tm: cfg.teamMode ? 1 : 0,
    hz: (match.theme && match.theme.hazard) || '',
    safe: Array.from(safeSpawnSet),
    portals: portals.map(p => ({ id: p.id, pairId: p.pairId, c: p.c, r: p.r, color: p.color })),
    fighters: fighters.map((f, idx) => {
      const mem = members.find(m => m && m.index === idx && m.present) || null;
      // Assento vazio + "Completar com Bots": vira um bot autoritativo.
      if (!mem && netServer.botFill) {
        const prof = (typeof BOT_PROFILES !== 'undefined') ? BOT_PROFILES[idx % BOT_PROFILES.length] : { name: 'Bot', color: '#94a3b8', visor: '#e2e8f0' };
        const chr = (typeof CHARACTERS !== 'undefined') ? CHARACTERS[idx % CHARACTERS.length] : { id: 'kuro' };
        return {
          i: f.id, d: 'bot' + (idx + 1),
          n: String(prof.name || 'Bot').slice(0, 15), c: prof.color, v: prof.visor, tm: f.team,
          x: Math.round(f.x * 10) / 10, y: Math.round(f.y * 10) / 10,
          hp: f.hp, mhp: f.maxHp, mb: f.maxBombs, br: f.bombRange, sl: f.speedLevel,
          tt: 'SHOCK', ta: [1, 0, 0, 0],
          ck: 0, sh: 0,
          cs: chr.id + '_default', tr: 'none', xs: 'classic', bs: 'classic',
          cid: chr.id, av: '🤖'
        };
      }
      return {
        i: f.id, d: f.device,
        n: (mem && mem.name) ? String(mem.name).slice(0, 15) : f.name,
        c: f.color, v: f.visor, tm: f.team,
        x: Math.round(f.x * 10) / 10, y: Math.round(f.y * 10) / 10,
        hp: f.hp, mhp: f.maxHp, mb: f.maxBombs, br: f.bombRange, sl: f.speedLevel,
        tt: f.tacticalType,
        ta: [f.tacticalAmmo.SHOCK, f.tacticalAmmo.CRYO, f.tacticalAmmo.C4, f.tacticalAmmo.SMOKE],
        ck: f.canKick ? 1 : 0, sh: f.shield ? 1 : 0,
        cs: f.cosmeticSkin || '', tr: f.trailId || 'none',
        xs: f.explosionSkin || 'classic',
        bs: f.bombSkinId || 'classic',
        cid: f.characterId || (typeof fighterCharacter === 'function' ? fighterCharacter(f).id : getMyCharacterId()),
        av: (mem && mem.av) ? String(mem.av).slice(0, 8) : (f.avatar || '')
      };
    })
  };
}

function netPublishArena() {
  if (net.role !== 'host') return;
  net.authority = 'server';
  const payload = netBuildArenaInit();
  if (netSend(payload)) return;
  // A conexão pode estar abrindo justo agora; tenta por alguns segundos.
  let tries = 0;
  const retry = () => {
    if (net.closing || net.dropped) return;
    if (netSend(payload)) return;
    if (++tries < 40) setTimeout(retry, 150);
  };
  setTimeout(retry, 150);
}

function netBuildSnapshot() {
  const alive = fighters.filter(f => f.alive);
  const winner = alive.length === 1 ? alive[0] : null;
  const snap = {
    t: 's', tm: Math.round(match.elapsedTime * 100) / 100,
    run: match.running ? 1 : 0, e: match.ended ? 1 : 0, mp: match.mapId, mm: match.mode,
    w: winner ? (winner.team || 1) : 0,
    sr: match.safeRing, st: Math.round(match.stormTimer * 10) / 10,
    sw: match.stormWarning ? 1 : 0,
    ad: activeAirdrop ? { c: activeAirdrop.c, r: activeAirdrop.r, timer: Math.round(activeAirdrop.timer * 10) / 10, landed: !!activeAirdrop.landed } : null,
    f: fighters.map(f => ({ i: f.id, d: f.device, n: f.name, c: f.color, v: f.visor, tm: f.team, x: Math.round(f.x * 10) / 10, y: Math.round(f.y * 10) / 10, a: Math.round(f.facingAngle * 100) / 100, hp: f.hp, mhp: f.maxHp, sh: f.shield ? 1 : 0, ck: f.canKick ? 1 : 0, ib: f.inBush ? 1 : 0, al: f.alive ? 1 : 0, dn: f.downed ? 1 : 0, rv: Math.round((f.reviveBar || 0) * 10) / 10, k: f.kills, tt: f.tacticalType, ta: [f.tacticalAmmo.SHOCK, f.tacticalAmmo.CRYO, f.tacticalAmmo.C4, f.tacticalAmmo.SMOKE], mb: f.maxBombs, br: f.bombRange, sl: f.speedLevel, dc: Math.round(f.dashCooldown * 100) / 100, dm: f.dashCooldownMax, it: Math.round(f.invulnTimer * 100) / 100, cs: f.cosmeticSkin || '', tr: f.trailId || 'none', xs: f.explosionSkin || 'classic', cid: f.characterId || 'kuro', sv: f.voltShield ? 1 : 0, rt: f.phantomTimer > 0 ? 1 : 0, pc: Math.round((f.powerCooldown || 0) * 100) / 100, pm: f.powerCooldownMax || 0, rc: f.rexBombCounter || 0, db: f.doubleBombs || 0, av: f.avatar || '', rk: f.cosmeticSkin ? rarityTier(cosmeticRarity('skins', f.cosmeticSkin)) : 0 })),
    b: bombs.filter(b => !b.exploded).map(b => ({ i: b.id, t: b.type, x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 10) / 10, c: b.c, r: b.r, s: Math.round(b.seed * 100) / 100, f: Math.round(b.fuse * 100) / 100, sk: b.skinId || 'classic', hvy: b.isHeavy ? 1 : 0 })),
    x: explosions.map(ex => ({ i: ex.id, t: ex.type, x: Math.round(ex.x * 10) / 10, y: Math.round(ex.y * 10) / 10, cells: ex.cells, rad: ex.radius || 0, col: ex.color, ct: ex.center, rt: ex.tier || 0, tm: Math.round(ex.timer * 100) / 100, mt: ex.maxTimer })),
    p: powerups.map(pu => ({ t: pu.type, x: Math.round(pu.x * 10) / 10, y: Math.round(pu.y * 10) / 10, b: Math.round(pu.bobPhase * 100) / 100 })),
    // Efeito visual do gelo também precisa chegar ao convidado.
    cy: Array.from(cryoTiles.entries()).map(([k, v]) => [k, Math.round(v * 10) / 10]),
    sm: smokeZones.map(z => ({ i: z.id, x: Math.round(z.x * 10) / 10, y: Math.round(z.y * 10) / 10, r: z.radius, l: Math.round(Math.max(0, z.until - match.elapsedTime) * 10) / 10, o: z.ownerId || '', tm: z.teamId || 0 }))
  };
  if (gridRev !== net.gridSentRev) { snap.g = grid; snap.gv = gridRev; net.gridSentRev = gridRev; }
  if (net.feed && net.feed.length) {
    const fresh = net.feed.filter(ev => ev.sq > net.feedSentSeq);
    if (fresh.length) { snap.kf = fresh; net.feedSentSeq = fresh[fresh.length - 1].sq; }
  }
  if (net.pickupQueue.length) {
    const fresh = net.pickupQueue.filter(ev => ev.sq > net.pickupSentSeq);
    if (fresh.length) { snap.pk = fresh; net.pickupSentSeq = fresh[fresh.length - 1].sq; }
  }
  return snap;
}

function netHostSend(dt) {
  if (net.role !== 'host' || !net.started || !netCanSend()) return;
  if (net.hold || net.dropped) return;
  net.sendAccum += dt;
  // Depois do fim da partida o placar não muda: 1 snapshot por segundo
  // mantém a revanche/estado vivo sem continuar transmitindo 30 Hz à toa.
  if (net.sendAccum < (match.ended ? 1 : 0.033)) return;
  net.sendAccum = 0;
  // Evita acumular snapshots na fila quando a conexão está lenta.
  if (!net.relay && net.dc && net.dc.bufferedAmount > 96 * 1024) return;
  netSend(netBuildSnapshot());
}

function netApplySnapshot(s) {
  if (net.role !== 'guest' && net.role !== 'host') return;
  if (net.dropped) return;
  net.snapTimes.push(performance.now());
  if (net.snapTimes.length > 120) net.snapTimes.shift();
  // Ignora snapshots da arena anterior (ex.: o último `e:1` chegando depois
  // que o host já pediu revanche) para a partida nova não encerrar na hora.
  if (net.role === 'host' && s.rv && net.arenaRev && s.rv !== net.arenaRev) return;
  // O snapshot agora vem do SERVIDOR, não do host. Os dois lados aplicam o
  // mesmo estado; só o convidado arma a partida na primeira chegada.
  if (!net.started) {
    if (net.role === 'guest') netStartGuestMatch('guest');
    else if (net.rejoined) netStartGuestMatch('host');
    else return;
  }
  // CONTAGEM AUTORITATIVA: snapshots trazem rs/cd. Enquanto countdown,
  // controles ficam travados e o número grande acompanha o servidor.
  if (typeof s.cd === 'number') {
    if (s.rs === 'countdown' || s.cd > 0) {
      match.serverCounting = true;
      if (!match.controlsLocked) lockMatchControls(true);
      setCountdownDisplay(Math.max(1, s.cd | 0));
    } else if (match.serverCounting) {
      match.serverCounting = false;
      lockMatchControls(false);
      setCountdownDisplay(0);
    }
  } else if (match.controlsLocked && !match.localCountdownEndsAt) {
    // Servidor antigo (sem countdown): libera no primeiro snapshot.
    lockMatchControls(false);
  }
  if (net.role === 'guest' && !net.helloArenaSent) {
    net.helloArenaSent = true;
    const fallback = (I18N[currentLang] || {}).nickFallback || 'JOGADOR';
    const name = (GameState.state.profile.nick || fallback).trim().slice(0, 15) || fallback;
    netSend({
      t: 'hi', si: netServer.playerIndex,
      n: name,
      cs: GameState.state.skins.equipped,
      tr: GameState.state.cosmetics.trails.equipped,
      xs: GameState.state.cosmetics.explosions.equipped,
      bs: GameState.state.bombs.equipped,
      cid: getMyCharacterId(),
      av: GameState.state.profile.avatar
    });
  }
  // Adota o modo de time online (1v1/2v2/3v3) que o servidor está simulando.
  if (s.mm && MODE_CONFIG[s.mm]) match.mode = s.mm;
  if (s.e && !match.ended) {
    // `isOnlineMode` NÃO é o mesmo que "modo de time": no 1v1 online (ONLINE)
    // o fim deve usar o texto normal, não os rótulos de TIME. E winner 0 = KO
    // duplo → empate.
    const endCfg = MODE_CONFIG[match.mode];
    endMatch(netServer.team === s.w, !!(endCfg && endCfg.teamMode), { draw: !s.w });
    return;
  }
  if (!s.e && match.ended && net.role === 'guest') netGuestRematch();
  if (s.mp && s.mp !== match.mapId && MAPS.some(m => m.id === s.mp)) {
    // O convidado precisa usar o mesmo mapa/tema escolhido pelo host.
    match.mapId = s.mp;
    match.theme = getMap(s.mp);
    markGridDirty();
  }
  match.elapsedTime = s.tm || 0;
  match.safeRing = typeof s.sr === 'number' ? s.sr : match.safeRing;
  match.stormTimer = typeof s.st === 'number' ? s.st : match.stormTimer;
  match.stormWarning = !!s.sw;
  activeAirdrop = s.ad || null;
  if (match.stormWarning) UI.stormBanner.classList.remove('hidden'); else UI.stormBanner.classList.add('hidden');
  if (activeAirdrop && !activeAirdrop.landed) UI.airdropBanner.classList.remove('hidden'); else UI.airdropBanner.classList.add('hidden');
  if (s.g && s.gv !== net.lastGridRev) { grid = s.g; net.lastGridRev = s.gv; }
  if (Array.isArray(s.cy)) cryoTiles = new Map(s.cy.map(([k, v]) => [k, v]));
  if (Array.isArray(s.sm)) smokeZones = s.sm.map(z => ({ id: z.i, x: z.x, y: z.y, radius: z.r, until: match.elapsedTime + (Number(z.l) || 0), ownerId: z.o || '', teamId: z.tm || 0 }));
  const humanRef = getHuman();
  const prevHp = humanRef ? humanRef.hp : null;
  const localId = humanRef ? humanRef.id : null;
  const prev = new Map(fighters.map(f => [f.id, f]));
  fighters = (s.f || []).map(d => {
    let f = prev.get(d.i);
    if (!f) { f = makeFighter(0, { c: 1, r: 1 }, d.n, d.c, d.v, d.d, d.tm); f.id = d.i; f.x = d.x; f.y = d.y; }
    f.device = d.d; f.isHuman = isHumanDevice(d.d) && !d.bt; f.isBot = !!d.bt;
    f.name = d.n; f.color = d.c; f.visor = d.v; f.team = d.tm || 0;
    f.netX = d.x; f.netY = d.y; f.facingAngle = d.a;
    f.netAck = Number(d.q) || 0;
    // Buffer de posições do adversário: o render interpola no passado para o
    // movimento ficar liso mesmo com jitter (padrão de jogos online).
    if (d.i !== localId) {
      f.netHist = f.netHist || [];
      const stm = Number(s.tm) || 0;
      const nowMs = performance.now();
      const last = f.netHist[f.netHist.length - 1];
      // Nova rodada/partida: o relógio do servidor volta, então zera o buffer.
      if (last && stm && stm + 0.5 < last.tm) { f.netHist.length = 0; f.netTm = undefined; f.netJit = 0; f.lastNetVel = null; f.netOffX = 0; f.netOffY = 0; }
      // Jitter de chegada: quanto o intervalo entre snapshots foge dos 33 ms.
      // Serve para aumentar o buffer do adversário em rede instável.
      if (last) {
        const gap = nowMs - last.t;
        const err = Math.abs(gap - 20);
        f.netJit = f.netJit ? (f.netJit * 0.85 + err * 0.15) : err;
      }
      f.netHist.push({ t: nowMs, tm: stm, x: d.x, y: d.y });
      if (f.netHist.length > 60) f.netHist.shift();
      // Inicializa/corrige o relógio de interpolação no primeiro snapshot válido
      // ou se ele ficou dessincronizado (ex.: primeiro snapshot com tm muito baixo).
      if (stm > 0 && (!f.netTm || f.netTm < 0 || Math.abs(f.netTm - stm) > 1)) {
        f.netTm = stm - NET_INTERP_MS / 1000;
      }
    }
    f.hp = d.hp; f.maxHp = d.mhp; f.shield = !!d.sh; f.inBush = !!d.ib; f.alive = !!d.al; f.downed = !!d.dn; f.reviveBar = Number(d.rv) || 0;
    f.dying = !!d.dy; f.dyingTime = Number(d.dyt) || 0;
    if (d.cid) f.characterId = d.cid; f.voltShield = !!d.sv; f.phantomActive = !!d.rt;
    f.powerCooldown = Number(d.pc) || 0;
    f.powerCooldownMax = Number(d.pm) || 0;
    f.rexBombCounter = Number(d.rc) || 0;
    f.doubleBombs = Number(d.db) || 0;
    f.kills = d.k; f.tacticalType = d.tt;
    const ta = Array.isArray(d.ta) ? d.ta : [];
    f.tacticalAmmo = { SHOCK: Number(ta[0]) || 0, CRYO: Number(ta[1]) || 0, C4: Number(ta[2]) || 0, SMOKE: Number(ta[3]) || 0 };
    f.maxBombs = d.mb; f.bombRange = d.br; f.speedLevel = d.sl;
    const remaining = Number(d.dc) || 0;
    // Em hosts antigos, estima a duração pelo maior valor observado nesta recarga.
    f.dashCooldownMax = remaining <= 0 ? 0 : (d.dm || (remaining > f.dashCooldown
      ? Math.max(DASH_CHAIN_DELAY, remaining) : f.dashCooldownMax));
    f.dashCooldown = remaining;
    f.invulnTimer = d.it;
    f.canKick = !!d.ck;
    f.cosmeticSkin = d.cs || null;
    f.trailId = d.tr || 'none';
    f.explosionSkin = d.xs || 'classic';
    if (d.av) f.avatar = String(d.av).slice(0, 8);
    f.cosmeticRank = d.rk || 0;
    return f;
  });
  // Juice online: números de dano e hit-stop a partir da QUEDA de HP no snapshot.
  for (const f of fighters) {
    const old = prev.get(f.id);
    if (!old) continue;
    if (old.alive && f.alive && typeof old.hp === 'number' && f.hp < old.hp) {
      const dmg = old.hp - f.hp;
      if (dmg > 0) {
        addFloatingLabel('-' + dmg, f.x, f.y - 22, f === humanRef ? '#fca5a5' : '#fda4af');
        if (f === humanRef) match.hitStop = 0.06;
      }
    }
    if (old.alive && !f.alive) match.hitStop = Math.max(match.hitStop, 0.09);
  }
  if (humanRef && prevHp != null && humanRef.alive && humanRef.hp < prevHp) match.hitFlash = 0.45;
  // Contador de vivos autoritativo (vem até para espectadores eliminados).
  match.aliveCount = typeof s.aliveCount === 'number' ? s.aliveCount : fighters.filter(f => f.alive).length;
  match.totalPlayers = typeof s.totalPlayers === 'number' ? s.totalPlayers : fighters.length;
  // Evento completo de eliminação vindo do servidor (uma vez por morte).
  if (Array.isArray(s.el) && typeof startEliminationSequence === 'function') {
    s.el.forEach(ev => {
      if (!ev) return;
      if (localId && ev.victimId === localId) startEliminationSequence(ev);
    });
  }
  // Reconciliação padrão (estilo jogos de tiro): pega a posição confirmada do
  // servidor e reaplica só os inputs que ele ainda não processou.
  netReconcileLocal(getHuman());
  bombs = (s.b || []).map(d => ({ id: d.i, type: d.t, x: d.x, y: d.y, c: d.c, r: d.r, ownerId: d.o || '', range: Number(d.rg) || 2, fuse: d.f, vx: 0, vy: 0, passThroughPlayers: new Set(), exploded: false, seed: d.s, skinId: d.sk || 'classic', isHeavy: !!d.hvy }));
  // Casamento das bombas previstas localmente: quando o servidor confirma uma
  // bomba nova do MEU lutador, descarta um fantasma pendente. Assim o jogador
  // vê a bomba no mesmo instante do toque, e ela não duplica ao chegar o
  // snapshot. Bombas de outro jogador não contam.
  if (!net.seenBombIds) net.seenBombIds = new Set();
  const myIdNow = humanRef ? humanRef.id : null;
  const newMine = bombs.filter(b => b.ownerId && b.ownerId === myIdNow && !net.seenBombIds.has(b.id)).length;
  if (net.ghosts && net.ghosts.length && newMine > 0) {
    net.ghosts.splice(0, Math.min(newMine, net.ghosts.length));
  }
  net.seenBombIds = new Set(bombs.map(b => b.id));
  if (net.ghosts && net.ghosts.length) bombs = bombs.concat(net.ghosts);
  explosions = (s.x || []).map(d => {
    if (!net.seenExplosions.has(d.i)) {
      net.seenExplosions.add(d.i);
      if (d.t === 'cross') SFX.playExplosion(audibilityAt(d.x, d.y));
      else if (d.t === 'shock') SFX.playShockwave();
      else if (d.t === 'cryo') SFX.playCryo();
      if (d.t === 'cross') triggerShake(5, d.x, d.y);
    }
    return { id: d.i, type: d.t, x: d.x, y: d.y, cells: d.cells || [], radius: d.rad, color: d.col, center: d.ct, tier: d.rt || 0, timer: d.tm, maxTimer: d.mt };
  });
  if (net.seenExplosions.size > 300) net.seenExplosions.clear();
  powerups = (s.p || []).map(d => ({ type: d.t, x: d.x, y: d.y, bobPhase: d.b }));
  if (s.kf && s.kf.length) s.kf.forEach(ev => {
    renderKillFeedRow(ev.k, ev.kc, ev.v, ev.vc, ev.m);
    if (ev.m === 'revive' && ev.k) {
      if (!net.reviveCounts) net.reviveCounts = {};
      net.reviveCounts[ev.k] = (net.reviveCounts[ev.k] || 0) + 1;
    }
  });
  // Feedback de coleta de power-up vindo do host: som, partículas e
  // etiqueta flutuante para o convidado ver o que acabou de pegar.
  if (Array.isArray(s.pk)) {
    s.pk.forEach(ev => {
      if (!ev || !(ev.sq > net.lastPickupSeq)) return;
      net.lastPickupSeq = ev.sq;
      const meta = POWERUP_TYPES[ev.ty];
      if (!meta) return;
      spawnParticles(ev.x, ev.y, meta.color, 10, 120, 0.35);
      if (ev.d === (match.netRole === 'guest' ? myOnlineDevice() : 'p1')) {
        SFX.playPickup();
        addFloatingLabel(meta.label, ev.x, ev.y - 26, meta.color);
        haptic(18);
        padRumble(90, 0.3, 0.45, 'p1');
      }
    });
  }
  // HUD de times no convidado: o checkMatchEnd retorna cedo para guest, então
  // os contadores vêm do snapshot (cada lutador tem time e vivo/morto).
  const cfgT = MODE_CONFIG[match.mode];
  if (cfgT && cfgT.teamMode) {
    updateTeamsHUD(
      fighters.filter(x => x.team === 1 && x.alive).length,
      fighters.filter(x => x.team === 2 && x.alive).length
    );
  }
  netUpdateBadge();
}

function updateNetGuest(dt) {
  // Se o host parar de enviar snapshots (rede caiu ou aba em segundo
  // plano), pausa a partida e mostra a tela de reconexão com contagem.
  if (net.started && !match.ended && net.connected && net.lastReceive &&
      performance.now() - net.lastReceive > 3000) {
    netEnterReconnectGrace();
  }
  const human = getHuman();
  // Posição no início do quadro — usada para limitar a velocidade total
  // (previsão + correção) e matar o "dispara do nada".
  const px0 = human ? human.x : 0, py0 = human ? human.y : 0;
  const mv = (human && human.alive && !match.controlsLocked) ? readMoveVector('p1') : { x: 0, y: 0 };
  const moving = Math.abs(mv.x) > 0.01 || Math.abs(mv.y) > 0.01;
  // Passo SUAVIZADO: em 46 fps o intervalo entre quadros oscila (16→33 ms), o
  // que faz o boneco "pular" num quadro e "travar" no outro. Uma média móvel
  // no passo deixa o movimento uniforme mesmo com FPS irregular.
  net.dtS = (net.dtS == null) ? dt : (net.dtS * 0.75 + dt * 0.25);
  const mdt = clamp(net.dtS, 1 / 240, 0.05);
  // PREVISÃO LOCAL: o próprio lutador anda na hora, sem esperar o snapshot
  // (tick + latência). A colisão aqui usa só o grid; bombas ficam para o
  // servidor, senão a previsão trava ao colocar uma bomba no próprio pé.
  if (human && human.alive && moving && !match.ended && !net.hold) {
    const len = Math.hypot(mv.x, mv.y) || 1;
    const spd = fighterSpeed(human);
    netPredictMove(human, (mv.x / len) * spd * mdt, (mv.y / len) * spd * mdt);
    human.facingAngle = Math.atan2(mv.y, mv.x);
  }
  const k = 1 - Math.exp(-16 * dt);
  // Bombas fantasma (previsão local): o pavio anda no cliente e some se o
  // servidor não confirmar a colocação dentro da janela.
  if (net.ghosts && net.ghosts.length) {
    const cut = performance.now() - GHOST_BOMB_MS;
    net.ghosts = net.ghosts.filter(g => {
      if (g.bornAt < cut || g.exploded) {
        const i = bombs.indexOf(g);
        if (i >= 0) bombs.splice(i, 1);
        return false;
      }
      g.fuse = Math.max(0, g.fuse - dt);
      return true;
    });
  }
  for (const f of fighters) {
    if (!f.alive) continue;
    if (f === human) {
      // Correção do atraso de previsão — DEVAGAR. Antes ela somava até 110 px/s
      // ao movimento, então o boneco "disparava do nada" (118 + 110 ≈ 2×).
      // Agora ela anda NO MÁXIMO ~30 px/s enquanto você se move (some no
      // movimento) e até ~90 px/s quando você está parado (aí não incomoda).
      const ox = f.netOffX || 0, oy = f.netOffY || 0;
      if (ox || oy) {
        const frac = 1 - Math.exp(-8 * dt);
        let cx = ox * frac, cy = oy * frac;
        // Limite frouxo aqui: o limite REAL de velocidade é aplicado no fim
        // do quadro (não deixa o boneco passar de ~1,5× o próprio passo).
        const maxStep = 140 * dt;
        const cl = Math.hypot(cx, cy);
        if (cl > maxStep && cl > 0) { cx = (cx / cl) * maxStep; cy = (cy / cl) * maxStep; }
        f.x += cx; f.y += cy;
        f.netOffX = ox - cx; f.netOffY = oy - cy;
        if (Math.abs(f.netOffX) < 0.05) f.netOffX = 0;
        if (Math.abs(f.netOffY) < 0.05) f.netOffY = 0;
      }
      // Com número de sequência, a reconciliação já foi feita no snapshot.
      // O caminho antigo (sem ack) continua como reserva para servidor velho.
      if (!(f.netAck > 0)) {
        const ex = f.netX - f.x, ey = f.netY - f.y;
        const err = Math.hypot(ex, ey);
        if (err > 96) { f.x = f.netX; f.y = f.netY; }
        else if (!moving && err > 1) {
          const c = Math.min(err, 120 * dt);
          f.x += (ex / err) * c; f.y += (ey / err) * c;
        }
      }
    } else {
      // ADVERSÁRIO: interpolação por "relógio de snapshot". O instante alvo é
      // derivado do ÚLTIMO snapshot (relógio do servidor) + tempo decorrido
      // desde a chegada, SEMPRE atrás dele — nunca extrapola. Integrar o tempo
      // e deixar o alvo passar do último snapshot fazia o adversário tremer
      // (extrapolava e voltava). Aqui ele fica sempre suave, ~interp ms atrás.
      const hist = f.netHist;
      let done = false;
      if (hist && hist.length >= 2 && hist[hist.length - 1].tm > 0) {
        const lastE = hist[hist.length - 1];
        const latest = lastE.tm;
        const interp = clamp(NET_INTERP_MS + (f.netJit || 0) * 1.6, NET_INTERP_MS, 260) / 1000;
        const sinceArrival = Math.max(0, Math.min((performance.now() - lastE.t) / 1000, 0.5));
        let target = latest - interp + sinceArrival;
        if (target > latest) target = latest;          // nunca à frente do último snapshot
        else if (target < latest - 0.5) target = latest - interp;
        while (hist.length > 2 && hist[1].tm < target - 0.5) hist.shift();
        const s = netSampleHist(hist, target, 'tm');
        if (s) { f.x = s.x; f.y = s.y; done = true; }
        else {
          const last = hist[hist.length - 1];
          const jump = Math.hypot(last.x - f.x, last.y - f.y);
          if (jump > 260) { f.x = last.x; f.y = last.y; }
          else {
            f.x += (last.x - f.x) * Math.min(0.4, k);
            f.y += (last.y - f.y) * Math.min(0.4, k);
          }
        }
      }
      // Fallback: se a interpolação não rodou, aproxima da posição autoritativa.
      if (!done) {
        f.x += (f.netX - f.x) * Math.min(0.3, k);
        f.y += (f.netY - f.y) * Math.min(0.3, k);
      }
    }
  }
  for (let i = explosions.length - 1; i >= 0; i--) { explosions[i].timer -= dt; if (explosions[i].timer <= 0) explosions.splice(i, 1); }
  // LIMITE DE VELOCIDADE TOTAL: o boneco não pode andar mais rápido que o
  // próprio passo. A previsão já andou spd*dt; a correção de rede só pode
  // acrescentar ~12% (e, parado, um arrasto leve de ~30 px/s). Isso elimina o
  // "dispara do nada" independentemente da causa do atraso.
  if (human && human.alive) {
    const cap = Math.max(fighterSpeed(human), 30) * dt * 1.5;
    const ddx = human.x - px0, ddy = human.y - py0;
    const dd = Math.hypot(ddx, ddy);
    if (dd > cap && dd > 0) {
      human.x = px0 + (ddx / dd) * cap;
      human.y = py0 + (ddy / dd) * cap;
    }
  }
  // Caixa preta da rede: ~20 amostras/s por ~8 s.
  const tNow = performance.now();
  if (tNow - (net.netLogAt || 0) > 50) {
    net.netLogAt = tNow;
    const hm = human;
    let rem = null;
    for (const f of fighters) { if (f !== hm) { rem = f; break; } }
    net.netLog.push({
      t: Math.round(tNow),
      x: hm ? Math.round(hm.x * 10) / 10 : 0, y: hm ? Math.round(hm.y * 10) / 10 : 0,
      e: Math.round(net.corrErr),
      sx: hm ? Math.round((hm.netX || 0) * 10) / 10 : 0, sy: hm ? Math.round((hm.netY || 0) * 10) / 10 : 0,
      rx: rem ? Math.round(rem.x * 10) / 10 : 0, ry: rem ? Math.round(rem.y * 10) / 10 : 0
    });
    if (net.netLog.length > 170) net.netLog.shift();
  }
  netSendInput(dt);
  hudAccum += dt;
  if (hudAccum >= 0.1) { hudAccum = 0; updateHUD(); }
  updateCamera(dt);
  updateTrails(dt);
}

/* Amostra o buffer de posições do adversário no instante alvo. Retorna
   {x,y} interpolado ou null se o alvo está fora da janela coberta.
   key: 't' (chegada local, ms) ou 'tm' (relógio do servidor, s). */
function netSampleHist(hist, target, key = 't') {
  if (!hist || hist.length < 2) return null;
  const at = e => (key === 'tm' ? e.tm : e.t);
  if (target <= at(hist[0])) return null;
  for (let i = hist.length - 1; i > 0; i--) {
    const a = hist[i - 1], b = hist[i];
    const ta = at(a), tb = at(b);
    if (target >= ta && target <= tb) {
      const span = tb - ta || 1;
      const u = clamp((target - ta) / span, 0, 1);
      return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
    }
  }
  return null;
}

/* Reconciliação do lutador local: parte da posição que o servidor confirmou
   (ack do último input) e reaplica os inputs ainda pendentes. É o mesmo
   esquema de previsão + rollback usado em shooters online. */
function netReconcileLocal(rec) {
  if (!rec || !rec.alive) return;
  const ack = Number(rec.netAck) || 0;
  if (!ack) return; // sem ack: usa a reconciliação suave de updateNetGuest
  const hist = net.inputHistory || [];
  while (hist.length && hist[0].q <= ack) hist.shift();
  const spd = fighterSpeed(rec);
  const base = { x: rec.netX, y: rec.netY, id: rec.id, alive: true };
  let moved = false;
  for (const e of hist) {
    const len = Math.hypot(e.x, e.y);
    if (len <= 0.01) continue;
    moved = true;
    netPredictMove(base, (e.x / len) * spd * e.dt, (e.y / len) * spd * e.dt);
  }
  void moved;
  const err = Math.hypot(base.x - rec.x, base.y - rec.y);
  net.corrErr = err;
  if (err > net.corrMax) net.corrMax = err;
  // Correção SUAVE e SEM oscilar: ignora erro pequeno (ruído) e só substitui
  // o deslocamento quando o erro AUMENTA. Reinjetar o mesmo erro a cada 20 ms
  // (snapshots a 50 Hz) re-aplicava a correção sem parar e o boneco vibrava.
  const curOff = Math.hypot(rec.netOffX || 0, rec.netOffY || 0);
  if (err > 150) {
    rec.x = base.x; rec.y = base.y;
    rec.netOffX = 0; rec.netOffY = 0;
  } else if (err < 4 || err <= curOff) {
    // nada a fazer: erro pequeno, ou já estamos corrigindo ≥ o erro atual.
  } else {
    rec.netOffX = base.x - rec.x;
    rec.netOffY = base.y - rec.y;
  }
  // Mantém o alvo suave coerente para o caminho antigo não puxar de volta.
  rec.netX = base.x; rec.netY = base.y;
}

/* Colisão otimista usada só na previsão do cliente: anda por qualquer tile
   piso/arbusto do grid. Bombas bloqueiam como no servidor, mas a célula em
   que o lutador já está é liberada (é a passagem da bomba recém-colocada). */
function netPredictOccupy(px, py, radius, f) {
  const minC = Math.floor((px - radius) / TILE_SIZE), maxC = Math.floor((px + radius) / TILE_SIZE);
  const minR = Math.floor((py - radius) / TILE_SIZE), maxR = Math.floor((py + radius) / TILE_SIZE);
  for (let r = minR; r <= maxR; r++) for (let c = minC; c <= maxC; c++) {
    if (!inBounds(c, r)) return false;
    const t = grid[r][c];
    if (t !== CELL.FLOOR && t !== CELL.BUSH) return false;
  }
  if (f && bombs.length) {
    const fc = worldToGrid(f.x, f.y);
    for (const b of bombs) {
      if (b.exploded) continue;
      // O dono pode passar pela própria bomba (igual ao servidor): sem isso a
      // previsão travava na própria bomba e o boneco dava uma "travadinha".
      if (b.ownerId && b.ownerId === f.id) continue;
      const bc = Math.floor(b.x / TILE_SIZE), br = Math.floor(b.y / TILE_SIZE);
      if (bc === fc.c && br === fc.r) continue;
      const left = bc * TILE_SIZE, top = br * TILE_SIZE;
      if (px + radius > left && px - radius < left + TILE_SIZE &&
          py + radius > top && py - radius < top + TILE_SIZE) return false;
    }
  }
  return true;
}

function netPredictMove(f, stepX, stepY) {
  const R = PLAYER_RADIUS;
  const canGoTo = (px, py) => netPredictOccupy(px, py, R, f);
  const advance = (step, horizontal) => {
    if (Math.abs(step) <= 0.001) return;
    const probe = (d) => (horizontal ? canGoTo(f.x + d, f.y) : canGoTo(f.x, f.y + d));
    if (probe(step)) {
      if (horizontal) f.x += step; else f.y += step;
      return;
    }
    let free = 0, wall = step;
    for (let i = 0; i < 10; i++) {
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

function netSendInput(dt) {
  if ((net.role !== 'guest' && net.role !== 'host') || !netCanSend()) return;
  if (net.hold || net.dropped) return;
  if (!net.relay && net.dc && net.dc.bufferedAmount > 48 * 1024) return;
  net.inputAccum += dt;
  if (net.inputAccum < 1 / 30) return;
  const dtSince = Math.min(0.1, net.inputAccum);
  net.inputAccum = 0;
  const f = getHuman();
  let x = 0, y = 0;
  if (f && f.alive && !match.controlsLocked) { const mv = readMoveVector('p1'); x = mv.x; y = mv.y; }
  const pending = net.pending; net.pending = {};
  const seq = (net.inputSeq = (net.inputSeq || 0) + 1);
  const pkt = { t: 'i', si: netServer.playerIndex || 1, sq: seq, x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
  if (!match.controlsLocked) {
    if (pending.bomb) pkt.b = 1;
    if (pending.dash) pkt.d = 1;
    if (pending.tactical) pkt.q = 1;
    if (pending.cycle) pkt.c = 1;
    if (pending.power) pkt.p = 1;
  }
  netSend(pkt);
  net.inputTimes.push(performance.now());
  if (net.inputTimes.length > 240) net.inputTimes.shift();
  // Guarda o que foi previsto localmente para reaplicar sobre a posição
  // confirmada quando o snapshot com o ack chegar.
  if (!net.inputHistory) net.inputHistory = [];
  net.inputHistory.push({ q: seq, x, y, dt: dtSince });
  if (net.inputHistory.length > 90) net.inputHistory.shift();
}

// A simulação é do servidor: o cliente não gera mais snapshots. Esta função
// continua existindo porque o laço principal a chama; o trabalho de rede dos
// jogadores (input/ping) acontece em updateNetGuest -> netSendInput.
function netTick(dt) { void dt; }

function netLeaveRoom() {
  netRelayStop();
  if (netServer.code) netServerLeave(true);
  net.closing = true;
  if (window.VoiceChat) window.VoiceChat.setVisible(false);
  try { if (net.dc) net.dc.close(); } catch (e) {}
  try { if (net.pc) net.pc.close(); } catch (e) {}
  clearTimeout(netDropTimer); netDropTimer = null;
  clearTimeout(net.rematchTimer); net.rematchTimer = null;
  clearInterval(netGraceInterval); netGraceInterval = null;
  net.dc = null; net.pc = null;
  net.connected = false; net.role = null; net.started = false; net.hold = false;
  net.preparing = false;
  hideCountdownOverlay();
  net.ping = 0; net.pending = {}; net.seenExplosions.clear();
  net.gridSentRev = -1; net.lastGridRev = -1;
  net.feed = []; net.feedSeq = 0; net.feedSentSeq = 0;
  net.pickupSeq = 0; net.pickupQueue = []; net.pickupSentSeq = 0; net.lastPickupSeq = 0;
  net.graceDeadline = 0; net.rematchPending = false; net.lastReceive = 0;
  net.dropped = false;
  setTimeout(() => { net.closing = false; }, 900);
  match.netRole = null;
  match.ended = false; match.running = false; match.paused = false;
  netShowReconnect(false);
  netSetStatus('netIdle', 'idle');
  UI.endModal.classList.add('hidden');
  UI.hud.classList.add('hidden');
  UI.startScreen.classList.remove('hidden');
  renderProgress();
  renderSkins();
  resetJoystick();
  const hudTeams = document.getElementById('hudTeams');
  if (hudTeams) hudTeams.classList.add('hidden');
  initArena(true, selectedMode, selectedMap);
  netUpdateBadge();
}


/* ========================================================================
   18.1 ARQUIBANCADA AO VIVO (ESPECTADOR)
   ======================================================================== */
const spectate = { active: false, cam: 'total', cooldownUntil: 0, ticker: null };

function setSpectateCam(cam) {
  spectate.cam = ['total', 'p1', 'p2'].includes(cam) ? cam : 'total';
  document.querySelectorAll('[data-cam]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.cam === spectate.cam);
  });
}

function updateCheerCooldown() {
  const el = document.getElementById('cheerCooldown');
  if (!el) return;
  const left = Math.max(0, spectate.cooldownUntil - performance.now());
  el.textContent = left > 0 ? `${(left / 1000).toFixed(1)}s` : '';
  document.querySelectorAll('.cheer-btn').forEach(btn => {
    btn.classList.toggle('cooling', left > 0);
    btn.disabled = left > 0;
  });
}

function spawnCheerEmoji(emoji) {
  const layer = document.getElementById('cheerFloatLayer');
  if (!layer) return;
  const span = document.createElement('span');
  span.className = 'cheer-float';
  span.textContent = emoji;
  const side = Math.random();
  if (side < 0.5) {
    span.style.left = `${8 + Math.random() * 84}%`;
    span.style.bottom = `${6 + Math.random() * 8}%`;
  } else {
    span.style.left = side < 0.75 ? '6%' : '92%';
    span.style.bottom = `${18 + Math.random() * 55}%`;
  }
  span.style.setProperty('--dx', `${(Math.random() * 80 - 40).toFixed(0)}px`);
  span.style.setProperty('--rot', `${(Math.random() * 36 - 18).toFixed(0)}deg`);
  layer.appendChild(span);
  setTimeout(() => span.remove(), 2800);
}

function cheer(emoji) {
  if (!spectate.active) return;
  if (performance.now() < spectate.cooldownUntil) return;
  spectate.cooldownUntil = performance.now() + 3000;
  SFX.playPickup();
  spawnCheerEmoji(emoji);
  updateCheerCooldown();
}

function startSpectate(pair = null) {
  if (spectate.active) return;
  SFX.init();
  spectate.active = true;
  spectate.cooldownUntil = 0;
  setSpectateCam('total');
  // A arquibancada é sempre entre terceiros: o nick local nunca entra na
  // transmissão, nem como padrão nem vindo de um par malformado.
  const me = String(GameState.state.profile.nick || '').trim().toLowerCase();
  const rivals = GameState.leagueTable().filter(r => !r.me).map(r => r.name);
  const pickRival = (i) => rivals.length ? rivals[i % rivals.length] : `Bot ${i + 1}`;
  const sanitize = (name, i) => {
    const n = String(name || '').trim();
    return (!n || n.toLowerCase() === me) ? pickRival(i) : n;
  };
  spectatePair = Array.isArray(pair) && pair[0] && pair[1]
    ? [sanitize(pair[0], 0), sanitize(pair[1], 1)]
    : [pickRival(0), pickRival(1)];
  const label = document.getElementById('spectateMatchLabel');
  if (label) {
    const tpl = I18N[currentLang].spectateVs || '{a} × {b}';
    const link = (n) => `<span role="button" tabindex="0" class="live-player-link" data-player="${escapeHtml(n)}">${escapeHtml(n)}</span>`;
    label.innerHTML = tpl.split('{a}').join(link(spectatePair[0])).split('{b}').join(link(spectatePair[1]));
  }
  UI.endModal.classList.add('hidden');
  UI.startScreen.classList.add('hidden');
  UI.hud.classList.add('hidden');
  document.body.classList.add('spectating');
  const layer = document.getElementById('spectateLayer');
  if (layer) layer.classList.remove('hidden');
  initArena(true, 'DUEL', duel.biomeCycle[Math.floor(Math.random() * duel.biomeCycle.length)]);
  match.stormTimer = match.stormInterval = 999;
  match.airdropTimer = 999;
  clearInterval(spectate.ticker);
  spectate.ticker = setInterval(updateCheerCooldown, 120);
  updateCheerCooldown();
}

function stopSpectate() {
  if (!spectate.active) return;
  spectate.active = false;
  clearInterval(spectate.ticker);
  spectate.ticker = null;
  document.body.classList.remove('spectating');
  const layer = document.getElementById('spectateLayer');
  if (layer) layer.classList.add('hidden');
  const floatLayer = document.getElementById('cheerFloatLayer');
  if (floatLayer) floatLayer.innerHTML = '';
  UI.endModal.classList.add('hidden');
  UI.hud.classList.add('hidden');
  UI.startScreen.classList.remove('hidden');
  match.running = false; match.ended = false; match.paused = false; match.pausedByRotate = false;
  initArena(true, selectedMode, selectedMap);
}

/* ========================================================================
   19. RENDERING
   ======================================================================== */
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, QUALITY.dprCap) * Math.min(renderScale, QUALITY.scaleCap);
  viewW = window.innerWidth; viewH = window.innerHeight;
  canvas.width = Math.round(viewW * dpr); canvas.height = Math.round(viewH * dpr);
  canvas.style.width = `${viewW}px`; canvas.style.height = `${viewH}px`;
  cam.zoom = clamp(Math.max(viewW, viewH) / (17 * TILE_SIZE), 0.72, 2.1);
  if (match.mode === 'LOCAL') cam.zoom *= 0.84;
  if (Math.min(viewW, viewH) < 430) cam.zoom *= 0.94;
  resizeRadar(); setupRadar();
}

function radarSize() { return viewW <= 430 ? 66 : (viewW <= 620 ? 78 : 88); }

function resizeRadar() {
  const el = document.getElementById('radarCanvas');
  if (!el) return;
  const s = radarSize();
  el.style.width = `${s}px`; el.style.height = `${s}px`;
}

function setupRadar() {
  const size = 88;
  const rDpr = Math.min(window.devicePixelRatio || 1, 2);
  radarCanvas.width = Math.round(size * rDpr);
  radarCanvas.height = Math.round(size * rDpr);
  rctx.setTransform(rDpr, 0, 0, rDpr, 0, 0);
}

function rr(x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

// Utilitários de cor usados pela renderização dos personagens.
function hexA(color, alpha) {
  const h = String(color || '#ffffff').replace('#', '');
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return `rgba(255,255,255,${alpha})`;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}
function shadeColor(color, percent) {
  const num = parseInt(color.replace('#', ''), 16);
  const amt = Math.round(2.55 * percent);
  const R = Math.max(0, Math.min(255, (num >> 16) + amt));
  const G = Math.max(0, Math.min(255, ((num >> 8) & 0x00FF) + amt));
  const B = Math.max(0, Math.min(255, (num & 0x0000FF) + amt));
  return '#' + (0x1000000 + R * 0x10000 + G * 0x100 + B).toString(16).slice(1);
}

function render() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#070a11';
  ctx.fillRect(0, 0, viewW, viewH);
  let shakeX = 0, shakeY = 0;
  if (match.shake > 0.05 && match.shakeEnabled) { shakeX = (Math.random() - 0.5) * match.shake * 2; shakeY = (Math.random() - 0.5) * match.shake * 2; }
  const zoom = cam.zoom;
  const halfW = viewW / (2 * zoom), halfH = viewH / (2 * zoom);
  const minC = Math.max(0, Math.floor((cam.x - halfW) / TILE_SIZE));
  const maxC = Math.min(GRID_SIZE - 1, Math.floor((cam.x + halfW) / TILE_SIZE));
  const minR = Math.max(0, Math.floor((cam.y - halfH) / TILE_SIZE));
  const maxR = Math.min(GRID_SIZE - 1, Math.floor((cam.y + halfH) / TILE_SIZE));
  ctx.save();
  ctx.translate(viewW / 2 + shakeX, viewH / 2 + shakeY);
  ctx.scale(zoom, zoom);
  ctx.translate(-cam.x, -cam.y);
  drawTiles(minC, maxC, minR, maxR);
  drawAmbience(minC, maxC, minR, maxR, match.theme || MAPS[0]);
  drawStormRingWarning();
  drawPortals();
  drawAirdropBeacon();
  drawTacticalPings();
  drawPowerups();
  drawBlastTelegraphs();
  drawTrails();
  drawBombs();
  drawFighters();
  drawBushOccluders(minC, maxC, minR, maxR);
  drawSmokeZones();
  drawExplosions();
  drawParticles();
  drawLabels();
  ctx.restore();
  drawStormVignette();
  drawHitVignette();
  drawEventTint();
  renderRadar();
}

/* ---- Fundo do lobby ----
   A partida-demo serve para prévias e arquibancada, mas não pode aparecer
   atrás do menu. O lobby desenha um cenário estático do bioma escolhido no
   lugar da arena, então nenhum lutador, bomba ou explosão fica visível. */
const lobbyBackdrop = { key: '', canvas: null };

function drawLobbyBackdrop() {
  const w = canvas.width, h = canvas.height;
  if (!w || !h) return;
  const theme = match.theme || MAPS[0];
  const key = `${theme.id}:${w}x${h}`;
  if (key !== lobbyBackdrop.key || !lobbyBackdrop.canvas) {
    const off = document.createElement('canvas');
    off.width = w; off.height = h;
    paintLobbyBackdrop(off.getContext('2d'), w, h, theme);
    lobbyBackdrop.canvas = off;
    lobbyBackdrop.key = key;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(lobbyBackdrop.canvas, 0, 0);
}

function paintLobbyBackdrop(g, w, h, theme) {
  const base = g.createLinearGradient(0, 0, w * 0.3, h);
  base.addColorStop(0, '#05070d');
  base.addColorStop(0.55, theme.floor[0]);
  base.addColorStop(1, '#04060b');
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);

  const glowAt = (x, y, r, alpha) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, theme.accent);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.save();
    g.globalAlpha = alpha;
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
    g.restore();
  };
  glowAt(w * 0.8, h * 0.14, Math.max(w, h) * 0.5, 0.2);
  glowAt(w * 0.1, h * 0.92, Math.max(w, h) * 0.42, 0.1);

  // Anéis de radar atrás do painel, na cor do bioma
  g.save();
  g.strokeStyle = theme.accent;
  g.lineWidth = 1.5;
  for (let i = 1; i <= 5; i++) {
    g.globalAlpha = 0.04 + i * 0.008;
    g.beginPath();
    g.arc(w * 0.5, h * 0.42, Math.min(w, h) * 0.12 * i, 0, Math.PI * 2);
    g.stroke();
  }
  g.restore();

  // Faixas diagonais de velocidade
  g.save();
  g.strokeStyle = theme.glow;
  g.lineWidth = 2;
  const span = Math.max(w, h);
  for (let i = -6; i <= 6; i++) {
    const off = i * span * 0.11;
    g.globalAlpha = i % 2 ? 0.5 : 0.8;
    g.beginPath();
    g.moveTo(-w * 0.2 + off, h);
    g.lineTo(w * 0.5 + off, -h * 0.2);
    g.stroke();
  }
  g.restore();

  // Pontos de luz determinísticos
  g.save();
  g.fillStyle = theme.accent;
  for (let i = 0; i < 80; i++) {
    const x = (((i * 733) % 1000) / 1000) * w;
    const y = (((i * 397) % 1000) / 1000) * h;
    g.globalAlpha = 0.04 + ((i * 53) % 20) / 260;
    g.beginPath();
    g.arc(x, y, 1 + (i % 3) * 0.6, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();

  const vig = g.createRadialGradient(w * 0.5, h * 0.45, Math.min(w, h) * 0.25, w * 0.5, h * 0.45, Math.max(w, h) * 0.75);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(2,4,9,0.82)');
  g.fillStyle = vig;
  g.fillRect(0, 0, w, h);
}

function drawStormRingWarning() {
  if (match.demoMode || match.mode === 'TUTORIAL' || !match.running || match.paused || match.safeRing < 0 || match.safeRing >= MAX_RING) return;
  const ring = match.safeRing;
  const lo = ring * TILE_SIZE, hi = (GRID_SIZE - ring) * TILE_SIZE;
  const warn = match.stormWarning;
  const t = performance.now() / 1000;
  ctx.save();
  ctx.fillStyle = warn ? `rgba(120,20,45,${0.22 + 0.08 * Math.sin(t * 9)})` : 'rgba(120,20,45,0.12)';
  ctx.fillRect(0, 0, WORLD_PX, lo);
  ctx.fillRect(0, hi, WORLD_PX, WORLD_PX - hi);
  ctx.fillRect(0, lo, lo, hi - lo);
  ctx.fillRect(hi, lo, WORLD_PX - hi, hi - lo);
  const band = TILE_SIZE;
  ctx.fillStyle = warn ? `rgba(244,63,94,${0.30 + 0.15 * Math.sin(t * 9)})` : 'rgba(244,63,94,0.16)';
  ctx.fillRect(lo, lo, hi - lo, band);
  ctx.fillRect(lo, hi - band, hi - lo, band);
  ctx.fillRect(lo, lo + band, band, hi - lo - band * 2);
  ctx.fillRect(hi - band, lo + band, band, hi - lo - band * 2);
  ctx.strokeStyle = warn ? 'rgba(255,228,230,0.95)' : 'rgba(251,113,133,0.65)';
  ctx.lineWidth = warn ? 3 : 2;
  ctx.setLineDash(warn ? [16, 10] : [6, 12]);
  ctx.lineDashOffset = -t * (warn ? 60 : 20);
  ctx.strokeRect(lo + band + 2, lo + band + 2, hi - lo - band * 2 - 4, hi - lo - band * 2 - 4);
  ctx.restore();
}

function drawHitVignette() {
  if (!(match.hitFlash > 0)) return;
  const a = Math.min(1, match.hitFlash / 0.45);
  ctx.save();
  ctx.globalAlpha = 0.55 * a;
  ctx.fillStyle = vignetteGrad('225,29,72', 0.28, 0.72);
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.restore();
}

function tileHash(c, r) {
  let h = (c * 374761393 + r * 668265263) ^ 0x5bf03635;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

/* ---- Cenário por bioma: cada mapa tem piso, props, obstáculos, vegetação,
   borda e partículas próprios (não é só troca de cor). Tudo é decorativo e
   determinístico (hash por célula), então não interfere na colisão. ---- */

function drawGround(x, y, c, r, theme) {
  const h = tileHash(c, r);
  const ground = theme.ground || theme.deco || 'circuit';
  ctx.save();
  if (ground === 'sand') drawSandGround(x, y, h);
  else if (ground === 'ice') drawIceGround(x, y, h);
  else if (ground === 'lava') drawLavaGround(x, y, c, r, h);
  else if (ground === 'leaf') drawLeafGround(x, y, h);
  else if (ground === 'petal') drawPetalGround(x, y, c, r, h);
  else if (ground === 'asphalt') drawAsphaltGround(x, y, r, h);
  else if (ground === 'plank') drawPlankGround(x, y, c, r, h);
  else if (ground === 'panel') drawPanelGround(x, y, c, r, h, theme);
  else drawCircuitGround(x, y, c, h, theme);
  ctx.restore();
  if (h > 0.9) drawGroundProp(x, y, c, r, h, theme);
}

function drawCircuitGround(x, y, c, h, theme) {
  ctx.strokeStyle = theme.glow; ctx.lineWidth = 1.5;
  const ox = 8 + (h * 30), oy = 10 + ((h * 7919) % 28);
  ctx.beginPath();
  ctx.moveTo(x + ox, y + oy);
  ctx.lineTo(x + ox + 14, y + oy);
  ctx.lineTo(x + ox + 14, y + oy + 10);
  ctx.stroke();
  if (h > 0.72) {
    ctx.fillStyle = theme.accent; ctx.globalAlpha = 0.32;
    ctx.beginPath(); ctx.arc(x + ox + 14, y + oy + 10, 2, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (h > 0.86) {
    // pequena placa hexagonal de piso tecnológico
    ctx.strokeStyle = 'rgba(148,163,184,0.10)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 3 * i + Math.PI / 6;
      const px = x + 24 + Math.cos(a) * 9, py = y + 24 + Math.sin(a) * 9;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath(); ctx.stroke();
  }
}

function drawSandGround(x, y, h) {
  ctx.strokeStyle = 'rgba(251,191,36,0.10)'; ctx.lineWidth = 1.4;
  for (let i = 0; i < 2; i++) {
    const oy = 13 + i * 17 + h * 6;
    ctx.beginPath();
    ctx.moveTo(x + 3, y + oy);
    ctx.quadraticCurveTo(x + TILE_SIZE * 0.5, y + oy - 5 - h * 4, x + TILE_SIZE - 3, y + oy + 2);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(251,191,36,0.18)';
  ctx.beginPath(); ctx.arc(x + 12 + h * 22, y + 32 - h * 16, 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 34 - h * 12, y + 12 + h * 10, 1.2, 0, Math.PI * 2); ctx.fill();
  if (h > 0.74) {
    ctx.strokeStyle = 'rgba(148,163,184,0.14)'; ctx.lineWidth = 1;
    ctx.strokeRect(x + 6, y + 6, TILE_SIZE - 12, TILE_SIZE - 12);
  }
}

function drawIceGround(x, y, h) {
  const flip = h > 0.5;
  ctx.strokeStyle = 'rgba(224,242,254,0.09)'; ctx.lineWidth = 6;
  ctx.beginPath();
  if (flip) { ctx.moveTo(x + 6, y + TILE_SIZE - 8); ctx.lineTo(x + TILE_SIZE - 8, y + 8); }
  else { ctx.moveTo(x + 8, y + 8); ctx.lineTo(x + TILE_SIZE - 6, y + TILE_SIZE - 8); }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(165,243,252,0.16)'; ctx.lineWidth = 1.2;
  const ox = 8 + h * 26;
  ctx.beginPath();
  ctx.moveTo(x + ox, y + 40);
  ctx.lineTo(x + ox + 5, y + 27);
  ctx.lineTo(x + ox - 2, y + 16);
  ctx.stroke();
  if (h > 0.68) {
    ctx.fillStyle = 'rgba(224,242,254,0.09)';
    ctx.beginPath(); ctx.ellipse(x + 24, y + 20, 13, 6, h * 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath(); ctx.arc(x + 10 + h * 24, y + 12 + h * 20, 1, 0, Math.PI * 2); ctx.fill();
}

function drawLavaGround(x, y, c, r, h) {
  ctx.strokeStyle = 'rgba(0,0,0,0.34)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y + (h > 0.5 ? 22 : 30));
  ctx.lineTo(x + TILE_SIZE, y + (h > 0.5 ? 28 : 19));
  ctx.stroke();
  if (h > 0.62) {
    const t = 0.16 + 0.05 * Math.sin(nowT * 2 + c * 0.8 + r * 1.3);
    ctx.strokeStyle = `rgba(251,113,133,${t})`; ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x + 6 + h * 10, y + 4);
    ctx.lineTo(x + 14 + h * 8, y + 20);
    ctx.lineTo(x + 10 + h * 12, y + 32);
    ctx.lineTo(x + 20 + h * 6, y + 44);
    ctx.stroke();
    ctx.strokeStyle = `rgba(254,205,211,${t * 0.7})`; ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(120,113,108,0.16)';
  ctx.beginPath(); ctx.arc(x + 14 + h * 20, y + 10 + h * 24, 1.6, 0, Math.PI * 2); ctx.fill();
}

function drawLeafGround(x, y, h) {
  ctx.strokeStyle = 'rgba(74,222,128,0.15)'; ctx.lineWidth = 1.2;
  for (let i = 0; i < 3; i++) {
    const ox = 8 + ((h * 977 + i * 137) % (TILE_SIZE - 16));
    const oy = 30 + ((h * 613 + i * 191) % 14);
    ctx.beginPath(); ctx.moveTo(x + ox, y + oy); ctx.lineTo(x + ox - 2, y + oy - 7); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(52,211,153,0.13)';
  const ox = 10 + h * 26, oy = 12 + ((h * 401) % 24);
  ctx.beginPath(); ctx.ellipse(x + ox, y + oy, 5.5, 2.6, h * 6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x + ox + 9, y + oy + 7, 4, 2, h * 6 + 1, 0, Math.PI * 2); ctx.fill();
  if (h > 0.82) {
    ctx.fillStyle = 'rgba(250,204,21,0.35)';
    ctx.beginPath(); ctx.arc(x + 24 + h * 8, y + 30 - h * 10, 1.6, 0, Math.PI * 2); ctx.fill();
  }
}

function drawPetalGround(x, y, c, r, h) {
  ctx.strokeStyle = 'rgba(148,163,184,0.07)'; ctx.lineWidth = 1;
  for (let i = 1; i < 3; i++) {
    const oy = y + i * 16;
    ctx.beginPath(); ctx.moveTo(x, oy); ctx.lineTo(x + TILE_SIZE, oy); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(249,168,212,0.16)';
  const ox = 8 + h * 30, oy = 8 + ((h * 881) % 30);
  ctx.beginPath(); ctx.ellipse(x + ox, y + oy, 4.4, 2.2, h * 7, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 0.7;
  ctx.beginPath(); ctx.ellipse(x + ox + 11, y + oy + 9, 3.2, 1.8, h * 5 + 2, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
}

function drawAsphaltGround(x, y, r, h) {
  ctx.strokeStyle = 'rgba(148,163,184,0.08)'; ctx.lineWidth = 1;
  ctx.strokeRect(x + 1.5, y + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);
  ctx.fillStyle = 'rgba(148,163,184,0.12)';
  ctx.beginPath(); ctx.arc(x + 10 + h * 26, y + 10 + h * 24, 1, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 32 - h * 14, y + 34 - h * 18, 0.9, 0, Math.PI * 2); ctx.fill();
  if (r % 6 === 2) {
    ctx.fillStyle = 'rgba(226,232,240,0.10)';
    ctx.fillRect(x + 8, y + TILE_SIZE / 2 - 1.5, 20, 3);
  }
  if (h > 0.8) {
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x + 8, y + 38); ctx.lineTo(x + 18, y + 30); ctx.lineTo(x + 26, y + 40); ctx.stroke();
  }
}

function drawPlankGround(x, y, c, r, h) {
  ctx.strokeStyle = 'rgba(0,0,0,0.30)'; ctx.lineWidth = 1.5;
  for (let i = 1; i < 3; i++) {
    const oy = y + i * 16;
    ctx.beginPath(); ctx.moveTo(x, oy); ctx.lineTo(x + TILE_SIZE, oy); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(94,234,212,0.05)'; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 4, y + 9 + h * 4);
  ctx.lineTo(x + TILE_SIZE - 5, y + 10 + h * 3);
  ctx.stroke();
  ctx.fillStyle = 'rgba(15,23,42,0.5)';
  [[6, 8], [TILE_SIZE - 7, 8], [6, 40], [TILE_SIZE - 7, 40]].forEach(([ox, oy]) => {
    ctx.beginPath(); ctx.arc(x + ox, y + oy, 1.3, 0, Math.PI * 2); ctx.fill();
  });
  if (h > 0.78) {
    ctx.fillStyle = 'rgba(45,212,191,0.10)';
    ctx.beginPath(); ctx.ellipse(x + 24, y + 24, 12, 5, h * 2, 0, Math.PI * 2); ctx.fill();
  }
}

function drawPanelGround(x, y, c, r, h, theme) {
  ctx.strokeStyle = 'rgba(148,163,184,0.10)'; ctx.lineWidth = 1;
  ctx.strokeRect(x + 5, y + 5, TILE_SIZE - 10, TILE_SIZE - 10);
  ctx.fillStyle = 'rgba(148,163,184,0.16)';
  [[8, 8], [TILE_SIZE - 8, 8], [8, TILE_SIZE - 8], [TILE_SIZE - 8, TILE_SIZE - 8]].forEach(([ox, oy]) => {
    ctx.beginPath(); ctx.arc(x + ox, y + oy, 1.2, 0, Math.PI * 2); ctx.fill();
  });
  if (h > 0.72) {
    ctx.fillStyle = theme.accent; ctx.globalAlpha = 0.10;
    ctx.fillRect(x + 12, y + 22, TILE_SIZE - 24, 4);
    ctx.globalAlpha = 1;
  }
  if (h > 0.88) {
    ctx.strokeStyle = 'rgba(192,132,252,0.16)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x + 8, y + TILE_SIZE - 12); ctx.lineTo(x + TILE_SIZE - 8, y + TILE_SIZE - 12); ctx.stroke();
  }
}

function drawGroundProp(x, y, c, r, h, theme) {
  const kind = theme.props || 'conduit';
  const ox = 6 + h * (TILE_SIZE - 24);
  const oy = 5 + ((h * 7919) % (TILE_SIZE - 22));
  ctx.save();
  if (kind === 'desert') {
    ctx.fillStyle = 'rgba(120,113,108,0.30)';
    ctx.beginPath(); ctx.moveTo(x + ox, y + oy + 14); ctx.lineTo(x + ox + 6, y + oy + 4); ctx.lineTo(x + ox + 13, y + oy + 14); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(168,162,158,0.22)';
    ctx.beginPath(); ctx.arc(x + ox + 18, y + oy + 15, 2.2, 0, Math.PI * 2); ctx.fill();
    if (h > 0.965) {
      ctx.fillStyle = 'rgba(226,232,240,0.22)';
      ctx.beginPath(); ctx.arc(x + ox + 4, y + oy + 4, 4.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(15,23,42,0.5)';
      ctx.beginPath(); ctx.arc(x + ox + 2.4, y + oy + 3, 0.9, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + ox + 5.8, y + oy + 3, 0.9, 0, Math.PI * 2); ctx.fill();
    }
  } else if (kind === 'forest') {
    ctx.fillStyle = 'rgba(52,211,153,0.22)';
    ctx.beginPath(); ctx.ellipse(x + ox + 4, y + oy + 4, 5, 2.4, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(163,230,53,0.20)';
    ctx.beginPath(); ctx.ellipse(x + ox + 11, y + oy + 8, 4.2, 2, 0.6, 0, Math.PI * 2); ctx.fill();
    if (h > 0.95) {
      ctx.fillStyle = 'rgba(244,114,182,0.26)';
      ctx.beginPath(); ctx.arc(x + ox + 7, y + oy + 12, 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(148,163,184,0.28)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x + ox + 7, y + oy + 14); ctx.lineTo(x + ox + 7, y + oy + 19); ctx.stroke();
    }
  } else if (kind === 'ice') {
    ctx.fillStyle = 'rgba(165,243,252,0.28)';
    ctx.beginPath(); ctx.moveTo(x + ox + 6, y + oy + 16); ctx.lineTo(x + ox + 9, y + oy + 2); ctx.lineTo(x + ox + 13, y + oy + 16); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x + ox + 1, y + oy + 16); ctx.lineTo(x + ox + 4, y + oy + 7); ctx.lineTo(x + ox + 7, y + oy + 16); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(224,242,254,0.35)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x + ox + 9, y + oy + 3); ctx.lineTo(x + ox + 10, y + oy + 14); ctx.stroke();
  } else if (kind === 'volcano') {
    ctx.fillStyle = 'rgba(24,12,16,0.55)';
    ctx.beginPath(); ctx.moveTo(x + ox, y + oy + 16); ctx.lineTo(x + ox + 7, y + oy + 1); ctx.lineTo(x + ox + 15, y + oy + 16); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = `rgba(251,113,133,${0.22 + 0.08 * Math.sin(nowT * 2.4 + c)})`; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x + ox + 8, y + oy + 5); ctx.lineTo(x + ox + 5, y + oy + 12); ctx.lineTo(x + ox + 9, y + oy + 15); ctx.stroke();
  } else if (kind === 'shrine') {
    ctx.fillStyle = 'rgba(148,163,184,0.22)';
    ctx.fillRect(x + ox + 4, y + oy + 8, 10, 8);
    ctx.fillStyle = 'rgba(251,191,36,0.35)';
    ctx.fillRect(x + ox + 6, y + oy + 10, 6, 4);
    ctx.fillStyle = 'rgba(148,163,184,0.30)';
    ctx.beginPath(); ctx.moveTo(x + ox + 2, y + oy + 8); ctx.lineTo(x + ox + 16, y + oy + 8); ctx.lineTo(x + ox + 13, y + oy + 5); ctx.lineTo(x + ox + 5, y + oy + 5); ctx.closePath(); ctx.fill();
  } else if (kind === 'city') {
    ctx.strokeStyle = 'rgba(148,163,184,0.26)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(x + ox + 8, y + oy + 8, 6, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + ox + 3, y + oy + 8); ctx.lineTo(x + ox + 13, y + oy + 8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + ox + 8, y + oy + 3); ctx.lineTo(x + ox + 8, y + oy + 13); ctx.stroke();
  } else if (kind === 'harbor') {
    ctx.strokeStyle = 'rgba(45,212,191,0.22)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.ellipse(x + ox + 8, y + oy + 8, 7, 4.5, h * 2, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(x + ox + 8, y + oy + 8, 4, 2.4, h * 2, 0, Math.PI * 2); ctx.stroke();
    if (h > 0.96) {
      ctx.fillStyle = 'rgba(45,212,191,0.12)';
      ctx.beginPath(); ctx.ellipse(x + ox + 2, y + oy + 2, 9, 3.4, 0.3, 0, Math.PI * 2); ctx.fill();
    }
  } else if (kind === 'orbit') {
    ctx.strokeStyle = 'rgba(192,132,252,0.18)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(x + ox, y + oy + 6); ctx.lineTo(x + ox + 13, y + oy + 6); ctx.stroke();
    ctx.fillStyle = 'rgba(192,132,252,0.22)';
    ctx.beginPath(); ctx.arc(x + ox + 13, y + oy + 6, 2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + ox, y + oy + 6, 1.6, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.strokeStyle = 'rgba(56,189,248,0.16)'; ctx.lineWidth = 1.2;
    ctx.strokeRect(x + ox, y + oy + 4, 12, 8);
    ctx.beginPath(); ctx.moveTo(x + ox + 3, y + oy + 7); ctx.lineTo(x + ox + 9, y + oy + 7); ctx.stroke();
    ctx.fillStyle = 'rgba(56,189,248,0.30)';
    ctx.beginPath(); ctx.arc(x + ox + 10, y + oy + 10, 1.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawTiles(minC, maxC, minR, maxR) {
  const theme = match.theme || MAPS[0];
  const x0 = minC * TILE_SIZE, y0 = minR * TILE_SIZE;
  const w = (maxC - minC + 1) * TILE_SIZE, h = (maxR - minR + 1) * TILE_SIZE;
  ctx.drawImage(ensureGroundLayer(), x0, y0, w, h, x0, y0, w, h);
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const x = c * TILE_SIZE, y = r * TILE_SIZE;
      const t = grid[r][c];
      const borderCell = c === 0 || r === 0 || c === GRID_SIZE - 1 || r === GRID_SIZE - 1;
      if (!borderCell && (t === CELL.FLOOR || t === CELL.BUSH)) drawHazardFloor(x, y, c, r);
      if (t === CELL.PILLAR) drawPillar(x, y, c, r, theme);
      else if (t === CELL.CRATE) drawCrate(x, y, c, r, theme);
      else if (t === CELL.BUSH) drawBush(x, y, c, r, theme);
      else if (t === CELL.CRUSHED) {
        if (borderCell) drawBorderTile(x, y, c, r, theme);
        else drawCrushed(x, y);
      }
      else if (t === CELL.AIRDROP_CRATE) drawAirdropCrate(x, y);
      if (cryoTiles.has(`${c},${r}`)) drawCryoTile(x, y);
    }
  }
}

/* Piso, textura e grade são estáticos: desenhar tudo de novo a cada frame
   custava ~14 ms no celular. Ficam num canvas offscreen e são reutilizados
   até a grade/mapa mudar; só o que anima (props, lava, água, cryo) fica
   no desenho ao vivo. */
let groundLayer = null;
let groundLayerKey = '';
function ensureGroundLayer() {
  const theme = match.theme || MAPS[0];
  const tex = biomeImageFor(theme.id);
  const key = `${theme.id}|${GRID_SIZE}|${gridRev}|${tex ? 1 : 0}`;
  if (groundLayer && groundLayerKey === key) return groundLayer;
  if (!groundLayer) groundLayer = document.createElement('canvas');
  if (groundLayer.width !== WORLD_PX) { groundLayer.width = WORLD_PX; groundLayer.height = WORLD_PX; }
  const layerCtx = groundLayer.getContext('2d');
  const prevCtx = ctx;
  ctx = layerCtx;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, WORLD_PX, WORLD_PX);
  const floorA = theme.floor[0], floorB = theme.floor[1];
  const srcW = tex ? tex.width / GRID_SIZE : 0;
  const srcH = tex ? tex.height / GRID_SIZE : 0;
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const x = c * TILE_SIZE, y = r * TILE_SIZE;
      const t = grid[r][c];
      const borderCell = c === 0 || r === 0 || c === GRID_SIZE - 1 || r === GRID_SIZE - 1;
      ctx.fillStyle = (c + r) % 2 === 0 ? floorA : floorB;
      ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
      if (!borderCell && (t === CELL.FLOOR || t === CELL.BUSH)) {
        if (tex) {
          ctx.save();
          ctx.globalAlpha = 0.62;
          ctx.drawImage(tex, c * srcW, r * srcH, srcW, srcH, x, y, TILE_SIZE, TILE_SIZE);
          ctx.globalAlpha = 1;
          ctx.fillStyle = 'rgba(2,6,23,0.28)';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.restore();
        } else {
          drawGround(x, y, c, r, theme);
        }
      }
      ctx.strokeStyle = theme.glow;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
    }
  }
  ctx = prevCtx;
  groundLayerKey = key;
  return groundLayer;
}

function drawHazardFloor(x, y, c, r) {
  const hz = hazardCellType(c, r);
  if (!hz) return;
  const h = tileHash(c + 5, r + 11);
  if (hz === 'lava') {
    const pulse = 0.55 + 0.18 * Math.sin(nowT * 2.2 + h * 9);
    ctx.save();
    const g = ctx.createRadialGradient(x + TILE_SIZE / 2, y + TILE_SIZE / 2, 3, x + TILE_SIZE / 2, y + TILE_SIZE / 2, TILE_SIZE * 0.55);
    g.addColorStop(0, `rgba(254,240,138,${0.55 + pulse * 0.3})`);
    g.addColorStop(0.45, `rgba(251,146,60,${0.5 + pulse * 0.2})`);
    g.addColorStop(1, 'rgba(225,29,72,0.08)');
    ctx.fillStyle = g;
    rr(x + 3, y + 3, TILE_SIZE - 6, TILE_SIZE - 6, 11); ctx.fill();
    ctx.strokeStyle = 'rgba(251,113,133,0.8)'; ctx.lineWidth = 1.4;
    rr(x + 3, y + 3, TILE_SIZE - 6, TILE_SIZE - 6, 11); ctx.stroke();
    ctx.fillStyle = `rgba(254,249,195,${0.45 + 0.3 * Math.sin(nowT * 3 + h * 12)})`;
    [[16, 30, 3], [32, 18, 2.2], [26, 36, 1.8]].forEach(([ox, oy, rad], i) => {
      const bob = Math.sin(nowT * 2.4 + h * 7 + i) * 1.5;
      ctx.beginPath(); ctx.arc(x + ox, y + oy + bob, rad, 0, Math.PI * 2); ctx.fill();
    });
    ctx.restore();
  } else if (hz === 'water') {
    const ph = nowT * 1.6 + h * 8;
    ctx.save();
    ctx.fillStyle = 'rgba(3,32,44,0.78)';
    rr(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4, 12); ctx.fill();
    ctx.fillStyle = 'rgba(13,148,136,0.35)';
    rr(x + 5, y + 5, TILE_SIZE - 10, TILE_SIZE - 10, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(94,234,212,0.85)'; ctx.lineWidth = 1.8;
    rr(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4, 12); ctx.stroke();
    ctx.strokeStyle = 'rgba(165,243,252,0.7)'; ctx.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) {
      const oy = y + 15 + i * 11 + Math.sin(ph + i * 1.6) * 2;
      ctx.beginPath();
      ctx.moveTo(x + 8, oy);
      ctx.quadraticCurveTo(x + 24, oy - 4, x + TILE_SIZE - 8, oy);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath(); ctx.arc(x + 18 + Math.sin(ph) * 8, y + 21, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

function drawPillar(x, y, c, r, theme = MAPS[0]) {
  const pal = theme.pillar || ['#1e293b', '#334155', '#475569'];
  const style = theme.pillarStyle || 'tech';
  const h = tileHash(c, r);
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; rr(x + 4, y + 6, TILE_SIZE - 6, TILE_SIZE - 6, 9); ctx.fill();
  if (style === 'tech') {
    ctx.fillStyle = pal[0]; rr(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4, 9); ctx.fill();
    ctx.strokeStyle = pal[1]; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = pal[2]; rr(x + 8, y + 8, TILE_SIZE - 16, 10, 4); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    [[12, 34], [TILE_SIZE - 12, 34], [12, TILE_SIZE - 12], [TILE_SIZE - 12, TILE_SIZE - 12]].forEach(([ox, oy]) => {
      ctx.beginPath(); ctx.arc(x + ox, y + oy, 2, 0, Math.PI * 2); ctx.fill();
    });
    ctx.fillStyle = theme.accent; ctx.globalAlpha = 0.55 + 0.15 * Math.sin(nowT * 2.2 + c);
    ctx.fillRect(x + 6, y + 6, 4, 4); ctx.fillRect(x + TILE_SIZE - 10, y + 6, 4, 4);
    ctx.globalAlpha = 1;
  } else if (style === 'sandstone') {
    ctx.fillStyle = pal[0]; rr(x + 3, y + 4, TILE_SIZE - 6, TILE_SIZE - 8, 12); ctx.fill();
    ctx.fillStyle = pal[1]; rr(x + 8, y + 9, TILE_SIZE - 18, TILE_SIZE - 20, 10); ctx.fill();
    ctx.fillStyle = pal[2]; ctx.globalAlpha = 0.45;
    rr(x + 10, y + 8, TILE_SIZE - 26, 6, 3); ctx.fill(); ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x + 14, y + 16); ctx.lineTo(x + 20, y + 24); ctx.lineTo(x + 16, y + 33); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 31, y + 13); ctx.lineTo(x + 35, y + 21); ctx.stroke();
    if (h > 0.6) {
      ctx.fillStyle = 'rgba(120,113,108,0.35)';
      ctx.beginPath(); ctx.arc(x + 12, y + 38, 2.4, 0, Math.PI * 2); ctx.fill();
    }
  } else if (style === 'ice') {
    const cx = x + TILE_SIZE / 2, cy = y + TILE_SIZE / 2;
    ctx.fillStyle = pal[0];
    ctx.beginPath();
    ctx.moveTo(cx - 16, cy + 16); ctx.lineTo(cx - 17, cy - 4); ctx.lineTo(cx - 5, cy - 18);
    ctx.lineTo(cx + 12, cy - 15); ctx.lineTo(cx + 17, cy + 6); ctx.lineTo(cx + 4, cy + 18);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = pal[1];
    ctx.beginPath();
    ctx.moveTo(cx - 10, cy + 12); ctx.lineTo(cx - 11, cy - 2); ctx.lineTo(cx - 2, cy - 12);
    ctx.lineTo(cx + 7, cy - 10); ctx.lineTo(cx + 10, cy + 4); ctx.lineTo(cx + 1, cy + 13);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(224,242,254,0.45)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(cx - 5, cy - 17); ctx.lineTo(cx - 3, cy - 4); ctx.lineTo(cx + 6, cy + 10); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath(); ctx.arc(cx + 7, cy - 8, 1.6, 0, Math.PI * 2); ctx.fill();
  } else if (style === 'obsidian') {
    ctx.fillStyle = pal[0];
    ctx.beginPath();
    ctx.moveTo(x + 8, y + 40); ctx.lineTo(x + 5, y + 20); ctx.lineTo(x + 14, y + 5);
    ctx.lineTo(x + 28, y + 3); ctx.lineTo(x + 42, y + 16); ctx.lineTo(x + 40, y + 38);
    ctx.lineTo(x + 28, y + 44); ctx.lineTo(x + 14, y + 44); ctx.closePath(); ctx.fill();
    ctx.fillStyle = pal[1];
    ctx.beginPath();
    ctx.moveTo(x + 12, y + 36); ctx.lineTo(x + 11, y + 21); ctx.lineTo(x + 19, y + 9);
    ctx.lineTo(x + 30, y + 8); ctx.lineTo(x + 38, y + 18); ctx.lineTo(x + 36, y + 34);
    ctx.lineTo(x + 26, y + 40); ctx.lineTo(x + 16, y + 39); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = `rgba(251,113,133,${0.35 + 0.1 * Math.sin(nowT * 2 + c)})`; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(x + 18, y + 10); ctx.lineTo(x + 24, y + 22); ctx.lineTo(x + 20, y + 36); ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x + 30, y + 9); ctx.lineTo(x + 34, y + 20); ctx.stroke();
  } else if (style === 'tree') {
    const sway = Math.sin(nowT * 1.1 + c * 0.8 + r * 1.4) * 2.2;
    ctx.fillStyle = '#31241a'; rr(x + 18, y + 18, 12, 26, 4); ctx.fill();
    ctx.fillStyle = '#241a12'; rr(x + 14, y + 40, 20, 5, 3); ctx.fill();
    ctx.fillStyle = pal[0];
    ctx.beginPath(); ctx.arc(x + 15 + sway, y + 22, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = pal[1];
    ctx.beginPath(); ctx.arc(x + 33 + sway, y + 20, 11, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 24 + sway * 1.2, y + 10, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = pal[2]; ctx.globalAlpha = 0.22;
    ctx.beginPath(); ctx.arc(x + 24 + sway * 1.2, y + 6, 7, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  } else if (style === 'lantern') {
    ctx.fillStyle = pal[0]; rr(x + 10, y + 32, 28, 12, 4); ctx.fill();
    ctx.fillStyle = pal[1]; rr(x + 20, y + 20, 8, 14, 3); ctx.fill();
    const glow = 0.16 + 0.05 * Math.sin(nowT * 2.4 + c);
    ctx.fillStyle = `rgba(251,191,36,${glow})`;
    ctx.beginPath(); ctx.arc(x + 24, y + 16, 15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fde68a'; ctx.globalAlpha = 0.85;
    rr(x + 15, y + 9, 18, 12, 3); ctx.fill(); ctx.globalAlpha = 1;
    ctx.fillStyle = pal[2]; rr(x + 12, y + 5, 24, 6, 3); ctx.fill();
  } else if (style === 'building') {
    ctx.fillStyle = pal[0]; rr(x + 3, y + 2, TILE_SIZE - 6, TILE_SIZE - 5, 5); ctx.fill();
    ctx.fillStyle = pal[1]; rr(x + 6, y + 5, TILE_SIZE - 20, TILE_SIZE - 11, 3); ctx.fill();
    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < 3; j++) {
        const lit = tileHash(c + j * 7, r + i * 5) > 0.55;
        ctx.fillStyle = lit ? 'rgba(251,191,36,0.55)' : 'rgba(15,23,42,0.65)';
        ctx.fillRect(x + 9 + j * 8, y + 9 + i * 14, 5, 7);
      }
    }
    ctx.fillStyle = theme.accent; ctx.globalAlpha = 0.7;
    ctx.fillRect(x + TILE_SIZE - 12, y + 8, 3, 3); ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x + TILE_SIZE - 11, y + 6); ctx.lineTo(x + TILE_SIZE - 11, y + 2); ctx.stroke();
  } else if (style === 'container') {
    ctx.fillStyle = pal[0]; rr(x + 2, y + 9, TILE_SIZE - 4, TILE_SIZE - 17, 4); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 1;
    for (let i = 1; i < 6; i++) {
      const px = x + 6 + i * 6;
      ctx.beginPath(); ctx.moveTo(px, y + 11); ctx.lineTo(px, y + TILE_SIZE - 10); ctx.stroke();
    }
    ctx.fillStyle = pal[1]; ctx.globalAlpha = 0.55;
    ctx.fillRect(x + 3, y + 10, TILE_SIZE - 6, 4); ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x + 24, y + 11); ctx.lineTo(x + 24, y + TILE_SIZE - 10); ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x + 4, y + 14, 2, 14);
    ctx.fillStyle = theme.accent; ctx.globalAlpha = 0.5;
    ctx.fillRect(x + 10, y + 24, 12, 3); ctx.globalAlpha = 1;
  } else {
    ctx.fillStyle = pal[0]; rr(x + 3, y + 3, TILE_SIZE - 6, TILE_SIZE - 6, 6); ctx.fill();
    ctx.fillStyle = pal[1]; rr(x + 8, y + 8, TILE_SIZE - 16, TILE_SIZE - 16, 4); ctx.fill();
    ctx.fillStyle = 'rgba(226,232,240,0.35)';
    [[10, 10], [TILE_SIZE - 10, 10], [10, TILE_SIZE - 10], [TILE_SIZE - 10, TILE_SIZE - 10]].forEach(([ox, oy]) => {
      ctx.beginPath(); ctx.arc(x + ox, y + oy, 1.7, 0, Math.PI * 2); ctx.fill();
    });
    ctx.save();
    ctx.beginPath(); ctx.rect(x + 11, y + TILE_SIZE - 17, TILE_SIZE - 22, 6); ctx.clip();
    for (let i = -1; i < 6; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(251,191,36,0.55)' : 'rgba(15,23,42,0.55)';
      ctx.beginPath();
      ctx.moveTo(x + 11 + i * 8, y + TILE_SIZE - 17);
      ctx.lineTo(x + 15 + i * 8, y + TILE_SIZE - 17);
      ctx.lineTo(x + 11 + i * 8, y + TILE_SIZE - 11);
      ctx.lineTo(x + 7 + i * 8, y + TILE_SIZE - 11);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = theme.accent; ctx.globalAlpha = 0.6;
    ctx.fillRect(x + 16, y + 12, TILE_SIZE - 32, 2); ctx.globalAlpha = 1;
  }
  ctx.restore();
}

function drawCrate(x, y, c, r, theme = MAPS[0]) {
  const accent = theme.accent;
  const style = theme.crateStyle || 'wood';
  const h = tileHash(c, r);
  const body = (fill, inset, rad) => {
    ctx.fillStyle = fill;
    rr(x + inset, y + inset, TILE_SIZE - inset * 2, TILE_SIZE - inset * 2, rad);
    ctx.fill();
  };
  const drawX = (color, w) => {
    ctx.strokeStyle = color; ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x + 10, y + 10); ctx.lineTo(x + TILE_SIZE - 10, y + TILE_SIZE - 10);
    ctx.moveTo(x + TILE_SIZE - 10, y + 10); ctx.lineTo(x + 10, y + TILE_SIZE - 10);
    ctx.stroke();
  };
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; rr(x + 4, y + 5, TILE_SIZE - 6, TILE_SIZE - 6, 8); ctx.fill();
  if (style === 'wood') {
    body('#5b2c10', 3, 8);
    body('#8a4a16', 7, 5);
    drawX('#d97706', 2);
    ctx.globalAlpha = 0.8; ctx.fillStyle = accent;
    ctx.fillRect(x + TILE_SIZE / 2 - 2, y + 4, 4, TILE_SIZE - 8);
    ctx.globalAlpha = 1;
  } else if (style === 'neon') {
    body('#141d2e', 3, 8);
    body('#1e2b42', 7, 5);
    ctx.strokeStyle = 'rgba(56,189,248,0.35)'; ctx.lineWidth = 1;
    rr(x + 3, y + 3, TILE_SIZE - 6, TILE_SIZE - 6, 8); ctx.stroke();
    drawX(accent, 2.2);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    [[8, 8], [TILE_SIZE - 8, 8], [8, TILE_SIZE - 8], [TILE_SIZE - 8, TILE_SIZE - 8]].forEach(([ox, oy]) => {
      ctx.beginPath(); ctx.arc(x + ox, y + oy, 1.5, 0, Math.PI * 2); ctx.fill();
    });
  } else if (style === 'metal') {
    body('#3f4652', 3, 7);
    body('#59616f', 7, 4);
    drawX('#fbbf24', 2.2);
    ctx.fillStyle = 'rgba(15,23,42,0.55)';
    ctx.fillRect(x + 4, y + 8, TILE_SIZE - 8, 3);
    ctx.fillStyle = 'rgba(251,191,36,0.5)';
    for (let i = 0; i < 4; i++) ctx.fillRect(x + 8 + i * 9, y + 9, 4, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    [[7, 20], [TILE_SIZE - 7, 20], [7, TILE_SIZE - 7], [TILE_SIZE - 7, TILE_SIZE - 7]].forEach(([ox, oy]) => {
      ctx.beginPath(); ctx.arc(x + ox, y + oy, 1.3, 0, Math.PI * 2); ctx.fill();
    });
  } else if (style === 'ice') {
    body('rgba(125,211,252,0.32)', 3, 8);
    body('rgba(224,242,254,0.22)', 7, 5);
    ctx.strokeStyle = 'rgba(224,242,254,0.55)'; ctx.lineWidth = 1.4;
    rr(x + 3, y + 3, TILE_SIZE - 6, TILE_SIZE - 6, 8); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(x + 12, y + 30 + h * 4); ctx.lineTo(x + 20, y + 20); ctx.lineTo(x + 33, y + 25); ctx.stroke();
    drawX('rgba(240,249,255,0.85)', 2);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath(); ctx.arc(x + 14, y + 12, 1.4, 0, Math.PI * 2); ctx.fill();
  } else if (style === 'obsidian') {
    body('#1a1014', 3, 8);
    body('#2a161d', 7, 5);
    drawX(`rgba(251,113,133,${0.7 + 0.15 * Math.sin(nowT * 2 + c)})`, 2.4);
    ctx.strokeStyle = 'rgba(251,113,133,0.35)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x + 8, y + 34); ctx.lineTo(x + 18, y + 40); ctx.stroke();
    ctx.fillStyle = 'rgba(254,205,211,0.35)';
    ctx.beginPath(); ctx.arc(x + TILE_SIZE / 2 - 2, y + 4, 2.4, 0, Math.PI * 2); ctx.fill();
  } else if (style === 'bamboo') {
    body('#4d5f2a', 3, 7);
    body('#6b7f3d', 7, 4);
    ctx.strokeStyle = 'rgba(34,48,14,0.65)'; ctx.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) {
      const oy = y + 14 + i * 9;
      ctx.beginPath(); ctx.moveTo(x + 8, oy); ctx.lineTo(x + TILE_SIZE - 8, oy); ctx.stroke();
    }
    drawX('#22300f', 2);
    ctx.fillStyle = 'rgba(22,101,52,0.55)';
    ctx.fillRect(x + 4, y + 18, 3, TILE_SIZE - 36);
    ctx.fillRect(x + TILE_SIZE - 7, y + 18, 3, TILE_SIZE - 36);
  } else if (style === 'dock') {
    body('#5b3a1c', 3, 7);
    body('#7a5227', 7, 4);
    ctx.strokeStyle = 'rgba(45,212,191,0.35)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x + 8, y + 12); ctx.lineTo(x + TILE_SIZE - 8, y + 12); ctx.stroke();
    drawX('#3b2512', 2);
    ctx.strokeStyle = 'rgba(214,177,106,0.5)'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(x + 9, y + TILE_SIZE - 9); ctx.lineTo(x + TILE_SIZE - 9, y + 20); ctx.stroke();
  } else {
    body('#b6c2d1', 3, 7);
    body('#e2e8f0', 7, 4);
    ctx.fillStyle = 'rgba(249,115,22,0.75)';
    ctx.fillRect(x + 4, y + 8, TILE_SIZE - 8, 3);
    ctx.fillRect(x + 4, y + TILE_SIZE - 11, TILE_SIZE - 8, 3);
    for (let i = 0; i < 4; i++) ctx.fillRect(x + 7 + i * 9, y + 9, 4, 2);
    drawX('#ea580c', 2.2);
    ctx.fillStyle = 'rgba(15,23,42,0.35)';
    ctx.beginPath(); ctx.arc(x + TILE_SIZE - 12, y + TILE_SIZE - 12, 2.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawBush(x, y, c, r, theme = MAPS[0]) {
  const style = theme.bushStyle || 'leaf';
  const sway = Math.sin(nowT * 1.6 + c * 0.7 + r * 1.1) * 3;
  ctx.save();
  if (style === 'leaf' || style === 'jungle') {
    ctx.fillStyle = '#0d3d24'; rr(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4, 12); ctx.fill();
    ctx.fillStyle = style === 'jungle' ? 'rgba(34,197,94,0.62)' : 'rgba(34,197,94,0.55)';
    [[14, 30], [26, 20], [34, 32], [22, 38]].forEach(([ox, oy], i) => {
      ctx.beginPath(); ctx.arc(x + ox + sway * (i % 2 ? 1 : -1), y + oy, 9 - i, 0, Math.PI * 2); ctx.fill();
    });
    ctx.fillStyle = theme.glow;
    ctx.beginPath(); ctx.arc(x + 20 + sway, y + 18, 5, 0, Math.PI * 2); ctx.fill();
    if (style === 'jungle') {
      ctx.fillStyle = 'rgba(250,204,21,0.55)';
      ctx.beginPath(); ctx.arc(x + 30 + sway * 0.4, y + 14, 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(244,114,182,0.5)';
      ctx.beginPath(); ctx.arc(x + 12 + sway * 0.6, y + 24, 1.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(134,239,172,0.35)'; ctx.lineWidth = 1.5;
    rr(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4, 12); ctx.stroke();
  } else if (style === 'dry') {
    ctx.fillStyle = '#3a3020'; rr(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(212,168,106,0.6)'; ctx.lineWidth = 1.6;
    for (let i = 0; i < 7; i++) {
      const ox = 8 + i * 5.2;
      const oy = 38 - ((c * 13 + r * 7 + i * 11) % 10);
      ctx.beginPath();
      ctx.moveTo(x + ox, y + oy);
      ctx.quadraticCurveTo(x + ox + sway * 0.5, y + oy - 8, x + ox + 2 + sway * 0.7, y + oy - 14);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(251,191,36,0.22)';
    ctx.beginPath(); ctx.arc(x + 12, y + 12, 2.6, 0, Math.PI * 2); ctx.fill();
  } else if (style === 'snow') {
    ctx.fillStyle = '#1a3a3e'; rr(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4, 12); ctx.fill();
    ctx.fillStyle = 'rgba(56,118,108,0.9)';
    [[14, 30], [26, 20], [34, 32], [22, 38]].forEach(([ox, oy], i) => {
      ctx.beginPath(); ctx.arc(x + ox + sway * (i % 2 ? 1 : -1), y + oy, 9 - i, 0, Math.PI * 2); ctx.fill();
    });
    ctx.fillStyle = 'rgba(240,249,255,0.82)';
    [[14, 26], [27, 16], [34, 28]].forEach(([ox, oy], i) => {
      ctx.beginPath(); ctx.arc(x + ox + sway * (i % 2 ? 1 : -1), y + oy, 6 - i, 0, Math.PI * 2); ctx.fill();
    });
    ctx.fillStyle = 'rgba(224,242,254,0.5)';
    ctx.beginPath(); ctx.arc(x + 38, y + 36, 1.4, 0, Math.PI * 2); ctx.fill();
  } else if (style === 'charred') {
    ctx.fillStyle = '#1a1014'; rr(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(87,45,54,0.8)'; ctx.lineWidth = 1.6;
    [[14, 36, 12, 18], [24, 38, 27, 14], [34, 36, 31, 20]].forEach(([x1, y1, x2, y2]) => {
      ctx.beginPath(); ctx.moveTo(x + x1, y + y1); ctx.lineTo(x + x2 + sway * 0.3, y + y2); ctx.stroke();
    });
    ctx.fillStyle = `rgba(251,146,60,${0.4 + 0.2 * Math.sin(nowT * 3 + c)})`;
    ctx.beginPath(); ctx.arc(x + 20 + sway, y + 24, 1.7, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 33, y + 30, 1.3, 0, Math.PI * 2); ctx.fill();
  } else if (style === 'blossom') {
    ctx.fillStyle = '#123321'; rr(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4, 12); ctx.fill();
    ctx.fillStyle = 'rgba(34,197,94,0.45)';
    [[14, 30], [26, 20], [34, 32], [22, 38]].forEach(([ox, oy], i) => {
      ctx.beginPath(); ctx.arc(x + ox + sway * (i % 2 ? 1 : -1), y + oy, 9 - i, 0, Math.PI * 2); ctx.fill();
    });
    ctx.fillStyle = 'rgba(249,168,212,0.75)';
    [[14, 22], [28, 16], [35, 26], [20, 34]].forEach(([ox, oy], i) => {
      ctx.beginPath(); ctx.arc(x + ox + sway * (i % 2 ? 1 : -1), y + oy, 4 - (i % 2), 0, Math.PI * 2); ctx.fill();
    });
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath(); ctx.arc(x + 14 + sway, y + 22, 1.2, 0, Math.PI * 2); ctx.fill();
  } else if (style === 'citybush') {
    ctx.fillStyle = '#16351f'; rr(x + 3, y + 3, TILE_SIZE - 6, TILE_SIZE - 6, 7); ctx.fill();
    ctx.fillStyle = 'rgba(34,197,94,0.5)';
    rr(x + 6, y + 6, TILE_SIZE - 12, TILE_SIZE - 12, 5); ctx.fill();
    ctx.fillStyle = 'rgba(20,83,45,0.55)';
    for (let i = 0; i < 3; i++) ctx.fillRect(x + 7 + i * 11, y + 10, 2, TILE_SIZE - 20);
    ctx.fillStyle = theme.accent; ctx.globalAlpha = 0.35;
    ctx.fillRect(x + 6, y + TILE_SIZE - 10, TILE_SIZE - 12, 2); ctx.globalAlpha = 1;
  } else if (style === 'reed') {
    ctx.fillStyle = '#123a35'; rr(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(163,196,102,0.55)'; ctx.lineWidth = 1.4;
    for (let i = 0; i < 6; i++) {
      const ox = 8 + i * 6;
      const tip = y + 10 + ((c * 7 + r * 11 + i * 5) % 8);
      ctx.beginPath();
      ctx.moveTo(x + ox, y + TILE_SIZE - 6);
      ctx.quadraticCurveTo(x + ox + sway * 0.6, y + 28, x + ox + 2 + sway, tip);
      ctx.stroke();
      ctx.fillStyle = 'rgba(132,204,22,0.35)';
      ctx.beginPath(); ctx.ellipse(x + ox + 2 + sway, tip + 2, 1.8, 4, 0, 0, Math.PI * 2); ctx.fill();
    }
  } else {
    ctx.fillStyle = '#1c2430'; rr(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(148,163,184,0.35)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(x + 24, y + 26, 12, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo(x + 14, y + 20 + i * 4); ctx.lineTo(x + 34, y + 20 + i * 4); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(226,232,240,0.12)';
    for (let i = 0; i < 3; i++) {
      const px = x + 18 + Math.sin(nowT * 1.4 + i * 2 + c) * 8;
      const py = y + 10 - ((nowT * 14 + i * 9 + c * 3) % 18);
      ctx.beginPath(); ctx.arc(px, py, 4 + i, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

function drawCrushed(x, y) {
  ctx.fillStyle = '#0a0d14'; ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
  ctx.strokeStyle = 'rgba(127,29,29,0.55)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x + 4, y + TILE_SIZE - 6); ctx.lineTo(x + TILE_SIZE - 6, y + 4); ctx.stroke();
  ctx.strokeStyle = 'rgba(248,113,113,0.18)'; ctx.lineWidth = 1;
  ctx.strokeRect(x + 1.5, y + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);
}

/* Moldura externa da arena: cada bioma tem uma "borda" com identidade própria
   (mar no Porto, vazio estelar na Estação, lava no Vulcão etc.). Só decorativa. */
function drawBorderTile(x, y, c, r, theme) {
  const style = theme.border || 'tech';
  const h = tileHash(c + 1, r + 3);
  let base = '#0b1220';
  if (style === 'sand') base = '#2a1f15';
  else if (style === 'ice') base = '#102b33';
  else if (style === 'lava') base = '#1a0d12';
  else if (style === 'jungle') base = '#0b1a12';
  else if (style === 'shrine') base = '#221626';
  else if (style === 'concrete') base = '#1a1b24';
  else if (style === 'water') base = '#0a2530';
  else if (style === 'space') base = '#05060d';
  ctx.save();
  ctx.fillStyle = base; ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
  if (style === 'sand') {
    ctx.strokeStyle = 'rgba(251,191,36,0.14)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x + 2, y + 16); ctx.quadraticCurveTo(x + 24, y + 11, x + 46, y + 18); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 2, y + 34); ctx.quadraticCurveTo(x + 24, y + 30, x + 46, y + 37); ctx.stroke();
    ctx.fillStyle = 'rgba(120,113,108,0.35)';
    ctx.beginPath(); ctx.arc(x + 10 + h * 24, y + 24, 2.4, 0, Math.PI * 2); ctx.fill();
  } else if (style === 'ice') {
    ctx.strokeStyle = 'rgba(224,242,254,0.30)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x + 4, y + 40); ctx.lineTo(x + 20, y + 24); ctx.lineTo(x + 30, y + 30); ctx.stroke();
    ctx.fillStyle = 'rgba(224,242,254,0.5)';
    ctx.beginPath(); ctx.arc(x + 12 + h * 22, y + 12, 1.4, 0, Math.PI * 2); ctx.fill();
  } else if (style === 'lava') {
    const glow = 0.28 + 0.08 * Math.sin(nowT * 2 + c * 0.7);
    ctx.strokeStyle = `rgba(251,113,133,${glow})`; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(x + 2, y + 26 + h * 8); ctx.lineTo(x + 18, y + 22); ctx.lineTo(x + 34, y + 34); ctx.lineTo(x + 46, y + 28); ctx.stroke();
    ctx.fillStyle = `rgba(251,146,60,${glow * 0.9})`;
    ctx.beginPath(); ctx.arc(x + 14 + h * 18, y + 14, 1.6, 0, Math.PI * 2); ctx.fill();
  } else if (style === 'jungle') {
    ctx.fillStyle = 'rgba(34,197,94,0.22)';
    [[10, 26, 11], [24, 16, 13], [37, 30, 10]].forEach(([ox, oy, rad]) => {
      ctx.beginPath(); ctx.arc(x + ox, y + oy, rad, 0, Math.PI * 2); ctx.fill();
    });
    ctx.strokeStyle = 'rgba(74,222,128,0.25)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(x + 6, y + 2); ctx.quadraticCurveTo(x + 14, y + 18, x + 8, y + 40); ctx.stroke();
    ctx.fillStyle = 'rgba(250,204,21,0.35)';
    ctx.beginPath(); ctx.arc(x + 30, y + 22, 1.5, 0, Math.PI * 2); ctx.fill();
  } else if (style === 'shrine') {
    ctx.strokeStyle = 'rgba(148,163,184,0.16)'; ctx.lineWidth = 1.2;
    ctx.strokeRect(x + 4, y + 6, 40, 16);
    ctx.strokeRect(x + 4, y + 24, 40, 16);
    ctx.fillStyle = 'rgba(249,168,212,0.28)';
    ctx.beginPath(); ctx.ellipse(x + 12 + h * 22, y + 36, 3, 1.5, h * 4, 0, Math.PI * 2); ctx.fill();
  } else if (style === 'concrete') {
    ctx.strokeStyle = 'rgba(148,163,184,0.14)'; ctx.lineWidth = 1;
    ctx.strokeRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x + 10, y + 8); ctx.lineTo(x + 22, y + 20); ctx.lineTo(x + 16, y + 34); ctx.stroke();
  } else if (style === 'water') {
    ctx.strokeStyle = 'rgba(94,234,212,0.20)'; ctx.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) {
      const oy = y + 10 + i * 13;
      const ph = nowT * 1.4 + i * 1.7 + c * 0.5;
      ctx.beginPath();
      ctx.moveTo(x + 2, oy + Math.sin(ph) * 2);
      ctx.quadraticCurveTo(x + 24, oy - 4 + Math.sin(ph + 1) * 3, x + 46, oy + Math.sin(ph + 2) * 2);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(204,251,241,0.28)';
    ctx.beginPath(); ctx.arc(x + 12 + h * 24, y + 14 + h * 18, 1.4, 0, Math.PI * 2); ctx.fill();
  } else if (style === 'space') {
    ctx.fillStyle = 'rgba(226,232,240,0.6)';
    [[10, 12], [32, 22], [20, 36], [38, 8]].forEach(([ox, oy], i) => {
      const tw = 0.35 + 0.35 * Math.sin(nowT * 1.6 + i * 2 + c);
      ctx.globalAlpha = tw;
      ctx.fillRect(x + ox + (h * 4 | 0), y + oy, 1.4, 1.4);
    });
    ctx.globalAlpha = 0.35; ctx.strokeStyle = 'rgba(192,132,252,0.5)'; ctx.lineWidth = 1;
    ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.moveTo(x + 2, y + 24); ctx.lineTo(x + 46, y + 24); ctx.stroke();
    ctx.setLineDash([]);
  } else {
    ctx.strokeStyle = 'rgba(56,189,248,0.22)'; ctx.lineWidth = 1.4;
    const ox = 6 + h * 24;
    ctx.beginPath(); ctx.moveTo(x + ox, y + 6); ctx.lineTo(x + ox + 12, y + 6); ctx.lineTo(x + ox + 12, y + 18); ctx.stroke();
    ctx.fillStyle = 'rgba(56,189,248,0.35)';
    ctx.beginPath(); ctx.arc(x + ox + 12, y + 18, 1.6, 0, Math.PI * 2); ctx.fill();
  }
  // Linha interna marcando o limite jogável
  const edgeColor = {
    tech: 'rgba(56,189,248,0.35)', sand: 'rgba(251,191,36,0.22)', ice: 'rgba(165,243,252,0.35)',
    lava: 'rgba(251,113,133,0.35)', jungle: 'rgba(52,211,153,0.25)', shrine: 'rgba(249,168,212,0.28)',
    concrete: 'rgba(167,139,250,0.28)', water: 'rgba(94,234,212,0.4)', space: 'rgba(192,132,252,0.4)'
  }[style] || 'rgba(148,163,184,0.25)';
  ctx.strokeStyle = edgeColor; ctx.lineWidth = 3;
  ctx.beginPath();
  if (c === 0) { ctx.moveTo(x + TILE_SIZE - 1.5, y); ctx.lineTo(x + TILE_SIZE - 1.5, y + TILE_SIZE); }
  if (c === GRID_SIZE - 1) { ctx.moveTo(x + 1.5, y); ctx.lineTo(x + 1.5, y + TILE_SIZE); }
  if (r === 0) { ctx.moveTo(x, y + TILE_SIZE - 1.5); ctx.lineTo(x + TILE_SIZE, y + TILE_SIZE - 1.5); }
  if (r === GRID_SIZE - 1) { ctx.moveTo(x, y + 1.5); ctx.lineTo(x + TILE_SIZE, y + 1.5); }
  ctx.stroke();
  ctx.restore();
}

/* Partículas ambientais por bioma (neve, brasas, pétalas, chuva, vagalumes...).
   Determinísticas por célula: não acumulam estado nem atrapalham a leitura. */
function drawAmbience(minC, maxC, minR, maxR, theme) {
  if (!QUALITY.ambience) return;
  const kind = theme.ambience || 'spark';
  const thresh = viewW < 520 ? 0.94 : 0.9;
  ctx.save();
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const t = grid[r][c];
      if (t !== CELL.FLOOR && t !== CELL.BUSH) continue;
      const h = tileHash(c, r);
      if (h < thresh) continue;
      const x = c * TILE_SIZE, y = r * TILE_SIZE;
      const px = x + 8 + ((h * 677) % (TILE_SIZE - 16));
      if (kind === 'snow') {
        const yy = y + ((nowT * 26 + h * 500) % TILE_SIZE);
        ctx.fillStyle = 'rgba(224,242,254,0.55)';
        ctx.beginPath(); ctx.arc(px + Math.sin(nowT * 0.8 + h * 12) * 6, yy, 1.7, 0, Math.PI * 2); ctx.fill();
      } else if (kind === 'ember') {
        const yy = y + TILE_SIZE - ((nowT * 34 + h * 400) % (TILE_SIZE + 10));
        ctx.fillStyle = `rgba(251,146,60,${0.28 + 0.18 * Math.sin(nowT * 4 + h * 9)})`;
        ctx.beginPath(); ctx.arc(px + Math.sin(nowT + h * 20) * 3, yy, 1.6, 0, Math.PI * 2); ctx.fill();
      } else if (kind === 'firefly') {
        const xx = px + Math.sin(nowT * 0.9 + h * 17) * 9;
        const yy = y + 14 + ((h * 503) % 24) + Math.cos(nowT * 0.7 + h * 11) * 6;
        ctx.fillStyle = `rgba(190,242,100,${0.25 + 0.25 * Math.sin(nowT * 2.6 + h * 30)})`;
        ctx.beginPath(); ctx.arc(xx, yy, 1.8, 0, Math.PI * 2); ctx.fill();
      } else if (kind === 'petal') {
        const yy = y + ((nowT * 20 + h * 480) % TILE_SIZE);
        const xx = px + Math.sin(nowT * 0.6 + h * 8) * 8;
        ctx.fillStyle = 'rgba(249,168,212,0.42)';
        ctx.beginPath(); ctx.ellipse(xx, yy, 3, 1.6, nowT * 1.4 + h * 7, 0, Math.PI * 2); ctx.fill();
      } else if (kind === 'sand') {
        const xx = x + TILE_SIZE - ((nowT * 36 + h * 600) % (TILE_SIZE * 2));
        ctx.strokeStyle = 'rgba(251,191,36,0.16)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(xx, y + 16 + h * 18); ctx.lineTo(xx + 10, y + 15 + h * 18); ctx.stroke();
      } else if (kind === 'rain') {
        const yy = y + ((nowT * 120 + h * 600) % TILE_SIZE);
        ctx.strokeStyle = 'rgba(148,163,184,0.22)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(px, yy); ctx.lineTo(px - 4, yy + 7); ctx.stroke();
      } else if (kind === 'spray') {
        const yy = y + 10 + ((h * 401) % 26) + Math.sin(nowT * 1.2 + h * 9) * 5;
        ctx.fillStyle = 'rgba(204,251,241,0.28)';
        ctx.beginPath(); ctx.arc(px + Math.sin(nowT * 0.8 + h * 14) * 5, yy, 1.4, 0, Math.PI * 2); ctx.fill();
      } else if (kind === 'dust') {
        const yy = y + 8 + ((h * 509) % 30) + Math.cos(nowT * 0.6 + h * 13) * 5;
        ctx.fillStyle = 'rgba(192,132,252,0.26)';
        ctx.beginPath(); ctx.arc(px + Math.sin(nowT * 0.5 + h * 21) * 7, yy, 1.5, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = `rgba(56,189,248,${0.18 + 0.12 * Math.sin(nowT * 3 + h * 25)})`;
        ctx.beginPath(); ctx.arc(px, y + 12 + ((h * 307) % 24), 1.4, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  ctx.restore();
}

function drawAirdropCrate(x, y) {
  ctx.fillStyle = '#78350f'; rr(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4, 8); ctx.fill();
  ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 3; ctx.stroke();
  ctx.font = '24px "Segoe UI Emoji", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('📦', x + TILE_SIZE / 2, y + TILE_SIZE / 2 + 1);
}

function drawCryoTile(x, y) {
  ctx.fillStyle = 'rgba(103,232,249,0.22)'; rr(x + 3, y + 3, TILE_SIZE - 6, TILE_SIZE - 6, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(165,243,252,0.65)'; ctx.lineWidth = 1.5; ctx.stroke();
}

/* ---- Fumaça tática (bomba SMOKE) ----
   Nuvem opaca para inimigos (oculta quem está dentro) e semitransparente para
   o dono/aliados. O sprite radial é gerado UMA vez e reutilizado, então o
   custo por frame é só drawImage — sem gradiente novo por partícula. */
let smokeSpriteCache = null;
function smokePuffSprite() {
  if (smokeSpriteCache) return smokeSpriteCache;
  const off = document.createElement('canvas');
  off.width = 128; off.height = 128;
  const g = off.getContext('2d');
  const rg = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  rg.addColorStop(0, 'rgba(241,245,249,0.97)');
  rg.addColorStop(0.55, 'rgba(203,213,225,0.8)');
  rg.addColorStop(1, 'rgba(148,163,184,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, 128, 128);
  smokeSpriteCache = off;
  return off;
}

function drawSmokeZones() {
  if (!smokeZones.length) return;
  const h = (typeof visionFighter === 'function') ? visionFighter() : getHuman();
  const sprite = smokePuffSprite();
  for (const z of smokeZones) {
    const ally = !!(h && (z.ownerId === h.id || (z.teamId && h.team === z.teamId && h.team !== 0)));
    const inside = !!(h && Math.hypot(h.x - z.x, h.y - z.y) < z.radius * 0.9);
    const alpha = (ally || inside) ? 0.42 : 0.96;
    const R = z.radius;
    ctx.save();
    ctx.globalAlpha = alpha;
    for (let i = 0; i < 7; i++) {
      const a = z.id * 1.7 + i * 2.399;
      const dist = R * (0.16 + (i % 3) * 0.24);
      const px = z.x + Math.cos(a) * dist + Math.sin(nowT * 0.9 + i) * 3.5;
      const py = z.y + Math.sin(a) * dist * 0.9 + Math.cos(nowT * 0.7 + i) * 3.5;
      const size = R * (1.0 - (i % 3) * 0.1);
      ctx.drawImage(sprite, px - size, py - size, size * 2, size * 2);
    }
    ctx.drawImage(sprite, z.x - R * 0.95, z.y - R * 0.95, R * 1.9, R * 1.9);
    ctx.restore();
  }
}

/* Moitas: o dono/aliado dentro vê o arbusto a 45% (consegue se enxergar);
   inimigo dentro fica coberto pela copa opaca. */
function drawBushOccluders(minC, maxC, minR, maxR) {
  const human = (typeof visionFighter === 'function') ? visionFighter() : getHuman();
  if (!human) return;
  // Agrupa só as células com lutador dentro (evita varrer o mapa inteiro).
  const occupied = new Map();
  for (const f of fighters) {
    if (!f.alive) continue;
    const c = Math.floor(f.x / TILE_SIZE), r = Math.floor(f.y / TILE_SIZE);
    if (c < minC || c > maxC || r < minR || r > maxR) continue;
    const key = c + ',' + r;
    const entry = occupied.get(key) || { c, r, ally: false };
    if (f === human || (f.team !== 0 && f.team === human.team)) entry.ally = true;
    occupied.set(key, entry);
  }
  for (const { c, r, ally } of occupied.values()) {
    if (grid[r][c] !== CELL.BUSH) continue;
    ctx.save();
    ctx.globalAlpha = ally ? 0.45 : 1;
    drawBush(c * TILE_SIZE, r * TILE_SIZE, c, r, match.theme || MAPS[0]);
    ctx.restore();
  }
}

/* Cache de gradientes radiais por chave (cor + geometria). Gradientes do canvas
   são transformados só no momento do desenho (confirmado), então criar na
   origem e desenhar sob translate(x,y) dá o mesmo resultado — sem alocar um
   CanvasGradient por entidade a cada frame. */
const radialGradCache = new Map();
function radialCachedGrad(key, x0, y0, r0, x1, y1, r1, stops) {
  let g = radialGradCache.get(key);
  if (!g) {
    if (radialGradCache.size > 64) radialGradCache.clear();
    g = ctx.createRadialGradient(x0, y0, r0, x1, y1, r1);
    for (const [off, col] of stops) g.addColorStop(off, col);
    radialGradCache.set(key, g);
  }
  return g;
}

function drawPortals() {
  portals.forEach(p => {
    const { x, y } = tileCenter(p.c, p.r);
    const pulse = 0.72 + Math.sin(nowT * 3 + p.c) * 0.12;
    ctx.save(); ctx.globalAlpha = 0.85;
    const grad = radialCachedGrad('portal|' + p.color, 0, 0, 2, 0, 0, TILE_SIZE * 0.55, [[0, p.color], [1, 'rgba(15,23,42,0)']]);
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(0, 0, TILE_SIZE * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = p.color; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(x, y, TILE_SIZE * 0.34 * pulse, nowT * 2, nowT * 2 + Math.PI * 1.5); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, TILE_SIZE * 0.22, -nowT * 2.5, -nowT * 2.5 + Math.PI * 1.2); ctx.stroke();
    ctx.restore();
  });
}

function drawPowerups() {
  powerups.forEach(pu => {
    const meta = POWERUP_TYPES[pu.type];
    const bob = Math.sin(nowT * 3 + pu.bobPhase) * 3;
    ctx.save(); ctx.globalAlpha = 0.9;
    const glow = radialCachedGrad('powerup|' + meta.color, 0, 0, 2, 0, 0, 20, [[0, meta.color], [1, 'rgba(15,23,42,0)']]);
    ctx.save();
    ctx.translate(pu.x, pu.y + bob);
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, 20, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = meta.color; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(pu.x, pu.y + bob, 12, 0, Math.PI * 2); ctx.stroke();
    ctx.font = '17px "Segoe UI Emoji", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(meta.icon, pu.x, pu.y + bob + 1);
    ctx.restore();
  });
}

function drawBlastTelegraphs() {
  if (!bombs.length) return;
  const time = performance.now() / 1000;
  for (const b of bombs) {
    if (b.exploded || b.fuse > 0.8) continue;
    const p = 1 - clamp(b.fuse / 0.8, 0, 1);
    const alpha = clamp(0.16 + p * 0.24 + Math.sin(time * 20) * 0.06, 0.08, 0.5);
    if (b.type === 'SHOCK') {
      const radius = 1.6 * TILE_SIZE;
      ctx.save();
      ctx.fillStyle = `rgba(244,63,94,${alpha * 0.55})`;
      ctx.beginPath(); ctx.arc(b.x, b.y, radius * (0.92 + Math.sin(time * 18) * 0.03), 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = `rgba(254,205,211,${Math.min(0.85, alpha + 0.25)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(b.x, b.y, radius, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      continue;
    }
    // Células do telegrafe são estáveis enquanto a bomba não anda (chute) nem
    // o grid muda (caixa destruída). Cacheia por gridRev + célula/rota + tipo,
    // em vez de realocar o array a cada frame.
    const bc = Math.floor(b.x / TILE_SIZE), br = Math.floor(b.y / TILE_SIZE);
    let cells;
    if (b.cells && b.cellsRev === gridRev && b.cellsC === bc && b.cellsR === br && b.cellsType === b.type) {
      cells = b.cells;
    } else {
      cells = bombBlastPreview(b);
      b.cells = cells; b.cellsRev = gridRev; b.cellsC = bc; b.cellsR = br; b.cellsType = b.type;
    }
    ctx.save();
    for (const cell of cells) {
      const x = cell.c * TILE_SIZE, y = cell.r * TILE_SIZE;
      ctx.fillStyle = `rgba(244,63,94,${alpha})`;
      rr(x + 3, y + 3, TILE_SIZE - 6, TILE_SIZE - 6, 8); ctx.fill();
      ctx.strokeStyle = `rgba(254,205,211,${Math.min(0.9, alpha + 0.22)})`;
      ctx.lineWidth = 1.5 + p * 1.2;
      rr(x + 3, y + 3, TILE_SIZE - 6, TILE_SIZE - 6, 8); ctx.stroke();
    }
    ctx.restore();
  }
}

/* Espelha exatamente a área que a explosão atingirá (paredes bloqueiam). */
function bombBlastPreview(b) {
  const bc = Math.floor(b.x / TILE_SIZE), br = Math.floor(b.y / TILE_SIZE);
  const cells = [{ c: bc, r: br }];
  const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  const cryo = b.type === 'CRYO';
  for (const [dx, dy] of dirs) {
    for (let i = 1; i <= b.range; i++) {
      const c = bc + dx * i, r = br + dy * i;
      if (!inBounds(c, r)) break;
      const t = grid[r][c];
      if (t === CELL.CRUSHED || t === CELL.PILLAR) break;
      if (cryo) {
        if (t === CELL.CRATE || t === CELL.AIRDROP_CRATE) break;
        cells.push({ c, r });
      } else {
        cells.push({ c, r });
        if (t === CELL.CRATE || t === CELL.AIRDROP_CRATE) break;
      }
    }
  }
  return cells;
}

function drawBombSkinBody(b, skin, pulse) {
  const x = b.x, y = b.y;
  if (skin.id === 'dynamite') {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.12);
    for (let i = -1; i <= 1; i++) {
      const ox = i * 8;
      ctx.fillStyle = i === 0 ? '#dc2626' : '#b91c1c';
      rr(ox - 4, -14 * pulse, 8, 28 * pulse, 4); ctx.fill();
      ctx.strokeStyle = 'rgba(254,202,202,0.55)'; ctx.lineWidth = 1;
      rr(ox - 4, -14 * pulse, 8, 28 * pulse, 4); ctx.stroke();
    }
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-14, -3, 28, 6);
    ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(2, -14); ctx.quadraticCurveTo(9, -20, 12, -25); ctx.stroke();
    ctx.restore();
    return;
  }
  if (skin.id === 'plasma') {
    const glow = ctx.createRadialGradient(x, y, 1, x, y, 19 * pulse);
    glow.addColorStop(0, '#e0f2fe');
    glow.addColorStop(0.35, '#22d3ee');
    glow.addColorStop(1, 'rgba(14,165,233,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y, 19 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0e2a3a';
    ctx.beginPath(); ctx.arc(x, y, 12 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#67e8f9'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, 12 * pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(224,242,254,0.85)'; ctx.lineWidth = 1.5;
    const orbit = nowT * 4 + b.seed;
    ctx.beginPath(); ctx.arc(x + Math.cos(orbit) * 16, y + Math.sin(orbit) * 16, 2.6, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath(); ctx.arc(x, y, 4.5 + Math.sin(nowT * 12) * 0.8, 0, Math.PI * 2); ctx.fill();
    return;
  }
  if (skin.id === 'crystal') {
    ctx.save();
    ctx.translate(x, y);
    const gem = ctx.createLinearGradient(-10, -13, 12, 14);
    gem.addColorStop(0, '#c4b5fd');
    gem.addColorStop(0.5, '#8b5cf6');
    gem.addColorStop(1, '#38bdf8');
    ctx.fillStyle = gem;
    ctx.beginPath();
    ctx.moveTo(0, -15 * pulse); ctx.lineTo(12 * pulse, -4); ctx.lineTo(8, 13 * pulse);
    ctx.lineTo(-8, 13 * pulse); ctx.lineTo(-12 * pulse, -4); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(245,243,255,0.8)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(0, 13); ctx.moveTo(-12, -4); ctx.lineTo(12, -4); ctx.stroke();
    ctx.restore();
    return;
  }
  if (skin.id === 'blackhole') {
    const hole = ctx.createRadialGradient(x, y, 1, x, y, 20 * pulse);
    hole.addColorStop(0, '#000000');
    hole.addColorStop(0.55, '#111827');
    hole.addColorStop(0.8, 'rgba(124,58,237,0.55)');
    hole.addColorStop(1, 'rgba(124,58,237,0)');
    ctx.fillStyle = hole;
    ctx.beginPath(); ctx.arc(x, y, 20 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(196,181,253,0.85)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(x, y, 17 * pulse, 6 * pulse, nowT * 2 + b.seed, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.arc(x, y, 9 * pulse, 0, Math.PI * 2); ctx.fill();
    return;
  }
  if (skin.id === 'deathstar') {
    const hull = ctx.createRadialGradient(x - 5, y - 6, 2, x, y, 16 * pulse);
    hull.addColorStop(0, '#e2e8f0');
    hull.addColorStop(0.6, '#64748b');
    hull.addColorStop(1, '#1e293b');
    ctx.fillStyle = hull;
    ctx.beginPath(); ctx.arc(x, y, 15 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(163,230,53,0.85)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(x, y, 15 * pulse, 4.5 * pulse, -0.35, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#a3e635';
    ctx.beginPath(); ctx.arc(x - 4, y, 3.4, 0, Math.PI * 2); ctx.fill();
    return;
  }
  // Clássica: esfera metálica com pavio
  const metal = ctx.createRadialGradient(x - 5, y - 6, 2, x, y, 16 * pulse);
  metal.addColorStop(0, '#64748b');
  metal.addColorStop(0.5, '#1f2937');
  metal.addColorStop(1, '#0b1220');
  ctx.fillStyle = metal;
  ctx.beginPath(); ctx.arc(x, y, 15 * pulse, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = skin.color; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(x, y, 15 * pulse, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(x - 3, y - 3, 9, -2.4, -0.6); ctx.stroke();
  ctx.strokeStyle = '#d97706'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x + 3, y - 13); ctx.quadraticCurveTo(x + 9, y - 20, x + 13, y - 22); ctx.stroke();
  const spark = 0.6 + Math.abs(Math.sin(nowT * 18)) * 0.4;
  ctx.fillStyle = `rgba(254,240,138,${spark})`;
  ctx.beginPath(); ctx.arc(x + 13, y - 22, 2.6, 0, Math.PI * 2); ctx.fill();
}

function drawBombs() {
  bombs.forEach(b => {
    if (b.exploded) return;
    const isNormal = b.type === 'NORMAL';
    const meta = isNormal
      ? { color: getBombSkin(b.skinId).color }
      : b.type === 'C4' ? { color: '#f43f5e', icon: '📡' } : b.type === 'SHOCK' ? { color: '#fbbf24', icon: '🌀' } : b.type === 'SMOKE' ? { color: '#cbd5e1', icon: '💨' } : { color: '#67e8f9', icon: '❄️' };
    const blink = b.fuse < 0.9 ? 0.55 + Math.abs(Math.sin(nowT * 16)) * 0.45 : 1;
    const pulse = 1 + Math.sin(nowT * 10 + b.seed) * 0.07;
    ctx.save(); ctx.globalAlpha = blink;
    const glow = radialCachedGrad('bombglow|' + meta.color, 0, 0, 2, 0, 0, 26, [[0, meta.color], [1, 'rgba(15,23,42,0)']]);
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, 26, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // Anel do TIME (2v2/3v3): na hora dá pra ver de quem é a bomba — azul =
    // seu time (sem dano em você), vermelho = inimigo. Some fora de modo time.
    if (MODE_CONFIG[match.mode] && MODE_CONFIG[match.mode].teamMode) {
      const owner = fighters.find(x => x.id === b.ownerId);
      const myTeam = (getHuman() || {}).team || 0;
      if (owner && myTeam) {
        const ally = owner.team === myTeam;
        ctx.beginPath(); ctx.arc(b.x, b.y, 19, 0, Math.PI * 2);
        ctx.strokeStyle = ally ? 'rgba(56,189,248,0.22)' : 'rgba(248,113,113,0.22)';
        ctx.lineWidth = 7; ctx.stroke();
        ctx.beginPath(); ctx.arc(b.x, b.y, 19, 0, Math.PI * 2);
        ctx.strokeStyle = ally ? 'rgba(56,189,248,0.95)' : 'rgba(248,113,113,0.95)';
        ctx.lineWidth = 2.2; ctx.stroke();
      }
    }
    if (b.isHeavy) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(nowT * 1.6 + b.seed);
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = 'rgba(251,146,60,0.95)';
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(0, 0, 23 * pulse, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    if (isNormal) {
      const bombCosmetic = getBombSkin(b.skinId);
      drawBombVisual(ctx, b.skinId || 'classic', b.x, b.y, 34 * pulse * (b.isHeavy ? 1.18 : 1), nowT + b.seed);
      // Bombas lendárias/míticas ganham anéis girando ao redor.
      const bombRank = rarityTier(bombCosmetic.rarity);
      if (bombRank >= 4) {
        const meta = rarityMeta(bombCosmetic.rarity);
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(nowT * (bombRank >= 5 ? 2.2 : 1.3) + b.seed);
        ctx.strokeStyle = hexA(meta.color, 0.6);
        ctx.lineWidth = 1.6;
        ctx.setLineDash([7, 8]);
        ctx.beginPath(); ctx.arc(0, 0, 22 * pulse, 0, Math.PI * 2); ctx.stroke();
        ctx.rotate(-nowT * (bombRank >= 5 ? 3.4 : 2.1));
        ctx.setLineDash([3, 9]);
        ctx.beginPath(); ctx.arc(0, 0, 26 * pulse, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = hexA(meta.color, 0.8);
        for (let i = 0; i < (bombRank >= 5 ? 4 : 3); i++) {
          const a = (i / (bombRank >= 5 ? 4 : 3)) * Math.PI * 2 + b.seed;
          ctx.beginPath(); ctx.arc(Math.cos(a) * 24, Math.sin(a) * 24, 1.8, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }
    } else {
      ctx.fillStyle = '#111827';
      ctx.beginPath(); ctx.arc(b.x, b.y, 15 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = meta.color; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.font = '16px "Segoe UI Emoji", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(meta.icon, b.x, b.y + 1);
    }
    ctx.restore();
  });
}

function drawTacticalPings() {
  if (!netTacPings.length) return;
  const nowMs = performance.now();
  for (let i = netTacPings.length - 1; i >= 0; i--) {
    if (nowMs - netTacPings[i].at > 3500) netTacPings.splice(i, 1);
  }
  for (const p of netTacPings) {
    const age = clamp((nowMs - p.at) / 3500, 0, 1);
    const a = 1 - age;
    const icon = p.kind === 'cuidado' ? '⚠️' : p.kind === 'vamos' ? '📣' : p.kind === 'plantando' ? '💣' : '📍';
    const label = p.kind === 'cuidado' ? 'CUIDADO AQUI!' : p.kind === 'vamos' ? 'VEM COMIGO!' : p.kind === 'plantando' ? 'PLANTANDO!' : 'AQUI!';
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = 'rgba(34,211,238,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, 14 + age * 46, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = a * 0.55;
    ctx.beginPath(); ctx.arc(p.x, p.y, 8 + age * 24, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = a;
    ctx.font = '18px "Segoe UI Emoji", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(icon, p.x, p.y - 8 - age * 10);
    ctx.font = 'bold 10px Inter, sans-serif';
    ctx.fillStyle = '#a5f3fc';
    ctx.strokeStyle = 'rgba(2,6,23,0.85)';
    ctx.lineWidth = 3;
    ctx.strokeText(label, p.x, p.y + 18);
    ctx.fillText(label, p.x, p.y + 18);
    ctx.restore();
  }
}

function drawAirdropBeacon() {
  if (!activeAirdrop || activeAirdrop.landed) return;
  const { x, y } = tileCenter(activeAirdrop.c, activeAirdrop.r);
  const t = 1 - clamp(activeAirdrop.timer / 7, 0, 1);
  const fall = (1 - t) * 320;
  const bob = Math.sin(nowT * 6) * 4;
  ctx.save();
  ctx.strokeStyle = 'rgba(251,191,36,0.75)'; ctx.lineWidth = 3;
  ctx.setLineDash([8, 8]);
  ctx.beginPath(); ctx.arc(x, y, 20 + Math.sin(nowT * 4) * 4, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = '26px "Segoe UI Emoji", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.globalAlpha = 0.95;
  ctx.fillText('📦', x, y - fall + bob);
  ctx.restore();
}

function deviceAccent(f) {
  if (f.device === 'p1') return { solid: '#34d399', light: '#a7f3d0' };
  if (f.device === 'p2') return { solid: '#38bdf8', light: '#bae6fd' };
  const p = humanAccentByDevice(f.device);
  if (p) return p;
  return null;
}
function humanAccentByDevice(device) {
  // Paleta por slot humano (p3..p6) para 2v2/3v3 diferenciar cada jogador.
  const map = {
    p3: { solid: '#f59e0b', light: '#fed7aa' },
    p4: { solid: '#a78bfa', light: '#ddd6fe' },
    p5: { solid: '#f472b6', light: '#fbcfe8' },
    p6: { solid: '#22d3ee', light: '#a5f3fc' }
  };
  return map[device] || null;
}

function drawFighterLabels(f) {
  ctx.save();
  const topY = (f._labelY != null) ? f._labelY : (f.y - PLAYER_RADIUS - 10);
  const pillY = topY - 15;
  // Escudo coletado: aro fino na base (nunca corta a cintura do sprite)
  if (f.shield) {
    ctx.beginPath(); ctx.ellipse(f.x, f.y + 13, PLAYER_RADIUS * 0.95, PLAYER_RADIUS * 0.34, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(34,211,238,0.9)'; ctx.lineWidth = 1.8; ctx.stroke();
  }
  // Marcador do jogador local (logo acima do nome)
  if (f.isHuman) {
    const accent = deviceAccent(f);
    ctx.beginPath();
    ctx.moveTo(f.x, pillY - 4);
    ctx.lineTo(f.x - 5, pillY - 12);
    ctx.lineTo(f.x + 5, pillY - 12);
    ctx.closePath();
    ctx.fillStyle = accent ? accent.solid : '#34d399'; ctx.fill();
  }
  // Estrela em bots aliados
  if (f.team === 1 && !f.isHuman) {
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#34d399';
    ctx.fillText('★', f.x, pillY - 8);
  }
  // Nome (pílula escura) — colada na cabeça do personagem
  const near = f.isHuman || f.team === 1 || Math.hypot(f.x - cam.x, f.y - cam.y) < 460;
  if (near && f.name) {
    ctx.font = 'bold 11px Inter, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const label = f.name;
    const w = ctx.measureText(label).width + 12;
    ctx.fillStyle = 'rgba(2,6,23,0.72)';
    rr(f.x - w / 2, pillY, w, 14, 7); ctx.fill();
    if (f.team === 1) ctx.fillStyle = '#a7f3d0';
    else if (f.team === 2) ctx.fillStyle = '#fecaca';
    else ctx.fillStyle = '#e2e8f0';
    ctx.fillText(label, f.x, pillY + 7);
  }
  ctx.restore();
}

function drawFighterGround(f) {
  const gy = f.y + 13;
  // Sombra suave
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath(); ctx.ellipse(f.x, gy, PLAYER_RADIUS * 0.98, PLAYER_RADIUS * 0.36, 0, 0, Math.PI * 2); ctx.fill();
  // Aro oval fino do time/cor do jogador, exclusivamente na base dos pés
  ctx.strokeStyle = f.team === 1 ? 'rgba(52,211,153,0.8)'
    : f.team === 2 ? 'rgba(248,113,113,0.8)'
    : (f.isHuman ? 'rgba(226,232,240,0.55)' : 'rgba(148,163,184,0.45)');
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.ellipse(f.x, gy, PLAYER_RADIUS * 0.95, PLAYER_RADIUS * 0.32, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

function drawFighters() {
  for (const f of fighters) {
    const dying = !f.alive && f.dying;
    if (!f.alive && !dying) continue;
    // PERSONAGENS REAIS (sprite PNG) — caminho principal
    if (typeof drawCharacterBody === 'function' && typeof fighterCharacter === 'function') {
      const chr = fighterCharacter(f);
      if (dying) {
        const t = clamp(1 - (f.dyingTime || 0) / 1.5, 0, 1);
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - t * 0.92);
        ctx.translate(f.x, f.y - t * 18);
        ctx.rotate(t * 0.85);
        ctx.translate(-f.x, -f.y);
        drawCharacterBody(f, chr);
        ctx.restore();
        continue;
      }
      drawFighterGround(f);   // piso único ANTES do sprite
      drawCharacterBody(f, chr);
      drawFighterLabels(f);
      continue;
    }
    if (!f.alive) continue;
    const accent = deviceAccent(f);
    let alpha = 1;
    if (f.inBush && !f.isHuman) alpha = 0.6;
    if (f.invulnTimer > 0 && Math.floor(nowT * 16) % 2 === 0) alpha *= 0.55;
    ctx.save(); ctx.globalAlpha = alpha;
    const isLocal = f.isHuman && !match.demoMode && controlOf(f.device) !== null;
    const look = isLocal ? resolvePlayerLook() : null;
    const profileLook = PROFILE_DEFS[f.name] || null;
    const bodyColor = look ? look.body : (profileLook ? profileLook.body : f.color);
    const visorColor = look ? look.visor : (profileLook ? profileLook.visor : f.visor);
    const skin = f.skin ? getSkin(f.skin) : null;
    const accentCol = look ? look.accent : (skin ? skin.accent : (accent ? accent.solid : '#0f172a'));
    const moving = Math.hypot(f.vx, f.vy) > 20;
    const step = moving ? Math.sin(nowT * 16 + f.name.length) * 3 : 0;

    ctx.beginPath();
    ctx.ellipse(f.x, f.y + 11, PLAYER_RADIUS * 1.02, PLAYER_RADIUS * 0.46, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.38)'; ctx.fill();

    // Botas com passada animada
    ctx.fillStyle = shadeColor(accentCol, -55);
    ctx.beginPath(); ctx.ellipse(f.x - 6.5, f.y + PLAYER_RADIUS * 0.72 + step, 4.6, 3.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(f.x + 6.5, f.y + PLAYER_RADIUS * 0.72 - step, 4.6, 3.4, 0, 0, Math.PI * 2); ctx.fill();

    // Mochila de bombas
    const bx = f.x + Math.cos(f.facingAngle + Math.PI) * (PLAYER_RADIUS * 0.62);
    const by = f.y + Math.sin(f.facingAngle + Math.PI) * (PLAYER_RADIUS * 0.62);
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(f.facingAngle);
    ctx.fillStyle = '#0f172a'; rr(-5, -7, 10, 14, 4); ctx.fill();
    ctx.strokeStyle = accentCol; ctx.lineWidth = 1.6; rr(-5, -7, 10, 14, 4); ctx.stroke();
    ctx.fillStyle = '#f97316';
    ctx.beginPath(); ctx.arc(0, 1, 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // Corpo (gradiente cacheado por cor; desenha via translate)
    const bodyGrad = radialCachedGrad('body|' + bodyColor, -5, -7, 2, 0, 0, PLAYER_RADIUS * 1.1,
      [[0, '#ffffff'], [0.28, bodyColor], [0.86, shadeColor(bodyColor, -42)], [1, '#0b1220']]);
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.beginPath(); ctx.arc(0, 0, PLAYER_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = bodyGrad; ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(f.x, f.y, PLAYER_RADIUS - 4.5, -2.5, -0.4);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.6; ctx.stroke();

    // Aro de time/skin
    ctx.lineWidth = f.isHuman ? 3 : 2;
    if (f.team === 1) ctx.strokeStyle = '#34d399';
    else if (f.team === 2) ctx.strokeStyle = '#f87171';
    else ctx.strokeStyle = accentCol;
    ctx.beginPath(); ctx.arc(f.x, f.y, PLAYER_RADIUS, 0, Math.PI * 2); ctx.stroke();

    // Visor com brilho
    const ang = f.facingAngle;
    ctx.save();
    if (QUALITY.glow) { ctx.shadowColor = visorColor; ctx.shadowBlur = 7; }
    ctx.beginPath();
    ctx.arc(f.x + Math.cos(ang) * 4, f.y + Math.sin(ang) * 4, 6.2, ang - 0.95, ang + 0.95);
    ctx.strokeStyle = visorColor; ctx.lineWidth = 3.2; ctx.stroke();
    ctx.restore();
    // Detalhes exclusivos das skins equipadas
    if (look && look.skinId === 'guardian') {
      ctx.strokeStyle = 'rgba(254,243,199,0.85)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(f.x, f.y - 2, PLAYER_RADIUS + 4, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
    } else if (look && look.skinId === 'cyber') {
      ctx.strokeStyle = 'rgba(207,250,254,0.7)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(f.x, f.y, PLAYER_RADIUS - 5, ang + 1.1, ang + 2.2); ctx.stroke();
      ctx.beginPath(); ctx.arc(f.x, f.y, PLAYER_RADIUS - 5, ang - 2.2, ang - 1.1); ctx.stroke();
    } else if (look && look.skinId === 'pyro') {
      const ember = 0.5 + Math.abs(Math.sin(nowT * 5 + f.name.length)) * 0.5;
      ctx.fillStyle = `rgba(249,115,22,${0.35 + ember * 0.3})`;
      ctx.beginPath(); ctx.arc(f.x, f.y, PLAYER_RADIUS + 2, 0, Math.PI * 2); ctx.fill();
    }
    // Skins lendárias/míticas: aura pulsante + partículas orbitando
    // dentro do raio de 1 tile (32px).
    const cosmeticSkinId = f.cosmeticSkin || (look ? look.skinId : null);
    const skinRank = cosmeticSkinId ? rarityTier(cosmeticRarity('skins', cosmeticSkinId)) : 0;
    if (skinRank >= 4) {
      const meta = rarityMeta(cosmeticRarity('skins', cosmeticSkinId));
      const pulse = 0.6 + Math.sin(nowT * 3 + f.name.length) * 0.25;
      const auraR = TILE_SIZE * (0.82 + pulse * 0.12);
      const aura = ctx.createRadialGradient(f.x, f.y, PLAYER_RADIUS * 0.5, f.x, f.y, auraR);
      aura.addColorStop(0, hexA(meta.color, 0.02));
      aura.addColorStop(0.7, hexA(meta.color, 0.10 + pulse * 0.06));
      aura.addColorStop(1, hexA(meta.color, 0));
      ctx.fillStyle = aura;
      ctx.beginPath(); ctx.arc(f.x, f.y, auraR, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = hexA(meta.color, 0.35 + pulse * 0.2);
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 7]);
      ctx.lineDashOffset = -nowT * 26;
      ctx.beginPath(); ctx.arc(f.x, f.y, PLAYER_RADIUS + 7, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      const orbitCount = QUALITY.glow ? (skinRank >= 5 ? 6 : 4) : 0;
      for (let i = 0; i < orbitCount; i++) {
        const a = nowT * (skinRank >= 5 ? 1.6 : 1.1) + (i / orbitCount) * Math.PI * 2;
        const r = PLAYER_RADIUS + 9 + Math.sin(nowT * 2 + i) * 3;
        ctx.fillStyle = hexA(meta.color, 0.75);
        ctx.beginPath(); ctx.arc(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r * 0.9, skinRank >= 5 ? 2.4 : 1.9, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (f.shield) {
      ctx.beginPath(); ctx.arc(f.x, f.y, PLAYER_RADIUS + 5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(34,211,238,0.9)'; ctx.lineWidth = 2; ctx.stroke();
    }
    if (f.isHuman) {
      ctx.beginPath();
      ctx.moveTo(f.x, f.y - PLAYER_RADIUS - 5);
      ctx.lineTo(f.x - 5, f.y - PLAYER_RADIUS - 13);
      ctx.lineTo(f.x + 5, f.y - PLAYER_RADIUS - 13);
      ctx.closePath();
      ctx.fillStyle = accent ? accent.solid : '#34d399'; ctx.fill();
    }
    
    // 🆕 Estrela verde em bots aliados
    if (f.team === 1 && !f.isHuman) {
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#34d399';
      ctx.fillText('★', f.x, f.y - PLAYER_RADIUS - 10);
    }
    
    const near = f.isHuman || f.team === 1 || Math.hypot(f.x - cam.x, f.y - cam.y) < 430;
    if (near) {
      ctx.font = 'bold 11px Inter, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const label = f.name;
      const w = ctx.measureText(label).width + 12;
      ctx.fillStyle = 'rgba(2,6,23,0.72)';
      rr(f.x - w / 2, f.y - PLAYER_RADIUS - 16, w, 14, 7); ctx.fill();
      if (f.team === 1) ctx.fillStyle = '#a7f3d0';
      else if (f.team === 2) ctx.fillStyle = '#fecaca';
      else ctx.fillStyle = accent ? accent.light : '#e2e8f0';
      ctx.fillText(label, f.x, f.y - PLAYER_RADIUS - 8);
    }
    ctx.restore();
  }
}

function drawExplosions() {
  for (const ex of explosions) {
    const p = clamp(ex.timer / ex.maxTimer, 0, 1);
    if (ex.type === 'cross') {
      ex.cells.forEach(cell => {
        const x = cell.c * TILE_SIZE, y = cell.r * TILE_SIZE;
        const pad = 3 + (1 - p) * 7;
        ctx.save(); ctx.globalAlpha = p;
        ctx.fillStyle = ex.color;
        rr(x + pad, y + pad, TILE_SIZE - pad * 2, TILE_SIZE - pad * 2, 10); ctx.fill();
        ctx.globalAlpha = p * 0.85;
        ctx.fillStyle = ex.center || '#fef3c7';
        rr(x + pad + 8, y + pad + 8, TILE_SIZE - (pad + 8) * 2, TILE_SIZE - (pad + 8) * 2, 7); ctx.fill();
        ctx.restore();
      });
      // Explosões lendárias/míticas: anel girando + onda colorida.
      if (ex.tier >= 4) {
        const meta = rarityMeta(ex.tier >= 5 ? 'mythic' : 'legendary');
        const t = 1 - p;
        ctx.save();
        ctx.globalAlpha = p * 0.85;
        ctx.strokeStyle = hexA(meta.color, 0.9);
        ctx.lineWidth = 2 + p * 4;
        ctx.beginPath(); ctx.arc(ex.x, ex.y, TILE_SIZE * (0.8 + t * 1.7), 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = hexA(meta.color, 0.35);
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(ex.x, ex.y, TILE_SIZE * (0.45 + t * 1.05), 0, Math.PI * 2); ctx.stroke();
        ctx.translate(ex.x, ex.y);
        ctx.rotate(nowT * 5.5);
        ctx.setLineDash([10, 13]);
        ctx.beginPath(); ctx.arc(0, 0, TILE_SIZE * 1.15, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    } else if (ex.type === 'shock') {
      const t = 1 - p;
      // O círculo expansivo termina exatamente no raio real do Shock (1.6 tile)
      const radius = ex.radius * (0.35 + t * 0.65);
      ctx.save(); ctx.globalAlpha = p;
      ctx.strokeStyle = ex.color; ctx.lineWidth = 2 + p * 6;
      ctx.beginPath(); ctx.arc(ex.x, ex.y, radius, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = p * 0.5;
      ctx.beginPath(); ctx.arc(ex.x, ex.y, radius * 0.7, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    } else if (ex.type === 'cryo') {
      ex.cells.forEach(cell => {
        const x = cell.c * TILE_SIZE, y = cell.r * TILE_SIZE;
        ctx.save(); ctx.globalAlpha = p * 0.8;
        ctx.fillStyle = '#67e8f9';
        ctx.beginPath(); ctx.arc(x + TILE_SIZE / 2, y + TILE_SIZE / 2, 10 + (1 - p) * 12, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      });
    }
  }
}

function updateTrails(dt) {
  for (let i = trails.length - 1; i >= 0; i--) {
    const p = trails[i]; p.life -= dt;
    if (p.life <= 0) { trails.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= Math.exp(-3 * dt); p.vy *= Math.exp(-3 * dt);
  }
  if (match.demoMode || !match.running) return;
  for (const f of fighters) {
    if (!f.alive || !f.trailId || f.trailId === 'none') continue;
    const skin = TRAIL_SKINS.find(t => t.id === f.trailId);
    if (!skin) continue;
    if (f._trailX == null) { f._trailX = f.x; f._trailY = f.y; f._trailAccum = 0; }
    const moved = Math.hypot(f.x - f._trailX, f.y - f._trailY);
    f._trailX = f.x; f._trailY = f.y;
    if (moved < dt * 36) { f._trailAccum = 0; continue; }
    f._trailAccum = (f._trailAccum || 0) + dt;
    const tier = rarityTier(skin.rarity);
    if (f._trailAccum < (tier >= 4 ? 0.05 : 0.085)) continue;
    f._trailAccum = 0;
    const count = tier >= 4 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      trails.push({
        x: f.x + (Math.random() - 0.5) * 10,
        y: f.y + PLAYER_RADIUS * 0.45 + (Math.random() - 0.5) * 6,
        vx: (Math.random() - 0.5) * 14, vy: (Math.random() - 0.5) * 14,
        color: skin.color, glow: skin.glow,
        size: (tier >= 4 ? 3.2 : 2.3) + Math.random() * 1.4,
        life: TRAIL_LIFE, maxLife: TRAIL_LIFE
      });
    }
  }
  const cap = QUALITY.trailCap || 220;
  if (trails.length > cap) trails.splice(0, trails.length - cap);
}

function drawTrails() {
  for (const p of trails) {
    const a = clamp(p.life / p.maxLife, 0, 1);
    ctx.save(); ctx.globalAlpha = a * 0.9;
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size * a + 0.7, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = a * 0.28;
    ctx.fillStyle = p.glow || p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, (p.size + 2.2) * a + 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

function drawParticles() {
  particles.forEach(p => {
    const a = clamp(p.life / p.maxLife, 0, 1);
    ctx.save(); ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  });
}

function drawLabels() {
  floatingLabels.forEach(l => {
    const a = clamp(l.life / l.maxLife, 0, 1);
    ctx.save(); ctx.globalAlpha = a;
    ctx.font = 'bold 13px Inter, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(2,6,23,0.8)';
    ctx.strokeText(l.text, l.x, l.y);
    ctx.fillStyle = l.color;
    ctx.fillText(l.text, l.x, l.y);
    ctx.restore();
  });
}

/* Gradientes de vinheta (tempestade/atingido) só dependem do tamanho da tela e
   do raio — não do tempo. Ficam em cache e a intensidade é aplicada por
   globalAlpha, evitando criar um CanvasGradient por frame nessas telas cheias. */
const vignetteCache = new Map();
function vignetteGrad(rgb, innerRatio, outerRatio) {
  const key = `${viewW}x${viewH}:${rgb}:${innerRatio}:${outerRatio}`;
  let g = vignetteCache.get(key);
  if (!g) {
    if (vignetteCache.size > 8) vignetteCache.clear();
    const minR = Math.min(viewW, viewH), maxR = Math.max(viewW, viewH);
    g = ctx.createRadialGradient(viewW / 2, viewH / 2, minR * innerRatio, viewW / 2, viewH / 2, maxR * outerRatio);
    g.addColorStop(0, `rgba(${rgb},0)`);
    g.addColorStop(1, `rgba(${rgb},1)`);
    vignetteCache.set(key, g);
  }
  return g;
}

function drawStormVignette() {
  const h = getHuman();
  let outside = false;
  if (h && h.alive && match.safeRing > 0 && !match.demoMode) {
    const { c, r } = worldToGrid(h.x, h.y);
    const lo = match.safeRing, hi = GRID_SIZE - 1 - match.safeRing;
    outside = c < lo || c > hi || r < lo || r > hi;
  }
  if (!match.stormWarning && !outside) return;
  const pulse = outside ? 0.48 + Math.sin(nowT * 6) * 0.12 : 0.35 + Math.sin(nowT * 4) * 0.12;
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.fillStyle = vignetteGrad('190,18,60', 0.32, 0.75);
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.restore();
}

function drawMapPreview() {
  const cv = document.getElementById('mapPreview');
  const nameEl = document.getElementById('mapPreviewName');
  const theme = match.theme || MAPS[0];
  // Seleção "Aleatório": o rótulo fica genérico (o sorteio é por partida).
  if (nameEl) {
    nameEl.textContent = (typeof selectedMap !== 'undefined' && selectedMap === RANDOM_MAP_ID)
      ? (typeof mapIdLabel === 'function' ? mapIdLabel(RANDOM_MAP_ID) : '🎲 Aleatório')
      : theme.name;
  }
  if (!cv) return;
  const size = 64;
  const dpr2 = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = size * dpr2; cv.height = size * dpr2;
  const c2 = cv.getContext('2d');
  c2.setTransform(dpr2, 0, 0, dpr2, 0, 0);
  c2.clearRect(0, 0, size, size);
  const cell = size / GRID_SIZE;
  c2.fillStyle = theme.floor[0]; c2.fillRect(0, 0, size, size);
  c2.fillStyle = theme.floor[1];
  for (let r = 0; r < GRID_SIZE; r++) for (let c = 0; c < GRID_SIZE; c++) if ((c + r) % 2 === 0) c2.fillRect(c * cell, r * cell, cell, cell);
  // Marca do piso de cada bioma, para a miniatura não ser só cor
  const ground = theme.ground || theme.deco || 'circuit';
  c2.save();
  c2.strokeStyle = theme.accent; c2.globalAlpha = 0.32; c2.lineWidth = 1;
  if (ground === 'sand') {
    for (let i = 0; i < 3; i++) {
      const oy = 14 + i * 18;
      c2.beginPath(); c2.moveTo(2, oy); c2.quadraticCurveTo(size / 2, oy - 5, size - 2, oy + 2); c2.stroke();
    }
  } else if (ground === 'ice') {
    c2.beginPath(); c2.moveTo(4, size - 6); c2.lineTo(size - 6, 6); c2.stroke();
    c2.beginPath(); c2.moveTo(6, 10); c2.lineTo(size - 10, size - 8); c2.stroke();
  } else if (ground === 'lava') {
    c2.beginPath(); c2.moveTo(6, 4); c2.lineTo(20, 26); c2.lineTo(14, 42); c2.lineTo(30, size - 2); c2.stroke();
    c2.beginPath(); c2.moveTo(size - 8, 8); c2.lineTo(size - 22, 30); c2.stroke();
  } else if (ground === 'leaf' || ground === 'petal') {
    c2.fillStyle = theme.accent;
    for (let i = 0; i < 9; i++) {
      const ox = 5 + ((i * 37) % (size - 10));
      const oy = 5 + ((i * 53) % (size - 10));
      c2.beginPath(); c2.ellipse(ox, oy, 2, 1.1, i, 0, Math.PI * 2); c2.fill();
    }
  } else if (ground === 'asphalt' || ground === 'plank') {
    for (let i = 1; i < 4; i++) {
      const oy = (size / 4) * i;
      c2.beginPath(); c2.moveTo(0, oy); c2.lineTo(size, oy); c2.stroke();
    }
  } else if (ground === 'panel' || ground === 'circuit') {
    c2.strokeRect(6, 6, size - 12, size - 12);
    c2.beginPath(); c2.moveTo(6, size / 2); c2.lineTo(size / 2, size / 2); c2.lineTo(size / 2, size - 6); c2.stroke();
  }
  c2.globalAlpha = 0.55;
  c2.strokeStyle = theme.accent;
  c2.strokeRect(0.5, 0.5, size - 1, size - 1);
  c2.restore();
  const w = Math.ceil(cell);
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const t = grid[r][c];
      if (t === CELL.FLOOR) continue;
      if (t === CELL.CRATE) c2.fillStyle = 'rgba(180,83,9,0.95)';
      else if (t === CELL.BUSH) c2.fillStyle = 'rgba(22,163,74,0.95)';
      else if (t === CELL.AIRDROP_CRATE) c2.fillStyle = '#fbbf24';
      else if (t === CELL.PILLAR) c2.fillStyle = 'rgba(100,116,139,0.9)';
      else c2.fillStyle = 'rgba(71,85,105,0.85)';
      c2.fillRect(c * cell, r * cell, w, w);
    }
  }
  c2.fillStyle = '#34d399'; c2.fillRect(SPAWN_P1.c * cell, SPAWN_P1.r * cell, Math.max(2, cell), Math.max(2, cell));
  c2.fillStyle = '#38bdf8'; c2.fillRect(SPAWN_P2.c * cell, SPAWN_P2.r * cell, Math.max(2, cell), Math.max(2, cell));
}

let radarBase = null;
let radarBaseRev = -1;
let radarRenderAt = 0;
function renderRadar() {
  // Redesenhar o radar a cada frame (varre GRID_SIZE² 2x) é desperdício: ele é
  // um círculo de 88px. Atualiza ~15x por segundo, que já parece contínuo.
  if (nowT < radarRenderAt) return;
  radarRenderAt = nowT + 0.066;
  const S = 88;
  const scale = S / WORLD_PX;
  if (!radarBase) { radarBase = document.createElement('canvas'); radarBase.width = S; radarBase.height = S; }
  // Paredes do radar são estáticas: redesenha só quando a grade muda.
  if (radarBaseRev !== gridRev) {
    const b = radarBase.getContext('2d');
    b.setTransform(1, 0, 0, 1, 0, 0);
    b.clearRect(0, 0, S, S);
    b.save();
    b.beginPath(); b.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); b.clip();
    b.fillStyle = 'rgba(8,12,20,0.94)'; b.fillRect(0, 0, S, S);
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const t = grid[r] ? grid[r][c] : CELL.FLOOR;
        if (t === CELL.FLOOR || t === CELL.BUSH || t === CELL.CRATE || t === CELL.AIRDROP_CRATE) continue;
        b.fillStyle = 'rgba(100,116,139,0.55)';
        b.fillRect(c * TILE_SIZE * scale, r * TILE_SIZE * scale, Math.max(1, TILE_SIZE * scale), Math.max(1, TILE_SIZE * scale));
      }
    }
    b.restore();
    radarBaseRev = gridRev;
  }
  rctx.clearRect(0, 0, S, S);
  rctx.save();
  rctx.beginPath(); rctx.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); rctx.clip();
  rctx.drawImage(radarBase, 0, 0);
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const t = grid[r] ? grid[r][c] : CELL.FLOOR;
      if (t === CELL.CRATE) rctx.fillStyle = 'rgba(180,83,9,0.7)';
      else if (t === CELL.AIRDROP_CRATE) rctx.fillStyle = '#fbbf24';
      else continue;
      rctx.fillRect(c * TILE_SIZE * scale, r * TILE_SIZE * scale, Math.max(1, TILE_SIZE * scale), Math.max(1, TILE_SIZE * scale));
    }
  }
  const ring = clamp(match.safeRing, 0, MAX_RING + 2);
  const minT = ring, maxT = GRID_SIZE - 1 - ring;
  rctx.strokeStyle = 'rgba(244,63,94,0.7)'; rctx.lineWidth = 1;
  rctx.strokeRect(minT * TILE_SIZE * scale, minT * TILE_SIZE * scale, (maxT - minT) * TILE_SIZE * scale, (maxT - minT) * TILE_SIZE * scale);
  powerups.forEach(pu => { rctx.fillStyle = POWERUP_TYPES[pu.type].color; rctx.fillRect(pu.x * scale - 1, pu.y * scale - 1, 2, 2); });
  if (activeAirdrop) {
    rctx.fillStyle = '#fbbf24';
    rctx.beginPath();
    rctx.arc((activeAirdrop.c + 0.5) * TILE_SIZE * scale, (activeAirdrop.r + 0.5) * TILE_SIZE * scale, 2.6, 0, Math.PI * 2);
    rctx.fill();
  }
  fighters.forEach(f => {
    if (!f.alive) return;
    if (f.team === 1) rctx.fillStyle = '#34d399';
    else if (f.team === 2) rctx.fillStyle = '#f87171';
    else {
      const accent = deviceAccent(f);
      rctx.fillStyle = accent ? accent.solid : '#f87171';
    }
    rctx.beginPath();
    rctx.arc(f.x * scale, f.y * scale, f.isHuman ? 3 : 2.2, 0, Math.PI * 2);
    rctx.fill();
  });
  const halfW = viewW / (2 * cam.zoom), halfH = viewH / (2 * cam.zoom);
  rctx.strokeStyle = 'rgba(148,163,184,0.35)';
  rctx.strokeRect((cam.x - halfW) * scale, (cam.y - halfH) * scale, halfW * 2 * scale, halfH * 2 * scale);
  rctx.restore();
}

/* ========================================================================
   20. GAME LOOP & BOOTSTRAP
   ======================================================================== */
let lastTime = 0;
// Em celulares fracos a resolução do canvas cai sozinha até o jogo voltar
// a rodar liso; volta a subir quando há folga de desempenho.
let renderScale = 1;
let perfAccum = 0, perfFrames = 0, perfCooldown = 0;
function adaptRenderScale(rawDt) {
  if (!IS_TOUCH) return;
  if (rawDt <= 0 || rawDt > 0.4) return;
  perfAccum += rawDt; perfFrames++;
  perfCooldown = Math.max(0, perfCooldown - rawDt);
  if (perfAccum < 2) return;
  const avgMs = (perfAccum / perfFrames) * 1000;
  perfAccum = 0; perfFrames = 0;
  if (perfCooldown > 0) return;
  // Histerese maior: sem ela o app ficava alternando a resolução quando o
  // aparelho rodava perto do limite, e cada troca recria o canvas (um solavanco
  // visível). Só cai acima de 30 ms e só sobe abaixo de 15 ms.
  if (avgMs > 30 && renderScale > QUALITY.scaleMin) {
    renderScale = Math.max(QUALITY.scaleMin, renderScale - 0.15);
    resize(); perfCooldown = 3;
  } else if (avgMs < 15 && renderScale < QUALITY.scaleCap) {
    renderScale = Math.min(QUALITY.scaleCap, renderScale + 0.1);
    resize(); perfCooldown = 5;
  }
}

let loopLastErrorAt = -Infinity;

function loop(ts) {
  // Um erro em um único frame não pode matar o requestAnimationFrame. Sem esta
  // proteção, qualquer exceção em update()/render()/netTick() interrompia a
  // função antes do reagendamento e congelava o jogo até recarregar a página.
  try {
    const seconds = ts / 1000;
    if (!lastTime) lastTime = seconds;
    const rawDt = Math.max(0, seconds - lastTime);
    let dt = Math.min(0.05, rawDt);
    lastTime = seconds;
    nowT = seconds;
    // HIT-STOP: no instante do impacto o mundo quase congela por ~60 ms — é o
    // truque de "juice" que dá peso ao dano. Só atrasa a gameplay; o render
    // continua chamando a si mesmo normalmente.
    if (match.hitStop > 0) { match.hitStop -= rawDt; dt *= 0.12; }
    adaptRenderScale(rawDt);
    if (match.hitFlash > 0) match.hitFlash = Math.max(0, match.hitFlash - dt);
    pollGamepads();

    fpsAccum += dt; fpsFrames++;
    net.frameTimes.push(rawDt * 1000);
    if (net.frameTimes.length > 240) net.frameTimes.shift();
    if (fpsAccum >= 0.5) {
      const fpsEl = document.getElementById('fpsCounter');
      net.fps = Math.round(fpsFrames / fpsAccum);
      const visible = settings.showFps && match.running && !match.paused && UI.startScreen.classList.contains('hidden');
      if (fpsEl) {
        fpsEl.classList.toggle('hidden', !visible);
        if (visible) fpsEl.textContent = `${Math.round(fpsFrames / fpsAccum)} FPS`;
      }
      fpsAccum = 0; fpsFrames = 0;
    }
    
    // Mini-arena de aquecimento: a arena-demo roda viva atrás do lobby e o
    // jogador controla seu personagem enquanto espera (dano zero).
    const lobbyOpen = !UI.startScreen.classList.contains('hidden');
    if (lobbyOpen && match.demoMode) {
      if (settings.reduceMotion) drawLobbyBackdrop();
      else { update(dt); render(); }
    } else {
      if (match.running && !match.paused && !net.hold) {
        update(dt);
        if (!match.demoMode) {
          updateEliminationFlow();
          updateEliminationSpectate(dt);
        }
      }
      render();
    }
    if (!match.paused && !net.hold) netTick(dt);
    if (typeof updateCountdownVisibility === 'function') updateCountdownVisibility();
    if (tutorial.active) updateTutorialUI();
  } catch (err) {
    // Loga no máximo uma vez a cada 5 s para não inundar o console.
    if (nowT - loopLastErrorAt > 5) {
      loopLastErrorAt = nowT;
      console.error('Erro no loop do jogo (frame ignorado, loop mantido):', err);
    }
  }
  // Anel de fala (VAD) — throttled a ~7 Hz, custo desprezível.
  if (nowT - netVoiceSpeakingAt > 0.15) { netVoiceSpeakingAt = nowT; netVoiceSpeakingUI(); }

  requestAnimationFrame(loop);
}

/* ========================================================================
   REJOIN: recupera partida após refresh/crash
   ======================================================================== */
const REJOIN_KEY = 'blast_rejoin';

function saveRejoinInfo(code, token, role) {
  try {
    localStorage.setItem(REJOIN_KEY, JSON.stringify({ code, token, role, ts: Date.now() }));
  } catch (e) {}
}

function clearRejoinInfo() {
  try { localStorage.removeItem(REJOIN_KEY); } catch (e) {}
}

function getRejoinInfo() {
  try {
    const raw = localStorage.getItem(REJOIN_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    // Expira após 30 min
    if (Date.now() - data.ts > 30 * 60 * 1000) { clearRejoinInfo(); return null; }
    return data;
  } catch (e) { return null; }
}

async function checkRejoin() {
  // 1) Tenta pegar código da URL (?room=XXXX ou ?code=XXXX)
  const urlParams = new URLSearchParams(location.search);
  let code = urlParams.get('room') || urlParams.get('code');
  let token = urlParams.get('token');
  let role = urlParams.get('role'); // 'host' ou 'guest'

  // 2) Se não tem na URL, tenta localStorage
  if (!code || !token) {
    const stored = getRejoinInfo();
    if (stored) { code = stored.code; token = stored.token; role = stored.role; }
  }

  if (!code || !token) return; // nada para rejoin

  // 3) Chama endpoint /state para ver se a sala ainda existe e pegar estado atual
  try {
    const base = netServer.base || (window.BLAST_SERVER || '').replace(/\/+$/, '') || location.origin;
    const url = base + `/api/rooms/${code}/state?token=${encodeURIComponent(token)}`;
    const res = await fetch(url, { cache: 'no-store', method: 'GET' });
    if (!res.ok) { clearRejoinInfo(); return; }
    const data = await res.json();
    if (!data.ok) { clearRejoinInfo(); return; }

    // Sala existe! Restaura estado
    console.log('[REJOIN] Sala encontrada, restaurando...', data);
    clearRejoinInfo(); // limpa após sucesso

    netServer.code = data.code;
    netServer.token = token;
    netServer.role = data.role || role || 'guest';
    netServer.mode = data.mode;
    netServer.capacity = data.capacity || capForMode(data.mode);
    netServer.since = data.seq || 0;
    netServer.peers = data.peers || { host: true, guest: true };
    netServer.playerIndex = netServer.role === 'host' ? 0 : 1;
    netServer.team = netServer.role === 'host' ? 1 : 2;
    netServer.since = data.seq || 0;

    net.role = netServer.role;
    // Marca que veio de rejoin: no primeiro snapshot o HOST também adota o
    // estado do servidor (sem isso ele ficava preso na tela inicial).
    net.rejoined = true;

    // Entra no relay e reconecta
    netEnterRelay({ quiet: true, deferHostStart: true });
    metrics.rejoins++; // server will count

    showToast('🔄 Partida restaurada!');
  } catch (e) {
    console.warn('[REJOIN] Falha:', e);
    clearRejoinInfo();
  }
}

/* ========================================================================
   HOST MIGRATION: trata evento de migração de host vindo do servidor
   ======================================================================== */
function handleHostMigration(frame) {
  if (!frame.hostMigrated) return;
  console.log('[HOST MIGRATION] Novo host:', frame.newHost);
  netServer.token = frame.newHostToken;
  netServer.role = 'host';
  net.role = 'host';
  netServer.peers = frame.peers;
  netServerMembersUI();
  // Se a partida já começou, o novo host assume a simulação
  if (net.started && !net.closing) {
    net.hold = false;
    // O host envia snapshots normalmente
    showToast('👑 Você virou o host da partida!');
  }
}

/* ========================================================================
   TELEMETRIA: envia eventos de jogo para o servidor
   ======================================================================== */
function sendTelemetry(event, payload = {}) {
  if (!ADS_ENABLED) return; // não envia se anúncios desativados (modo campeonato)
  const base = netServer.base || (window.BLAST_SERVER || '').replace(/\/+$/, '') || location.origin;
  const url = base + '/api/metrics';
  const body = {
    event,
    payload: {
      ...payload,
      room: netServer.code,
      role: netServer.role,
      mode: match.mode,
      ts: Date.now()
    }
  };
  // Fire-and-forget, não bloqueia
  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    keepalive: true,
    cache: 'no-store'
  }).catch(() => {}); // ignora erros de rede
}

// Helpers para telemetria comum
function telemetryBombPlaced(range) { sendTelemetry('bomb_placed', { range }); }
function telemetryPowerupPicked(type) { sendTelemetry('powerup_picked', { type }); }
function telemetryDashUsed() { sendTelemetry('dash_used', {}); }
function telemetryTacticalUsed(type) { sendTelemetry('tactical_used', { type }); }
function telemetryPlayerDeath(cause) { sendTelemetry('player_death', { cause }); }
function telemetryMatchEnded(durationSec, winner, mode) { sendTelemetry('match_ended', { durationSec, winner, mode }); }

window.onload = function () {
  try {
    loadPrefs();
    loadSettings();
    GameState.load();
    if (typeof preloadCharacterSprites === 'function') preloadCharacterSprites();
    const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
    if (isTouch) {
      document.body.classList.add('is-touch');
      // No celular, o primeiro toque já deixa tudo em tela cheia.
      document.addEventListener('pointerdown', (e) => {
        if (e.target && e.target.closest && e.target.closest('#btnFullscreen')) return;
        requestGameFullscreen();
      }, { once: true });
    }
    resize();
    updateRotateGate();
    bindUI();
    if (typeof setupMobileLobbyUI === 'function') setupMobileLobbyUI();
    applySettings();
    syncSettingsUI();

    // Destacar o tutorial se ainda não foi concluído (primeira vez)
    if (typeof tutorial !== 'undefined' && !tutorial.finished) {
      const tutBtn = document.getElementById('btnTutorial');
      if (tutBtn) {
        tutBtn.classList.add('bg-cyan-400/30', 'border-cyan-400', 'animate-pulse');
        tutBtn.setAttribute('aria-label', 'TUTORIAL DE PRIMEIRA PARTIDA');
      }
    }

    // 🔁 REJOIN: verifica se há código de sala na URL ou localStorage para recuperar partida
    checkRejoin();

    // 📲 PWA no celular: captura o convite de instalação (Android/Chrome) e
    // só então mostra o botão em Ajustes. No iOS use "Adicionar à Tela de
    // Início" pelo menu do Safari (o sistema não expõe esse convite).
    if ('onbeforeinstallprompt' in window) {
      window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        window.__pwaInstallEvt = e;
        const grp = document.getElementById('setAppGroup');
        if (grp) grp.style.display = '';
      });
      window.addEventListener('appinstalled', () => {
        window.__pwaInstallEvt = null;
        const grp = document.getElementById('setAppGroup');
        if (grp) grp.style.display = 'none';
      });
    }

    // Avisar o oponente online quando o jogador local sai/volta ao foco da tela.
    document.addEventListener('visibilitychange', () => {
      if (!isOnlineMode(match.mode) && !match.netRole) return;
      netSend({ t: 'focus', v: !document.hidden, n: GameState.state.profile.nick || 'Jogador' });
    });
    
    if (UI.nameInput && prefs.name) UI.nameInput.value = prefs.name;
    const p2El = document.getElementById('player2NameInput');
    if (p2El && prefs.name2) p2El.value = prefs.name2;
    if (prefs.tactical && TACTICAL_ORDER.includes(prefs.tactical)) {
      selectedStarterTactical = prefs.tactical;
      document.querySelectorAll('.tactical-choice').forEach(b => {
        const on = b.getAttribute('data-tactical') === prefs.tactical;
        b.classList.toggle('active', on);
        b.classList.toggle('bg-amber-500/20', on);
        b.classList.toggle('border-amber-400', on);
        b.classList.toggle('bg-slate-800/70', !on);
        b.classList.toggle('border-slate-700', !on);
      });
    }
    applyLanguage(prefs.lang === 'en' ? 'en' : 'pt');
    const bootMode = MODE_CONFIG[prefs.mode] ? prefs.mode : 'SOLO';
    // Sem nick, o boot não pode abrir o modal do competitivo sozinho.
    setSelectedMode(bootMode === 'ONLINE' && !hasCompetitiveNick() ? 'SOLO' : bootMode);
    setSelectedMap(getMap(prefs.map).id);
    // Abre "JOGAR" por padrão para o CTA "ENTRAR NA ARENA" já ficar visível.
    setLobbySection(selectedMode === 'ONLINE' ? 'online' : 'play');
    updatePadStatus();
    updateTutorialButton();
    updateCareerUI();
    if (UI.nameInput) UI.nameInput.value = GameState.state.profile.nick;
    const profileNick = document.getElementById('profileNickInput');
    if (profileNick) profileNick.value = GameState.state.profile.nick;
    syncDuelBestUI();
    rollMissions();
    renderProgress();
    renderSkins();
    refreshLobbyScreens();
    GameState.subscribe(onGameStateChanged);
    loadBiomeTextures();
    setInterval(bracketTick, 1000);
    // Campeonato com prêmio real: banner, contagem, lembrete e resgate Pix.
    champTimersInit();
    // Liga vem da nuvem depois do boot: com a fase 2 aberta, espera a tabela
    // encher antes de congelar o Top 8 e depois alinha com o servidor.
    setTimeout(() => {
      if (champPhase() !== 'knockout') return;
      bracketLockSeeds();
      refreshBracketServerState(true);
    }, 8000);
    initArena(true, selectedMode, selectedMap);
    updateHUD();
    MUSIC.play('menu');
    const unlockAudio = () => MUSIC.unlock();
    document.addEventListener('pointerdown', unlockAudio, { once: true });
    document.addEventListener('keydown', unlockAudio, { once: true });
    requestAnimationFrame(loop);
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register('sw.js').then(reg => {
        // Só avisa atualização quando a página já era controlada por um SW.
        // Na primeira instalação não existe versão antiga para substituir.
        const hadController = !!navigator.serviceWorker.controller;
        let notified = false;
        const notifyUpdate = () => {
          if (notified || !hadController || !navigator.serviceWorker.controller) return;
          notified = true;
          const dict = I18N[currentLang] || I18N.pt;
          showToast(dict.pwaUpdated || 'Nova versão instalada. Recarregue para atualizar.');
        };
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed') notifyUpdate();
          });
        });
        if (reg.waiting) notifyUpdate();
        navigator.serviceWorker.addEventListener('controllerchange', notifyUpdate);
      }).catch(() => {});
    }
    // Servidor de salas opcional: se este host tiver o servidor, habilita
    // criar/entrar por código curto. Sem ele, o fluxo manual continua igual.
    if (netServerLikely()) netServerCheck().then(ok => {
      if (!ok) return;
      let room = '';
      try { room = new URLSearchParams(location.search).get('room') || ''; } catch (e) {}
      room = String(room).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
      if (!room) return;
      setLobbySection('online');
      const input = document.getElementById('netServerCode');
      if (input) input.value = room;
      setTimeout(() => netServerJoinRoom(room), 200);
    });
  } catch (err) {
    console.error('❌ Erro ao iniciar o jogo:', err);
    document.body.innerHTML = `<div style="color:red;padding:20px;font-family:monospace"><h2>❌ Erro ao iniciar</h2><pre>${err.stack || err.message}</pre></div>`;
  }
};
