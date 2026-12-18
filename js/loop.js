/* ========================================================================
   16. MAIN UPDATE LOOP
   ======================================================================== */
let hudAccum = 0;
let fpsAccum = 0;
let fpsFrames = 0;

/* ========================================================================
   15.3 CONTAGEM REGRESSIVA AUTORITATIVA (3 → 2 → 1 → 0)
   ======================================================================== */
let countdownAudioCtx = null;
const countdownUI = { active: false, shown: null, hideAt: 0 };

function playCountdownBeep(go) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!countdownAudioCtx) countdownAudioCtx = new AC();
    const ac = countdownAudioCtx;
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'square';
    osc.frequency.value = go ? 880 : 520;
    const t0 = ac.currentTime;
    const dur = go ? 0.22 : 0.1;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(go ? 0.1 : 0.07, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain); gain.connect(ac.destination);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  } catch (e) {}
}

function setCountdownDisplay(n) {
  const el = document.getElementById('matchCountdownNumber');
  const overlay = document.getElementById('matchCountdown');
  const sub = document.getElementById('matchCountdownSub');
  if (!el || !overlay) return;
  const value = Math.max(0, Math.min(9, Number(n) | 0));
  const text = value <= 0 ? '0 — VAI!' : String(value);
  overlay.classList.remove('hidden');
  if (countdownUI.shown !== text) {
    countdownUI.shown = text;
    el.textContent = text;
    el.classList.toggle('go', value <= 0);
    if (sub) sub.textContent = value <= 0 ? 'VAI!' : 'A PARTIDA COMEÇA EM';
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
    playCountdownBeep(value <= 0);
    if (value <= 0) countdownUI.hideAt = performance.now() + 900;
    else countdownUI.hideAt = 0;
  }
  countdownUI.active = true;
}

function hideMatchCountdown() {
  const overlay = document.getElementById('matchCountdown');
  if (overlay) overlay.classList.add('hidden');
  countdownUI.active = false;
  countdownUI.shown = null;
  countdownUI.hideAt = 0;
}

function updateCountdownVisibility() {
  if (countdownUI.hideAt && performance.now() >= countdownUI.hideAt) hideMatchCountdown();
}

function lockMatchControls(lock) {
  match.controlsLocked = !!lock;
  document.body.classList.toggle('countdown-lock', !!lock);
}

function updateLocalMatchCountdown() {
  if (!match.localCountdownEndsAt) return false;
  const rem = Math.ceil((match.localCountdownEndsAt - performance.now()) / 1000);
  if (rem > 0) {
    setCountdownDisplay(rem);
    return true;
  }
  match.localCountdownEndsAt = 0;
  setCountdownDisplay(0);
  lockMatchControls(false);
  return false;
}

function startLocalMatchCountdown() {
  match.localCountdownEndsAt = performance.now() + 3000;
  lockMatchControls(true);
  setCountdownDisplay(3);
}

function updateHumanInput() {
  if (match.controlsLocked) {
    for (const slot of match.localControls) {
      const f = fighterForControl(slot);
      if (f) { f.vx = 0; f.vy = 0; }
    }
    return;
  }
  if (match.netRole === 'guest') return;
  for (const slot of match.localControls) {
    const f = fighterForControl(slot);
    if (!f) continue;
    if (!f.alive) { f.vx = 0; f.vy = 0; continue; }
    const mv = readMoveVector(slot);
    f.vx = mv.x; f.vy = mv.y;
  }
  if (match.netRole === 'host') {
    const pf = fighters.find(f => f.device === 'p2');
    if (pf) {
      if (pf.alive && nowT - pf.netInTime < 0.4) { pf.vx = pf.netInX; pf.vy = pf.netInY; }
      else { pf.vx = 0; pf.vy = 0; }
    }
  }
}

function update(dt) {
  if (!match.running) return;
  // Durante a janela de reconexão a simulação congela (host e convidado)
  // para o jogador que voltar encontrar a partida no mesmo ponto.
  if (net.hold) return;
  // Online autoritativo: o servidor simula, então host e convidado usam o
  // mesmo caminho de renderização/interpolação e enviam apenas input.
  if (match.netRole && net.authority === 'server') { updateNetGuest(dt); return; }
  if (match.netRole === 'guest') { updateNetGuest(dt); return; }
  // Contagem local (offline): arena congelada, câmera ainda respira.
  if (match.localCountdownEndsAt && updateLocalMatchCountdown()) {
    updateCamera(dt);
    return;
  }
  match.elapsedTime += dt;
  for (const f of fighters) {
    if (!f.dying) continue;
    f.dyingTime = Math.max(0, (f.dyingTime || 0) - dt);
    if (f.dyingTime <= 0) f.dying = false;
  }
  if (match.shake > 0.05) { match.shake *= Math.exp(-18 * dt); if (match.shake < 0.05) match.shake = 0; }
  for (const [key, val] of cryoTiles.entries()) { const left = val - dt; if (left <= 0) cryoTiles.delete(key); else cryoTiles.set(key, left); }
  for (let i = smokeZones.length - 1; i >= 0; i--) if (smokeZones[i].until <= match.elapsedTime) smokeZones.splice(i, 1);
  if (match.mode !== 'TUTORIAL') updateStormAndAirdrops(dt);
  updateHumanInput();
  for (const f of fighters) {
    if (!f.alive) continue;
    if (!f.isHuman) {
      if (f.ai.tutorialDormant) { f.vx = 0; f.vy = 0; }
      else updateAI(f, dt);
    }
    updateFighter(f, dt);
  }
  updateBombs(dt);
  for (let i = explosions.length - 1; i >= 0; i--) { explosions[i].timer -= dt; if (explosions[i].timer <= 0) explosions.splice(i, 1); }
  for (let i = particles.length - 1; i >= 0; i--) { const p = particles[i]; p.life -= dt; if (p.life <= 0) { particles.splice(i, 1); continue; } p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.exp(-2.5 * dt); p.vy *= Math.exp(-2.5 * dt); }
  for (let i = floatingLabels.length - 1; i >= 0; i--) { const l = floatingLabels[i]; l.life -= dt; l.y -= 26 * dt; if (l.life <= 0) floatingLabels.splice(i, 1); }
  hudAccum += dt;
  if (hudAccum >= 0.1) { hudAccum = 0; updateHUD(); }
  updateCamera(dt);
  updateTrails(dt);
  if (tutorial.active) updateTutorial(dt);
  checkMatchEnd(dt);
}

/* ========================================================================
   15.2 ESPECTADOR PÓS-ELIMINAÇÃO
   ======================================================================== */
const eliminationSpectate = { active: false, targetId: null, deadAt: 0, bannerTimer: 0, lastHp: -1, lastKills: -1, camBlendUntil: 0 };

/* Sequência de eliminação: impacto (1,2 s) → card (até 3,2 s) → espectador. */
const eliminationFlow = { active: false, startedAt: 0, victimId: null, cardShown: false, deathX: 0, deathY: 0, data: null };

function playEliminationSound() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!countdownAudioCtx) countdownAudioCtx = new AC();
    const ac = countdownAudioCtx;
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    const t0 = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, t0);
    osc.frequency.exponentialRampToValueAtTime(60, t0 + 0.55);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.11, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.7);
    osc.connect(gain); gain.connect(ac.destination);
    osc.start(t0); osc.stop(t0 + 0.75);
  } catch (e) {}
}

function eliminationCauseInfo(data) {
  const cause = data && data.cause;
  if (cause === 'airdrop') return { icon: '📦', title: 'Esmagado pelo Airdrop', sub: 'O céu não estava do seu lado.' };
  if (cause === 'self') return { icon: '💥', title: 'Auto-eliminação', sub: 'A própria bomba cobrou a conta.' };
  if (cause === 'zone') return { icon: '☢️', title: 'Eliminado pela Zona Vermelha', sub: 'A arena fechou antes de você.' };
  return { icon: '💀', title: 'Eliminado por ' + (data && data.killerName ? data.killerName : 'jogador'), sub: 'A arena não perdoa.' };
}

function drawEliminationPortrait(data, info) {
  const cv = document.getElementById('elimKillerPortrait');
  if (!cv || !cv.getContext) return;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, cv.width, cv.height);
  g.fillStyle = 'rgba(30,41,59,0.95)';
  g.fillRect(0, 0, cv.width, cv.height);
  if (data && data.cause === 'player' && data.killerCharacterId && typeof CharacterSkinRenderer !== 'undefined') {
    const skinId = data.killerSkinId || (data.killerCharacterId + '_default');
    const img = CharacterSkinRenderer.get(data.killerCharacterId, skinId);
    if (img) { g.drawImage(img, 3, 1, cv.width - 6, cv.height - 2); return; }
  }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '24px "Segoe UI Emoji", sans-serif';
  g.fillText(info.icon, cv.width / 2, cv.height / 2 + 1);
}

function populateEliminationCard(data) {
  const info = eliminationCauseInfo(data);
  const placement = Number(data && data.placement) || 1;
  const total = Number(data && data.totalPlayers) || fighters.length || 1;
  const setText = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
  setText('elimPlacement', `#${placement} / ${total}`);
  setText('elimCauseTitle', info.title);
  setText('elimCauseSub', info.sub);
  setText('elimKills', String((data && data.kills) || 0));
  setText('elimTime', formatTime(Number(data && data.survivalTime) || 0));
  setText('elimCoins', `+${Math.max(0, Number(data && data.coinsEarned) || 0)}`);
  const rankedEl = document.getElementById('elimRanked');
  if (rankedEl) {
    // Só exibe delta vindo do servidor; nunca calcula pontos no cliente.
    if (match.rankedResult && match.rankedResult.eligible !== false) {
      const delta = Number(match.rankedResult.delta) || 0;
      rankedEl.textContent = delta > 0 ? `+${delta} PTS` : delta === 0 ? '0 PTS' : `${delta} PTS`;
      rankedEl.style.color = delta > 0 ? '#6ee7b7' : delta === 0 ? '#cbd5e1' : '#fca5a5';
      rankedEl.classList.remove('hidden');
    } else {
      rankedEl.classList.add('hidden');
    }
  }
  drawEliminationPortrait(data, info);
  // O botão de reiniciar só existe quando faz sentido (bots, solo, sem espectador).
  syncDeathReplayButtons();
}

function startEliminationSequence(data) {
  if (!data || eliminationSpectate.active || match.ended || match.demoMode) return;
  if (eliminationFlow.active) return;
  const victim = fighters.find(f => f.id === data.victimId) || getHuman();
  eliminationFlow.active = true;
  eliminationFlow.startedAt = performance.now();
  eliminationFlow.victimId = data.victimId || (victim ? victim.id : null);
  eliminationFlow.cardShown = false;
  eliminationFlow.data = data;
  eliminationFlow.deathX = victim ? victim.x : cam.x;
  eliminationFlow.deathY = victim ? victim.y : cam.y;
  // Recompensa parcial realmente creditada (o card mostra o mesmo valor).
  if (data.coinsEarned > 0 && typeof GameState !== 'undefined' && GameState.addCoins) {
    GameState.addCoins(data.coinsEarned);
  }
  document.body.classList.add('elimination-flow');
  if (UI.hud) UI.hud.classList.remove('hidden');
  const card = document.getElementById('eliminationSummary');
  if (card) card.classList.add('hidden');
  triggerShake(11, eliminationFlow.deathX, eliminationFlow.deathY);
  match.hitFlash = Math.max(match.hitFlash || 0, 0.9);
  playEliminationSound();
  spawnParticles(eliminationFlow.deathX, eliminationFlow.deathY, (victim && victim.color) || '#f43f5e', 26, 210, 0.8);
}

function finishEliminationFlow(startSpectator) {
  if (!eliminationFlow.active) return;
  const shouldSpectate = !!startSpectator;
  eliminationFlow.active = false;
  eliminationFlow.data = null;
  document.body.classList.remove('elimination-flow');
  const card = document.getElementById('eliminationSummary');
  if (card) card.classList.add('hidden');
  if (shouldSpectate) {
    startEliminationSpectate();
    if (eliminationSpectate.active) eliminationSpectate.camBlendUntil = performance.now() + 900;
  }
}

function stopEliminationFlow() {
  if (!eliminationFlow.active) return;
  eliminationFlow.active = false;
  eliminationFlow.data = null;
  document.body.classList.remove('elimination-flow');
  const card = document.getElementById('eliminationSummary');
  if (card) card.classList.add('hidden');
}

/* 💀 JOGAR NOVAMENTE depois de morrer (partidas contra bots).
   - Aparece na tela de morte e no modo espectador (canto superior direito).
   - NUNCA interfere em quem só quer assistir: nenhum auto-início, nenhum
     bloqueio da câmera — é apenas mais uma opção de botão.
   - Antes de reiniciar, consolida a colocação da partida no servidor
     (mesma regra do "sair para o lobby"), para o resultado não vazar
     para a próxima partida. */
function canReplayAfterDeath() {
  return !!match.running && !match.ended && !match.demoMode && !match.netRole
    && !net.role && match.mode === 'SOLO' && !spectate.active;
}
function syncDeathReplayButtons() {
  const ok = canReplayAfterDeath();
  const card = document.getElementById('btnElimReplay');
  const spec = document.getElementById('btnSpectateReplay');
  if (card) card.classList.toggle('hidden', !ok);
  if (spec) spec.classList.toggle('hidden', !ok);
}
function deathReplayNow() {
  if (!canReplayAfterDeath()) return;
  SFX.init();
  const go = () => {
    stopEliminationFlow();
    stopEliminationSpectate();
    UI.endModal.classList.add('hidden');
    pendingEventMatch = !!match.eventMode;
    initArena(false, match.mode, match.mapId);
  };
  if (match.rankedResult || match.rankedPending) { go(); return; }
  match.humanRank = match.humanRank || (fighters.filter(f => f.alive).length + 1);
  renderEndRankedLine(false);
  // Espera o servidor responder (até ~1,6 s) — sem isso, o resultado
  // assíncrono cairia por cima da partida nova.
  let waited = 0;
  const t = setInterval(() => {
    waited += 120;
    if (!match.rankedPending || waited >= 1600) { clearInterval(t); go(); }
  }, 120);
}

function updateEliminationFlow() {
  if (!eliminationFlow.active) return;
  const elapsed = performance.now() - eliminationFlow.startedAt;
  if (!eliminationFlow.cardShown && elapsed >= 800) {
    eliminationFlow.cardShown = true;
    populateEliminationCard(eliminationFlow.data);
    const card = document.getElementById('eliminationSummary');
    if (card) card.classList.remove('hidden');
  }
  if (elapsed >= 3200) finishEliminationFlow(true);
}

function visionFighter() {
  if (eliminationSpectate.active) {
    return fighters.find(f => f.id === eliminationSpectate.targetId) || null;
  }
  return getHuman();
}

function spectateCandidates() {
  const h = getHuman();
  return fighters.filter(f => f.alive && !f.downed && f !== h);
}

function firstSpectateTarget() {
  const h = getHuman();
  const list = spectateCandidates();
  if (!list.length) return null;
  const myTeam = h ? h.team : 0;
  if (myTeam) {
    const allies = list.filter(f => f.team === myTeam);
    if (allies.length) return allies[0];
  }
  return list[0];
}

function drawSpectatorPortrait(f, chr, skinId) {
  const cv = document.getElementById('deathPortrait');
  if (!cv || !cv.getContext) return;
  const c = cv.getContext('2d');
  c.clearRect(0, 0, cv.width, cv.height);
  c.fillStyle = 'rgba(30,41,59,0.9)';
  c.fillRect(0, 0, cv.width, cv.height);
  if (f && typeof CharacterSkinRenderer !== 'undefined' && chr) {
    const img = CharacterSkinRenderer.get(chr.id, skinId);
    if (img) { c.drawImage(img, 2, 0, 40, 40); return; }
  }
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = '22px "Segoe UI Emoji", sans-serif';
  c.fillStyle = '#e2e8f0';
  c.fillText(f ? ((chr && chr.emoji) || '🤖') : '💀', 22, 23);
}

function updateSpectateCard() {
  const card = document.getElementById('deathSpectate');
  if (!card || !eliminationSpectate.active) return;
  const f = fighters.find(x => x.id === eliminationSpectate.targetId) || null;
  const nameEl = document.getElementById('deathName');
  const skinEl = document.getElementById('deathSkin');
  const hpEl = document.getElementById('deathHearts');
  const killEl = document.getElementById('deathKills');
  const posEl = document.getElementById('deathPosition');
  const list = spectateCandidates();
  const prev = document.getElementById('btnSpectatePrev');
  const next = document.getElementById('btnSpectateNext');
  if (prev) prev.disabled = list.length < 2;
  if (next) next.disabled = list.length < 2;
  if (!f) {
    if (nameEl) nameEl.textContent = 'Aguardando sobrevivente…';
    if (skinEl) skinEl.textContent = '—';
    drawSpectatorPortrait(null, null, null);
    if (hpEl) hpEl.textContent = '';
    if (killEl) killEl.textContent = '0';
    if (posEl) posEl.textContent = '—';
    return;
  }
  const chr = (typeof fighterCharacter === 'function') ? fighterCharacter(f) : null;
  const skinId = f.cosmeticSkin || ((chr ? chr.id : 'kuro') + '_default');
  const skinDef = (typeof CharacterSkinRenderer !== 'undefined') ? CharacterSkinRenderer.def(chr ? chr.id : 'kuro', skinId) : null;
  if (nameEl) nameEl.textContent = f.name || 'BOT';
  if (skinEl) skinEl.textContent = `${chr ? chr.name : 'HERÓI'} · ${skinDef ? skinDef.name : 'Padrão'}`;
  drawSpectatorPortrait(f, chr, skinId);
  if (hpEl) {
    const hp = Math.max(0, Math.min(f.maxHp, f.hp));
    hpEl.textContent = '❤️'.repeat(hp) + '🖤'.repeat(Math.max(0, f.maxHp - hp));
  }
  if (killEl) killEl.textContent = String(f.kills || 0);
  if (posEl) {
    const idx = list.findIndex(x => x.id === f.id);
    posEl.textContent = idx >= 0
      ? (currentLang === 'en' ? `Camera ${idx + 1} of ${list.length}` : `Câmera ${idx + 1} de ${list.length}`)
      : (currentLang === 'en' ? `${list.length} alive` : `${list.length} vivos`);
  }
}

function setEliminationTarget(f) {
  eliminationSpectate.targetId = f ? f.id : null;
  eliminationSpectate.deadAt = 0;
  updateSpectateCard();
}

function cycleEliminationTarget(dir) {
  const list = spectateCandidates();
  if (!list.length) return;
  let idx = list.findIndex(f => f.id === eliminationSpectate.targetId);
  if (idx < 0) idx = 0;
  else idx = (idx + (dir > 0 ? 1 : list.length - 1)) % list.length;
  setEliminationTarget(list[idx]);
  if (typeof SFX !== 'undefined' && SFX.playBeep) SFX.playBeep();
}

function startEliminationSpectate() {
  if (eliminationSpectate.active || match.demoMode || match.ended) return;
  const h = getHuman();
  if (!h || h.alive || h.downed) return;
  eliminationSpectate.active = true;
  eliminationSpectate.bannerTimer = 2;
  eliminationSpectate.deadAt = 0;
  eliminationSpectate.lastHp = -1;
  eliminationSpectate.lastKills = -1;
  eliminationSpectate.camBlendUntil = performance.now() + 900;
  document.body.classList.remove('elimination-flow');
  document.body.classList.add('spectator-mode');
  if (UI.hud) UI.hud.classList.remove('hidden');
  if (typeof resetJoystick === 'function') resetJoystick();
  const layer = document.getElementById('deathSpectate');
  if (layer) layer.classList.remove('hidden');
  const banner = document.getElementById('deathBanner');
  if (banner) { banner.textContent = '👁️ MODO ESPECTADOR'; banner.classList.remove('hidden'); }
  setEliminationTarget(firstSpectateTarget() || null);
  syncDeathReplayButtons();
  if (typeof SFX !== 'undefined' && SFX.playHit) SFX.playHit();
}

function stopEliminationSpectate() {
  eliminationSpectate.active = false;
  eliminationSpectate.targetId = null;
  eliminationSpectate.bannerTimer = 0;
  eliminationSpectate.deadAt = 0;
  document.body.classList.remove('spectator-mode');
  const layer = document.getElementById('deathSpectate');
  if (layer) layer.classList.add('hidden');
  const banner = document.getElementById('deathBanner');
  if (banner) banner.classList.add('hidden');
}

function updateEliminationSpectate(dt) {
  if (!match.running || match.ended || match.demoMode) {
    stopEliminationFlow();
    if (eliminationSpectate.active) stopEliminationSpectate();
    return;
  }
  // 0–3,2 s: impacto + card de resumo antes de liberar a câmera.
  if (eliminationFlow.active) return;
  const locals = (match.localControls || ['p1']).map(slot => fighterForControl(slot)).filter(Boolean);
  const allOut = locals.length > 0 && locals.every(f => !f.alive && !f.downed);
  if (!eliminationSpectate.active) {
    if (allOut) {
      const h = getHuman();
      const ld = match.lastDeath || {};
      const cause = ld.hazard === 'airdrop' ? 'airdrop' : ld.self ? 'self' : (ld.killer ? 'player' : 'zone');
      startEliminationSequence({
        victimId: h ? h.id : '',
        victimName: h ? h.name : '',
        killerName: ld.killer || '',
        cause,
        placement: match.humanRank || (fighters.filter(f => f.alive).length + 1),
        totalPlayers: match.totalPlayers || fighters.length,
        kills: h ? (h.kills || 0) : 0,
        survivalTime: match.humanSurvived != null ? match.humanSurvived : match.elapsedTime,
        coinsEarned: 0
      });
    }
    return;
  }
  if (eliminationSpectate.bannerTimer > 0) {
    eliminationSpectate.bannerTimer -= dt;
    if (eliminationSpectate.bannerTimer <= 0) {
      const banner = document.getElementById('deathBanner');
      if (banner) banner.classList.add('hidden');
    }
  }
  let target = fighters.find(f => f.id === eliminationSpectate.targetId) || null;
  if (!target || !target.alive || target.downed) {
    eliminationSpectate.deadAt += dt;
    if (eliminationSpectate.deadAt >= 1) {
      setEliminationTarget(firstSpectateTarget() || null);
    }
  } else {
    eliminationSpectate.deadAt = 0;
    const hp = Math.max(0, Math.min(target.maxHp, target.hp));
    const kills = target.kills || 0;
    if (hp !== eliminationSpectate.lastHp || kills !== eliminationSpectate.lastKills) {
      eliminationSpectate.lastHp = hp;
      eliminationSpectate.lastKills = kills;
      updateSpectateCard();
    }
  }
}

function bindEliminationSpectate() {
  const exit = document.getElementById('btnSpectateExit');
  if (exit) exit.addEventListener('click', () => { stopEliminationSpectate(); leaveMatchToLobby(); });
  const watch = document.getElementById('btnElimWatch');
  if (watch) watch.addEventListener('click', () => finishEliminationFlow(true));
  const elimExit = document.getElementById('btnElimExit');
  if (elimExit) elimExit.addEventListener('click', () => { stopEliminationFlow(); stopEliminationSpectate(); leaveMatchToLobby(); });
  // 💀 Reiniciar na hora (bots): na tela de morte e no modo espectador.
  const elimReplay = document.getElementById('btnElimReplay');
  if (elimReplay) elimReplay.addEventListener('click', deathReplayNow);
  const specReplay = document.getElementById('btnSpectateReplay');
  if (specReplay) specReplay.addEventListener('click', deathReplayNow);
  const prev = document.getElementById('btnSpectatePrev');
  const next = document.getElementById('btnSpectateNext');
  if (prev) prev.addEventListener('click', () => cycleEliminationTarget(-1));
  if (next) next.addEventListener('click', () => cycleEliminationTarget(1));
  window.addEventListener('keydown', e => {
    if (!eliminationSpectate.active) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target && e.target.isContentEditable) return;
    if (e.code === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); cycleEliminationTarget(-1); }
    else if (e.code === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); cycleEliminationTarget(1); }
  }, true);
}

function updateCamera(dt) {
  // Câmera responsiva: ~50 ms para centralizar o jogador. Antes eram ~167 ms,
  // o que fazia o mundo "continuar andando" depois de soltar o direcional
  // (parecia que o personagem corria sozinho). -20 ≈ 50 ms de constante.
  const k = 1 - Math.exp(-20 * dt);
  // Impacto da morte: câmera fica presa no ponto exato da queda.
  if (eliminationFlow.active) {
    const kk = 1 - Math.exp(-14 * dt);
    cam.zoom += (1.3 - cam.zoom) * kk;
    cam.x += (eliminationFlow.deathX - cam.x) * kk;
    cam.y += (eliminationFlow.deathY - cam.y) * kk;
    const halfW = viewW / (2 * cam.zoom), halfH = viewH / (2 * cam.zoom);
    cam.x = WORLD_PX > halfW * 2 ? clamp(cam.x, halfW, WORLD_PX - halfW) : WORLD_PX / 2;
    cam.y = WORLD_PX > halfH * 2 ? clamp(cam.y, halfH, WORLD_PX - halfH) : WORLD_PX / 2;
    return;
  }
  if (eliminationSpectate.active) {
    const tf = fighters.find(f => f.id === eliminationSpectate.targetId)
      || fighters.find(f => f.alive && !f.downed)
      || null;
    const want = Math.min(viewW, viewH) < 430 ? 1.12 : 1.26;
    // Transição suave do ponto da morte até o próximo sobrevivente.
    const kk = performance.now() < (eliminationSpectate.camBlendUntil || 0)
      ? (1 - Math.exp(-4 * dt)) : k;
    cam.zoom += (want - cam.zoom) * kk;
    if (tf) {
      cam.x += (tf.x - cam.x) * kk;
      cam.y += (tf.y - cam.y) * kk;
    }
    const halfW = viewW / (2 * cam.zoom), halfH = viewH / (2 * cam.zoom);
    cam.x = WORLD_PX > halfW * 2 ? clamp(cam.x, halfW, WORLD_PX - halfW) : WORLD_PX / 2;
    cam.y = WORLD_PX > halfH * 2 ? clamp(cam.y, halfH, WORLD_PX - halfH) : WORLD_PX / 2;
    return;
  }
  if (spectate.active) {
    if (spectate.cam === 'total') {
      const topPad = 44, bottomPad = 150;
      const areaH = Math.max(200, viewH - topPad - bottomPad);
      const fit = Math.min(viewW, areaH) / WORLD_PX * 0.98;
      const top = topPad + (areaH - WORLD_PX * fit) / 2;
      const targetY = (viewH / 2 - top) / fit;
      cam.zoom += (fit - cam.zoom) * k;
      cam.x += (WORLD_PX / 2 - cam.x) * k;
      cam.y += (targetY - cam.y) * k;
      return;
    }
    const idx = spectate.cam === 'p2' ? 1 : 0;
    const sf = fighters[idx] || fighters[0];
    const want = viewW < 520 ? 1.0 : 1.25;
    cam.zoom += (want - cam.zoom) * k;
    if (sf) { cam.x += (sf.x - cam.x) * k; cam.y += (sf.y - cam.y) * k; }
    return;
  }
  // Nocauteado (2v2/3v3): a câmera acompanha o aliado que pode reviver.
  const downedHuman = getHuman();
  if (downedHuman && downedHuman.downed && !downedHuman.alive) {
    const ally = fighters.find(f => f.alive && !f.downed && f.team === downedHuman.team && f !== downedHuman);
    if (ally) {
      const want = Math.min(viewW, viewH) < 430 ? 1.12 : 1.26;
      cam.zoom += (want - cam.zoom) * k;
      cam.x += (ally.x - cam.x) * k;
      cam.y += (ally.y - cam.y) * k;
      const halfW = viewW / (2 * cam.zoom), halfH = viewH / (2 * cam.zoom);
      cam.x = WORLD_PX > halfW * 2 ? clamp(cam.x, halfW, WORLD_PX - halfW) : WORLD_PX / 2;
      cam.y = WORLD_PX > halfH * 2 ? clamp(cam.y, halfH, WORLD_PX - halfH) : WORLD_PX / 2;
      return;
    }
  }
  if (match.mode === 'DUEL' && !match.demoMode && duel.humanFighter && duel.botFighter) {
    const h = duel.humanFighter, b = duel.botFighter;
    if (h.alive && b.alive) {
      const spanX = Math.abs(h.x - b.x) + TILE_SIZE * 3;
      const spanY = Math.abs(h.y - b.y) + TILE_SIZE * 3;
      const wantZoom = clamp(Math.min(viewW / spanX, viewH / spanY), 0.5, 1.45);
      cam.zoom += (wantZoom - cam.zoom) * k;
      cam.x += ((h.x + b.x) / 2 - cam.x) * k;
      cam.y += ((h.y + b.y) / 2 - cam.y) * k;
      const halfW = viewW / (2 * cam.zoom), halfH = viewH / (2 * cam.zoom);
      cam.x = WORLD_PX > halfW * 2 ? clamp(cam.x, halfW, WORLD_PX - halfW) : WORLD_PX / 2;
      cam.y = WORLD_PX > halfH * 2 ? clamp(cam.y, halfH, WORLD_PX - halfH) : WORLD_PX / 2;
      return;
    }
  }
  const localHumans = fighters.filter(f => f.alive && controlOf(f.device) !== null);
  let tx, ty;
  if (localHumans.length === 1) { tx = localHumans[0].x; ty = localHumans[0].y; }
  else if (localHumans.length > 1) { tx = localHumans.reduce((s, f) => s + f.x, 0) / localHumans.length; ty = localHumans.reduce((s, f) => s + f.y, 0) / localHumans.length; }
  else {
    const alive = fighters.filter(f => f.alive);
    if (alive.length) { tx = alive.reduce((s, f) => s + f.x, 0) / alive.length; ty = alive.reduce((s, f) => s + f.y, 0) / alive.length; }
    else { tx = WORLD_PX / 2; ty = WORLD_PX / 2; }
  }
  const baseZoom = match.mode === 'DUEL'
    ? clamp(Math.min(viewW, viewH) / (16 * TILE_SIZE), 0.72, 2.1)
    : clamp(Math.max(viewW, viewH) / (17 * TILE_SIZE), 0.72, 2.1) * (match.mode === 'LOCAL' ? 0.84 : 1) * (Math.min(viewW, viewH) < 430 ? 0.94 : 1);
  // Fase 2: drama do fim de partida — a câmera fecha quando restam poucos
  // vivos (com o jogador em campo) e dá um "punch" a cada abate dele.
  // Só em modos battle royale: em DUEL/LOCAL a partida já começa com 2 e o
  // zoom dramático anularia o enquadramento desses modos.
  const brMode = match.mode === 'SOLO' || (typeof isOnlineMode === 'function' && isOnlineMode(match.mode));
  const hypeHuman = getHuman();
  const hypeAlive = (match.netRole && match.aliveCount != null) ? match.aliveCount : fighters.filter(f => f.alive).length;
  const dramaZoom = (!match.demoMode && brMode && hypeHuman && hypeHuman.alive)
    ? (hypeAlive <= 2 && hypeAlive >= 1 ? 1.14 : hypeAlive <= 4 ? 1.07 : 1)
    : 1;
  const wantZoom = baseZoom * dramaZoom;
  cam.zoom += (wantZoom - cam.zoom) * k;
  if (match.zoomPunch > 0) {
    cam.zoom *= 1 + 0.055 * match.zoomPunch;
    match.zoomPunch = Math.max(0, match.zoomPunch - dt * 3.2);
  } else if (match.zoomPunch !== 0) {
    match.zoomPunch = 0;
  }
  cam.zoom = Math.min(cam.zoom, 2.3);
  // Segue o lutador local com filtro passa-baixa (sem deadzone: uma zona
  // morta fazia a câmera andar em "degraus" e parecer que tudo tremia).
  cam.x += (tx - cam.x) * k;
  cam.y += (ty - cam.y) * k;
  const halfW = viewW / (2 * cam.zoom), halfH = viewH / (2 * cam.zoom);
  cam.x = WORLD_PX > halfW * 2 ? clamp(cam.x, halfW, WORLD_PX - halfW) : WORLD_PX / 2;
  cam.y = WORLD_PX > halfH * 2 ? clamp(cam.y, halfH, WORLD_PX - halfH) : WORLD_PX / 2;
}
