/* ========================================================================
   15. LOBBY UI
   ======================================================================== */
let lobbyTab = null;

function setLobbySection(tab) {
  lobbyTab = tab || null;
  document.querySelectorAll('.lobby-section').forEach(section => {
    const on = section.dataset.lobbySection === lobbyTab;
    section.classList.toggle('open', on);
    const head = section.querySelector('.lobby-section-head');
    if (head) head.setAttribute('aria-expanded', on ? 'true' : 'false');
    const body = section.querySelector('.lobby-section-body');
    if (body) body.classList.toggle('hidden', !on);
  });
  const hideActions = selectedMode === 'ONLINE' || lobbyTab !== 'play';
  const startBtn = document.getElementById('btnStartMatch');
  if (startBtn) startBtn.classList.toggle('hidden', hideActions);
  const tutBtn = document.getElementById('btnTutorial');
  if (tutBtn) tutBtn.classList.toggle('hidden', hideActions);
  const hint = document.getElementById('onlineTabHint');
  if (hint) hint.classList.toggle('hidden', !(lobbyTab === 'play' && selectedMode === 'ONLINE'));
  if (lobbyTab === 'progress') renderProgress();
  if (lobbyTab === 'hero') renderSkins();
  if (lobbyTab === 'profile') renderProfile();
  if (lobbyTab === 'league') { renderLeague(); renderChampExtras(); refreshBracketServerState(); }
  if (lobbyTab === 'shop') renderShop();
  if (lobbyTab === 'event') renderEventLobby();
  if (lobbyTab === 'online') {
    if (!netServerLikely()) return;
    if (!netServer.checked) netServerCheck();
    else if (!netServer.available && Date.now() - (netServer.lastCheck || 0) > 15000) netServerCheck(true);
  }
}

function switchLobbyTab(tab) {
  // Competitivo exige nick: ONLINE abre o modal de nick antes.
  if (tab === 'online' && !hasCompetitiveNick()) {
    openNickGate(() => setLobbySection(tab));
    return;
  }
  // Tocar na aba ativa mantém a seção aberta: recolher tudo deixaria o
  // lobby sem nenhuma ação visível.
  setLobbySection(tab);
}

/* ========================================================================
   15.05 NICK COMPETITIVO — modal obrigatório para ONLINE
   ======================================================================== */
let pendingNickAction = null;

function hasCompetitiveNick() {
  return GameState.validateNick(GameState.state.profile.nick).ok;
}
function nickErrorText(reason) {
  const dict = I18N[currentLang] || {};
  if (reason === 'short') return dict.nickErrShort || 'O nick precisa ter pelo menos 3 caracteres.';
  if (reason === 'long') return dict.nickErrLong || 'O nick pode ter no máximo 15 caracteres.';
  if (reason === 'spaces') return dict.nickErrSpaces || 'O nick não pode ter espaços duplos.';
  return dict.nickErrShort || 'O nick precisa ter pelo menos 3 caracteres.';
}
function openNickGate(action) {
  pendingNickAction = typeof action === 'function' ? action : null;
  const dict = I18N[currentLang] || {};
  const modal = document.getElementById('nickModal');
  const input = document.getElementById('nickModalInput');
  const error = document.getElementById('nickModalError');
  if (error) error.textContent = '';
  if (input) {
    input.classList.remove('invalid');
    input.value = GameState.state.profile.nick || '';
    input.placeholder = dict.nickPlaceholder || 'Digite seu nick...';
    setTimeout(() => { try { input.focus(); } catch (e) {} }, 30);
  }
  if (modal) modal.classList.remove('hidden');
}
function closeNickModal(cancelled = true) {
  const modal = document.getElementById('nickModal');
  if (modal) modal.classList.add('hidden');
  if (cancelled) pendingNickAction = null;
}
function saveNickModal() {
  const dict = I18N[currentLang] || {};
  const input = document.getElementById('nickModalInput');
  const error = document.getElementById('nickModalError');
  const check = GameState.validateNick(input ? input.value : '');
  if (!check.ok) {
    if (error) error.textContent = nickErrorText(check.reason);
    if (input) input.classList.add('invalid');
    return false;
  }
  GameState.setProfile({ nick: check.nick });
  if (window.FirebaseSync && window.FirebaseSync.saveProfileNow) window.FirebaseSync.saveProfileNow();
  const pInput = document.getElementById('profileNickInput');
  const nInput = document.getElementById('playerNameInput');
  if (pInput) pInput.value = check.nick;
  if (nInput) nInput.value = check.nick;
  if (error) error.textContent = '';
  if (input) input.classList.remove('invalid');
  refreshLobbyHeader();
  renderProfile();
  renderLeague();
  renderBracket();
  closeNickModal(false);
  showToast(dict.nickSaved || 'Nick salvo!');
  const action = pendingNickAction;
  pendingNickAction = null;
  if (action) {
    try { action(); } catch (e) {}
  }
  return true;
}
// Portão central do competitivo: sem nick válido, abre o modal e guarda
// a ação para continuar exatamente de onde o jogador parou.
function requireCompetitiveNick(action) {
  if (hasCompetitiveNick()) { action(); return; }
  openNickGate(action);
}

/* ---- Login Google obrigatório no ONLINE ---- */
let pendingGoogleAction = null;
function isGoogleLogged() {
  return !!(window.FirebaseSync && window.FirebaseSync.isGoogle);
}
// Portão do online: exige conta Google e, depois, nick competitivo. Retorna
// true quando o chamador pode seguir; caso contrário abre o modal e guarda a
// ação (que roda sozinha após o login).
function requireOnlineAccess(action) {
  if (!isGoogleLogged()) {
    pendingGoogleAction = () => requireCompetitiveNick(action);
    openGoogleGate();
    return false;
  }
  if (!hasCompetitiveNick()) { openNickGate(action); return false; }
  return true;
}
function openGoogleGate() {
  const m = document.getElementById('googleGateModal');
  const err = document.getElementById('googleGateError');
  if (err) err.textContent = '';
  if (m) m.classList.remove('hidden');
}
function closeGoogleGate() {
  const m = document.getElementById('googleGateModal');
  if (m) m.classList.add('hidden');
  pendingGoogleAction = null;
}
async function googleGateLogin() {
  const F = window.FirebaseSync;
  const err = document.getElementById('googleGateError');
  const btn = document.getElementById('btnGoogleGateLogin');
  if (!F || !F.loginWithGoogle) {
    if (err) err.textContent = 'Login indisponível agora. Tente de novo em instantes.';
    return;
  }
  const prev = btn ? btn.textContent : '';
  if (btn) { btn.textContent = 'Aguarde…'; btn.disabled = true; }
  let r = null;
  try { r = await F.loginWithGoogle(); } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
  if (btn) { btn.textContent = prev; btn.disabled = false; }
  if (r && r.ok && isGoogleLogged()) {
    closeGoogleGate();
    const a = pendingGoogleAction; pendingGoogleAction = null;
    showToast('Conta Google conectada!');
    if (a) { try { a(); } catch (e) {} }
    return;
  }
  if (r && r.redirect) {
    if (err) err.textContent = 'Redirecionando para o Google…';
    return;
  }
  const code = r && r.error;
  const msg = (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request')
    ? 'Login cancelado. Toque de novo para entrar com o Google.'
    : 'Não foi possível entrar com o Google' + (code ? ' (' + code + ')' : '') + '.';
  if (err) err.textContent = msg;
}
function saveNickFromInput(input, successToast = 'profileSaved') {
  const dict = I18N[currentLang] || {};
  const check = GameState.validateNick(input ? input.value : '');
  if (!check.ok) {
    showToast(nickErrorText(check.reason));
    if (input) input.value = GameState.state.profile.nick || '';
    return false;
  }
  GameState.setProfile({ nick: check.nick });
  if (window.FirebaseSync && window.FirebaseSync.saveProfileNow) window.FirebaseSync.saveProfileNow();
  if (input) input.value = check.nick;
  // playerNameInput removido do lobby; nick vem exclusivamente do Perfil
  refreshLobbyHeader();
  renderProfile();
  renderLeague();
  renderBracket();
  showToast(dict[successToast] || dict.nickSaved || 'Nick salvo!');
  return true;
}

/* ========================================================================
   15.1 TELAS COMPETITIVAS (Perfil, Liga, Mata-Mata, Loja)
   ======================================================================== */
const PROFILE_AVATARS = ['🐍', '🦊', '🐼', '🦉', '🐺', '🐯', '🦎', '🦅', '🦂', '🐻'];
let scheduleTarget = null;

function dayName(d) {
  const pt = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const en = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return (currentLang === 'en' ? en : pt)[Number(d) % 7];
}
function shortDay(d) {
  const pt = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const en = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return (currentLang === 'en' ? en : pt)[Number(d) % 7];
}
function fmtSchedule(sched) {
  return sched ? `${shortDay(sched.day)} • ${sched.time}` : '';
}

function renderProfile() {
  const dict = I18N[currentLang] || {};
  const p = GameState.state.profile;
  renderProfileRank();
  const preview = document.getElementById('profileAvatarPreview');
  if (preview) preview.textContent = p.avatar || '🐍';
  const nickInput = document.getElementById('profileNickInput');
  if (nickInput && document.activeElement !== nickInput) nickInput.value = p.nick || '';
  const stats = document.getElementById('profileStats');
  if (stats) {
    const comp = p.competitive;
    const div = leagueDivision(comp.leaguePoints);
    const nxt = leagueNextDivision(comp.leaguePoints);
    const lv = levelInfo();
    const xpText = lv.maxed ? 'MAX' : `${lv.into}/${lv.need}`;
    stats.innerHTML = `
      <div class="profile-stat-group">
        <span class="profile-stat-title">${dict.profileGeneral || 'PROGRESSO GERAL'}</span>
        <div class="profile-stats">
          <div class="profile-stat"><b>${lv.level}</b><span>${dict.profileLevel || 'NÍVEL'}</span></div>
          <div class="profile-stat"><b>${xpText}</b><span>XP</span></div>
          <div class="profile-stat"><b>${GameState.state.coins}</b><span>${dict.profileCoins || 'MOEDAS'}</span></div>
        </div>
      </div>
      <div class="profile-stat-group">
        <span class="profile-stat-title">${dict.profileCompetitive || 'ESTATÍSTICAS COMPETITIVAS'}</span>
        <div class="profile-stats">
          <div class="profile-stat"><b style="color:${div.color}">${div.emoji} ${div.name}</b><span>${dict.profileDivision || 'DIVISÃO'}</span></div>
          <div class="profile-stat"><b>${comp.leaguePoints}</b><span>${dict.profileLeaguePts || 'PTS LIGA'}</span></div>
          <div class="profile-stat"><b>${comp.rankedWins}</b><span>${dict.profileRankedWins || 'V RANQ.'}</span></div>
          <div class="profile-stat"><b>${comp.rankedLosses}</b><span>${dict.profileRankedLosses || 'D RANQ.'}</span></div>
          <div class="profile-stat"><b>${comp.trophies}</b><span>${dict.profileTrophies || 'TROFÉUS'}</span></div>
        </div>
        ${nxt ? `<div class="profile-div-next">${(dict.profileNextDiv || 'Próxima divisão: {n} — faltam {p} pts').replace('{n}', nxt.emoji + ' ' + nxt.name).replace('{p}', Math.max(0, nxt.min - comp.leaguePoints))}</div>` : ''}
      </div>`;
  }
  const box = document.getElementById('profileAvatars');
  if (box) {
    box.innerHTML = PROFILE_AVATARS.map(a =>
      `<button type="button" class="profile-avatar-choice${a === p.avatar ? ' active' : ''}" data-avatar="${a}">${a}</button>`
    ).join('');
  }
}

function renderProfileRank() {
  const el = document.getElementById('profileRank');
  if (!el) return;
  const comp = GameState.state.profile.competitive;
  const rank = GameState.trophyRank();
  el.style.setProperty('--rank-color', rank.color);
  el.innerHTML = `🏆 <b>${comp.trophies || 0}</b> · ${rank.label[currentLang] || rank.label.pt}`;
}

/* Divisões da liga (progressão). Cada faixa de pontos vira um emblema visível
   no placar e no perfil — dá meta de curto e longo prazo ao jogador. */
const LEAGUE_DIVISIONS = [
  { id: 'bronze', name: 'Bronze', emoji: '🥉', min: 0, color: '#d97757' },
  { id: 'prata', name: 'Prata', emoji: '🥈', min: 15, color: '#cbd5e1' },
  { id: 'ouro', name: 'Ouro', emoji: '🥇', min: 40, color: '#fbbf24' },
  { id: 'platina', name: 'Platina', emoji: '🛡️', min: 80, color: '#67e8f9' },
  { id: 'diamante', name: 'Diamante', emoji: '💎', min: 150, color: '#a5f3fc' },
  { id: 'lenda', name: 'Lenda', emoji: '🔥', min: 260, color: '#fb7185' }
];
function leagueDivision(points) {
  const p = Math.max(0, Number(points) || 0);
  let d = LEAGUE_DIVISIONS[0];
  for (const x of LEAGUE_DIVISIONS) if (p >= x.min) d = x;
  return d;
}
function leagueNextDivision(points) {
  const p = Math.max(0, Number(points) || 0);
  return LEAGUE_DIVISIONS.find(x => x.min > p) || null;
}

function renderLeague() {
  const dict = I18N[currentLang] || {};
  const table = GameState.leagueTable();
  const rawDocs = (window.GameState && GameState.state && Array.isArray(GameState.state.league)) ? GameState.state.league : [];
  console.log('[TABLE_LOAD]', {
    totalDocs: rawDocs.length,
    exibidos: table.length,
    fonte: 'firestore',
    erro: (window.FirebaseSync && FirebaseSync.lastError) || null,
    amostra: table.slice(0, 3).map(r => ({ name: r.name, points: r.points, wins: r.wins, losses: r.losses, me: r.me }))
  });
  const el = document.getElementById('leagueTable');
  if (!el) return;
  if (!table.length) {
    el.innerHTML = `<div class="league-empty">${escapeHtml(dict.leagueEmpty || 'Nenhum jogador na tabela ainda. Jogue no modo ONLINE para estrear!')}</div>`;
    return;
  }
  const head = `<div class="league-row head">
    <span class="league-pos">${dict.leaguePos || '#'}</span>
    <span>${dict.leaguePlayer || 'JOGADOR'}</span>
    <span class="league-pts">${dict.leaguePts || 'PTS'}</span>
    <span class="league-w">${dict.leagueW || 'V'}</span>
    <span class="league-l">${dict.leagueL || 'D'}</span>
    <span class="league-wr">%</span>
  </div>`;
  el.innerHTML = head + table.map(row => {
    const cos = row.cosmeticRank && rarityTier(row.cosmeticRank) >= 4 ? ` cos-${row.cosmeticRank}` : '';
    const div = leagueDivision(row.points);
    const wr = row.winRate != null ? row.winRate : (row.matches > 0 ? Math.round((row.wins / row.matches) * 100) : 0);
    return `
    <div class="league-row${row.pos <= 8 ? ' g8' : ''}${row.me ? ' me' : ''}${cos}" data-player="${row.me ? 'me' : escapeHtml(row.name)}" tabindex="0" role="button" title="${escapeHtml(div.emoji + ' ' + div.name)}">
      <span class="league-pos">${row.pos}</span>
      <span class="league-player"><span class="league-div" style="color:${div.color}">${div.emoji}</span> ${escapeHtml(row.avatar || '🐍')} ${escapeHtml(row.name)}${row.me ? ` <span class="me-tag">${dict.leagueYou || 'VOCÊ'}</span>` : ''}</span>
      <span class="league-pts${row.points < 0 ? ' neg' : ''}">${row.points}</span>
      <span class="league-w">${row.wins}</span>
      <span class="league-l">${row.losses}</span>
      <span class="league-wr">${wr}%</span>
    </div>`;
  }).join('');
}

/* 🎲 Regra da Semana (solo/bots): chip no painel JOGAR + aviso único. */
function renderWeeklyRuleChip() {
  const el = document.getElementById('weeklyRuleChip');
  if (!el) return;
  const mode = (typeof selectedMode === 'string') ? selectedMode : 'SOLO';
  const show = (typeof isWeeklyRuleMode === 'function') && isWeeklyRuleMode(mode) && lobbyTab === 'play';
  el.classList.toggle('hidden', !show);
  if (!show) return;
  const rule = weeklyRuleNow();
  const name = currentLang === 'en' ? (rule.nameEn || rule.name) : rule.name;
  const desc = currentLang === 'en' ? (rule.descEn || rule.desc) : rule.desc;
  el.innerHTML = `<b>🎲 ${escapeHtml(name)}</b><span>${escapeHtml(desc)}</span>`;
  if (!window.__weeklyToastShown) {
    window.__weeklyToastShown = true;
    const dict = I18N[currentLang] || {};
    showToast((dict.weeklyToast || '🎲 Regra da Semana: {name} — só nas partidas vs bots!').replace('{name}', name));
  }
}

/* Perfil público do jogador (tabela, mata-mata, Copa e arquibancada).
   No local o registro vem da tabela da Liga; no Firestore será um documento
   da coleção users com os mesmos campos (avatar, wins, losses, trophies, points). */
function playerProfileRecord(playerIdOrNick) {
  const q = String(playerIdOrNick == null ? '' : playerIdOrNick).trim().toLowerCase();
  if (!q) return null;
  const meName = String(GameState.state.profile.nick || '').trim().toLowerCase();
  if (q === 'me' || (meName && q === meName)) {
    // Clicar no próprio nome sempre relê o perfil atual (vitórias/derrotas
    // podem ter mudado na última partida).
    const p = GameState.state.profile;
    const comp = p.competitive;
    return {
      id: 'me', me: true, name: p.nick || (I18N[currentLang] || {}).nickFallback || 'JOGADOR', avatar: p.avatar,
      points: comp.leaguePoints, wins: comp.rankedWins, losses: comp.rankedLosses,
      trophies: comp.trophies
    };
  }
  return GameState.leagueTable().find(r =>
    String(r.name || '').toLowerCase() === q || String(r.id || '').toLowerCase() === q
  ) || null;
}

function openPlayerStatsModal(playerIdOrNick) {
  const dict = I18N[currentLang] || {};
  const modal = document.getElementById('statsModal');
  const rec = playerProfileRecord(playerIdOrNick);
  if (!modal) return;
  if (!rec) { showToast(dict.statsNoData || 'Estatísticas indisponíveis para este jogador.'); return; }
  const total = Math.max(0, Number(rec.wins) || 0) + Math.max(0, Number(rec.losses) || 0);
  const rate = total > 0 ? Math.round((Math.max(0, Number(rec.wins) || 0) / total) * 100) : 0;
  const rank = GameState.trophyRank(rec.trophies);
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  set('statsAvatar', rec.avatar || '🐍');
  set('statsName', rec.name || '—');
  const badge = document.getElementById('statsYouBadge');
  if (badge) {
    badge.textContent = dict.statsYou || 'VOCÊ';
    badge.classList.toggle('hidden', !rec.me);
  }
  const rankEl = document.getElementById('statsRank');
  if (rankEl) {
    rankEl.style.setProperty('--rank-color', rank.color);
    rankEl.innerHTML = `🏆 <b>${rec.trophies || 0}</b> · ${escapeHtml(rank.label[currentLang] || rank.label.pt)}`;
  }
  const cell = (value, label, cls = '') =>
    `<div class="stats-cell${cls ? ' ' + cls : ''}"><b>${value}</b><span>${escapeHtml(label)}</span></div>`;
  const grid = document.getElementById('statsGrid');
  if (grid) {
    grid.innerHTML =
      cell(total, dict.statsPlayed || 'PARTIDAS') +
      cell(rec.wins || 0, dict.statsWins || 'VITÓRIAS', 'win') +
      cell(rec.losses || 0, dict.statsLosses || 'DERROTAS', 'loss') +
      cell(`${rate}%`, dict.statsWinRate || 'APROVEITAMENTO', 'wide rate') +
      cell(rec.points || 0, dict.statsLeaguePts || 'PTS LIGA', 'wide pts');
  }
  modal.classList.remove('hidden');
}

function closePlayerStatsModal() {
  const modal = document.getElementById('statsModal');
  if (modal) modal.classList.add('hidden');
}

/* ---------- Estado da chave no servidor (Top 8 congelado + vencedores) ---------- */
const bracketServer = {
  period: '', seeds: null, seedUids: null,
  winners: {}, winnerUids: {}, online: [], onlineNames: [],
  claims: {}, prizes: { table: 50, bracket: 50 },
  loadedAt: 0, loading: false, loadingAt: 0, tickAt: 0, sig: ''
};

function bracketNick() { return String((GameState.state.profile && GameState.state.profile.nick) || '').trim(); }
function bracketSame(a, b) {
  return !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
}
function bracketServerLive() { return (netServer.available || netServer.base) && !netServer.serverless; }
function bracketServerWinner(id) {
  const w = bracketServer.winners ? bracketServer.winners[id] : null;
  return typeof w === 'string' ? w : (w && typeof w.name === 'string' ? w.name : '');
}
// Ordem das sementes: servidor > lista congelada local > tabela ao vivo.
function bracketSeedNames() {
  if (bracketServer.seeds && bracketServer.seeds.length >= 2) return bracketServer.seeds.slice(0, 8);
  const local = GameState.getChampSeeds();
  if (local.length >= 2) return local.slice(0, 8);
  return GameState.leagueTable().slice(0, 8).map(r => r.name);
}
function applyBracketServerState(data) {
  if (!data || !data.ok) return false;
  const period = data.period || bracketServer.period;
  // Virada de mês: sementes e vencedores do mês anterior não valem na chave nova.
  if (period !== bracketServer.period) {
    bracketServer.seeds = null;
    bracketServer.seedUids = null;
    bracketServer.winners = {};
    bracketServer.winnerUids = {};
    bracketServer.claims = {};
  }
  bracketServer.period = period;
  if (Array.isArray(data.seeds) && data.seeds.length >= 2) bracketServer.seeds = data.seeds.slice(0, 8);
  bracketServer.seedUids = Array.isArray(data.seedUids) ? data.seedUids.map(String).slice(0, 8) : null;
  bracketServer.winners = data.winners && typeof data.winners === 'object' ? data.winners : {};
  bracketServer.winnerUids = data.winnerUids && typeof data.winnerUids === 'object' ? data.winnerUids : {};
  bracketServer.online = Array.isArray(data.online) ? data.online.map(String).slice(0, 64) : [];
  bracketServer.onlineNames = Array.isArray(data.onlineNames) ? data.onlineNames.map(String).slice(0, 64) : [];
  bracketServer.claims = data.claims && typeof data.claims === 'object' ? data.claims : {};
  if (data.prizes && typeof data.prizes === 'object') {
    bracketServer.prizes = {
      table: Number(data.prizes.table) || 50,
      bracket: Number(data.prizes.bracket) || 50
    };
  }
  bracketServer.loadedAt = Date.now();
  if (bracketServer.seeds) {
    const cur = GameState.getChampSeeds();
    const same = cur.length === bracketServer.seeds.length
      && cur.every((n, i) => bracketSame(n, bracketServer.seeds[i]));
    if (!same) GameState.setChampSeeds(bracketServer.seeds);
  }
  // Só pede nova renderização quando o estado oficial realmente mudou
  // (online entra na assinatura: a bolinha verde precisa repintar).
  const sig = JSON.stringify({ s: bracketServer.seeds, w: bracketServer.winners, o: bracketServer.onlineNames });
  const changed = sig !== bracketServer.sig;
  bracketServer.sig = sig;
  return changed;
}
// Congela o Top 8 quando a tabela do mês fecha (fallback do congelamento
// server-side). O primeiro aparelho a congelar vira a referência do mês.
function bracketLockSeeds() {
  if (champPhase() !== 'closed') return;
  const local = GameState.getChampSeeds();
  // Servidor já tem a lista oficial: não há o que publicar.
  if (bracketServer.seeds && bracketServer.seeds.length >= 2) return;
  const tbd = (I18N[currentLang] || {}).bracketTbd || 'A definir';
  const names = local.length >= 2 ? local : GameState.leagueTable()
    .slice(0, 8)
    .map(r => String(r.name || '').trim())
    .filter(n => n && n !== tbd);
  // Só congela o G8 completo: tabela ainda carregando (nuvem lenta) não pode
  // virar lista oficial pela metade.
  if (names.length < 8) return;
  if (local.length < 2) {
    GameState.setChampSeeds(names);
    renderBracket();
  }
  if (!bracketServerLive()) return;
  netApi('/api/bracket/state', { seeds: names }, 'POST', 6000)
    .then(data => { if (applyBracketServerState(data)) renderBracket(); })
    .catch(() => { /* offline: a lista local congela o mês */ });
}
async function refreshBracketServerState(force = false) {
  if (!bracketServerLive()) return;
  if (bracketServer.loading) return;
  if (!force && Date.now() - bracketServer.loadedAt < 15000) return;
  bracketServer.loading = true;
  try {
    const data = await netApi('/api/bracket/state', {}, 'POST', 6000);
    if (applyBracketServerState(data)) {
      if (champPhase() === 'closed' && !bracketServer.seeds) bracketLockSeeds();
      renderBracket();
    }
  } catch (e) { /* offline: a chave local continua valendo */ } finally {
    bracketServer.loading = false;
  }}

function bracketMatches() {
  const dict = I18N[currentLang] || {};
  const tbd = dict.bracketTbd || 'A definir';
  const nick = bracketNick();
  const table = GameState.leagueTable();
  // Sementes congeladas no mês: a classificação não muda mais no meio do
  // mata-mata. Antes do congelamento, usa a tabela ao vivo.
  const seeds = bracketSeedNames().map(name => {
    const row = table.find(r => bracketSame(r.name, name));
    return { name, me: !!(row && row.me) || (!!nick && bracketSame(name, nick)) };
  });
  const seedEntry = (pos) => (seeds[pos]
    ? { name: seeds[pos].name, me: !!seeds[pos].me }
    : { name: tbd, me: false });
  const tbdEntry = { name: tbd, me: false };
  const qfPairs = [[0, 7], [1, 6], [2, 5], [3, 4]];
  const qf = qfPairs.map(([a, b], i) => {
    const ea = seedEntry(a), eb = seedEntry(b);
    return {
      id: `qf${i + 1}`, a: ea.name, b: eb.name, aMe: ea.me, bMe: eb.me,
      label: `${a + 1}º × ${b + 1}º`
    };
  });
  // Vencedor confirmado no servidor (vale para confrontos de terceiros também);
  // sem servidor, só o resultado local do próprio jogador conta.
  const serverWinnerFor = (m) => {
    const n = m ? bracketServerWinner(m.id) : '';
    return n && (bracketSame(n, m.a) || bracketSame(n, m.b)) ? n : '';
  };
  const winnerOf = (m) => {
    if (!m) return null;
    const server = serverWinnerFor(m);
    if (server) return { name: server, me: !!nick && bracketSame(server, nick) };
    const res = GameState.getBracketResult(m.id);
    if (!res || !(m.aMe || m.bMe)) return null;
    if (res === 'won') return { name: m.aMe ? m.a : m.b, me: true };
    return { name: m.aMe ? m.b : m.a, me: false };
  };
  // Projeção de terceiros: melhor seed do confronto que não seja o jogador
  // (o próprio nick nunca pode "avançar" sem vitória).
  const project = (a, b) => {
    for (const pos of [a, b]) {
      const e = seedEntry(pos);
      if (e.name !== tbd && !e.me) return e;
    }
    return tbdEntry;
  };
  const playedQf = qf.map(winnerOf);
  const myQfIdx = qf.findIndex(m => m.aMe || m.bMe);
  const mySlots = new Set();
  if (myQfIdx >= 0) {
    mySlots.add(`qf${myQfIdx + 1}`);
    mySlots.add(myQfIdx < 2 ? 'sf1' : 'sf2');
    mySlots.add('f1');
  }
  // Resultado oficial do confronto: o servidor confirmado manda; o local é
  // reserva (partida confirmada também sobrevive a limpar o navegador).
  const outcomeOf = (id) => {
    if (mySlots.has(id)) {
      const server = bracketServerWinner(id);
      if (server) return bracketSame(server, nick) ? 'won' : 'lost';
    }
    return GameState.getBracketResult(id);
  };
  // Trilha do jogador: conta vitórias consecutivas desde as quartas.
  const pathIds = myQfIdx < 0 ? [] : [myQfIdx < 2 ? 'sf1' : 'sf2', 'f1'];
  let stage = 0;
  let lostRun = false;
  if (myQfIdx >= 0) {
    const ids = [`qf${myQfIdx + 1}`, ...pathIds];
    for (const id of ids) {
      const res = outcomeOf(id);
      if (res === 'won') stage++;
      else { lostRun = res === 'lost'; break; }
    }
  }
  const eliminated = lostRun;
  const myHalf = myQfIdx >= 0 ? Math.floor(myQfIdx / 2) : -1;
  // Fases só abrem depois da fase anterior concluída (vitória do jogador);
  // eliminado, o resto da chave segue projetado sem o nick dele.
  const revealSf = (i) => eliminated || stage >= 2 || (i === myHalf && stage >= 1);
  const revealFin = eliminated || stage >= 2;
  const sf = [0, 1].map(i => {
    const open = revealSf(i);
    const a = open ? (playedQf[i * 2] || project(qfPairs[i * 2][0], qfPairs[i * 2][1])) : tbdEntry;
    const b = open ? (playedQf[i * 2 + 1] || project(qfPairs[i * 2 + 1][0], qfPairs[i * 2 + 1][1])) : tbdEntry;
    return { id: `sf${i + 1}`, a: a.name, b: b.name, aMe: a.me, bMe: b.me, label: '—' };
  });
  const playedSf = sf.map(winnerOf);
  const finA = revealFin ? (playedSf[0] || project(qfPairs[0][0], qfPairs[1][0])) : tbdEntry;
  const finB = revealFin ? (playedSf[1] || project(qfPairs[2][0], qfPairs[3][0])) : tbdEntry;
  const fin = {
    id: 'f1', a: finA.name, b: finB.name, aMe: finA.me, bMe: finB.me,
    label: dict.bracketFinalTime || 'Dia 27 • 19h30'
  };
  const all = [...qf, ...sf, fin];
  all.forEach(m => {
    // Sem dois jogadores reais não existe transmissão: "A definir × A definir"
    // nunca pode virar card/banner ao vivo.
    const tbdName = !m.a || !m.b || m.a === tbd || m.b === tbd;
    m.live = !tbdName && GameState.isLive(m.id);
    // Resultado do confronto: vencedor confirmado no servidor manda; o local
    // é a reserva quando ainda não há registro central.
    const mine = !!(m.aMe || m.bMe);
    const server = serverWinnerFor(m);
    const local = GameState.getBracketResult(m.id);
    m.result = mine ? (server ? (bracketSame(server, nick) ? 'won' : 'lost') : local) : null;
    const sched = GameState.getSchedule(m.id);
    m.sched = sched;
    if (!tbdName && sched && sched.ts && Date.now() >= sched.ts) m.live = true;
  });
  return { qf, sf, fin };
}

function bracketList() {
  const { qf, sf, fin } = bracketMatches();
  return [...qf, ...sf, fin];
}

function bracketPlayerHtml(name, own = false) {
  const dict = I18N[currentLang] || {};
  const cls = `bracket-player${own ? ' own' : ''}`;
  const tbd = String(name || '') === String(dict.bracketTbd || 'A definir');
  if (!name || tbd) return `<div class="${cls}">${escapeHtml(name || '')}</div>`;
  // Bolinha verde: o servidor disse que esse nick está online agora.
  const online = bracketServer.onlineNames.some(n => bracketSame(n, name));
  const dot = online ? '<i class="bracket-online-dot" title="online"></i>' : '';
  // Nomes de verdade abrem o perfil do jogador (modal de estatísticas).
  return `<button type="button" class="${cls}" data-player="${own ? 'me' : escapeHtml(name)}">${dot}${escapeHtml(name)}</button>`;
}

function bracketCardHtml(m) {
  const dict = I18N[currentLang] || {};
  const mine = !!(m.aMe || m.bMe);
  const phase = champPhase();
  const result = m.result || null;
  const rivalName = m.aMe ? m.b : m.bMe ? m.a : '';
  const rivalTbd = !rivalName || rivalName === (dict.bracketTbd || 'A definir');
  const canPlay = mine && !rivalTbd && !result && phase === 'knockout' && champQualified();
  const when = m.sched ? fmtSchedule(m.sched) : (m.id === 'f1' ? (dict.bracketFinalTime || '') : '');
  const count = m.sched && m.sched.ts
    ? `<span class="bracket-count" data-ts="${m.sched.ts}">${(dict.bracketCountdown || '⏳ {t}').replace('{t}', GameState.countdownText(m.sched.ts))}</span>`
    : '';
  // O botão vermelho de assistir fica para confrontos de terceiros; no
  // confronto do próprio jogador a ação principal é jogar/agendar.
  const watchBtn = (m.live && !mine)
    ? `<button type="button" class="bracket-btn watch" data-watch="${m.id}">${dict.bracketWatch || '🔴 ASSISTIR AO VIVO'}</button>`
    : '';
  let action;
  if (mine) {
    if (bracketDuel.polling && bracketDuel.slot === m.id) {
      action = `<span class="bracket-locked" id="bracketDuelStatus"></span>
       <button type="button" class="bracket-btn" data-bracket-cancel="${m.id}">${dict.bracketCancelSearch || '✖ CANCELAR BUSCA'}</button>`;
    } else if (result === 'won') {
      action = `<span class="bracket-locked">${dict.bracketWonLock || '✅ VITÓRIA • AGUARDE A PRÓXIMA FASE'}</span>
       <button type="button" class="bracket-btn" data-schedule="${m.id}">${dict.bracketSchedule || '📅 AGENDAR'}</button>`;
    } else if (result === 'lost') {
      action = `<span class="bracket-locked">${dict.bracketLostLock || '❌ ELIMINADO NESTA FASE'}</span>`;
    } else if (canPlay) {
      action = `<button type="button" class="bracket-btn play" data-bracket-play="${m.id}">${dict.bracketPlayCta || '⚔️ JOGAR A CHAVE (ONLINE)'}</button>
       <button type="button" class="bracket-btn" data-schedule="${m.id}">${dict.bracketSchedule || '📅 AGENDAR'}</button>`;
    } else {
      const lockText = rivalTbd && phase === 'knockout' && champQualified()
        ? (dict.bracketAwaitRival || '⏳ AGUARDANDO ADVERSÁRIO')
        : phase === 'qualifying'
          ? (dict.champPhase1Lock || '🔒 FASE 1 • LIGA')
          : phase === 'closed'
            ? (dict.champClosedLock || '🔒 FASE ENCERRADA')
            : (dict.champPhase2Lock || '🔒 AGUARDE A FASE 2');
      action = `<span class="bracket-locked">${lockText}</span>${phase === 'knockout' ? `<button type="button" class="bracket-btn" data-schedule="${m.id}">${dict.bracketSchedule || '📅 AGENDAR'}</button>` : ''}`;
    }
  } else {
    action = watchBtn || `<button type="button" class="bracket-btn" data-schedule="${m.id}">${dict.bracketSchedule || '📅 AGENDAR'}</button>`;
  }
  return `<div class="bracket-card${m.live ? ' live' : ''}${mine ? ' mine' : ''}" data-match="${m.id}">
    <div class="bracket-duel">
      ${bracketPlayerHtml(m.a, m.aMe)}
      <div class="bracket-vs">VS</div>
      ${bracketPlayerHtml(m.b, m.bMe)}
    </div>
    <div class="bracket-meta">
      <span class="bracket-time">${when || m.label}</span>
      ${count}
    </div>
    <div class="bracket-actions">${action}</div>
  </div>`;
}

function renderBracket() {
  const dict = I18N[currentLang] || {};
  const board = document.getElementById('bracketBoard');
  if (!board) return;
  const phase = champPhase();
  const qualified = champQualified();
  const phaseEl = document.getElementById('champPhase');
  if (phaseEl) {
    phaseEl.className = `champ-phase ${phase}`;
    phaseEl.textContent = phase === 'qualifying'
      ? (dict.champPhase1 || 'FASE 1 • LIGA (DIA 1–24)')
      : phase === 'knockout'
        ? (dict.champPhase2 || 'FASE 2 • MATA-MATA ONLINE (DIA 25–27)')
        : (dict.champPhaseClosed || 'FASE ENCERRADA');
  }
  const hintEl = document.getElementById('champPhaseHint');
  if (hintEl) {
    const nick = bracketNick();
    const idx = bracketSeedNames().findIndex(n => bracketSame(n, nick));
    const g8 = `G8: ${idx >= 0 ? idx + 1 : '—'}º`;
    hintEl.textContent = phase === 'qualifying'
      ? `${dict.champPhase1Hint || 'Liga ONLINE de pontos corridos: +3 PTS por vitória. O Top 8 do dia 24 avança.'} • ${g8} • ${dict.bracketTieRule || 'Desempate do G8: pontos → vitórias → menos derrotas → troféus → nick.'}`
      : phase === 'knockout'
        ? (qualified
          ? (dict.champPhase2Qualified || 'Você está no G8 do mês. Chave eliminatória PvP contra os 7 melhores.')
          : (dict.champPhase2NoQual || 'Somente o Top 8 da Liga joga o mata-mata do mês.')) + ` • ${g8}`
        : (dict.champClosedHint || 'O Campeonato do Mês reabre no dia 1. A Copa Relâmpago acontece aos domingos.');
  }
  const { qf, sf, fin } = bracketMatches();
  const hasSeeds = GameState.leagueTable().length > 0;
  board.innerHTML = `
    ${hasSeeds ? '' : `<div class="bracket-empty-note">${escapeHtml(dict.bracketEmpty || 'Nenhum jogador ranqueado ainda. A Liga ONLINE alimenta o mata-mata.')}</div>`}
    <div class="bracket-col"><div class="bracket-col-title">${dict.bracketQuarters || 'QUARTOS DE FINAL'}</div>${qf.map(bracketCardHtml).join('')}</div>
    <div class="bracket-col"><div class="bracket-col-title">${dict.bracketSemis || 'MEIAS-FINAIS'}</div>${sf.map(bracketCardHtml).join('')}</div>
    <div class="bracket-col"><div class="bracket-col-title">${dict.bracketFinal || 'GRANDE FINAL'}</div>${bracketCardHtml(fin)}<div class="bracket-final">${dict.bracketFinalTime || 'Dia 27 • 19h30'}</div></div>`;
  renderChampExtras();
  renderChampReminder();
}

function bracketTick() {
  document.querySelectorAll('.bracket-count[data-ts]').forEach(el => {
    const ts = Number(el.dataset.ts);
    if (!ts) return;
    const dict = I18N[currentLang] || {};
    el.textContent = (dict.bracketCountdown || '⏳ {t}').replace('{t}', GameState.countdownText(ts));
  });
  renderLobbyLiveBanner();
  // Com a aba da chave aberta, busca o estado oficial (sementes e vencedores)
  // a cada 20 s; também tenta congelar o Top 8 se ainda não houver sementes.
  const board = document.getElementById('bracketBoard');
  if (board && board.offsetParent !== null && Date.now() - bracketServer.tickAt > 20000) {
    bracketServer.tickAt = Date.now();
    bracketLockSeeds();
    refreshBracketServerState();
  }
}

/* =========================================================================
   CAMPEONATO COM PRÊMIO REAL (dinheiro) — v178
   Banner com prêmios + contagem, lembrete do confronto agendado, bolinha de
   online e resgate da chave Pix. QUEM decide o dinheiro é SEMPRE o servidor
   (congelamento do G8 + vencedor da chave no relay); aqui só exibimos e
   enviamos a chave Pix do ganhador — nada de pontos ou vencedores no cliente.
   ========================================================================= */
const champUI = {
  claimType: '', autoOpened: false, dueSlot: '',
  reminderShown: {}, tick: null
};

function champMyUid() {
  const fs = window.FirebaseSync;
  return fs && fs.uid ? String(fs.uid) : '';
}

function champPrizeMoney(type) {
  const prizes = bracketServer.prizes || { table: 50, bracket: 50 };
  const n = Number(type === 'bracket' ? prizes.bracket : prizes.table);
  return 'R$ ' + (Number.isFinite(n) ? n : 50);
}

function champPrizeText(type) {
  const dict = I18N[currentLang] || {};
  const tpl = type === 'bracket'
    ? (dict.champClaimBracketPrize || 'o prêmio de {n} (campeão da chave)')
    : (dict.champClaimTablePrize || 'o prêmio de {n} (1º da tabela)');
  return tpl.replace('{n}', champPrizeMoney(type));
}

function champPendingPrizes() {
  const uid = champMyUid();
  if (!uid) return [];
  const out = [];
  const claims = bracketServer.claims || {};
  const seedUids = Array.isArray(bracketServer.seedUids) ? bracketServer.seedUids : [];
  if (seedUids[0] && String(seedUids[0]) === uid && !claims.table) {
    out.push({ type: 'table', amount: bracketServer.prizes.table || 50 });
  }
  const champUid = (bracketServer.winnerUids && bracketServer.winnerUids.f1) || '';
  if (champUid && String(champUid) === uid && !claims.bracket) {
    out.push({ type: 'bracket', amount: bracketServer.prizes.bracket || 50 });
  }
  return out;
}

function champHeldTitles() {
  const uid = champMyUid();
  if (!uid) return [];
  const out = [];
  const seedUids = Array.isArray(bracketServer.seedUids) ? bracketServer.seedUids : [];
  if (seedUids[0] && String(seedUids[0]) === uid) out.push('table');
  const champUid = (bracketServer.winnerUids && bracketServer.winnerUids.f1) || '';
  if (champUid && String(champUid) === uid) out.push('bracket');
  return out;
}

function champPhaseTarget(now = championshipNow()) {
  const phase = champPhase(now);
  if (phase === 'qualifying') {
    const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    return new Date(now.getFullYear(), now.getMonth(), Math.min(30, last), 0, 0, 0);
  }
  return new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 0, 0);
}

function champCountdownLine() {
  const dict = I18N[currentLang] || {};
  const now = championshipNow();
  const t = GameState.countdownText(champPhaseTarget(now).getTime());
  const phase = champPhase(now);
  if (phase === 'qualifying') return (dict.champCountdownQual || 'A tabela fecha em {t}').replace('{t}', t);
  return (dict.champCountdownClosed || 'Próxima liga abre em {t}').replace('{t}', t);
}

function renderChampExtras() {
  const dict = I18N[currentLang] || {};
  const titleEl = document.getElementById('champPrizeTitleTxt');
  if (titleEl) titleEl.textContent = dict.champPrizeTitle || 'LIGA DO MÊS • PRÊMIO REAL';
  const tableEl = document.getElementById('champPrizeTableTxt');
  if (tableEl) tableEl.textContent = (dict.champPrizeTable || '{n} pro 1º da TABELA').replace('{n}', champPrizeMoney('table'));
  const bracketEl = document.getElementById('champPrizeBracketTxt');
  if (bracketEl) bracketEl.textContent = (dict.champPrizeBracket || '{n} pro CAMPEÃO DA CHAVE').replace('{n}', champPrizeMoney('bracket'));
  const noteEl = document.getElementById('champPrizeNoteTxt');
  if (noteEl) noteEl.textContent = dict.champPrizeNote || 'Prêmio via Pix • combinação de resultado = desclassificação';
  const countEl = document.getElementById('champCountdown');
  if (countEl) countEl.textContent = '⏱ ' + champCountdownLine();
  // 🏆 Campeão da chave: recompensa in-game única do mês (+1000 💰 +80 🏆).
  const held = champHeldTitles();
  const period = bracketServer.period || GameState.monthKey();
  if (held.includes('bracket') && typeof GameState.claimChampReward === 'function') {
    const reward = GameState.claimChampReward(period);
    if (reward) {
      showToast((dict.champChampionToast || '🏆 CAMPEÃO DA CHAVE! +{c} 💰 +{t} 🏆')
        .replace('{c}', reward.coins).replace('{t}', reward.trophies));
    }
  }
  // 💰 Prêmio em dinheiro pendente: botão de resgate + auto-abertura (1x).
  const pending = champPendingPrizes();
  const claimBtn = document.getElementById('btnChampClaim');
  if (claimBtn) claimBtn.classList.toggle('hidden', pending.length === 0);
  if (pending.length && !champUI.autoOpened) {
    champUI.autoOpened = true;
    openChampClaim(pending[0].type);
  }
  renderWalletPrizeLine();
}

function openChampClaim(type) {
  const dict = I18N[currentLang] || {};
  const list = champPendingPrizes();
  const pick = list.find(p => p.type === type) || list[0];
  if (!pick) return;
  champUI.claimType = pick.type;
  const body = document.getElementById('champClaimBody');
  if (body) {
    body.textContent = (dict.champClaimBody || 'Você venceu {p}. Informe sua chave Pix para receber.')
      .replace('{p}', champPrizeText(pick.type));
  }
  const status = document.getElementById('champClaimStatus');
  if (status) status.textContent = '';
  const modal = document.getElementById('champClaimModal');
  if (modal) modal.classList.remove('hidden');
  const input = document.getElementById('champPixInput');
  const savedPix = (GameState && GameState.getPixKey) ? GameState.getPixKey() : '';
  if (input) { input.value = savedPix; input.focus(); }
}

function closeChampClaim() {
  const modal = document.getElementById('champClaimModal');
  if (modal) modal.classList.add('hidden');
}

async function champClaimSubmit() {
  const dict = I18N[currentLang] || {};
  const input = document.getElementById('champPixInput');
  const status = document.getElementById('champClaimStatus');
  const pix = String(input && input.value ? input.value : '').trim();
  if (!pix) {
    if (status) status.textContent = dict.champClaimMissing || 'Informe sua chave Pix.';
    if (input) input.focus();
    return;
  }
  if (GameState && GameState.setPixKey) GameState.setPixKey(pix);
  const type = champUI.claimType || (champPendingPrizes()[0] || {}).type || '';
  if (!type) { closeChampClaim(); return; }
  const btn = document.getElementById('btnChampClaimSend');
  if (btn) btn.disabled = true;
  if (status) status.textContent = '…';
  try {
    const data = await netApi('/api/champ/claim', { type, pix, ...(await netIdentityPayload()) }, 'POST', 9000);
    bracketServer.claims = bracketServer.claims || {};
    bracketServer.claims[type] = { uid: champMyUid(), amount: data.amount, at: Date.now(), paidAt: 0 };
    if (status) {
      status.textContent = data.duplicate
        ? (dict.champClaimDuplicate || '✅ Este prêmio já foi registrado.')
        : (dict.champClaimSent || '✅ Resgate registrado! O organizador fará o Pix.');
    }
    renderChampExtras();
    setTimeout(closeChampClaim, 1800);
  } catch (err) {
    if (status) status.textContent = dict.champClaimErr || 'Não foi possível registrar. Tente novamente.';
  } finally {
    if (btn) btn.disabled = false;
  }
}

function champDueReminder() {
  if (champPhase() !== 'knockout' || !champQualified()) return null;
  const now = Date.now();
  return bracketList().find(m =>
    (m.aMe || m.bMe) && !m.result && m.sched && Number(m.sched.ts) > 0 &&
    now >= Number(m.sched.ts) && now - Number(m.sched.ts) < 3 * 60 * 60 * 1000
  ) || null;
}

function renderChampReminder() {
  const el = document.getElementById('champReminder');
  if (!el) return;
  const dict = I18N[currentLang] || {};
  const due = champDueReminder();
  if (!due) {
    el.classList.add('hidden');
    champUI.dueSlot = '';
    return;
  }
  const rival = due.aMe ? due.b : due.a;
  champUI.dueSlot = due.id;
  const msg = (dict.champReminderTitle || '⚔️ Seu confronto com {rival} começou!').replace('{rival}', rival);
  const text = document.getElementById('champReminderText');
  if (text) text.textContent = msg;
  el.classList.remove('hidden');
  if (!champUI.reminderShown[due.id]) {
    champUI.reminderShown[due.id] = true;
    showToast(msg);
  }
}

function champTimersInit() {
  if (champUI.tick) return;
  const tick = () => {
    renderChampExtras();
    renderChampReminder();
    // Estado oficial (prêmio/online/claims) fora da aba da chave: renova 1x/min.
    if (bracketServerLive() && Date.now() - bracketServer.loadedAt > 60000
      && Date.now() - bracketServer.loadingAt > 15000) {
      bracketServer.loadingAt = Date.now();
      refreshBracketServerState();
    }
  };
  champUI.tick = setInterval(tick, 30000);
  tick();
}

function lobbyLiveMatch() {
  // A arquibancada transmite só confrontos de terceiros. A partida do
  // próprio jogador nunca pode virar opção de "assistir" no lobby.
  return bracketList().find(m => m.live && !m.aMe && !m.bMe) || null;
}

function renderLobbyLiveBanner() {
  const banner = document.getElementById('lobbyLiveBanner');
  if (!banner) return;
  const live = lobbyLiveMatch();
  if (!live) { banner.classList.add('hidden'); return; }
  const label = document.getElementById('lobbyLiveMatch');
  if (label) {
    const tpl = (I18N[currentLang] || {}).spectateVs || '{a} × {b}';
    // O banner inteiro já é um botão (assistir): os nomes usam span para não
    // aninhar controles interativos, mas continuam abrindo o perfil.
    const link = (n) => `<span role="button" tabindex="0" class="live-player-link" data-player="${escapeHtml(n)}">${escapeHtml(n)}</span>`;
    label.innerHTML = tpl.split('{a}').join(link(live.a)).split('{b}').join(link(live.b));
  }
  banner.classList.remove('hidden');
}

function refreshLobbyHeader() {
  const p = GameState.state.profile || {};
  const dict = I18N[currentLang] || {};
  const av = document.getElementById('lobbyTopAvatar');
  const nick = document.getElementById('lobbyTopNick');
  const coins = document.getElementById('lobbyTopCoins');
  if (av) av.textContent = p.avatar || '🐍';
  if (nick) {
    // Sem nick: texto visual discreto, sem preencher nenhum campo de digitação.
    const hasNick = !!(p.nick && String(p.nick).trim());
    nick.textContent = hasNick ? p.nick : (dict.lobbyNoNick || 'Jogador (Sem Nick)');
    nick.classList.toggle('no-nick', !hasNick);
  }
  if (coins) coins.innerHTML = `<b>${GameState.state.coins || 0}</b>`;
  // Barra mobile: pontos da Liga (abre a Tabela) + barra fina de XP do nível.
  const lpEl = document.getElementById('lobbyLeaguePts');
  if (lpEl) lpEl.textContent = GameState.state.profile.competitive.leaguePoints || 0;
  const xpFill = document.getElementById('lobbyXpFill');
  if (xpFill) {
    const lv = levelInfo();
    xpFill.style.width = lv.maxed ? '100%' : Math.round((lv.into / Math.max(1, lv.need)) * 100) + '%';
  }
  const streakEl = document.getElementById('lobbyTopStreak');
  if (streakEl) {
    const streak = Number(prefs.winStreak) || 0;
    streakEl.classList.toggle('hidden', streak < 2);
    streakEl.innerHTML = `🔥 <b>${streak}</b>`;
    streakEl.title = (dict.lobbyStreakTitle || 'Sequência de vitórias') + ': ' + streak;
  }
  const trophyEl = document.getElementById('lobbyTopTrophies');
  if (trophyEl) {
    trophyEl.innerHTML = `🏆 <b>${GameState.state.profile.competitive.trophies || 0}</b>`;
    trophyEl.title = dict.profileTrophies || 'Troféus';
  }
  // Barra/coluna central do celular: nível, streak e retrato do herói.
  const levelEl = document.getElementById('lobbyTopLevel');
  if (levelEl) levelEl.textContent = 'Lv ' + levelInfo().level;
  const centerStreak = document.getElementById('lobbyCenterStreak');
  if (centerStreak) {
    const streak = Number(prefs.winStreak) || 0;
    centerStreak.classList.toggle('hidden', streak < 2);
    centerStreak.innerHTML = `🔥 <b>${streak}</b>`;
    centerStreak.title = (dict.lobbyStreakTitle || 'Sequência de vitórias') + ': ' + streak;
  }
  renderLobbyLiveBanner();
}

/* =========================================================================
   FASE 3 — TRILHA DE TROFÉUS (lobby)
   Cada marco alcançado fica com o botão RESGATAR brilhando; o badge no
   cabeçalho da seção avisa quantas recompensas estão esperando.
   ========================================================================= */
function renderTrophyRoad() {
  const dict = I18N[currentLang] || I18N.pt;
  const list = (typeof GameState.trophyRoadList === 'function') ? GameState.trophyRoadList() : [];
  const trophies = GameState.state.profile.competitive.trophies || 0;
  const trophiesEl = document.getElementById('roadTrophies');
  if (trophiesEl) trophiesEl.textContent = trophies;
  const nextEl = document.getElementById('roadNext');
  const next = list.find(item => !item.reached);
  if (nextEl) {
    nextEl.textContent = next
      ? (dict.trophyRoadNext || 'Próximo marco: {n} 🏆').replace('{n}', next.at)
      : (dict.trophyRoadMax || 'Todos os marcos conquistados!');
  }
  const listEl = document.getElementById('roadList');
  if (listEl) {
    listEl.innerHTML = list.map(item => {
      let reward = (dict.roadRewardCoins || '{n} 💰').replace('{n}', item.coins);
      if (item.skin) {
        const sk = CHARACTER_SKINS.find(s => s.id === item.skin);
        reward += ' + ' + (dict.roadRewardSkin || 'Skin: {name}').replace('{name}', sk ? sk.shortName : item.skin);
      }
      const cls = item.claimed ? 'claimed' : item.claimable ? 'claimable' : (item.reached ? 'reached' : 'locked');
      const status = item.claimed
        ? `<span class="road-status done">✅ ${dict.roadClaimed || 'RESGATADO'}</span>`
        : item.claimable
          ? `<button type="button" class="road-status claim" data-road-claim="${item.index}">${dict.roadClaim || 'RESGATAR'}</button>`
          : '<span class="road-status lock">🔒</span>';
      return `<div class="road-item ${cls}">
        <span class="road-mark">${item.reached ? '🏆' : '🔒'}<b>${item.at}</b></span>
        <span class="road-reward">${reward}</span>
        ${status}
      </div>`;
    }).join('');
  }
  const badge = document.getElementById('trophyRoadBadge');
  if (badge) {
    const n = (typeof GameState.trophyRoadClaimable === 'function') ? GameState.trophyRoadClaimable() : 0;
    badge.classList.toggle('hidden', n <= 0);
    badge.textContent = n;
    badge.title = dict.roadBadgeTitle || 'Recompensas para resgatar';
  }
}

async function startBracketMatch(id) {
  const dict = I18N[currentLang] || {};
  if (!hasCompetitiveNick()) { openNickGate(() => startBracketMatch(id)); return; }
  if (bracketDuel.polling) return;
  if (champPhase() !== 'knockout') {
    showToast(dict.champLocked || '🔒 O mata-mata abre no dia 25.');
    return;
  }
  if (!champQualified()) {
    showToast(dict.champNotQualified || 'Você ainda não está no G8 da Liga.');
    return;
  }
  if (netServer.code) { showToast(dict.bracketLeaveRoom || 'Saia da sala atual antes de jogar a chave.'); return; }
  if (matchmaking.polling) { showToast(dict.bracketInQuick || 'Cancele a busca rápida antes de jogar a chave.'); return; }
  const m = bracketList().find(x => x.id === id);
  if (!m || !(m.aMe || m.bMe) || m.result) return;
  const rival = m.aMe ? m.b : m.a;
  const tbd = dict.bracketTbd || 'A definir';
  if (!rival || rival === tbd) return;
  if (!(await netServerCheck(!netServer.available))) { showToast(dict.serverErrorMsg || 'Falha no servidor. Tente novamente.'); return; }
  if (netServer.serverless) { showToast(dict.bracketUnavailable || 'A chave online precisa do servidor de salas.'); return; }
  // O confronto é PvP online de verdade: pareia com o adversário da chave e
  // só avança quando o resultado é confirmado pelos dois lados.
  bracketDuelSearch(id, rival);
}

let champTab = 'weekly';
function championshipNow() { return new Date(); }
// Calendário da Liga do Mês: dias 1–29 somam pontos na tabela; no dia 30 (ou
// no último dia de um mês curto) a tabela congela e o 1º leva o prêmio.
function champPhase(date = championshipNow()) {
  const day = date.getDate();
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  return day >= Math.min(30, last) ? 'closed' : 'qualifying';
}
function copaOpen(date = championshipNow()) { return date.getDay() === 0; }
function copaReady() {
  const c = GameState.ensureCopa();
  return GameState.leagueTable().filter(r => !r.me).length >= 7 && c.field.length >= 7;
}
function champQualified() {
  // Vaga no mata-mata: sementes congeladas do mês ou, antes do congelamento,
  // o Top 8 ao vivo da Liga.
  const nick = bracketNick();
  const seeds = bracketSeedNames();
  if (nick && seeds.some(n => bracketSame(n, nick))) return true;
  return GameState.leagueTable().slice(0, 8).some(row => row.me);
}
function setChampTab(tab) {
  champTab = tab === 'copa' ? 'copa' : 'weekly';
  if (champTab === 'weekly') refreshBracketServerState();
  document.querySelectorAll('[data-champ]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.champ === champTab);
  });
  const weekly = document.getElementById('champWeekly');
  const copa = document.getElementById('champCopa');
  if (weekly) weekly.classList.toggle('hidden', champTab !== 'weekly');
  if (copa) copa.classList.toggle('hidden', champTab !== 'copa');
  if (champTab === 'copa') renderCopa(); else renderBracket();
}

function openOnlineLeague() {
  const dict = I18N[currentLang] || {};
  requireOnlineAccess(() => {
    setLobbySection('online');
    const target = netServer.available
      ? document.getElementById('btnServerCreate')
      : document.getElementById('btnHostRole');
    if (target) target.focus();
    showToast(dict.leagueOnlineHint || '🌐 Só partidas ONLINE PvP pontuam na Liga.');
  });
}

function copaStageRival(c) {
  const idx = [0, 1, 3][Math.min(2, c.round)] || 0;
  return c.field[idx] || '';
}

function copaApplyResult(win) {
  const c = GameState.ensureCopa();
  if (c.status !== 'active') return;
  if (match.copaRound != null && c.round !== match.copaRound) return;
  const dict = I18N[currentLang] || {};
  if (win) {
    c.round++;
    if (c.round >= 3) {
      c.status = 'champion';
      const reward = GameState.claimCopaReward();
      if (reward) {
        showToast((dict.copaChampionToast || '🏆 CAMPEÃO DA COPA! +{c} 💰 +{t} 🏆')
          .replace('{c}', reward.coins).replace('{t}', reward.trophies));
      }
    } else {
      showToast(dict.copaAdvanced || '⚡ Classificado na Copa Relâmpago!');
    }
  } else {
    c.status = 'eliminated';
  }
  GameState.save();
}

function startCopaMatch() {
  const dict = I18N[currentLang] || {};
  if (!hasCompetitiveNick()) { openNickGate(() => startCopaMatch()); return; }
  if (!copaOpen()) { showToast(dict.copaClosed || '⚡ A Copa Relâmpago acontece no domingo.'); return; }
  if (!copaReady()) { showToast(dict.copaNeedPlayers || 'A Copa Relâmpago precisa de 8 jogadores reais na Liga para abrir.'); return; }
  const c = GameState.ensureCopa();
  if (c.status !== 'active' || c.round > 2) {
    showToast(dict.copaFinished || 'Sua campanha na Copa já terminou.');
    return;
  }
  const rival = copaStageRival(c);
  if (!rival) { showToast(dict.copaNeedPlayers || 'A Copa Relâmpago precisa de 8 jogadores reais na Liga para abrir.'); return; }
  SFX.init();
  UI.startScreen.classList.add('hidden');
  UI.hud.classList.remove('hidden');
  setSelectedMode('DUEL');
  duel.forcedOpponent = rival;
  match.copaRound = c.round;
  startDuelSeries(3, 'copa');
  showToast(`⚡ COPA • ${GameState.state.profile.nick || dict.nickFallback || 'JOGADOR'} × ${rival}`);
}

function copaCardHtml(a, b, opts = {}) {
  const dict = I18N[currentLang] || {};
  const stateText = opts.playable
    ? `<button type="button" class="bracket-btn play" data-copa-play="1">${dict.copaPlay || '⚡ JOGAR COPA'}</button>`
    : opts.won
      ? `<span class="copa-state won">✓ ${dict.copaWon || 'CLASSIFICADO'}</span>`
      : opts.lost
        ? `<span class="copa-state lost">✗ ${dict.copaLost || 'ELIMINADO'}</span>`
        : opts.champion
          ? `<span class="copa-state won">🏆 ${dict.copaChampion || 'CAMPEÃO'}</span>`
          : opts.label
            ? `<span class="copa-state">${opts.label}</span>`
            : '';
  return `<div class="bracket-card${opts.playable ? ' live mine' : ''}" data-copa-match="${opts.id || ''}">
    <div class="bracket-duel">
      ${bracketPlayerHtml(a, !!opts.meA)}
      <div class="bracket-vs">VS</div>
      ${bracketPlayerHtml(b, !!opts.meB)}
    </div>
    ${opts.meta ? `<div class="bracket-meta"><span class="bracket-time copa-meta">${opts.meta}</span></div>` : ''}
    ${stateText ? `<div class="bracket-actions">${stateText}</div>` : ''}
  </div>`;
}

function renderCopa() {
  const dict = I18N[currentLang] || {};
  const board = document.getElementById('copaBoard');
  if (!board) return;
  const c = GameState.ensureCopa();
  const me = GameState.state.profile.nick || 'VOCÊ';
  const tbd = dict.bracketTbd || 'A definir';
  const f = Array.from({ length: 7 }, (_, i) => c.field[i] || tbd);
  const stage = c.round;
  const open = copaOpen();
  const ready = copaReady();
  const active = c.status === 'active';
  const lostAt = c.status === 'eliminated' ? stage : -1;
  const qfWon = stage > 0;
  const sfWon = stage > 1;
  const qfPlayable = active && stage === 0 && open && ready;
  const sfPlayable = active && stage === 1 && open && ready;
  const finPlayable = active && stage === 2 && open && ready;
  // Avanço só com resultado validado: até vencer as Quartas, Meias e Final
  // ficam "A definir"; o lado do adversário aparece junto com a fase aberta.
  const sfA = qfWon ? me : (lostAt === 0 ? f[0] : tbd);
  const sfB = (qfWon || lostAt === 0) ? f[1] : tbd;
  const finA = sfWon ? me : (lostAt === 1 ? f[1] : (lostAt === 2 ? me : tbd));
  const finB = (sfWon || lostAt >= 1) ? f[3] : tbd;
  const qf = [
    copaCardHtml(me, f[0], { id: 'cqf1', meA: true, playable: qfPlayable, won: qfWon, lost: lostAt === 0 }),
    copaCardHtml(f[1], f[2], { id: 'cqf2', meta: dict.copaProjected || 'PROJETADO' }),
    copaCardHtml(f[3], f[4], { id: 'cqf3', meta: dict.copaProjected || 'PROJETADO' }),
    copaCardHtml(f[5], f[6], { id: 'cqf4', meta: dict.copaProjected || 'PROJETADO' })
  ];
  const sf = [
    copaCardHtml(sfA, sfB, { id: 'csf1', meA: sfA === me, playable: sfPlayable, won: sfWon, lost: lostAt === 1 }),
    copaCardHtml(sfB === tbd ? tbd : f[3], sfB === tbd ? tbd : f[5], { id: 'csf2', meta: sfB === tbd ? '' : (dict.copaProjected || 'PROJETADO') })
  ];
  const fin = copaCardHtml(finA, finB, {
    id: 'cf1', meA: finA === me, playable: finPlayable,
    won: stage >= 3, lost: lostAt === 2, champion: c.status === 'champion'
  });
  board.innerHTML = `
    <div class="bracket-col"><div class="bracket-col-title">${dict.bracketQuarters || 'QUARTOS DE FINAL'}</div>${qf.join('')}</div>
    <div class="bracket-col"><div class="bracket-col-title">${dict.bracketSemis || 'MEIAS-FINAIS'}</div>${sf.join('')}</div>
    <div class="bracket-col"><div class="bracket-col-title">${dict.bracketFinal || 'GRANDE FINAL'}</div>${fin}</div>`;
  const phase = document.getElementById('copaPhase');
  if (phase) {
    phase.className = `champ-phase ${c.status === 'champion' ? 'copa' : (c.status === 'eliminated' ? 'closed' : (open ? 'copa' : 'closed'))}`;
    phase.textContent = c.status === 'champion'
      ? (dict.copaChampionTitle || '🏆 CAMPEÃO DA COPA')
      : c.status === 'eliminated'
        ? (dict.copaEliminatedTitle || 'COPA ENCERRADA PARA VOCÊ')
        : open
          ? (dict.copaOpenTitle || '⚡ COPA RELÂMPAGO • ABERTA')
          : (dict.copaClosedTitle || '⚡ COPA RELÂMPAGO • DOMINGO');
  }
  const hint = document.getElementById('copaHint');
  if (hint) {
    hint.textContent = !ready
      ? (dict.copaNeedPlayers || 'A Copa Relâmpago precisa de 8 jogadores reais na Liga para abrir.')
      : c.status === 'champion'
        ? (dict.copaChampionHint || 'Você venceu as três partidas e levou o prêmio da semana.')
      : c.status === 'eliminated'
        ? (dict.copaEliminatedHint || 'A Copa volta no próximo domingo. Sua campanha desta semana terminou.')
        : open
          ? (dict.copaOpenHint || 'Torneio aberto de 8 jogadores • 3 rodadas MD3 • sem exigir G8.')
          : (dict.copaClosedHint || 'Chave rápida de 8 jogadores, aberta a qualquer patente. Volta domingo.');
  }
  const rewards = document.getElementById('copaRewards');
  if (rewards) rewards.textContent = dict.copaReward || '🏆 Campeão: +300 💰 e +40 🏆 • vice e semifinalistas levam troféus de partida';
}

let shopTab = 'skins';
const SHOP_TABS = ['skins', 'bombs', 'explosions', 'trails', 'avatars'];
const SHOP_GRID_IDS = { skins: 'charaShop', bombs: 'bombShop', explosions: 'explosionShop', trails: 'trailShop', avatars: 'avatarShop' };

function shopItemHtml(kind, item, dict) {
  const bucket = kind === 'bombs' ? GameState.state.bombs
    : kind === 'skins' ? GameState.state.skins
      : GameState.state.cosmetics[kind];
  const owned = GameState.isOwned(kind, item.id);
  const equipped = kind === 'skins'
    ? GameState.activeSkinId() === item.id
    : bucket.equipped === item.id;
  const meta = rarityMeta(item.rarity);

  if (kind === 'skins') {
    const rarityNames = { starter: 'INICIAL', rare: 'RARO', epic: 'ÉPICO', legendary: 'LENDÁRIO', mythic: 'MÍTICO' };
    const rarityLabel = rarityNames[item.rarity] || (currentLang === 'en' ? meta.labelEn : meta.label);
    let btn;
    if (equipped) {
      btn = `<button type="button" class="skin-card-btn equipped" disabled>✓ ${dict.shopInUse || 'EM USO'}</button>`;
    } else if (owned || item.rarity === 'starter') {
      btn = `<button type="button" class="skin-card-btn equip" data-shop-kind="skins" data-shop-id="${item.id}" data-shop-act="equip">${dict.shopEquip || 'EQUIPAR'}</button>`;
    } else {
      btn = `<button type="button" class="skin-card-btn buy" data-shop-kind="skins" data-shop-id="${item.id}" data-shop-act="buy">${(dict.shopBuy || 'COMPRAR {n} 💰').replace('{n}', item.price).replace('💰', '<i class="mi-coin" aria-hidden="true"></i>')}</button>`;
    }
    const heroChr = (typeof CHARACTER_MAP !== 'undefined') ? CHARACTER_MAP[item.characterId] : null;
    const heroLabel = heroChr ? heroChr.emoji + ' ' + heroChr.name : item.characterId;
    const heroMine = (typeof getMyCharacterId === 'function') && getMyCharacterId() === item.characterId;
    return `<div class="skin-shop-card${equipped ? ' equipped' : ''}" data-shop-kind="skins" data-shop-id="${item.id}" style="--rarity:${meta.color}">
      <div class="skin-card-head">
        <span class="skin-rarity">${rarityLabel}</span>
        ${equipped ? `<span class="skin-inuse">${dict.shopInUse || 'EM USO'}</span>` : ''}
      </div>
      <div class="skin-card-preview">
        <canvas width="96" height="96" data-card-kind="skins" data-card-id="${item.id}"></canvas>
      </div>
      <div class="skin-card-name">${item.shortName || item.name}</div>
      <div class="skin-card-hero${heroMine ? ' mine' : ''}">${heroLabel}</div>
      ${btn}
    </div>`;
  }

  const emoji = item.emoji || (kind === 'bombs' ? '💣' : '✨');
  const useCanvas = kind === 'bombs';
  const previewInner = useCanvas
    ? `<canvas class="shop-preview-canvas" width="56" height="56" data-card-kind="${kind}" data-card-id="${item.id}"></canvas>`
    : emoji;
  const swatch = item.body || item.color || item.glow || meta.color;
  const previewBg = `radial-gradient(circle at 40% 35%, ${swatch}88, #0f172a)`;
  let btn;
  if (equipped) btn = `<button type="button" class="shop-buy equip" disabled>${dict.shopEquipped || '✓ EQUIPADO'}</button>`;
  else if (owned) btn = `<button type="button" class="shop-buy equip" data-shop-kind="${kind}" data-shop-id="${item.id}" data-shop-act="equip">${dict.shopEquip || 'EQUIPAR'}</button>`;
  else if (item.rarity === 'starter') btn = `<button type="button" class="shop-buy equip" data-shop-kind="${kind}" data-shop-id="${item.id}" data-shop-act="equip">${dict.shopDefault || 'PADRÃO'}</button>`;
  else btn = `<button type="button" class="shop-buy buy" data-shop-kind="${kind}" data-shop-id="${item.id}" data-shop-act="buy">${(dict.shopBuy || 'COMPRAR {n} 💰').replace('{n}', item.price).replace('💰', '<i class="mi-coin" aria-hidden="true"></i>')}</button>`;
  const rarityLabel = currentLang === 'en' ? meta.labelEn : meta.label;
  return `<div class="shop-item${equipped ? ' equipped' : ''}${item.rarity === 'starter' ? ' starter' : ''}" data-shop-kind="${kind}" data-shop-id="${item.id}" style="--rarity:${meta.color}">
    ${equipped ? `<span class="shop-owned">${dict.shopInUse || 'EM USO'}</span>` : ''}
    <div class="shop-item-top">
      <div class="shop-preview" style="background:${previewBg};border:1px solid ${swatch}77">${previewInner}</div>
      <div style="min-width:0">
        <div class="shop-item-name">${item.shortName || item.name}</div>
        <div class="shop-item-sub">${(item.desc && (item.desc[currentLang] || item.desc.pt)) || ''}</div>
      </div>
    </div>
    <div class="shop-item-foot">
      <span class="shop-rarity">${rarityLabel}</span>
      ${btn}
    </div>
  </div>`;
}

function setShopTab(tab) {
  shopTab = SHOP_TABS.includes(tab) ? tab : 'skins';
  SHOP_TABS.forEach(kind => {
    const grid = document.getElementById(SHOP_GRID_IDS[kind]);
    if (grid) grid.classList.toggle('hidden', kind !== shopTab);
  });
  document.querySelectorAll('[data-shop-tab]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.shopTab === shopTab);
  });
  const reset = document.getElementById('btnShopDefault');
  const defaults = { skins: GameState.skinForCharacter(getMyCharacterId()), bombs: 'classic', explosions: 'classic', trails: 'none', avatars: 'default' };
  if (reset) {
    const bucket = shopTab === 'bombs' ? GameState.state.bombs
      : shopTab === 'skins' ? GameState.state.skins
        : GameState.state.cosmetics[shopTab];
    reset.classList.toggle('hidden', bucket.equipped === defaults[shopTab]);
    reset.dataset.shopKind = shopTab;
  }
}

let eventLobbySlot = 0;

function renderEventLobby() {
  const rot = currentRotatingEvent();
  eventLobbySlot = rot.slot;
  const ev = rot.event;
  const en = currentLang === 'en';
  const dict = I18N[currentLang] || {};
  const setText = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  setText('eventIcon', ev.icon);
  setText('eventName', en ? ev.nameEn : ev.name);
  setText('eventDesc', en ? ev.descEn : ev.desc);
  const card = document.querySelector('.event-card');
  if (card) card.style.setProperty('--event-accent', eventThemeColor(rot.index));
  const prog = GameState.eventProgress();
  setText('eventProgressCount', `${Math.min(2, prog.wins)}/2`);
  const fill = document.getElementById('eventProgressFill');
  if (fill) fill.style.width = `${Math.min(100, (prog.wins / 2) * 100)}%`;
  const reward = document.getElementById('eventReward');
  if (reward) reward.classList.toggle('hidden', !prog.rewarded);
  const spin = document.getElementById('btnSpin');
  if (spin) {
    if (!ADS_ENABLED) {
      spin.classList.add('hidden');
    } else {
      const st = GameState.adStatus('spin');
      spin.disabled = !st.ok;
      spin.innerHTML = `🎬 <span>${st.ok ? (dict.spinBtn || 'GIRAR') : (dict.spinUsed || 'USADO HOJE')}</span>`;
      spin.classList.remove('hidden');
    }
  }
  updateEventCountdown();
}

function updateEventCountdown() {
  const el = document.getElementById('eventCountdown');
  if (!el) return;
  const rot = currentRotatingEvent();
  const remaining = eventCountdownText(rot.endsAt - serverNow());
  el.textContent = remaining;
  const nextEv = ROTATING_EVENTS[rotatingEventIndexFor(rot.slot + 1)];
  const nextName = document.getElementById('eventNextName');
  if (nextName) nextName.textContent = currentLang === 'en' ? nextEv.nameEn : nextEv.name;
  const nextTimer = document.getElementById('eventNextCountdown');
  if (nextTimer) nextTimer.textContent = remaining;
  // Virada de slot: card se atualiza sozinho e o lobby anuncia o novo evento.
  if (eventLobbySlot !== rot.slot) {
    const prev = eventLobbySlot;
    eventLobbySlot = rot.slot;
    const lobbyOpen = UI.startScreen && !UI.startScreen.classList.contains('hidden');
    if (lobbyOpen) {
      renderEventLobby();
      if (prev !== 0) {
        const dict = I18N[currentLang] || {};
        const name = currentLang === 'en' ? rot.event.nameEn : rot.event.name;
        showToast((dict.eventRotated || '🎪 Novo evento: {name}!').replace('{name}', name));
        SFX.playBeep();
      }
    } else if (lobbyTab === 'event') {
      renderEventLobby();
    }
  }
}
setInterval(updateEventCountdown, 1000);

function renderShop() {
  const dict = I18N[currentLang] || {};
  const coins = document.getElementById('shopCoins');
  if (coins) coins.textContent = GameState.state.coins;
  // Seletor de herói agora vive no modal PERSONAGEM (TROCAR HERÓI); a aba
  // SKINS mostra somente as skins do herói equipado no momento.
  SHOP_TABS.forEach(kind => {
    const grid = document.getElementById(SHOP_GRID_IDS[kind]);
    if (!grid) return;
    // Os 8 itens compráveis da aba (o padrão continua disponível no botão
    // "usar padrão" para quem já trocou de cosmético).
    if (kind === 'skins') {
      // Todas as 12 skins ficam visíveis (as do herói equipado aparecem primeiro)
      // para ninguém achar que "sumiram" skins — a etiqueta do card diz de quem é.
      const mine = (typeof getMyCharacterId === 'function') ? getMyCharacterId() : 'kuro';
      const ordered = CHARACTER_SKINS.slice().sort((a, b) => {
        const am = a.characterId === mine ? 0 : 1;
        const bm = b.characterId === mine ? 0 : 1;
        return am - bm;
      });
      grid.innerHTML = ordered.map(item => shopItemHtml(kind, item, dict)).join('');
    } else {
      grid.innerHTML = cosmeticCatalog(kind)
        .filter(item => item.rarity !== 'starter')
        .map(item => shopItemHtml(kind, item, dict))
        .join('');
    }
    grid.classList.toggle('hidden', kind !== shopTab);
  });
  document.querySelectorAll('[data-shop-tab]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.shopTab === shopTab);
  });
  // Baú patrocinado: mostra quantas vezes ainda pode ser aberto hoje.
  const chestBtn = document.getElementById('btnAdChest');
  if (chestBtn) {
    if (!ADS_ENABLED) {
      chestBtn.classList.add('hidden');
    } else {
      const st = GameState.adStatus('chest');
      chestBtn.textContent = (dict.shopAdChest || '📺 BAÚ +40 💰') + ` (${st.left}/2)`;
      chestBtn.disabled = !st.ok;
      chestBtn.classList.remove('hidden');
    }
  }
  setShopTab(shopTab);
  paintShopCardCanvases();
  setTimeout(paintShopCardCanvases, 300);
  setTimeout(paintShopCardCanvases, 1200);
  // Herói trocado na loja reflete no retrato da coluna central do lobby mobile.
  paintLobbyCharPreview();
}

function paintShopCardCanvases() {
  document.querySelectorAll('canvas[data-card-kind][data-card-id]').forEach(cv => {
    const kind = cv.dataset.cardKind;
    const id = cv.dataset.cardId;
    if (!kind || !id) return;
    const g = cv.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, cv.width, cv.height);
    if (kind === 'hero') {
      // Cartão do seletor TROCAR HERÓI: sprite da skin equipada daquele herói.
      const chr = (typeof CHARACTER_MAP !== 'undefined') ? CHARACTER_MAP[id] : null;
      const skinId = (typeof GameState !== 'undefined' && GameState.skinForCharacter)
        ? GameState.skinForCharacter(id) : id + '_default';
      const img = (typeof CharacterSkinRenderer !== 'undefined') ? CharacterSkinRenderer.get(id, skinId) : null;
      if (img) {
        g.drawImage(img, 2, 0, cv.width - 4, cv.height - 2);
      } else if (chr) {
        g.font = '30px "Segoe UI Emoji", sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = '#e2e8f0';
        g.fillText(chr.emoji, cv.width / 2, cv.height / 2);
      }
      return;
    }
    if (kind === 'bombs') {
      drawBombVisual(g, id, cv.width / 2, cv.height * 0.54, cv.width * 0.72, performance.now() / 1000);
      return;
    }
    const item = CHARACTER_SKINS.find(s => s.id === id);
    if (!item || typeof CharacterSkinRenderer === 'undefined') return;
    const img = CharacterSkinRenderer.get(item.characterId, id);
    if (img) {
      g.drawImage(img, 2, 0, cv.width - 4, cv.height - 2);
    } else {
      const chr = (typeof CHARACTER_MAP !== 'undefined') ? CHARACTER_MAP[item.characterId] : null;
      g.font = '22px "Segoe UI Emoji", sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#e2e8f0';
      g.fillText(chr ? chr.emoji : '🎨', cv.width / 2, cv.height / 2);
    }
  });
}

/* ---------- Preview animado da loja ----------
   Cada item ganha um palco em canvas com a mesma linguagem visual do jogo:
   skins andando, bombas girando, explosões em loop, rastros desenhando no
   chão e avatares pulsando. Lendários/míticos ganham aura e partículas. */
const previewState = { kind: null, id: null, item: null, raf: 0 };

function equippedIdFor(kind) {
  if (kind === 'bombs') return GameState.state.bombs.equipped;
  if (kind === 'skins') return GameState.activeSkinId();
  return GameState.state.cosmetics[kind].equipped;
}

function openShopPreview(kind, id) {
  const item = cosmeticCatalog(kind).find(x => x.id === id);
  if (!item) return;
  const card = document.getElementById('shopPreview');
  if (!card) return;
  previewState.kind = kind; previewState.id = id; previewState.item = item;
  const dict = I18N[currentLang] || {};
  const en = currentLang === 'en';
  const meta = rarityMeta(item.rarity);
  const owned = GameState.isOwned(kind, id);
  const equipped = equippedIdFor(kind) === id;
  const nameEl = document.getElementById('previewName');
  if (nameEl) nameEl.textContent = (kind === 'skins' && item.shortName) ? item.shortName : item.name;
  const descEl = document.getElementById('previewDesc');
  if (descEl) descEl.textContent = (item.desc && (item.desc[currentLang] || item.desc.pt)) || '';
  const rarEl = document.getElementById('previewRarity');
  if (rarEl) {
    rarEl.textContent = en ? meta.labelEn : meta.label;
    rarEl.style.setProperty('--rarity', meta.color);
  }
  const confirmBox = document.getElementById('previewConfirm');
  if (confirmBox) confirmBox.classList.add('hidden');
  const actions = document.getElementById('previewActions');
  if (actions) actions.classList.remove('hidden');
  const buyBtn = document.getElementById('btnPreviewBuy');
  if (buyBtn) {
    buyBtn.classList.toggle('hidden', owned);
    buyBtn.textContent = (dict.previewBuy || 'COMPRAR {n} 💰').replace('{n}', item.price);
  }
  const equipBtn = document.getElementById('btnPreviewEquip');
  if (equipBtn) {
    equipBtn.classList.toggle('hidden', !owned);
    equipBtn.textContent = equipped ? (dict.previewInUse || '✓ EM USO') : (dict.previewEquip || 'EQUIPAR');
    equipBtn.disabled = equipped;
  }
  const balance = document.getElementById('previewBalance');
  if (balance) {
    balance.classList.toggle('hidden', owned);
    const now = GameState.state.coins;
    const nowEl = document.getElementById('previewBalanceNow');
    const afterEl = document.getElementById('previewBalanceAfter');
    if (nowEl) nowEl.textContent = now;
    if (afterEl) afterEl.textContent = Math.max(0, now - item.price);
  }
  card.classList.remove('hidden');
  startPreviewLoop();
}

function closeShopPreview() {
  stopPreviewLoop();
  const card = document.getElementById('shopPreview');
  if (card) card.classList.add('hidden');
  previewState.kind = null; previewState.id = null; previewState.item = null;
}

function startPreviewLoop() {
  stopPreviewLoop();
  const cnv = document.getElementById('previewCanvas');
  if (!cnv) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cnv.width = 320 * dpr; cnv.height = 190 * dpr;
  const pctx = cnv.getContext('2d');
  if (!pctx) return;
  const t0 = performance.now();
  const draw = t => {
    const host = document.getElementById('shopPreview');
    if (!host || host.classList.contains('hidden')) { previewState.raf = 0; return; }
    const sec = (t - t0) / 1000;
    pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    pctx.clearRect(0, 0, 320, 190);
    drawPreviewItem(pctx, 320, 190, previewState.kind, previewState.item, sec);
    previewState.raf = requestAnimationFrame(draw);
  };
  previewState.raf = requestAnimationFrame(draw);
}

function stopPreviewLoop() {
  if (previewState.raf) cancelAnimationFrame(previewState.raf);
  previewState.raf = 0;
}

function drawPreviewItem(p, w, h, kind, item, t) {
  if (!item) return;
  const tier = rarityTier(item.rarity);
  const swatch = item.body || item.color || item.glow || rarityMeta(item.rarity).color;
  const cx = w / 2;
  const bg = p.createRadialGradient(cx, h * 0.42, 8, cx, h * 0.42, w * 0.62);
  bg.addColorStop(0, hexToRgba(swatch, 0.28));
  bg.addColorStop(1, 'rgba(2,6,23,0)');
  p.fillStyle = bg;
  p.fillRect(0, 0, w, h);

  const aura = (color, radius) => {
    if (tier < 4) return;
    const g = p.createRadialGradient(cx, h * 0.5, 6, cx, h * 0.5, radius);
    g.addColorStop(0, hexToRgba(color, 0.22 + Math.sin(t * 3) * 0.05));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    p.fillStyle = g;
    p.fillRect(cx - radius, h * 0.5 - radius, radius * 2, radius * 2);
    for (let i = 0; i < 6; i++) {
      const ang = t * 1.6 + i * (Math.PI / 3);
      const orbit = radius * 0.72;
      p.fillStyle = hexToRgba(color, 0.85);
      p.beginPath();
      p.arc(cx + Math.cos(ang) * orbit, h * 0.5 + Math.sin(ang) * orbit * 0.55, 2.4, 0, Math.PI * 2);
      p.fill();
    }
  };

  if (kind === 'skins') {
    const spriteImg = (typeof CharacterSkinRenderer !== 'undefined' && item.characterId)
      ? CharacterSkinRenderer.get(item.characterId, item.id) : null;
    if (spriteImg) {
      aura(item.accent || swatch, 82);
      const bob = Math.sin(t * 2.6) * 3;
      const ah = h * 0.64;
      const aw = ah;
      const sy = h * 0.16 + bob;
      p.save();
      p.fillStyle = 'rgba(0,0,0,0.4)';
      p.beginPath(); p.ellipse(cx, h * 0.82, 30, 8, 0, 0, Math.PI * 2); p.fill();
      p.drawImage(spriteImg, cx - aw / 2, sy, aw, ah);
      p.restore();
      return;
    }
    aura(item.accent || swatch, 82);
    const bob = Math.sin(t * 3) * 3;
    const cy = h * 0.54 + bob;
    p.fillStyle = 'rgba(0,0,0,0.4)';
    p.beginPath(); p.ellipse(cx, cy + 30, 24, 7, 0, 0, Math.PI * 2); p.fill();
    const grad = p.createRadialGradient(cx - 10, cy - 12, 3, cx, cy, 36);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.3, item.body || swatch);
    grad.addColorStop(1, '#0b1220');
    p.fillStyle = grad;
    p.beginPath(); p.arc(cx, cy, 32, 0, Math.PI * 2); p.fill();
    p.strokeStyle = item.accent || swatch;
    p.lineWidth = 3;
    p.beginPath(); p.arc(cx, cy, 32, 0, Math.PI * 2); p.stroke();
    p.fillStyle = item.visor || '#e2e8f0';
    p.beginPath(); p.ellipse(cx, cy - 5, 15, 8, 0, 0, Math.PI * 2); p.fill();
    p.fillStyle = 'rgba(2,6,23,0.85)';
    p.beginPath(); p.ellipse(cx - 5, cy - 5, 3, 4, 0, 0, Math.PI * 2); p.fill();
    p.beginPath(); p.ellipse(cx + 6, cy - 5, 3, 4, 0, 0, Math.PI * 2); p.fill();
    if (item.style === 'dragon') {
      p.fillStyle = item.accent || swatch;
      [[-1, 0], [1, 0]].forEach(([s]) => {
        p.beginPath();
        p.moveTo(cx + s * 18, cy - 26); p.lineTo(cx + s * 28, cy - 40); p.lineTo(cx + s * 30, cy - 22);
        p.closePath(); p.fill();
      });
    }
    if (item.style === 'cosmic') {
      p.strokeStyle = hexToRgba('#ddd6fe', 0.8);
      p.lineWidth = 2;
      p.beginPath(); p.ellipse(cx, cy - 2, 44, 12, t * 0.6, 0, Math.PI * 2); p.stroke();
    }
    if (item.style === 'guardian') {
      p.strokeStyle = hexToRgba('#fef3c7', 0.9);
      p.lineWidth = 3;
      p.beginPath(); p.ellipse(cx, cy - 30, 16, 5, 0, 0, Math.PI * 2); p.stroke();
    }
    return;
  }

  if (kind === 'bombs') {
    aura(item.color || swatch, 76);
    const bob = Math.sin(t * 2.4) * 3;
    const cy = h * 0.55 + bob;
    drawBombVisual(p, item.id, cx, cy, 68, t);
    if (tier >= 4) {
      p.strokeStyle = hexToRgba(item.flame, 0.55);
      p.lineWidth = 2;
      p.beginPath(); p.ellipse(cx, cy, 42, 13, t * 1.2, 0, Math.PI * 2); p.stroke();
      p.beginPath(); p.ellipse(cx, cy, 42, 13, -t * 1.2 + 0.8, 0, Math.PI * 2); p.stroke();
    }
    return;
  }

  if (kind === 'explosions') {
    aura(item.color || swatch, 84);
    const cycle = (t % 1.5) / 1.5;
    const cy = h * 0.54;
    const rings = [
      { r: 14 + cycle * 62, a: 1 - cycle, lw: 4 },
      { r: 8 + ((cycle + 0.35) % 1) * 58, a: 1 - ((cycle + 0.35) % 1), lw: 2.5 }
    ];
    rings.forEach(ring => {
      p.strokeStyle = hexToRgba(ring.r > 40 ? item.color : item.flame, Math.max(0, ring.a) * 0.9);
      p.lineWidth = ring.lw;
      p.beginPath(); p.arc(cx, cy, ring.r, 0, Math.PI * 2); p.stroke();
    });
    const flash = Math.max(0, 1 - cycle * 2.2);
    const core = p.createRadialGradient(cx, cy, 1, cx, cy, 26 + (1 - flash) * 14);
    core.addColorStop(0, hexToRgba(item.core, 0.95 * flash));
    core.addColorStop(1, 'rgba(0,0,0,0)');
    p.fillStyle = core;
    p.beginPath(); p.arc(cx, cy, 30, 0, Math.PI * 2); p.fill();
    return;
  }

  if (kind === 'trails') {
    aura(item.glow || swatch, 78);
    const baseY = h * 0.6;
    const px = x => cx + Math.sin(x * 1.5) * 64;
    const py = x => baseY + Math.sin(x * 3) * 7;
    for (let i = 14; i >= 1; i--) {
      const x = t - i * 0.09;
      p.fillStyle = hexToRgba(i % 2 ? item.color : item.glow, (1 - i / 15) * 0.8);
      p.beginPath(); p.arc(px(x), py(x), 5 - i * 0.22, 0, Math.PI * 2); p.fill();
    }
    p.fillStyle = '#f8fafc';
    p.beginPath(); p.arc(px(t), py(t), 7, 0, Math.PI * 2); p.fill();
    p.strokeStyle = hexToRgba(item.color, 0.9);
    p.lineWidth = 2;
    p.beginPath(); p.arc(px(t), py(t), 10, 0, Math.PI * 2); p.stroke();
    return;
  }

  // avatars
  aura(rarityMeta(item.rarity).color, 80);
  const bob = Math.sin(t * 2.6) * 4;
  p.save();
  p.textAlign = 'center';
  p.textBaseline = 'middle';
  p.font = '64px serif';
  p.fillText(item.emoji || '🪪', cx, h * 0.52 + bob);
  p.restore();
  if (item.rarity !== 'starter') {
    p.strokeStyle = hexToRgba(rarityMeta(item.rarity).color, 0.85);
    p.lineWidth = 2.5;
    p.beginPath(); p.arc(cx, h * 0.52 + bob, 44 + Math.sin(t * 4) * 2, 0, Math.PI * 2); p.stroke();
  }
}

function buyFromPreview() {
  const { kind, id, item } = previewState;
  if (!item) return;
  const dict = I18N[currentLang] || {};
  const res = GameState.buy(kind, id);
  if (!res.ok) { showToast(dict.shopNotEnough || 'Moedas insuficientes'); return; }
  GameState.equip(kind, id);
  SFX.playUnlock();
  haptic(35);
  showToast((dict.shopBought || '{name} desbloqueado!').replace('{name}', item.name));
  const stage = document.querySelector('.preview-stage');
  const wallet = document.querySelector('.shop-coins');
  if (stage && wallet) coinFly(stage, wallet, rarityMeta(item.rarity).color);
  const cardEl = document.querySelector(`.shop-item[data-shop-kind="${kind}"][data-shop-id="${id}"]`);
  if (cardEl) { cardEl.classList.add('burst'); setTimeout(() => cardEl.classList.remove('burst'), 520); }
  renderShop();
  openShopPreview(kind, id);
  if (UI.startScreen && !UI.startScreen.classList.contains('hidden')) refreshDemo();
}

function coinFly(fromEl, toEl, color) {
  const a = fromEl.getBoundingClientRect();
  const b = toEl.getBoundingClientRect();
  const sx = a.left + a.width / 2, sy = a.top + a.height / 2;
  const tx = b.left + b.width / 2, ty = b.top + b.height / 2;
  for (let i = 0; i < 8; i++) {
    const coin = document.createElement('span');
    coin.className = 'coin-fly';
    if (color) coin.style.background = `radial-gradient(circle at 35% 30%, #fff, ${color} 60%, #111827)`;
    coin.style.left = `${sx + (Math.random() - 0.5) * 40}px`;
    coin.style.top = `${sy + (Math.random() - 0.5) * 30}px`;
    document.body.appendChild(coin);
    const dx = tx - sx + (Math.random() - 0.5) * 24;
    const dy = ty - sy + (Math.random() - 0.5) * 18;
    coin.animate([
      { transform: 'translate(0,0) scale(1)', opacity: 1 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 26}px) scale(1.1)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) scale(.5)`, opacity: 0 }
    ], { duration: 620 + i * 35, easing: 'cubic-bezier(.25,.7,.35,1)' }).onfinish = () => coin.remove();
  }
  if (toEl) {
    toEl.classList.remove('wallet-bump');
    void toEl.offsetWidth;
    toEl.classList.add('wallet-bump');
  }
}

/* =========================================================================
   LOBBY MOBILE (PAISAGEM) — hooks do chrome novo.
   100% aditivo: nenhum ID/listener existente é alterado; os botões novos só
   ficam visíveis no media query de celular deitado (lobby-mobile.css).
   ========================================================================= */
function setupMobileLobbyUI() {
  // Cabeçalho (título + X 40x40) nos painéis secundários — vira modal em paisagem.
  document.querySelectorAll('.lobby-section').forEach(section => {
    const body = section.querySelector('.lobby-section-body');
    if (!body || body.dataset.lobbyBody === 'play') return;
    if (body.querySelector(':scope > .ms-head')) return;
    const headTitle = section.querySelector('.lobby-section-head .lobby-section-title');
    const srcEl = (headTitle && headTitle.querySelector('.ttl-full')) || headTitle;
    const msHead = document.createElement('div');
    msHead.className = 'ms-head';
    const title = document.createElement('span');
    title.className = 'ms-head-title';
    if (srcEl) {
      title.textContent = srcEl.textContent || '';
      const key = srcEl.getAttribute('data-i18n');
      if (key) title.setAttribute('data-i18n', key);
    }
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'ms-head-close';
    close.setAttribute('aria-label', 'Fechar');
    close.textContent = '✕';
    close.addEventListener('click', () => setLobbySection(null));
    msHead.appendChild(title);
    msHead.appendChild(close);
    body.insertBefore(msHead, body.firstChild);
  });
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
  // Som: mesmo comportamento do botão do HUD (SFX + música em conjunto).
  const syncSoundIcon = () => {
    const b = document.getElementById('btnLobbySound');
    if (!b) return;
    b.dataset.muted = SFX.muted ? '1' : '0';
    b.setAttribute('aria-label', SFX.muted ? 'Som desligado' : 'Som ligado');
  };
  on('btnLobbySound', () => {
    SFX.init();
    const muted = SFX.toggleMute();
    MUSIC.setMuted(muted);
    syncSoundIcon();
    const hud = document.getElementById('btnMuteHud');
    if (hud) hud.textContent = muted ? '🔇' : '🔊';
  });
  // Tela cheia (some a barra de endereço e trava em paisagem quando possível).
  on('btnLobbyFullscreen', () => { SFX.init(); requestGameFullscreen(); });
  // Pontos da Liga no topo: abre a Tabela (mesma ação da seção).
  on('btnLobbyLeague', () => switchLobbyTab('league'));
  // Botão único PT/EN: reaproveita os botões de idioma existentes.
  on('btnLobbyLang', () => {
    const target = currentLang === 'en' ? 'langPT' : 'langEN';
    const b = document.getElementById(target);
    if (b) b.click();
  });
  const syncLangLabel = () => {
    const el = document.getElementById('lobbyLangLabel');
    if (el) el.textContent = currentLang === 'en' ? 'EN' : 'PT';
  };
  syncLangLabel();
  syncSoundIcon();
  // Atalhos que reaproveitam os botões existentes (sem duplicar listeners).
  on('btnLobbySocial', () => {
    const direct = document.getElementById('btnOpenSocial');
    if (direct) { direct.click(); return; }
    if (window.SocialUI) SocialUI.open();
  });
  on('btnLobbySettings', () => { const b = document.getElementById('btnOpenSettings'); if (b) b.click(); });
  // TROCAR HERÓI abre a seção PERSONAGEM (em paisagem, vira modal).
  on('btnLobbyHero', () => switchLobbyTab('hero'));
  // O painel JOGAR fica sempre visível no mobile (mesmo com modal aberto), então
  // o ENTRAR nunca é escondido por CSS. Mas em modo ONLINE ele precisa mandar
  // para a aba ONLINE (comportamento original) em vez de iniciar partida local.
  const enterBtn = document.getElementById('btnStartMatch');
  if (enterBtn) {
    enterBtn.addEventListener('click', e => {
      if (selectedMode !== 'ONLINE') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      switchLobbyTab('online');
    }, true);
  }
  paintLobbyCharPreview();
}

/* Retrato do herói equipado na coluna central do lobby (paisagem celular). */
function paintLobbyCharPreview() {
  const nameEl = document.getElementById('lobbyCharName');
  const cv = document.getElementById('lobbyCharPreview');
  if (!nameEl && !cv) return;
  const charId = (GameState.state.profile && GameState.state.profile.character) || 'kuro';
  const chr = (typeof CHARACTER_MAP !== 'undefined') ? CHARACTER_MAP[charId] : null;
  if (nameEl) nameEl.textContent = chr ? chr.name : charId;
  if (!cv) return;
  const g = cv.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, cv.width, cv.height);
  const skinId = GameState.skinForCharacter(charId);
  const img = (typeof CharacterSkinRenderer !== 'undefined') ? CharacterSkinRenderer.get(charId, skinId) : null;
  if (img) {
    g.drawImage(img, 2, 0, cv.width - 4, cv.height - 2);
  } else if (chr) {
    g.font = '64px "Segoe UI Emoji", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(chr.emoji, cv.width / 2, cv.height / 2);
  }
}

function refreshLobbyScreens() {
  renderProfile();
  renderLeague();
  renderBracket();
  renderCopa();
  renderShop();
  renderEventLobby();
  renderTrophyRoad();
  renderWeeklyRuleChip();
  paintLobbyCharPreview();
  refreshLobbyHeader();
}

// Mudanças no GameState (compra, resultado, liga remota do Firestore)
// atualizam a tela aberta sem exigir re-render de tudo.
function onGameStateChanged() {
  refreshLobbyHeader();
  renderTrophyRoad();
  if (lobbyTab === 'league') renderLeague();
  if (lobbyTab === 'profile') renderProfile();
  if (lobbyTab === 'shop') renderShop();
  if (lobbyTab === 'event') renderEventLobby();
}

function syncDuelBestUI() {
  document.querySelectorAll('[data-duel-best]').forEach(btn => {
    btn.classList.toggle('active', Number(btn.dataset.duelBest) === (Number(prefs.duelBest) === 5 ? 5 : 3));
  });
}

function openScheduleModal(id) {
  const dict = I18N[currentLang] || {};
  scheduleTarget = id;
  const board = bracketMatches();
  const all = [...board.qf, ...board.sf, board.fin];
  const m = all.find(x => x.id === id) || { a: '?', b: '?' };
  const label = document.getElementById('scheduleMatchLabel');
  if (label) label.textContent = `${m.a} × ${m.b}`;
  const daySel = document.getElementById('schedDay');
  const timeSel = document.getElementById('schedTime');
  const sched = GameState.getSchedule(id);
  const today = new Date().getDay();
  if (daySel && !daySel.options.length) {
    daySel.innerHTML = Array.from({ length: 7 }, (_, i) => {
      const d = (today + i) % 7;
      return `<option value="${d}">${dayName(d)}</option>`;
    }).join('');
  }
  if (timeSel && !timeSel.options.length) {
    const opts = [];
    for (let h = 8; h <= 22; h++) {
      for (const mm of [0, 30]) {
        if (h === 22 && mm === 30) continue;
        const t = `${String(h).padStart(2, '0')}:${mm ? '30' : '00'}`;
        opts.push(`<option value="${t}">${t}</option>`);
      }
    }
    timeSel.innerHTML = opts.join('');
    timeSel.value = '19:30';
  }
  if (sched) {
    if (daySel) daySel.value = String(sched.day);
    if (timeSel) timeSel.value = sched.time;
  }
  const clearBtn = document.getElementById('btnScheduleClear');
  if (clearBtn) clearBtn.classList.toggle('hidden', !sched);
  const status = document.getElementById('scheduleStatus');
  if (status) {
    status.textContent = sched
      ? (sched.accepted
        ? (dict.bracketAccepted || '') + ' ' + (dict.bracketSet || '{d} • {t}').replace('{d}', dayName(sched.day)).replace('{t}', sched.time)
        : (dict.bracketProposed || '').replace('{d}', dayName(sched.day)).replace('{t}', sched.time) + ' — ' + (dict.bracketWaitingAccept || ''))
      : '';
  }
  const modal = document.getElementById('scheduleModal');
  if (modal) modal.classList.remove('hidden');
}

function closeScheduleModal() {
  const modal = document.getElementById('scheduleModal');
  if (modal) modal.classList.add('hidden');
  scheduleTarget = null;
}

function clearScheduleFromModal() {
  if (!scheduleTarget) return;
  const dict = I18N[currentLang] || {};
  GameState.clearSchedule(scheduleTarget);
  const status = document.getElementById('scheduleStatus');
  if (status) status.textContent = dict.bracketScheduleCleared || 'Horário agendado apagado com sucesso!';
  const clearBtn = document.getElementById('btnScheduleClear');
  if (clearBtn) clearBtn.classList.add('hidden');
  renderBracket();
  if (typeof showToast === 'function') showToast(dict.bracketScheduleCleared || 'Horário agendado apagado com sucesso!');
}

function proposeScheduleFromModal() {
  if (!scheduleTarget) return;
  const daySel = document.getElementById('schedDay');
  const timeSel = document.getElementById('schedTime');
  const dict = I18N[currentLang] || {};
  const sched = GameState.proposeSchedule(scheduleTarget, Number(daySel ? daySel.value : 6), timeSel ? timeSel.value : '19:30');
  const status = document.getElementById('scheduleStatus');
  if (status) status.textContent = (dict.bracketProposed || '').replace('{d}', dayName(sched.day)).replace('{t}', sched.time) + ' — ' + (dict.bracketWaitingAccept || '');
  const clearBtn = document.getElementById('btnScheduleClear');
  if (clearBtn) clearBtn.classList.remove('hidden');
  renderBracket();
}

function acceptScheduleFromModal() {
  if (!scheduleTarget) return;
  const dict = I18N[currentLang] || {};
  const sched = GameState.acceptSchedule(scheduleTarget);
  if (!sched) return;
  const status = document.getElementById('scheduleStatus');
  if (status) status.textContent = (dict.bracketAccepted || '') + ' ' + (dict.bracketSet || '{d} • {t}').replace('{d}', dayName(sched.day)).replace('{t}', sched.time);
  const clearBtn = document.getElementById('btnScheduleClear');
  if (clearBtn) clearBtn.classList.remove('hidden');
  renderBracket();
}

function handleResetBracket() {
  const dict = I18N[currentLang] || {};
  const msg = dict.bracketResetConfirm || 'Deseja realmente redefinir o torneio? Todos os resultados e agendamentos da chave serão apagados.';
  if (!confirm(msg)) return;
  // Limpa TUDO na visão deste aparelho: agendamentos, resultados locais e a
  // chave exibida. Nenhuma chave é pedida — o reset oficial do servidor (que
  // apaga a chave para todo mundo) fica só no painel do organizador /admin.
  GameState.resetBracket();
  if (typeof bracketServer !== 'undefined') {
    bracketServer.seeds = null;
    bracketServer.winners = {};
  }
  renderBracket();
  if (typeof showToast === 'function') {
    showToast(dict.bracketResetDone || 'Torneio redefinido com sucesso!');
  }
}

function updatePixPlaceholder() {
  const sel = document.getElementById('pixTypeSelect');
  const input = document.getElementById('pixKeyInput');
  if (!sel || !input) return;
  const type = sel.value;
  const map = {
    cpf: '000.000.000-00',
    email: 'seu-email@dominio.com',
    phone: '(11) 99999-9999',
    random: 'Chave aleatória (EVP)',
    auto: 'CPF, e-mail, celular ou chave aleatória'
  };
  input.placeholder = map[type] || map.auto;
}

function openPixModal() {
  const modal = document.getElementById('pixModal');
  const input = document.getElementById('pixKeyInput');
  const current = (GameState && GameState.getPixKey) ? GameState.getPixKey() : '';
  const currentBadge = document.getElementById('pixCurrentBadge');
  const currentVal = document.getElementById('pixCurrentVal');
  const removeBtn = document.getElementById('btnPixRemove');
  const status = document.getElementById('pixStatus');
  updatePixPlaceholder();
  if (input) input.value = current;
  if (currentBadge && currentVal) {
    currentBadge.classList.toggle('hidden', !current);
    currentVal.textContent = current;
  }
  if (removeBtn) removeBtn.classList.toggle('hidden', !current);
  if (status) status.textContent = '';
  if (modal) modal.classList.remove('hidden');
  // 💰 Carteira: saldo dos convites + situação do prêmio do mês.
  refreshBracketServerState();
  refreshWallet();
}

function closePixModal() {
  const modal = document.getElementById('pixModal');
  if (modal) modal.classList.add('hidden');
}

function savePixKeyFromModal() {
  const input = document.getElementById('pixKeyInput');
  const status = document.getElementById('pixStatus');
  const dict = I18N[currentLang] || {};
  const val = String(input && input.value ? input.value : '').trim();
  if (!val) {
    if (status) { status.textContent = 'Digite uma chave Pix válida.'; status.style.color = '#fca5a5'; }
    return;
  }
  if (GameState && GameState.setPixKey) GameState.setPixKey(val);
  const claimInput = document.getElementById('champPixInput');
  if (claimInput) claimInput.value = val;
  try {
    if (typeof netApi === 'function' && typeof netIdentityPayload === 'function') {
      netIdentityPayload().then(ident => {
        netApi('/api/profile/pix', { pix: val, ...ident }, 'POST').catch(() => {});
      }).catch(() => {});
    }
  } catch (e) {}
  if (status) { status.textContent = dict.pixSaved || 'Chave Pix salva com sucesso!'; status.style.color = '#6ee7b7'; }
  const currentBadge = document.getElementById('pixCurrentBadge');
  const currentVal = document.getElementById('pixCurrentVal');
  const removeBtn = document.getElementById('btnPixRemove');
  if (currentBadge && currentVal) {
    currentBadge.classList.remove('hidden');
    currentVal.textContent = val;
  }
  if (removeBtn) removeBtn.classList.remove('hidden');
  renderProfile();
  if (typeof showToast === 'function') showToast(dict.pixSaved || 'Chave Pix salva com sucesso!');
  setTimeout(closePixModal, 700);
}

function removePixKeyFromModal() {
  if (GameState && GameState.setPixKey) GameState.setPixKey('');
  const input = document.getElementById('pixKeyInput');
  if (input) input.value = '';
  const currentBadge = document.getElementById('pixCurrentBadge');
  const removeBtn = document.getElementById('btnPixRemove');
  const status = document.getElementById('pixStatus');
  if (currentBadge) currentBadge.classList.add('hidden');
  if (removeBtn) removeBtn.classList.add('hidden');
  if (status) { status.textContent = 'Chave Pix removida.'; status.style.color = '#cbd5e1'; }
  try {
    if (typeof netApi === 'function' && typeof netIdentityPayload === 'function') {
      netIdentityPayload().then(ident => {
        netApi('/api/profile/pix', { pix: '', ...ident }, 'POST').catch(() => {});
      }).catch(() => {});
    }
  } catch (e) {}
  renderProfile();
  if (typeof showToast === 'function') showToast('Chave Pix removida.');
}

/* ========================= CARTEIRA PIX (v186) ========================= */
/* Saldo do jogador: bônus de convites + prêmio da liga, com a chave Pix.
   Nada de dinheiro é decidido no cliente: tudo vem do servidor. */
let walletData = null;
let walletLoading = false;

function walletFmtMoney(n) {
  return 'R$ ' + (Number(n) || 0).toFixed(2).replace('.', ',');
}
function walletFmtDay(ts) {
  if (!ts) return '—';
  const d = new Date(Number(ts) - 3 * 60 * 60 * 1000).toISOString().slice(0, 10).split('-');
  return d[2] + '/' + d[1] + '/' + d[0];
}
function walletRefCode() {
  try { return String(localStorage.getItem('blast-invite-ref') || '').toUpperCase(); } catch (e) { return ''; }
}
async function refreshWallet() {
  const loginBox = document.getElementById('walletNeedLogin');
  const mainBox = document.getElementById('walletMain');
  const fs = window.FirebaseSync;
  const ready = !!champMyUid() && !!(fs && fs.isGoogle);
  if (loginBox) loginBox.classList.toggle('hidden', ready);
  if (mainBox) mainBox.classList.toggle('hidden', !ready);
  renderWalletPrizeLine();
  // Prefill do código do link mesmo sem login (fluxo manual e pós-login).
  const codeInputEl = document.getElementById('inviteCodeInput');
  if (codeInputEl && !codeInputEl.value) {
    const ref = walletRefCode();
    if (ref) codeInputEl.value = ref;
  }
  if (!ready || walletLoading) return;
  walletLoading = true;
  try {
    const data = await netApi('/api/invite/state', { name: bracketNick(), ...(await netIdentityPayload()) }, 'POST', 9000);
    if (data && data.ok) {
      walletData = data;
      renderWallet();
      // 🎟️ Código do link ainda pendente: aplica direto (ou limpa, se já tem convidador).
      try {
        const pending = walletRefCode();
        if (pending && data.invitedBy) localStorage.removeItem('blast-invite-ref');
        else if (pending && !data.invitedBy) tryAutoApplyInvite();
      } catch (e) {}
    }
  } catch (e) { /* offline: mantém o que já tinha */ }
  walletLoading = false;
}
function renderWalletPrizeLine() {
  const el = document.getElementById('walletLeagueVal');
  const btn = document.getElementById('btnWalletPrize');
  if (!el) return;
  const dict = I18N[currentLang] || {};
  const uid = champMyUid();
  const seedUids = Array.isArray(bracketServer.seedUids) ? bracketServer.seedUids : [];
  const isWinner = !!uid && !!seedUids[0] && String(seedUids[0]) === uid;
  const claim = bracketServer.claims && bracketServer.claims.table;
  const mine = claim && String(claim.uid || '') === uid ? claim : null;
  let txt = dict.walletPrizeDispute || 'em disputa — o 1º do mês leva o prêmio';
  let showBtn = false;
  if (mine && mine.paidAt) txt = (dict.walletPrizePaid || '✅ pago em {d}').replace('{d}', walletFmtDay(mine.paidAt));
  else if (mine) txt = dict.walletPrizeSent || '📨 resgate enviado — aguardando pagamento';
  else if (isWinner) { txt = (dict.walletPrizeWon || 'GANHO! Toque para resgatar'); showBtn = true; }
  el.textContent = txt;
  if (btn) btn.classList.toggle('hidden', !showBtn);
}
function renderWallet() {
  const data = walletData;
  const dict = I18N[currentLang] || {};
  if (!data) return;
  const t = data.totals || {};
  const codeEl = document.getElementById('inviteCodeVal');
  const totalEl = document.getElementById('walletTotalVal');
  const invEl = document.getElementById('walletInvitesVal');
  const claimBtn = document.getElementById('btnWalletClaim');
  const noteEl = document.getElementById('walletClaimNote');
  const byRow = document.getElementById('inviteByRow');
  const byVal = document.getElementById('inviteByVal');
  const applyBox = document.getElementById('inviteApplyBox');
  const codeInput = document.getElementById('inviteCodeInput');
  const histWrap = document.getElementById('inviteHistoryWrap');
  const histEl = document.getElementById('inviteHistory');
  if (codeEl) codeEl.textContent = data.code || '—';
  if (totalEl) totalEl.textContent = walletFmtMoney(t.available);
  if (invEl) {
    const credited = (data.friends || []).filter(f => f.credited).length;
    invEl.textContent = walletFmtMoney(t.earned) + ' • ' + credited + ' ' + (dict.inviteFriendsOn || 'amigos');
  }
  const minPayout = Number(data.minPayout) || 5;
  if (claimBtn) claimBtn.classList.toggle('hidden', !(t.available >= minPayout - 1e-9));
  if (noteEl) {
    const bits = [];
    if (t.available > 0.009 && t.available < minPayout - 1e-9) {
      bits.push((dict.walletMinToWithdraw || '🎯 Faltam {x} pra poder sacar (mín. {y})')
        .replace('{x}', walletFmtMoney(minPayout - t.available)).replace('{y}', walletFmtMoney(minPayout)));
    }
    if (t.pending > 0.009) bits.push((dict.walletPendingPix || '📨 {n} aguardando pagamento').replace('{n}', walletFmtMoney(t.pending)));
    if (t.paid > 0.009) bits.push((dict.walletPaidPix || '✅ {n} já pagos').replace('{n}', walletFmtMoney(t.paid)));
    noteEl.textContent = bits.join(' • ');
    noteEl.classList.toggle('hidden', bits.length === 0);
  }
  if (byRow && byVal) {
    byRow.classList.toggle('hidden', !data.invitedBy);
    if (data.invitedBy) byVal.textContent = data.invitedBy.name || '—';
  }
  // 🎁 Bônus dos dois lados: progresso do CONVIDADO até as 3 partidas.
  const ownProg = document.getElementById('inviteOwnProgress');
  if (ownProg) {
    const m = Number(data.matches) || 0;
    const need = Number(data.minMatches) || 3;
    const show = !!data.invitedBy && !data.ownBonus && m < need;
    ownProg.classList.toggle('hidden', !show);
    if (show) {
      ownProg.textContent = (dict.inviteOwnProgress || '🎁 Cumpra {n} partidas e ganhe R$ 1,50! Progresso: {m}/{n}')
        .replace('{n}', String(need)).replace('{m}', String(m));
    }
  }
  const newOnly = data.canApply === false && !data.invitedBy;
  if (applyBox) applyBox.classList.toggle('hidden', !!data.invitedBy || newOnly);
  const newNote = document.getElementById('inviteNewOnlyNote');
  if (newNote) newNote.classList.toggle('hidden', !newOnly);
  if (codeInput && !codeInput.value && !data.invitedBy) {
    const ref = walletRefCode();
    if (ref) codeInput.value = ref;
  }
  if (histEl && histWrap) {
    const lines = [];
    (data.bonuses || []).slice().reverse().slice(0, 5).forEach(b => {
      lines.push('🎟️ +' + walletFmtMoney(b.amount) + ' — ' + (b.fromName || 'amigo') + ' — ' + walletFmtDay(b.at));
    });
    (data.friends || []).filter(f => !f.credited).slice(-5).reverse().forEach(f => {
      lines.push((f.capped ? '🔒 ' : '⏳ ') + (f.name || 'amigo') + ' — ' + (f.capped
        ? (dict.inviteCappedNote || 'limite do mês atingido')
        : (f.matches || 0) + '/' + (data.minMatches || 3) + ' ' + (dict.inviteMatches || 'partidas')));
    });
    histEl.innerHTML = lines.length ? lines.map(l => escapeHtml(l)).join('<br>') : '';
    histWrap.classList.toggle('hidden', !lines.length);
  }
}
async function walletRequestPayout() {
  const dict = I18N[currentLang] || {};
  const status = document.getElementById('pixStatus');
  const pixInput = document.getElementById('pixKeyInput');
  const pix = String((GameState && GameState.getPixKey ? GameState.getPixKey() : '') || (pixInput && pixInput.value) || '').trim();
  if (!pix) {
    if (status) { status.textContent = dict.champClaimMissing || 'Informe sua chave Pix.'; status.style.color = '#fca5a5'; }
    if (pixInput) pixInput.focus();
    return;
  }
  if (GameState && GameState.setPixKey) GameState.setPixKey(pix);
  try {
    const data = await netApi('/api/invite/claim', { pix, name: bracketNick(), ...(await netIdentityPayload()) }, 'POST', 9000);
    if (data && data.ok) {
      showToast(dict.inviteClaimSent || '✅ Pix solicitado! O organizador fará o pagamento.');
      refreshWallet();
    } else if (data && data.error === 'missing-pix') {
      if (status) { status.textContent = dict.champClaimMissing || 'Informe sua chave Pix.'; status.style.color = '#fca5a5'; }
    } else if (data && data.error === 'below-min') {
      showToast((dict.walletMinToWithdraw || '🎯 Faltam {x} pra poder sacar (mín. {y})')
        .replace('{x}', walletFmtMoney((Number(data.min) || 5) - (Number(data.available) || 0)))
        .replace('{y}', walletFmtMoney(Number(data.min) || 5)));
      refreshWallet();
    } else if (data && (data.error === 'nothing' || data.error === 'duplicate')) {
      showToast(dict.walletClaimNothing || 'Nada a solicitar por enquanto.');
      refreshWallet();
    } else if (data && data.error === 'google-only') {
      showToast(dict.inviteNeedLogin || 'Entre com Google para usar a carteira.');
      refreshWallet();
    }
  } catch (err) {
    if (err && err.status === 403) {
      showToast(dict.inviteNeedLogin || 'Entre com Google para usar a carteira.');
      refreshWallet();
    } else {
      showToast(dict.serverErrorMsg || 'Falha no servidor. Tente novamente.');
    }
  }
}
function walletCopyInviteCode() {
  const code = walletData && walletData.code;
  if (!code) return;
  const done = () => showToast((I18N[currentLang] || {}).inviteCopied || 'Código copiado!');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(code).then(done).catch(done);
  } else done();
}
function walletShareInviteLink() {
  const code = walletData && walletData.code;
  if (!code) return;
  const dict = I18N[currentLang] || {};
  const url = location.origin + location.pathname + '?ref=' + encodeURIComponent(code);
  const text = (dict.inviteShareText || '🎮 Joga Blast Royale comigo! Usa meu código {c} e a gente joga junto:').replace('{c}', code);
  if (navigator.share) {
    navigator.share({ title: 'Blast Royale', text, url }).catch(() => {});
    return;
  }
  const full = text + ' ' + url;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(full).then(() => showToast(dict.inviteLinkCopied || 'Link copiado!')).catch(() => {});
  } else {
    showToast(url);
  }
}
async function walletApplyInviteCode() {
  const dict = I18N[currentLang] || {};
  const input = document.getElementById('inviteCodeInput');
  const code = String(input && input.value ? input.value : '').trim().toUpperCase();
  if (!code) return;
  try {
    const data = await netApi('/api/invite/apply', { code, name: bracketNick(), ...(await netIdentityPayload()) }, 'POST', 9000);
    if (data && data.ok) {
      try { localStorage.removeItem('blast-invite-ref'); } catch (e) {}
      showToast((dict.inviteApplied || '🎟️ Convite de {name} aplicado! Ele ganha R$ 1,50 quando você jogar {n} partidas.')
        .replace('{name}', data.invitedBy || '—').replace('{n}', String(data.minMatches || 3)));
      if (input) input.value = '';
      refreshWallet();
      return;
    }
    const err = data && data.error;
    const msg = err === 'already' ? (dict.inviteAlready || 'Você já usou um código de convite.')
      : err === 'self' ? (dict.inviteSelf || 'Você não pode usar seu próprio código.')
        : err === 'not-new' ? (dict.inviteNotNew || '🔒 Esse código é só para jogador novo — sua conta já jogou 3+ partidas.')
          : err === 'google-only' ? (dict.inviteNeedLogin || 'Entre com Google para usar códigos de convite.')
            : (dict.inviteInvalid || 'Código não encontrado. Confira com quem te convidou.');
    showToast(msg);
    if (err === 'google-only') refreshWallet();
  } catch (err) {
    const emsg = err && err.status === 403
      ? (dict.inviteNeedLogin || 'Entre com Google para usar códigos de convite.')
      : (dict.serverErrorMsg || 'Falha no servidor. Tente novamente.');
    showToast(emsg);
    if (err && err.status === 403) refreshWallet();
  }
}
function walletLoginGoogle() {
  const fs = window.FirebaseSync;
  if (!fs || typeof fs.loginWithGoogle !== 'function') {
    showToast((I18N[currentLang] || {}).walletLoginUnavailable || 'Login indisponível neste dispositivo.');
    return;
  }
  Promise.resolve(fs.loginWithGoogle()).then(res => {
    if (res && res.ok === false && res.error && res.error !== 'redirect') {
      showToast((I18N[currentLang] || {}).walletLoginFail || 'Não deu para entrar com Google. Tente de novo.');
    }
    setTimeout(refreshWallet, 1200);
  }).catch(() => {});
}

/* 🎟️ Código de convite vindo do link (?ref=): aplica automaticamente assim
   que houver conta Google — com aviso claro de sucesso ou de erro. */
let inviteAutoTrying = false;
async function tryAutoApplyInvite() {
  const code = walletRefCode();
  if (!code || inviteAutoTrying) return;
  const fs = window.FirebaseSync;
  if (!fs || !fs.isGoogle) return; // sem Google: tenta de novo depois do login
  const dict = I18N[currentLang] || {};
  const clearRef = () => { try { localStorage.removeItem('blast-invite-ref'); } catch (e) {} };
  inviteAutoTrying = true;
  try {
    const data = await netApi('/api/invite/apply', { code, name: bracketNick(), ...(await netIdentityPayload()) }, 'POST', 9000);
    if (data && data.ok) {
      clearRef();
      showToast((dict.inviteApplied || '🎟️ Convite de {name} aplicado! Ele ganha R$ 1,50 quando você jogar {n} partidas.')
        .replace('{name}', data.invitedBy || '—').replace('{n}', String(data.minMatches || 3)));
      inviteAutoTrying = false;
      refreshWallet();
      return;
    }
    if (data && data.error === 'already') {
      clearRef();
      showToast(dict.inviteAlready || 'Você já usou um código de convite.');
    } else if (data && data.error === 'self') {
      clearRef();
      showToast(dict.inviteSelf || 'Você não pode usar seu próprio código.');
    } else if (data && data.error === 'not-new') {
      clearRef();
      showToast(dict.inviteNotNew || '🔒 Esse código é só para jogador novo — sua conta já jogou 3+ partidas.');
    } else if (data && data.error === 'invalid') {
      clearRef();
      showToast(dict.inviteInvalid || 'Código não encontrado. Confira com quem te convidou.');
    }
  } catch (err) {
    // Rede/403: guarda o código pra tentar de novo no próximo login/abertura.
  }
  inviteAutoTrying = false;
}

const MODE_ICONS = { SOLO: '👤', DUEL: '🥊', TEAM1v1: '🥊', TEAM2v2: '⚔️', TEAM3v3: '🛡️', TEAM4v4: '🛡️', LOCAL: '👥', ONLINE: '🌐' };

function updateModeSelectBtn() {
  const row = document.querySelector(`.mode-choice[data-mode="${selectedMode}"]`);
  const icon = document.getElementById('modeSelectIcon');
  const name = document.getElementById('modeSelectName');
  if (icon) { icon.textContent = MODE_ICONS[selectedMode] || '🎮'; icon.dataset.mode = selectedMode; }
  if (name && row) name.textContent = row.querySelector('.mode-row-name').textContent;
  // Card único (modo + mapa): mostra o mapa atual abaixo do modo.
  const sub = document.getElementById('modeSelectSub');
  if (sub && typeof getMap === 'function') sub.textContent = mapIdLabel(selectedMap);
}

function openModeSheet() {
  const sheet = document.getElementById('modeSheet');
  if (!sheet || !sheet.classList.contains('hidden')) return;
  sheet.classList.remove('hidden');
  requestAnimationFrame(() => sheet.classList.add('open'));
}

function closeModeSheet() {
  const sheet = document.getElementById('modeSheet');
  if (!sheet || sheet.classList.contains('hidden')) return;
  sheet.classList.remove('open');
  clearTimeout(closeModeSheet._t);
  closeModeSheet._t = setTimeout(() => sheet.classList.add('hidden'), 200);
}

function setSelectedMode(id) {
  // O antigo "1 v 1" (TEAM1v1) foi unificado no card 1v1 (DUEL 15×15).
  if (id === 'TEAM1v1') id = 'DUEL';
  selectedMode = id;
  document.querySelectorAll('.mode-choice').forEach(btn => {
    const on = btn.dataset.mode === id;
    btn.classList.toggle('border-emerald-400', on);
    btn.classList.toggle('bg-emerald-500/15', on);
    btn.classList.toggle('shadow-lg', on);
    btn.classList.toggle('border-slate-700', !on);
    btn.classList.toggle('bg-slate-800/60', !on);
  });
  updateModeSelectBtn();
  if (id === 'ONLINE') closeModeSheet();
  const online = id === 'ONLINE';
  const p2row = document.getElementById('p2NameRow');
  if (p2row) p2row.style.display = (id === 'LOCAL') ? 'flex' : 'none';
  const startBtn = document.getElementById('btnStartMatch');
  if (startBtn) startBtn.classList.toggle('hidden', online || lobbyTab !== 'play');
  const tutBtn = document.getElementById('btnTutorial');
  if (tutBtn) tutBtn.classList.toggle('hidden', online || lobbyTab !== 'play');
  const hint = document.getElementById('onlineTabHint');
  if (hint) hint.classList.toggle('hidden', !(lobbyTab === 'play' && online));
  renderWeeklyRuleChip();
  if (online) {
    if (hasCompetitiveNick()) setLobbySection('online');
    else openNickGate(() => setLobbySection('online'));
  }
  const dict = I18N[currentLang];
  const badge = document.getElementById('modeBadge');
  if (badge) {
    const modeLabels = {
      SOLO: dict.tagSolo,
      DUEL: dict.tagDuel,
      TEAM1v1: dict.tagTeam1v1,
      TEAM2v2: dict.tagTeam2v2,
      TEAM3v3: dict.tagTeam3v3,
      TEAM4v4: dict.tagTeam4v4,
      LOCAL: dict.tagLocalDuel,
      ONLINE: dict.tagOnline
    };
    badge.textContent = modeLabels[id] || dict.tagSolo;
  }
  const duelRow = document.getElementById('duelBestRow');
  if (duelRow) {
    duelRow.classList.remove('hidden');
    duelRow.style.display = id === 'DUEL' ? 'flex' : 'none';
  }
  if (UI.hintText) UI.hintText.textContent = (id === 'LOCAL')
    ? dict.hintLocal
    : ((typeof IS_TOUCH !== 'undefined' && IS_TOUCH) ? (dict.hintSoloTouch || dict.hintSolo) : dict.hintSolo);
  const mt = document.getElementById('modeTime');
  if (mt) mt.textContent = dict[`modeTime${id}`] || dict.modeTimeSolo;
  savePrefs({ mode: id });
  refreshDemo();
}

function setSelectedMap(id) {
  selectedMap = id;
  document.querySelectorAll('.map-choice').forEach(btn => {
    const on = btn.dataset.map === id;
    btn.classList.toggle('border-emerald-400', on);
    btn.classList.toggle('ring-2', on);
    btn.classList.toggle('ring-emerald-400/40', on);
    btn.classList.toggle('border-slate-700', !on);
    btn.classList.toggle('opacity-60', !on);
  });
  const nameEl = document.getElementById('mapPreviewName');
  if (nameEl) nameEl.textContent = mapIdLabel(id);
  // O card único do painel JOGAR também mostra o mapa (abaixo do modo).
  const subEl = document.getElementById('modeSelectSub');
  if (subEl) subEl.textContent = mapIdLabel(id);
  savePrefs({ map: id });
  refreshDemo();
}

function refreshDemo() {
  if (!UI.startScreen.classList.contains('hidden')) { initArena(true, selectedMode, selectedMap); drawMapPreview(); }
}

function bindUI() {
  bindHudEditor();
  bindKeybindEditor();
  bindEliminationSpectate();
  document.getElementById('langPT').addEventListener('click', () => { applyLanguage('pt'); savePrefs({ lang: 'pt' }); setSelectedMode(selectedMode); updatePadStatus(); updateCareerUI(); refreshLobbyScreens(); });
  document.getElementById('langEN').addEventListener('click', () => { applyLanguage('en'); savePrefs({ lang: 'en' }); setSelectedMode(selectedMode); updatePadStatus(); updateCareerUI(); refreshLobbyScreens(); });
  document.querySelectorAll('.lobby-section-head').forEach(btn => btn.addEventListener('click', () => switchLobbyTab(btn.dataset.lobbyTab)));
  document.querySelectorAll('[data-progress-tab]').forEach(btn => btn.addEventListener('click', () => {
    progressTab = btn.dataset.progressTab;
    progressTabButtons();
  }));
  const seasonBox = document.getElementById('progressPanel');
  if (seasonBox) seasonBox.addEventListener('click', e => {
    const claimBtn = e.target.closest('[data-claim]');
    if (claimBtn) {
      const [tier, track] = claimBtn.dataset.claim.split('-');
      claimSeasonReward(parseInt(tier, 10), track);
      return;
    }
    const skinBtn = e.target.closest('[data-skin]');
    if (skinBtn) equipSkin(skinBtn.dataset.skin);
  });
  const skinBox = document.getElementById('skinsGrid');
  if (skinBox) skinBox.addEventListener('click', e => {
    const btn = e.target.closest('[data-skin]');
    if (btn) equipSkin(btn.dataset.skin);
  });
  // FASE 3: resgatar recompensa da trilha de troféus.
  const roadBox = document.getElementById('roadList');
  if (roadBox) roadBox.addEventListener('click', e => {
    const btn = e.target.closest('[data-road-claim]');
    if (!btn) return;
    const res = GameState.claimTrophyRoad(parseInt(btn.dataset.roadClaim, 10));
    if (!res) return;
    const dict = I18N[currentLang] || {};
    if (res.skin) {
      const sk = CHARACTER_SKINS.find(s => s.id === res.skin);
      showToast((dict.roadToastSkin || '🏆 Recompensa da trilha: skin {name}!').replace('{name}', sk ? sk.shortName : res.skin));
    } else {
      showToast((dict.roadToastCoins || '🏆 Recompensa da trilha: +{n} moedas!').replace('{n}', res.coins));
    }
    if (SFX.playUnlock) SFX.playUnlock();
    haptic(30);
    renderTrophyRoad();
    renderShop();
  });
  const name2El = document.getElementById('player2NameInput');
  if (name2El) name2El.addEventListener('input', () => savePrefs({ name2: name2El.value.trim() || 'Viper-02' }));
  document.querySelectorAll('.mode-choice').forEach(btn => btn.addEventListener('click', () => setSelectedMode(btn.dataset.mode)));
  const modeSelectBtn = document.getElementById('modeSelectBtn');
  if (modeSelectBtn) modeSelectBtn.addEventListener('click', openModeSheet);
  const mapSelectBtn = document.getElementById('mapSelectBtn');
  if (mapSelectBtn) mapSelectBtn.addEventListener('click', openModeSheet);
  const modeSheetClose = document.getElementById('modeSheetClose');
  if (modeSheetClose) modeSheetClose.addEventListener('click', closeModeSheet);
  const modeSheetDone = document.getElementById('modeSheetDone');
  if (modeSheetDone) modeSheetDone.addEventListener('click', closeModeSheet);
  document.querySelectorAll('[data-mode-close]').forEach(el => el.addEventListener('click', closeModeSheet));
  document.querySelectorAll('.map-choice').forEach(btn => btn.addEventListener('click', () => setSelectedMap(btn.dataset.map)));
  document.querySelectorAll('.tactical-choice').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tactical-choice').forEach(b => { b.classList.remove('active', 'bg-amber-500/20', 'border-amber-400'); b.classList.add('bg-slate-800/70', 'border-slate-700'); });
      btn.classList.remove('bg-slate-800/70', 'border-slate-700');
      btn.classList.add('active', 'bg-amber-500/20', 'border-amber-400');
      selectedStarterTactical = btn.getAttribute('data-tactical');
      savePrefs({ tactical: selectedStarterTactical });
    });
  });
  document.getElementById('btnStartMatch').addEventListener('click', () => {
    // Nick obrigatório: só permite entrar se tiver nick no Perfil
    requireCompetitiveNick(() => {
      // Primeira vez: obrigatório concluir o tutorial antes de jogar contra bots.
      if (!prefs.tutorialDone && !isOnlineMode(selectedMode) && selectedMode !== 'LOCAL') {
        SFX.init();
        startTutorial();
        return;
      }
      SFX.init();
      UI.startScreen.classList.add('hidden');
      UI.hud.classList.remove('hidden');
      if (selectedMode === 'DUEL') startDuelSeries(prefs.duelBest || 3);
      else initArena(false, selectedMode, selectedMap);
    });
  });
  const playEventBtn = document.getElementById('btnPlayEvent');
  if (playEventBtn) playEventBtn.addEventListener('click', () => {
    // Nick obrigatório para evento também
    requireCompetitiveNick(() => {
      SFX.init();
      UI.startScreen.classList.add('hidden');
      setSelectedMode('SOLO');
      // Depois do setSelectedMode: ele recria o demo do lobby, o que
      // consumiria a flag antes da partida real começar.
      pendingEventMatch = true;
      UI.hud.classList.remove('hidden');
      initArena(false, 'SOLO', selectedMap);
    });
  });
  const spinBtn = document.getElementById('btnSpin');
  if (spinBtn) spinBtn.addEventListener('click', () => {
    const dict = I18N[currentLang] || {};
    AdManager.showRewardedAd('spin', () => {
      const prizes = [50, 100, 200];
      const gain = prizes[Math.floor(Math.random() * prizes.length)];
      GameState.addCoins(gain);
      renderEventLobby();
      showToast((dict.spinGain || '🎰 +{n} moedas!').replace('{n}', gain));
    });
  });
  const tutBtnEl = document.getElementById('btnTutorial');
  if (tutBtnEl) tutBtnEl.addEventListener('click', startTutorial);
  const tutSkipEl = document.getElementById('btnTutorialSkip');
  if (tutSkipEl) tutSkipEl.addEventListener('click', () => { SFX.init(); exitTutorial(); });

  // Chat rápido online: envia mensagens pré-definidas pelo canal de dados.
  const chatBtns = document.querySelectorAll('#hudChatQuick .hud-chat-btn');
  chatBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.dataset.ping) {
        const h = getHuman();
        if (h && typeof netSendTacPing === 'function') {
          netSendTacPing(h.x, h.y, btn.dataset.ping);
          addFloatingLabel(btn.dataset.ping.toUpperCase(), h.x, h.y - 30, '#22d3ee');
        }
        return;
      }
      const kind = btn.getAttribute('data-chat');
      const dict = I18N[currentLang] || {};
      const text = dict[`chat${kind.charAt(0).toUpperCase() + kind.slice(1)}`] || kind;
      if (netCanSend && netCanSend()) netSend({ t: 'chat', k: kind, text });
      showChatMsg(text, 'me');
    });
  });

  // Chat de TEXTO livre (lobby + partida) — helper local (o `on` do bindUI é
  // declarado mais abaixo; usá-lo aqui dava "Cannot access 'on' before init").
  const onX = (id, ev, fn) => { const el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };
  const sendNetChat = () => {
    const i = document.getElementById('netChatInput');
    if (i && netSendChat(i.value)) i.value = '';
  };
  onX('btnNetChatSend', 'click', sendNetChat);
  const netChatInputEl = document.getElementById('netChatInput');
  if (netChatInputEl) netChatInputEl.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); sendNetChat(); } });
  onX('btnHudChat', 'click', () => {
    const p = document.getElementById('hudChatPanel');
    if (!p) return;
    p.classList.toggle('hidden');
    if (!p.classList.contains('hidden')) {
      const i = document.getElementById('hudChatInput');
      if (i) setTimeout(() => { try { i.focus(); } catch (e) {} }, 30);
    }
  });
  const sendHudChat = () => {
    const i = document.getElementById('hudChatInput');
    if (i && netSendChat(i.value)) i.value = '';
  };
  onX('btnHudChatSend', 'click', sendHudChat);
  const hudChatInputEl = document.getElementById('hudChatInput');
  if (hudChatInputEl) hudChatInputEl.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); sendHudChat(); } });

  // Emotes do lobby (balãozinho sobre o card do jogador)
  document.querySelectorAll('#lobbyEmotes button[data-emote]').forEach(b => {
    b.addEventListener('click', () => {
      const id = b.getAttribute('data-emote');
      if (!id) return;
      netServerSendEmote(id);
      netServerShowEmote({ from: netServer.role, id });
    });
  });
  // Microfone no LOBBY (pede permissão só no toque)
  onX('btnLobbyMic', 'click', () => { SFX.init(); if (window.VoiceChat) window.VoiceChat.toggleMic(); });
  document.getElementById('btnPlayAgain').addEventListener('click', () => {
    if (tutorial.finished) {
      tutorial.finished = false;
      SFX.init();
      UI.endModal.classList.add('hidden');
      initArena(false, selectedMode, selectedMap);
      return;
    }
    if (net.role) {
      if (!net.started || !net.connected) { netLeaveRoom(); return; }
      if (net.role === 'guest') {
        if (net.rematchPending) return;
        if (!netCanSend()) { netLeaveRoom(); return; }
        net.rematchPending = true;
        const label = UI.btnPlayAgain.querySelector('span');
        if (label) label.textContent = I18N[currentLang].rematchWaiting;
        if (!netSend({ t: 'rm' })) { netLeaveRoom(); return; }
        // Se o host não iniciar a revanche, devolve o botão ao jogador.
        clearTimeout(net.rematchTimer);
        net.rematchTimer = setTimeout(() => {
          if (!net.rematchPending) return;
          net.rematchPending = false;
          const l = UI.btnPlayAgain.querySelector('span');
          if (l) l.textContent = I18N[currentLang].rematchBtn;
          if (UI.endSub) UI.endSub.textContent = I18N[currentLang].netRematchTimeout;
        }, NET_REMATCH_WAIT_MS);
        return;
      }
      netStartRematch();
      return;
    }
    SFX.init();
    UI.endModal.classList.add('hidden');
    pendingEventMatch = !!match.eventMode;
    if (match.mode === 'DUEL') startDuelSeries(duel.best);
    else initArena(false, match.mode, match.mapId);
  });
  const doubleRewardBtn = document.getElementById('btnDoubleReward');
  if (doubleRewardBtn) doubleRewardBtn.addEventListener('click', () => {
    const dict = I18N[currentLang] || {};
    AdManager.showRewardedAd('double', () => {
      GameState.addCoins(40);
      doubleRewardBtn.classList.add('hidden');
      doubleRewardBtn.disabled = true;
      showToast(dict.doubleGain || '📺 +40 moedas extras!');
    });
  });
  const btnMenu = document.getElementById('btnBackToMenu');
  if (btnMenu) {
    btnMenu.addEventListener('click', leaveMatchToLobby);
  }

  // PERFIL
  const btnSaveProfile = document.getElementById('btnSaveProfile');
  if (btnSaveProfile) btnSaveProfile.addEventListener('click', () => {
    const input = document.getElementById('profileNickInput');
    if (saveNickFromInput(input, 'profileSaved')) renderProfile();
  });
  // MODAL DE NICK COMPETITIVO
  const btnNickSave = document.getElementById('btnNickModalSave');
  if (btnNickSave) btnNickSave.addEventListener('click', saveNickModal);
  const btnNickCancel = document.getElementById('btnNickModalCancel');
  if (btnNickCancel) btnNickCancel.addEventListener('click', () => closeNickModal(true));
  const btnNickClose = document.getElementById('btnNickModalClose');
  if (btnNickClose) btnNickClose.addEventListener('click', () => closeNickModal(true));
  const nickModalEl = document.getElementById('nickModal');
  if (nickModalEl) {
    nickModalEl.addEventListener('click', e => { if (e.target === nickModalEl) closeNickModal(true); });
  }
  const nickModalInput = document.getElementById('nickModalInput');
  if (nickModalInput) {
    nickModalInput.addEventListener('input', () => {
      nickModalInput.classList.remove('invalid');
      const error = document.getElementById('nickModalError');
      if (error) error.textContent = '';
    });
    nickModalInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); saveNickModal(); }
    });
  }
  const profileAvatars = document.getElementById('profileAvatars');
  if (profileAvatars) profileAvatars.addEventListener('click', e => {
    const btn = e.target && e.target.closest ? e.target.closest('[data-avatar]') : null;
    if (!btn) return;
    const input = document.getElementById('profileNickInput');
    // Trocar o avatar não pode descartar um codinome digitado e ainda não salvo.
    const pendingNick = input ? input.value : null;
    GameState.setProfile({ avatar: btn.dataset.avatar });
    renderProfile();
    if (input && pendingNick !== null) input.value = pendingNick;
  });

  // MATA-MATA
  const onEl = (id, ev, fn) => { const el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };
  const bracketBoard = document.getElementById('bracketBoard');
  if (bracketBoard) bracketBoard.addEventListener('click', e => {
    const who = e.target.closest('[data-player]');
    if (who) { openPlayerStatsModal(who.dataset.player); return; }
    const play = e.target.closest('[data-bracket-play]');
    if (play) { startBracketMatch(play.dataset.bracketPlay); return; }
    const cancelBracket = e.target.closest('[data-bracket-cancel]');
    if (cancelBracket) { bracketDuelCancel(); return; }
    const watch = e.target.closest('[data-watch]');
    if (watch) {
      const m = bracketList().find(x => x.id === watch.dataset.watch);
      startSpectate(m ? [m.a, m.b] : null);
      return;
    }
    const sched = e.target.closest('[data-schedule]');
    if (sched) openScheduleModal(sched.dataset.schedule);
  });
  // CAMPEONATO (prêmio real): lembrete do horário e resgate da chave Pix.
  const champRemBtn = document.getElementById('btnChampReminder');
  if (champRemBtn) champRemBtn.addEventListener('click', () => { if (champUI.dueSlot) startBracketMatch(champUI.dueSlot); });
  const champClaimBtn = document.getElementById('btnChampClaim');
  if (champClaimBtn) champClaimBtn.addEventListener('click', () => {
    const p = champPendingPrizes();
    if (p.length) openChampClaim(p[0].type);
  });
  onEl('btnChampClaimSend', 'click', champClaimSubmit);
  onEl('btnChampClaimLater', 'click', closeChampClaim);
  onEl('btnChampClaimClose', 'click', closeChampClaim);
  const leagueTableEl = document.getElementById('leagueTable');
  if (leagueTableEl) {
    leagueTableEl.addEventListener('click', e => {
      const who = e.target.closest('[data-player]');
      if (who) openPlayerStatsModal(who.dataset.player);
    });
    leagueTableEl.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const who = e.target.closest('[data-player]');
      if (!who) return;
      e.preventDefault();
      openPlayerStatsModal(who.dataset.player);
    });
  }
  const liveBanner = document.getElementById('lobbyLiveBanner');
  if (liveBanner) {
    // Capture: clicar no nome abre o perfil em vez de entrar na arquibancada.
    liveBanner.addEventListener('click', e => {
      const who = e.target.closest('[data-player]');
      if (!who) return;
      e.preventDefault();
      e.stopPropagation();
      openPlayerStatsModal(who.dataset.player);
    }, true);
    liveBanner.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const who = e.target.closest('[data-player]');
      if (!who) return;
      e.preventDefault();
      e.stopPropagation();
      openPlayerStatsModal(who.dataset.player);
    });
    liveBanner.addEventListener('click', () => {
      const live = lobbyLiveMatch();
      if (!live) return;
      startSpectate([live.a, live.b]);
    });
  }
  const spectateLabelEl = document.getElementById('spectateMatchLabel');
  if (spectateLabelEl) {
    const openFromLabel = e => {
      const who = e.target.closest('[data-player]');
      if (!who) return;
      e.preventDefault();
      e.stopPropagation();
      openPlayerStatsModal(who.dataset.player);
    };
    spectateLabelEl.addEventListener('click', openFromLabel);
    spectateLabelEl.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') openFromLabel(e);
    });
  }
  const statsModal = document.getElementById('statsModal');
  if (statsModal) {
    statsModal.addEventListener('click', e => { if (e.target === statsModal) closePlayerStatsModal(); });
  }
  onEl('btnStatsClose', 'click', closePlayerStatsModal);
  const copaBoard = document.getElementById('copaBoard');
  if (copaBoard) copaBoard.addEventListener('click', e => {
    const who = e.target.closest('[data-player]');
    if (who) { openPlayerStatsModal(who.dataset.player); return; }
    if (e.target.closest('[data-copa-play]')) startCopaMatch();
  });
  const champSwitch = document.getElementById('champSwitch');
  if (champSwitch) champSwitch.addEventListener('click', e => {
    const btn = e.target.closest('[data-champ]');
    if (btn) setChampTab(btn.dataset.champ);
  });
  onEl('lobbyTopProfile', 'click', () => setLobbySection('profile'));
  onEl('btnLeaguePlay', 'click', openOnlineLeague);
  onEl('btnLeaguePlayOnline', 'click', openOnlineLeague);
  onEl('btnScheduleClose', 'click', closeScheduleModal);
  onEl('btnSchedulePropose', 'click', proposeScheduleFromModal);
  onEl('btnScheduleAccept', 'click', acceptScheduleFromModal);
  onEl('btnScheduleClear', 'click', clearScheduleFromModal);
  onEl('btnResetBracket', 'click', handleResetBracket);
  onEl('btnHeaderPix', 'click', openPixModal);
  onEl('btnMobilePix', 'click', openPixModal);
  onEl('btnPixClose', 'click', closePixModal);
  onEl('btnPixSave', 'click', savePixKeyFromModal);
  onEl('btnPixRemove', 'click', removePixKeyFromModal);
  onEl('pixTypeSelect', 'change', updatePixPlaceholder);
  const pixModal = document.getElementById('pixModal');
  if (pixModal) pixModal.addEventListener('click', e => { if (e.target === pixModal) closePixModal(); });
  // 💰 Carteira Pix: saldo, convites e resgate.
  onEl('btnWalletLogin', 'click', walletLoginGoogle);
  onEl('btnWalletClaim', 'click', walletRequestPayout);
  onEl('btnWalletPrize', 'click', () => openChampClaim('table'));
  onEl('btnInviteCopy', 'click', walletCopyInviteCode);
  onEl('btnInviteShare', 'click', walletShareInviteLink);
  onEl('btnInviteApply', 'click', walletApplyInviteCode);
  const inviteCodeInputEl = document.getElementById('inviteCodeInput');
  if (inviteCodeInputEl) {
    inviteCodeInputEl.addEventListener('keydown', e => { if (e.key === 'Enter') walletApplyInviteCode(); });
  }
  // 🎟️ Link de convite (?ref=CODE): aplica DIRETO com aviso de sucesso/erro.
  try {
    const refParam = new URLSearchParams(location.search).get('ref');
    if (refParam) {
      localStorage.setItem('blast-invite-ref', String(refParam).trim().toUpperCase().slice(0, 12));
      setTimeout(() => {
        const fs = window.FirebaseSync;
        if (fs && fs.isGoogle) {
          tryAutoApplyInvite();
        } else {
          showToast((I18N[currentLang] || {}).inviteRefNeedLogin || '🎟️ Você foi convidado! Entre com Google (Ajustes → Conta) pra ativar o código.');
        }
      }, 2800);
    }
  } catch (e) { /* sem localStorage: segue sem o convite */ }
  const scheduleModal = document.getElementById('scheduleModal');
  if (scheduleModal) scheduleModal.addEventListener('click', e => { if (e.target === scheduleModal) closeScheduleModal(); });

  // LOJA: o card abre o preview animado; o botão EQUIPAR equipa na hora.
  const shopClick = e => {
    const actBtn = e.target.closest('[data-shop-act]');
    const cardEl = e.target.closest('.shop-item, .skin-shop-card');
    if (!cardEl) return;
    const grid = cardEl.closest('.shop-grid');
    if (!grid) return;
    const kind = SHOP_TABS.find(k => SHOP_GRID_IDS[k] === grid.id);
    const id = cardEl.dataset.shopId;
    if (!kind || !id) return;
    if (actBtn && actBtn.dataset.shopAct === 'equip') {
      e.stopPropagation();
      if (GameState.equip(kind, id)) {
        const item = cosmeticCatalog(kind).find(x => x.id === id);
        const dict = I18N[currentLang] || {};
        if (kind === 'skins' && typeof setMyCharacterId === 'function') setMyCharacterId(GameState.state.profile.character);
        SFX.playPickup(); haptic(18);
        showToast((dict.shopEquippedMsg || '{name} equipado!').replace('{name}', item ? (item.shortName || item.name) : id));
        renderShop();
        refreshDemo();
      }
      return;
    }
    if (actBtn && actBtn.dataset.shopAct === 'buy') {
      e.stopPropagation();
      openShopPreview(kind, id);
      return;
    }
    openShopPreview(kind, id);
  };
  Object.values(SHOP_GRID_IDS).forEach(gid => {
    const el = document.getElementById(gid);
    if (el) el.addEventListener('click', shopClick);
  });
  const previewModal = document.getElementById('shopPreview');
  if (previewModal) previewModal.addEventListener('click', e => { if (e.target === previewModal) closeShopPreview(); });
  const btnPreviewClose = document.getElementById('btnPreviewClose');
  if (btnPreviewClose) btnPreviewClose.addEventListener('click', closeShopPreview);
  const btnPreviewEquip = document.getElementById('btnPreviewEquip');
  if (btnPreviewEquip) btnPreviewEquip.addEventListener('click', () => {
    const { kind, id, item } = previewState;
    if (!kind || !id) return;
    const dict = I18N[currentLang] || {};
    GameState.equip(kind, id);
    if (kind === 'skins' && typeof setMyCharacterId === 'function') setMyCharacterId(GameState.state.profile.character);
    SFX.playPickup();
    haptic(20);
    showToast((dict.shopEquippedMsg || '{name} equipado!').replace('{name}', item ? (item.shortName || item.name) : id));
    renderShop();
    openShopPreview(kind, id);
    if (UI.startScreen && !UI.startScreen.classList.contains('hidden')) refreshDemo();
  });
  const btnPreviewBuy = document.getElementById('btnPreviewBuy');
  if (btnPreviewBuy) btnPreviewBuy.addEventListener('click', () => {
    const { item } = previewState;
    if (!item) return;
    const dict = I18N[currentLang] || {};
    const price = Number(item.price) || 0;
    // Itens caros pedem confirmação em duas etapas com o saldo depois.
    if (price >= 3500) {
      const box = document.getElementById('previewConfirm');
      const title = document.getElementById('previewConfirmTitle');
      const body = document.getElementById('previewConfirmBody');
      const actions = document.getElementById('previewActions');
      if (title) title.textContent = (dict.previewConfirmTitle || 'Confirmar compra de {name} por {n} 💰?')
        .replace('{name}', item.name).replace('{n}', price);
      if (body) body.textContent = (dict.previewConfirmBody || 'Saldo agora: {a} 💰 • depois da compra: {b} 💰')
        .replace('{a}', GameState.state.coins).replace('{b}', Math.max(0, GameState.state.coins - price));
      if (box) box.classList.remove('hidden');
      if (actions) actions.classList.add('hidden');
      haptic(15);
      return;
    }
    buyFromPreview();
  });
  const btnPreviewConfirm = document.getElementById('btnPreviewConfirm');
  if (btnPreviewConfirm) btnPreviewConfirm.addEventListener('click', buyFromPreview);
  const btnPreviewCancel = document.getElementById('btnPreviewCancel');
  if (btnPreviewCancel) btnPreviewCancel.addEventListener('click', () => {
    const { kind, id } = previewState;
    if (kind && id) openShopPreview(kind, id);
  });
  document.querySelectorAll('[data-shop-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      setShopTab(btn.dataset.shopTab);
      if (UI.startScreen && !UI.startScreen.classList.contains('hidden')) refreshDemo();
    });
  });
  document.addEventListener('click', e => {
    const pick = e.target && e.target.closest ? e.target.closest('[data-char-pick]') : null;
    if (!pick) return;
    const id = pick.dataset.charPick;
    if (typeof CHARACTER_MAP === 'undefined' || !CHARACTER_MAP[id]) return;
    if (typeof GameState.setActiveCharacter === 'function') GameState.setActiveCharacter(id);
    else GameState.setProfile({ character: id });
    if (typeof setMyCharacterId === 'function') setMyCharacterId(id);
    renderShop();
    refreshDemo();
  });
  onEl('btnShopDefault', 'click', () => {
    const kind = shopTab;
    const def = GameState.defaultIdFor(kind);
    GameState.equip(kind, def);
    renderShop();
    const item = getCosmetic(kind, def);
    showToast((I18N[currentLang].shopEquippedMsg || '{name} equipado!').replace('{name}', item ? item.name : def));
    if (UI.startScreen && !UI.startScreen.classList.contains('hidden')) refreshDemo();
  });
  onEl('btnAdChest', 'click', () => {
    const dict = I18N[currentLang] || {};
    AdManager.showRewardedAd('chest', () => {
      GameState.addCoins(40);
      renderShop();
      showToast(dict.shopChestGain || '📺 +40 moedas do baú patrocinado!');
    });
  });
  onEl('btnDailyReward', 'click', () => {
    const dict = I18N[currentLang] || {};
    const gain = GameState.claimDaily();
    renderShop();
    showToast(gain ? (dict.shopDailyGain || '🎁 +100 moedas!') : (dict.shopDailyDone || 'Já resgatado hoje.'));
  });
  const testCoinsBtn = document.getElementById('btnTestCoins');
  if (testCoinsBtn && !DEV_MODE) testCoinsBtn.classList.add('hidden');
  onEl('btnTestCoins', 'click', () => {
    if (!DEV_MODE) return;
    const dict = I18N[currentLang] || {};
    GameState.addCoins(200);
    renderShop();
    showToast(dict.shopTestGain || '🧪 +200 moedas!');
  });

  // FORMATO DO DUELO
  document.querySelectorAll('[data-duel-best]').forEach(btn => btn.addEventListener('click', () => {
    const best = Number(btn.dataset.duelBest) === 5 ? 5 : 3;
    savePrefs({ duelBest: best });
    syncDuelBestUI();
  }));

  // ARQUIBANCADA
  document.querySelectorAll('[data-cam]').forEach(btn => btn.addEventListener('click', () => setSpectateCam(btn.dataset.cam)));
  document.querySelectorAll('.cheer-btn').forEach(btn => btn.addEventListener('click', () => cheer(btn.dataset.cheer)));
  onEl('btnExitSpectate', 'click', stopSpectate);

  // Persistência central: qualquer troca de moedas/skins/pontos/liga atualiza
  // as telas abertas na hora (inclusive a Tabela da Liga, que antes só era
  // redesenhada ao recolher/abrir a seção).
  GameState.subscribe(() => {
    renderShop();
    const stats = document.getElementById('profileStats');
    if (stats && !stats.closest('.hidden')) renderProfile();
    if (lobbyTab === 'league') renderLeague();
    if (lobbyTab === 'hero') renderSkins();
    if (lobbyTab === 'progress') renderProgress();
    if (typeof refreshLobbyHeader === 'function' && document.getElementById('lobbyTopNick')) refreshLobbyHeader();
  });

  // PAUSA
  const btnPauseHud = document.getElementById('btnPauseHud');
  if (btnPauseHud) btnPauseHud.addEventListener('click', () => { SFX.init(); pauseGame(); });
  const btnResume = document.getElementById('btnResume');
  if (btnResume) btnResume.addEventListener('click', () => { SFX.init(); resumeGame(); });
  const btnPauseLobby = document.getElementById('btnPauseLobby');
  if (btnPauseLobby) btnPauseLobby.addEventListener('click', pauseToLobby);
  window.addEventListener('keydown', e => {
    if (e.code !== 'Escape' || e.repeat) return;
    const stm = document.getElementById('statsModal');
    if (stm && !stm.classList.contains('hidden')) { closePlayerStatsModal(); return; }
    const rpm = document.getElementById('voiceReportModal');
    if (rpm && !rpm.classList.contains('hidden')) { if (window.VoiceChat) window.VoiceChat.closeReport(); return; }
    const nickM = document.getElementById('nickModal');
    if (nickM && !nickM.classList.contains('hidden')) { closeNickModal(true); return; }
    const sm = document.getElementById('settingsModal');
    if (sm && !sm.classList.contains('hidden')) { closeSettings(); return; }
    if (UI.pauseModal && !UI.pauseModal.classList.contains('hidden')) { resumeGame(); return; }
    pauseGame();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      // Trocar de aba/minimizar pode engolir o keyup: sem isso, o direcional
      // fica "preso" e o personagem anda sozinho ao voltar.
      try { keys.clear(); resetJoystick(); } catch (e) {}
      pauseGame(true);
    }
  });
  // Queda de rede do próprio navegador: abre a janela de reconexão
  // imediatamente, sem esperar o timeout do WebRTC.
  window.addEventListener('offline', () => {
    if (net.started && !match.ended) netEnterReconnectGrace();
  });
  window.addEventListener('online', () => {
    if (net.started && !match.ended) netUpdateBadge();
  });
  
  // 🏆 CONQUISTAS
  document.getElementById('btnAchievements').addEventListener('click', () => {
    SFX.init();
    renderAchievementsModal();
    document.getElementById('achievementsModal').classList.remove('hidden');
  });
  document.getElementById('btnCloseAchievements').addEventListener('click', () => {
    document.getElementById('achievementsModal').classList.add('hidden');
  });

  // ⚙️ AJUSTES
  const btnOpenSettings = document.getElementById('btnOpenSettings');
  const btnPauseSettings = document.getElementById('btnPauseSettings');
  const btnCloseSettings = document.getElementById('btnCloseSettings');
  const settingsModal = document.getElementById('settingsModal');
  if (btnOpenSettings) btnOpenSettings.addEventListener('click', () => { SFX.init(); openSettings(); });
  if (btnPauseSettings) btnPauseSettings.addEventListener('click', () => { SFX.init(); openSettings(); });
  if (btnCloseSettings) btnCloseSettings.addEventListener('click', closeSettings);
  if (settingsModal) settingsModal.addEventListener('click', e => { if (e.target === settingsModal) closeSettings(); });

  const bindRangeSetting = (id, key, suffix, labelId) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', () => {
      settings[key] = parseInt(el.value, 10) || 0;
      const label = document.getElementById(labelId);
      if (label) label.textContent = settings[key] + suffix;
      saveSettings();
      applySettings();
    });
  };
  bindRangeSetting('setVolume', 'volume', '%', 'setVolumeVal');
  bindRangeSetting('setMusic', 'music', '%', 'setMusicVal');
  bindRangeSetting('setJoyOpacity', 'joyOpacity', '%', 'setJoyOpacityVal');
  bindRangeSetting('setDeadzone', 'deadzone', '%', 'setDeadzoneVal');

  const bindToggleSetting = (id, key) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('click', () => {
      settings[key] = !settings[key];
      el.dataset.on = settings[key] ? '1' : '0';
      el.setAttribute('aria-checked', settings[key] ? 'true' : 'false');
      saveSettings();
      applySettings();
    });
  };
  bindToggleSetting('setVibration', 'vibration');
  bindToggleSetting('setShake', 'shake');
  bindToggleSetting('setFps', 'showFps');
  bindToggleSetting('setReduceMotion', 'reduceMotion');
  bindToggleSetting('setHighContrast', 'highContrast');

  const segDalt = document.getElementById('setDaltonismSeg');
  if (segDalt) segDalt.addEventListener('click', e => {
    const btn = e.target.closest('button[data-daltonism]');
    if (!btn) return;
    settings.daltonism = btn.dataset.daltonism;
    saveSettings();
    applySettings();
    syncSettingsUI();
  });

  const segJoy = document.getElementById('setJoySize');
  if (segJoy) segJoy.addEventListener('click', e => {
    const btn = e.target.closest('button[data-size]');
    if (!btn) return;
    settings.joySize = parseInt(btn.dataset.size, 10);
    segJoy.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === btn));
    saveSettings();
  });

  const segGraphics = document.getElementById('setGraphics');
  if (segGraphics) segGraphics.addEventListener('click', e => {
    const btn = e.target.closest('button[data-graphics]');
    if (!btn || !GRAPHICS_PRESETS[btn.dataset.graphics]) return;
    settings.graphics = btn.dataset.graphics;
    saveSettings();
    applySettings();
    syncSettingsUI();
  });

  const btnResetSettings = document.getElementById('btnResetSettings');
  if (btnResetSettings) btnResetSettings.addEventListener('click', () => {
    Object.assign(settings, DEFAULT_SETTINGS);
    const mq = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    settings.reduceMotion = !!(mq && mq.matches);
    saveSettings();
    applySettings();
    syncSettingsUI();
  });

  // 👤 CONTA (dentro das Configurações)
  // Os cliques de entrar/sair ficam no SocialUI (social.js), que também mostra
  // erros de popup/login. Aqui só sincronizamos o texto do painel.
  function syncAccountPanel() {
    const statusEl = document.getElementById('accountStatus');
    const googleBtn = document.getElementById('btnAccountGoogle');
    const signOutBtn = document.getElementById('btnAccountSignOut');
    if (!statusEl || !googleBtn || !signOutBtn) return;
    const dict = I18N[currentLang] || {};
    const isGoogle = window.FirebaseSync?.isGoogle;
    statusEl.textContent = isGoogle ? dict.accountGoogleOn : dict.accountGuest;
    googleBtn.classList.toggle('hidden', isGoogle);
    signOutBtn.classList.toggle('hidden', !isGoogle);
  }
  // Sincroniza o painel da conta ao abrir configurações ou quando o Firebase conecta
  const originalOpenSettings = openSettings;
  openSettings = function() {
    originalOpenSettings.apply(this, arguments);
    syncAccountPanel();
  };
  // O FirebaseSync.refreshText já chama SocialUI.syncAccount; aqui sincronizamos direto
  if (window.FirebaseSync) {
    const origRefresh = window.FirebaseSync.refreshText;
    window.FirebaseSync.refreshText = function() {
      origRefresh.apply(this, arguments);
      syncAccountPanel();
      // 🎟️ Logou com Google (Ajustes ou Carteira): aplica o convite pendente.
      tryAutoApplyInvite();
    };
  }

  // 🔁 REVER TUTORIAL
  const btnRetutorial = document.getElementById('btnRetutorial');
  if (btnRetutorial) btnRetutorial.addEventListener('click', () => {
    SFX.init();
    closeSettings();
    // Reseta a flag para permitir rever o tutorial
    prefs.tutorialDone = false;
    savePrefs({ tutorialDone: false });
    startTutorial();
  });

  const bindPress = (id, fn) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); fn(); });
    el.addEventListener('contextmenu', e => e.preventDefault());
  };
  const mainAction = action => () => { if (!humanAlive()) return; handleActionInput('p1', fighterForControl('p1'), action); };
  bindPress('btnBomb', mainAction('bomb'));
  bindPress('btnTactical', mainAction('tactical'));
  bindPress('btnCycleTactical', mainAction('cycle'));
  bindPress('btnDash', mainAction('dash'));
  bindPress('btnPower', mainAction('power'));
  bindPress('btnShareResult', () => { shareMatchResult(); });
  // 📲 PWA: botão de instalar (o convite é capturado no boot, Android/Chrome).
  const btnInstallApp = document.getElementById('btnInstallApp');
  if (btnInstallApp) btnInstallApp.addEventListener('click', async () => {
    const evt = window.__pwaInstallEvt;
    if (!evt || !evt.prompt) return;
    btnInstallApp.disabled = true;
    try { evt.prompt(); await evt.userChoice; } catch (e) { /* cancelado */ }
    window.__pwaInstallEvt = null;
    const grp = document.getElementById('setAppGroup');
    if (grp) grp.style.display = 'none';
    btnInstallApp.disabled = false;
  });
  document.getElementById('btnMuteHud').addEventListener('click', () => {
    SFX.init();
    const m = SFX.toggleMute();
    MUSIC.setMuted(m);
    document.getElementById('btnMuteHud').textContent = m ? '🔇' : '🔊';
  });
  document.getElementById('btnShakeHud').addEventListener('click', () => {
    SFX.init();
    if (settings.reduceMotion) {
      // Tremor desligado por acessibilidade: o toque reativa os efeitos.
      settings.reduceMotion = false;
      settings.shake = true;
      showToast(currentLang === 'en' ? 'Motion effects enabled' : 'Efeitos de movimento ativados');
    } else {
      settings.shake = !settings.shake;
    }
    saveSettings();
    applySettings();
    syncSettingsUI();
  });
  // Chat de voz: nada acontece (nem permissão) até o jogador tocar no microfone.
  const voiceOn = (id, ev, fn) => { const el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };
  voiceOn('btnVoiceMic', 'click', () => { SFX.init(); if (window.VoiceChat) window.VoiceChat.toggleMic(); });
  voiceOn('btnVoiceMuteOpp', 'click', () => { SFX.init(); if (window.VoiceChat) window.VoiceChat.toggleMuteOpponent(); });
  voiceOn('btnVoiceReport', 'click', () => { SFX.init(); if (window.VoiceChat) window.VoiceChat.openReport(); });
  voiceOn('btnVoiceReportCancel', 'click', () => { if (window.VoiceChat) window.VoiceChat.closeReport(); });
  voiceOn('btnVoiceReportConfirm', 'click', () => { if (window.VoiceChat) window.VoiceChat.confirmReport(); });
  const voiceReportModal = document.getElementById('voiceReportModal');
  if (voiceReportModal) voiceReportModal.addEventListener('click', e => {
    if (e.target === voiceReportModal && window.VoiceChat) window.VoiceChat.closeReport();
  });
  const fsBtn = document.getElementById('btnFullscreen');
  const fsSupported = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
  if (fsBtn && !fsSupported) fsBtn.style.display = 'none';
  if (fsBtn) {
    fsBtn.addEventListener('click', () => {
      SFX.init();
      const el = document.documentElement;
      const active = document.fullscreenElement || document.webkitFullscreenElement;
      if (active) (document.exitFullscreen || document.webkitExitFullscreen).call(document).catch(() => {});
      else { const req = el.requestFullscreen || el.webkitRequestFullscreen; Promise.resolve(req.call(el)).catch(() => {}); }
    });
  }
  const syncFsIcon = () => {
    if (fsBtn) fsBtn.textContent = (document.fullscreenElement || document.webkitFullscreenElement) ? '⤡' : '⛶';
    if (document.fullscreenElement || document.webkitFullscreenElement) lockLandscape();
    updateRotateGate();
  };
  document.addEventListener('fullscreenchange', syncFsIcon);
  document.addEventListener('webkitfullscreenchange', syncFsIcon);
  const on = (id, ev, fn) => { const el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };
  on('btnRotateGateFullscreen', 'click', () => { SFX.init(); requestGameFullscreen(); setTimeout(updateRotateGate, 350); });
  on('btnHostRole', 'click', () => netPickRole('host'));
  on('btnGuestRole', 'click', () => netPickRole('guest'));
  on('btnCreateInvite', 'click', netHostCreateOffer);
  on('btnConnectAnswer', 'click', netHostAcceptAnswer);
  on('btnGenAnswer', 'click', netGuestMakeAnswer);
  on('btnCopyOffer', 'click', () => copyFrom('netOfferOut'));
  on('btnCopyAnswer', 'click', () => copyFrom('netAnswerOut'));
  on('btnShareOffer', 'click', () => shareSignal('netOfferOut'));
  on('btnShareAnswer', 'click', () => shareSignal('netAnswerOut'));
  on('btnPasteAnswer', 'click', () => pasteInto('netAnswerIn', tryAutoConnect));
  on('btnPasteOffer', 'click', () => pasteInto('netOfferIn', tryAutoAnswer));
  on('btnNetReconnectQuit', 'click', () => { SFX.init(); netLeaveRoom(); });
  on('netAnswerIn', 'input', scheduleAutoConnect);
  on('netOfferIn', 'input', scheduleAutoAnswer);
  on('btnServerCreate', 'click', netServerCreateRoom);
  on('btnQuickMatch', 'click', quickMatchSearch);
  on('btnServerJoin', 'click', () => {
    const el = document.getElementById('netServerCode');
    netServerJoinRoom(el ? el.value : '');
  });
  on('btnServerLeave', 'click', () => netServerLeave(false));
  on('btnServerCopy', 'click', netServerCopyLink);
  on('btnServerShare', 'click', netServerShareLink);
  on('btnServerReady', 'click', () => netServerToggleReady());
  on('btnServerStart', 'click', () => netServerStartMatch());
  on('btnFillBots', 'click', () => {
    netServer.botFill = !netServer.botFill;
    netServerLobbyUI();
    showToast(netServer.botFill ? '🤖 Bots completarão os assentos vazios.' : '👥 Sala apenas com jogadores reais.');
  });
  on('btnGoogleGateLogin', 'click', () => googleGateLogin());
  on('btnGoogleGateCancel', 'click', () => closeGoogleGate());
  on('netManualToggle', 'click', netServerToggleManual);
  const netModeRow = document.getElementById('netModeRow');
  if (netModeRow) {
    netModeRow.querySelectorAll('.net-mode-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const m = btn.getAttribute('data-online-mode');
        if (m === '1v1' || m === '2v2' || m === '3v3') netServer.mode = m;
        netServerModeUI();
      });
    });
  }
  const serverCodeInput = document.getElementById('netServerCode');
  if (serverCodeInput) {
    serverCodeInput.addEventListener('input', () => {
      serverCodeInput.value = serverCodeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    });
    serverCodeInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); netServerJoinRoom(serverCodeInput.value); }
    });
  }
  window.addEventListener('keydown', e => {
    // Não intercepta teclas enquanto o jogador digita em um campo de texto
    // (codinome, códigos do multiplayer etc.).
    const target = e.target;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
    // Em menus/modais, deixa Enter/Espaço ativarem o botão focado (acessibilidade).
    // Durante a partida, os controles do jogo continuam tendo prioridade.
    if (target && target.closest && target.closest('#startScreen, #endModal, #pauseModal, #settingsModal, #modeSheet, #achievementsModal, #tutorialLayer')) return;
    const code = e.code;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(code)) e.preventDefault();
    keys.add(code);
    if (match.demoMode) {
      // Aquecimento no lobby: Espaço planta uma bomba de treino (sem dano).
      if (!e.repeat && match.running && code === 'Space') {
        const h = getHuman();
        if (h && h.alive) { SFX.init(); placeBomb(h, 'NORMAL'); SFX.playPlaceBomb(); }
      }
      return;
    }
    if (e.repeat || !match.running) return;
    if (!UI.startScreen.classList.contains('hidden')) return;
    for (const slot of match.localControls) {
      const map = KEYMAP[slot];
      if (!map) continue;
      const f = fighterForControl(slot);
      if (!f) continue;
      for (const action of ['bomb', 'dash', 'tactical', 'cycle', 'power']) {
        if (map[action].includes(code)) { handleActionInput(slot, f, action); return; }
      }
    }
  });
  window.addEventListener('keyup', e => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); resetJoystick(); });
  const onPointerDown = e => {
    if (!match.running || match.demoMode) return;
    if (match.controlsLocked) return;
    if (eliminationSpectate.active) return;
    if (!UI.startScreen.classList.contains('hidden') || !UI.endModal.classList.contains('hidden')) return;
    if (UI.pauseModal && !UI.pauseModal.classList.contains('hidden')) return;
    const targetEl = e.target && e.target.closest ? e.target : null;
    if (targetEl && targetEl.closest('button, input, textarea, select, a')) return;
    if (joystick.active) return;
    if (e.cancelable) e.preventDefault();
    joystick.active = true; joystick.id = e.pointerId;
    joystick.ox = e.clientX; joystick.oy = e.clientY;
    joystick.dx = 0; joystick.dy = 0;
    showJoystick(e.clientX, e.clientY);
  };
  const onPointerMove = e => {
    if (!joystick.active || e.pointerId !== joystick.id) return;
    if (e.cancelable) e.preventDefault();
    const dx = e.clientX - joystick.ox, dy = e.clientY - joystick.oy;
    const len = Math.hypot(dx, dy);
    const max = Math.round((parseInt(settings.joySize, 10) || 112) * 0.39);
    const clamped = Math.min(len, max);
    const nx = len > 0.001 ? dx / len : 0, ny = len > 0.001 ? dy / len : 0;
    joystick.dx = (nx * clamped) / max; joystick.dy = (ny * clamped) / max;
    UI.joyKnob.style.transform = `translate(${nx * clamped}px, ${ny * clamped}px)`;
  };
  const onPointerUp = e => {
    if (!joystick.active || (e.pointerId !== undefined && e.pointerId !== joystick.id)) return;
    resetJoystick();
  };
  window.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  // 📱 Celular: segurar o dedo na arena não pode abrir o menu do navegador
  // (nos botões de ação o contextmenu já é bloqueado no bindPress).
  document.addEventListener('contextmenu', e => {
    const t = e.target;
    if (t && t.closest && t.closest('input, textarea')) return;
    if (match.running && !match.demoMode) e.preventDefault();
  });
  window.addEventListener('resize', () => { resize(); updateRotateGate(); });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(() => { resize(); updateRotateGate(); }, 120));
  window.addEventListener('gamepadconnected', () => { pads.dirty = true; syncPadAssignments(); updatePadStatus(); });
  window.addEventListener('gamepaddisconnected', () => { pads.dirty = true; syncPadAssignments(); updatePadStatus(); });
}

function copyFrom(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.removeAttribute('readonly'); el.select(); el.setSelectionRange(0, el.value.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  el.setAttribute('readonly', 'readonly');
  if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(el.value).catch(() => {}); ok = true; }
  const btn = document.getElementById(id === 'netOfferOut' ? 'btnCopyOffer' : 'btnCopyAnswer');
  if (btn) {
    const dict = I18N[currentLang];
    const original = btn.textContent;
    btn.textContent = ok ? dict.copied : original;
    setTimeout(() => { btn.textContent = original; }, 1400);
  }
}

function showJoystick(x, y) {
  const size = clamp(parseInt(settings.joySize, 10) || 112, 80, 160);
  const knob = Math.round(size * 0.42);
  UI.joyContainer.classList.remove('hidden');
  UI.joyContainer.style.opacity = String(clamp(parseInt(settings.joyOpacity, 10) || 80, 20, 100) / 100);
  UI.joyBase.style.width = `${size}px`; UI.joyBase.style.height = `${size}px`;
  UI.joyKnob.style.width = `${knob}px`; UI.joyKnob.style.height = `${knob}px`;
  UI.joyBase.style.left = `${x}px`; UI.joyBase.style.top = `${y}px`;
  UI.joyBase.style.transform = 'translate(-50%, -50%)';
  UI.joyKnob.style.transform = 'translate(0px, 0px)';
}

function resetJoystick() {
  joystick.active = false; joystick.id = null;
  joystick.dx = 0; joystick.dy = 0;
  UI.joyContainer.classList.add('hidden');
  UI.joyKnob.style.transform = 'translate(0px, 0px)';
}

/* ========================================================================
   15.1 EDITOR DE HUD (drag & drop, tamanho e opacidade)
   ======================================================================== */
const HUD_LAYOUT_KEY = 'blastRoyaleHudLayoutV1';
const HUD_EDIT_TARGETS = [
  { id: 'joy', label: 'Joystick', sel: '#joystickBase' },
  { id: 'bomb', label: 'Bomba', sel: '#btnBomb' },
  { id: 'power', label: 'Poder', sel: '#btnPower' },
  { id: 'tactical', label: 'Tático', sel: '#hudTacticalWrap' },
  { id: 'chat', label: 'Chat/Ping', sel: '#hudChatQuick' },
  { id: 'radar', label: 'Minimapa', sel: '#hudRadarWrap' }
];
const hudEdit = { active: false, selected: 'joy', state: {}, drag: null, wasHidden: false, layerZ: '' };

function loadHudLayout() {
  try { return JSON.parse(localStorage.getItem(HUD_LAYOUT_KEY) || 'null') || {}; }
  catch (e) { return {}; }
}
function persistHudLayout(map) {
  try { localStorage.setItem(HUD_LAYOUT_KEY, JSON.stringify(map)); } catch (e) {}
}
function hudTargetEl(def) { return document.querySelector(def.sel); }
function clearHudInline(el) {
  if (!el) return;
  el.style.position = '';
  el.style.left = '';
  el.style.top = '';
  el.style.transform = '';
  el.style.opacity = '';
  el.style.zIndex = '';
  el.classList.remove('hud-edit-target');
}
function applyHudLayout() {
  const cfg = loadHudLayout();
  HUD_EDIT_TARGETS.forEach(def => {
    const el = hudTargetEl(def);
    if (!el) return;
    const c = cfg[def.id];
    if (!c) { clearHudInline(el); return; }
    el.style.position = 'fixed';
    el.style.left = `${clamp(Number(c.x) || 0, 0, 100)}%`;
    el.style.top = `${clamp(Number(c.y) || 0, 0, 100)}%`;
    el.style.transform = `translate(-50%,-50%) scale(${clamp(Number(c.s) || 100, 70, 140) / 100})`;
    el.style.opacity = clamp(Number(c.a) || 100, 30, 100) / 100;
    el.style.zIndex = '21';
  });
}
function hudEditorSelect(id) {
  hudEdit.selected = id;
  const def = HUD_EDIT_TARGETS.find(t => t.id === id) || HUD_EDIT_TARGETS[0];
  const st = hudEdit.state[def.id] || { s: 100, a: 100 };
  const label = document.getElementById('hudEditorLabel');
  if (label) label.textContent = def.label;
  const size = document.getElementById('hudSize');
  const alpha = document.getElementById('hudAlpha');
  if (size) size.value = st.s;
  if (alpha) alpha.value = st.a;
  const sv = document.getElementById('hudSizeVal'); if (sv) sv.textContent = st.s + '%';
  const av = document.getElementById('hudAlphaVal'); if (av) av.textContent = st.a + '%';
  document.querySelectorAll('#hudEditorTargets button').forEach(b => b.classList.toggle('active', b.dataset.hudTarget === id));
}
function hudEditorApplySelected() {
  const def = HUD_EDIT_TARGETS.find(t => t.id === hudEdit.selected);
  if (!def) return;
  const el = hudTargetEl(def);
  const st = hudEdit.state[def.id] || { s: 100, a: 100 };
  if (el) {
    el.style.transform = `translate(-50%,-50%) scale(${st.s / 100})`;
    el.style.opacity = st.a / 100;
  }
}
function openHudEditor() {
  if (hudEdit.active) return;
  hudEdit.active = true;
  hudEdit.wasHidden = document.getElementById('hudLayer') ? document.getElementById('hudLayer').classList.contains('hidden') : true;
  if (document.getElementById('hudLayer')) {
    hudEdit.layerZ = document.getElementById('hudLayer').style.zIndex;
    document.getElementById('hudLayer').classList.remove('hidden');
    document.getElementById('hudLayer').style.zIndex = '65';
  }
  const editor = document.getElementById('hudEditor');
  if (editor) { editor.classList.remove('hidden'); editor.setAttribute('aria-hidden', 'false'); }
  // Elementos opcionais (joystick/chat) precisam estar visíveis para arrastar.
  const joyWrap = document.getElementById('floatingJoystickContainer');
  hudEdit.joyHidden = !!(joyWrap && joyWrap.classList.contains('hidden'));
  if (joyWrap) joyWrap.classList.remove('hidden');
  const chatQuick = document.getElementById('hudChatQuick');
  hudEdit.chatHidden = !!(chatQuick && chatQuick.classList.contains('hidden'));
  if (chatQuick) chatQuick.classList.remove('hidden');
  const saved = loadHudLayout();
  hudEdit.state = {};
  HUD_EDIT_TARGETS.forEach(def => {
    const el = hudTargetEl(def);
    if (!el) return;
    const c = saved[def.id] || null;
    hudEdit.state[def.id] = { s: c ? clamp(Number(c.s) || 100, 70, 140) : 100, a: c ? clamp(Number(c.a) || 100, 30, 100) : 100 };
    if (c) {
      el.style.position = 'fixed';
      el.style.left = `${clamp(Number(c.x) || 0, 0, 100)}%`;
      el.style.top = `${clamp(Number(c.y) || 0, 0, 100)}%`;
      el.style.transform = `translate(-50%,-50%) scale(${c.s / 100})`;
      el.style.opacity = c.a / 100;
      el.style.zIndex = '66';
    } else {
      const r = el.getBoundingClientRect();
      el.style.position = 'fixed';
      el.style.left = `${r.left + r.width / 2}px`;
      el.style.top = `${r.top + r.height / 2}px`;
      el.style.transform = 'translate(-50%,-50%) scale(1)';
      el.style.opacity = '1';
      el.style.zIndex = '66';
    }
    el.classList.add('hud-edit-target');
    el.onpointerdown = e => {
      e.preventDefault(); e.stopPropagation();
      hudEditorSelect(def.id);
      const r = el.getBoundingClientRect();
      hudEdit.drag = { el, ox: e.clientX - (r.left + r.width / 2), oy: e.clientY - (r.top + r.height / 2) };
    };
  });
  const targets = document.getElementById('hudEditorTargets');
  if (targets) {
    targets.innerHTML = HUD_EDIT_TARGETS.map(d => `<button type="button" data-hud-target="${d.id}">${d.label}</button>`).join('');
    targets.querySelectorAll('button').forEach(b => b.addEventListener('click', () => hudEditorSelect(b.dataset.hudTarget)));
  }
  hudEditorSelect('joy');
}
function closeHudEditor(apply) {
  hudEdit.active = false;
  hudEdit.drag = null;
  const editor = document.getElementById('hudEditor');
  if (editor) { editor.classList.add('hidden'); editor.setAttribute('aria-hidden', 'true'); }
  HUD_EDIT_TARGETS.forEach(def => {
    const el = hudTargetEl(def);
    if (!el) return;
    el.onpointerdown = null;
    clearHudInline(el);
  });
  if (document.getElementById('hudLayer')) {
    document.getElementById('hudLayer').style.zIndex = hudEdit.layerZ || '';
    if (hudEdit.wasHidden) document.getElementById('hudLayer').classList.add('hidden');
  }
  const joyWrap = document.getElementById('floatingJoystickContainer');
  if (joyWrap && hudEdit.joyHidden) joyWrap.classList.add('hidden');
  const chatQuick = document.getElementById('hudChatQuick');
  if (chatQuick && hudEdit.chatHidden) chatQuick.classList.add('hidden');
  if (apply) applyHudLayout();
}
function bindHudEditor() {
  const btn = document.getElementById('btnHudEditor');
  if (btn) btn.addEventListener('click', () => openHudEditor());
  const size = document.getElementById('hudSize');
  if (size) size.addEventListener('input', () => {
    const st = hudEdit.state[hudEdit.selected] || (hudEdit.state[hudEdit.selected] = { s: 100, a: 100 });
    st.s = clamp(parseInt(size.value, 10) || 100, 70, 140);
    const sv = document.getElementById('hudSizeVal'); if (sv) sv.textContent = st.s + '%';
    hudEditorApplySelected();
  });
  const alpha = document.getElementById('hudAlpha');
  if (alpha) alpha.addEventListener('input', () => {
    const st = hudEdit.state[hudEdit.selected] || (hudEdit.state[hudEdit.selected] = { s: 100, a: 100 });
    st.a = clamp(parseInt(alpha.value, 10) || 100, 30, 100);
    const av = document.getElementById('hudAlphaVal'); if (av) av.textContent = st.a + '%';
    hudEditorApplySelected();
  });
  const save = document.getElementById('hudEditorSave');
  if (save) save.addEventListener('click', () => {
    const cfg = {};
    HUD_EDIT_TARGETS.forEach(def => {
      const el = hudTargetEl(def);
      if (!el) return;
      const r = el.getBoundingClientRect();
      const st = hudEdit.state[def.id] || { s: 100, a: 100 };
      cfg[def.id] = {
        x: Math.round(clamp((r.left + r.width / 2) / Math.max(1, viewW), 0, 1) * 1000) / 10,
        y: Math.round(clamp((r.top + r.height / 2) / Math.max(1, viewH), 0, 1) * 1000) / 10,
        s: st.s, a: st.a
      };
    });
    persistHudLayout(cfg);
    closeHudEditor(true);
  });
  const cancel = document.getElementById('hudEditorCancel');
  if (cancel) cancel.addEventListener('click', () => closeHudEditor(true));
  const reset = document.getElementById('hudEditorReset');
  if (reset) reset.addEventListener('click', () => {
    try { localStorage.removeItem(HUD_LAYOUT_KEY); } catch (e) {}
    closeHudEditor(true);
  });
  window.addEventListener('pointermove', e => {
    if (!hudEdit.active || !hudEdit.drag) return;
    const el = hudEdit.drag.el;
    el.style.left = `${clamp(e.clientX - hudEdit.drag.ox, 0, viewW)}px`;
    el.style.top = `${clamp(e.clientY - hudEdit.drag.oy, 0, viewH)}px`;
  });
  window.addEventListener('pointerup', () => { hudEdit.drag = null; });
  window.addEventListener('pointercancel', () => { hudEdit.drag = null; });
  applyHudLayout();
}

