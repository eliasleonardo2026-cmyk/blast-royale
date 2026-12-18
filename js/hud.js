/* ========================================================================
   13. HUD
   ======================================================================== */
function updateHUD() {
  const human = getHuman();
  if (!human) return;
  UI.hearts.textContent = '❤️'.repeat(Math.max(0, human.hp)) + '🖤'.repeat(Math.max(0, human.maxHp - human.hp));
  const serverTotal = (match.totalPlayers != null) ? match.totalPlayers : fighters.length;
  const serverAlive = (match.aliveCount != null) ? match.aliveCount : aliveCount();
  UI.alive.textContent = `${serverAlive}/${serverTotal}`;
  if (UI.time) {
    const spectating = (typeof eliminationSpectate !== 'undefined' && eliminationSpectate.active);
    const shown = spectating ? match.elapsedTime
      : (human.alive ? match.elapsedTime : (match.humanSurvived != null ? match.humanSurvived : match.elapsedTime));
    UI.time.textContent = formatTime(shown);
  }
  UI.stormTimer.textContent = match.mode === 'TUTORIAL' ? '∞' : `${Math.max(0, Math.ceil(match.stormTimer))}s`;
  if (UI.stormChip) UI.stormChip.style.display = match.mode === 'DUEL' ? 'none' : '';
  UI.kills.textContent = human.kills;
  UI.statBombs.textContent = human.maxBombs;
  UI.statRange.textContent = human.bombRange;
  UI.statSpeed.textContent = human.speedLevel;
  UI.shieldPill.classList.toggle('hidden', !human.shield);
  UI.stealthBadge.classList.toggle('hidden', !human.inBush);
  const hazardChip = UI.hazardChip;
  if (hazardChip) {
    const hz = mapHazard();
    const info = hz ? HAZARD_INFO[hz] : null;
    if (info && match.running) {
      const onLava = hz === 'lava' && human.onHazard === 'lava';
      hazardChip.classList.remove('hidden');
      hazardChip.classList.toggle('hazard-warn', onLava);
      hazardChip.style.color = info.color;
      hazardChip.style.borderColor = info.color;
      const iconEl = UI.hazardIcon;
      const labelEl = UI.hazardText;
      if (iconEl) iconEl.textContent = info.icon;
      if (labelEl) {
        const pt = onLava && info.warnPt ? info.warnPt : info.pt;
        const en = onLava && info.warnEn ? info.warnEn : info.en;
        labelEl.textContent = currentLang === 'en' ? en : pt;
      }
    } else {
      hazardChip.classList.add('hidden');
      hazardChip.classList.remove('hazard-warn');
    }
  }
  const meta = TACTICAL_META[human.tacticalType];
  UI.tacticalIcon.textContent = meta.icon;
  UI.tacticalLabel.textContent = meta.label;
  const ammo = human.tacticalAmmo[human.tacticalType];
  UI.tacticalAmmo.textContent = ammo;
  UI.btnTactical.style.opacity = ammo > 0 ? '1' : '0.55';
  if (UI.btnPower) {
    const chr = (typeof fighterCharacter === 'function') ? fighterCharacter(human) : null;
    const pw = chr && chr.power;
    if (pw) {
      UI.powerIcon.textContent = pw.icon;
      if (UI.powerLabel) UI.powerLabel.textContent = pw.type === 'active' ? 'PODER' : 'PASSIVO';
      if (pw.type === 'active') {
        const pct = (human.powerCooldown > 0 && human.powerCooldownMax > 0)
          ? clamp(1 - human.powerCooldown / human.powerCooldownMax, 0, 1) : 1;
        UI.powerFill.style.height = `${Math.round(pct * 100)}%`;
        UI.powerBadge.textContent = human.powerCooldown > 0 ? Math.ceil(human.powerCooldown) + 's' : 'F';
        UI.btnPower.style.opacity = human.powerCooldown > 0 ? '0.6' : '1';
      } else if (chr.id === 'rex') {
        UI.powerFill.style.height = '100%';
        UI.powerBadge.textContent = `${human.rexBombCounter || 0}/3`;
        UI.btnPower.style.opacity = '1';
      } else if (chr.id === 'volt') {
        UI.powerFill.style.height = human.voltShield ? '100%' : '0%';
        UI.powerBadge.textContent = human.voltShield ? '🛡️' : '0';
        UI.btnPower.style.opacity = human.voltShield ? '1' : '0.55';
      } else if (chr.id === 'clara') {
        UI.powerFill.style.height = '100%';
        UI.powerBadge.textContent = '60%';
        UI.btnPower.style.opacity = '0.85';
      } else if (chr.id === 'brutus') {
        UI.powerFill.style.height = '100%';
        UI.powerBadge.textContent = '2x';
        UI.btnPower.style.opacity = '0.85';
      }
    }
  }
  const dashPct = human.dashCooldown > 0
    ? Math.round(clamp(1 - human.dashCooldown / human.dashCooldownMax, 0, 1) * 100) : 100;
  UI.dashFill.style.height = `${dashPct}%`;
  const bombSlotsFree = Math.max(0, human.maxBombs - human.activeBombs);
  const bombPct = human.maxBombs > 0 ? Math.round((bombSlotsFree / human.maxBombs) * 100) : 100;
  if (UI.bombFill) UI.bombFill.style.height = `${bombPct}%`;
  if (UI.btnBombEl) UI.btnBombEl.style.opacity = bombSlotsFree > 0 ? '1' : '0.6';
  // HUD: mostra "disponíveis/máximo" (ex: 3/3)
  if (UI.statBombs) UI.statBombs.textContent = `${bombSlotsFree}/${human.maxBombs}`;
  const p2 = fighters.find(f => f.device === 'p2');
  const showP2 = !!p2 && (match.mode === 'LOCAL');
  if (UI.hudP2) {
    UI.hudP2.style.display = showP2 ? 'flex' : 'none';
    if (showP2) {
      const p2Free = Math.max(0, p2.maxBombs - p2.activeBombs);
      UI.hudP2Hearts.textContent = '❤️'.repeat(Math.max(0, p2.hp)) + '🖤'.repeat(Math.max(0, p2.maxHp - p2.hp));
      UI.hudP2Bombs.textContent = `${p2Free}/${p2.maxBombs}`;
      UI.hudP2Range.textContent = p2.bombRange;
      const meta2 = TACTICAL_META[p2.tacticalType];
      UI.hudP2Tactical.textContent = `${meta2.icon}${p2.tacticalAmmo[p2.tacticalType]}`;
      UI.hudP2.style.opacity = p2.alive ? '1' : '0.45';
    }
  }
  if (match.mode === 'DUEL') updateDuelHUD();
  updateCombatHype();
}

/* =========================================================================
   FASE 2 — HYPE DE COMBATE
   Anúncios de multi-kill (DOUBLE/TRIPLE/QUAD/RAMPAGE), aviso de FINAL 2 e o
   "punch" de câmera a cada abate do jogador local. É o tempero que faz o
   combate parecer um jogo de verdade.
   ========================================================================= */
function showKillBanner(text, kind = '') {
  const el = document.getElementById('killBanner');
  const txt = document.getElementById('killBannerText');
  if (!el || !txt) return;
  txt.textContent = text;
  el.classList.remove('hidden', 'show', 'final2', 'rampage');
  void el.offsetWidth; // reinicia a animação CSS
  if (kind) el.classList.add(kind);
  el.classList.add('show');
  clearTimeout(showKillBanner._timer);
  showKillBanner._timer = setTimeout(() => el.classList.add('hidden'), 1500);
}

function updateCombatHype() {
  if (match.demoMode || !match.running || match.ended || match.mode === 'TUTORIAL') return;
  const human = getHuman();
  if (!human) return;
  const now = performance.now();
  if (!Array.isArray(match.killChain)) match.killChain = [];
  // ── Multi-kill: abates do jogador local numa janela de 5 s ──
  const kills = Math.max(0, human.kills || 0);
  if (kills > (match.lastKillsSeen || 0)) {
    const gained = kills - (match.lastKillsSeen || 0);
    for (let i = 0; i < gained; i++) match.killChain.push(now);
    match.zoomPunch = 1;
    if (!match.netRole) match.hitStop = Math.max(match.hitStop || 0, 0.07);
    if (typeof haptic === 'function') haptic(24);
  }
  match.lastKillsSeen = kills;
  if (match.killChain.length) match.killChain = match.killChain.filter(t => now - t <= 5000);
  const chain = match.killChain.length;
  // Só anuncia quando a cadeia CRESCE (evita re-anunciar tiers menores
  // quando a janela de 5 s expira e a cadeia decai: RAMPAGE → QUAD → ...).
  if (chain >= 2 && chain > (match.lastAnnouncedChain || 0)) {
    match.lastAnnouncedChain = chain;
    const dict = I18N[currentLang] || I18N.pt;
    const label = chain >= 5 ? (dict.killRampage || 'RAMPAGE!')
      : chain === 4 ? (dict.killQuad || 'QUAD KILL!')
        : chain === 3 ? (dict.killTriple || 'TRIPLE KILL!')
          : (dict.killDouble || 'DOUBLE KILL!');
    showKillBanner('💥 ' + label, chain >= 4 ? 'rampage' : '');
    if (SFX.playKillAnnounce) SFX.playKillAnnounce(chain);
  }
  if (chain < 2 && match.lastAnnouncedChain) match.lastAnnouncedChain = 0;
  // ── FINAL 2: primeira vez que a partida chega a 2 vivos ──
  const aliveNow = (match.netRole && match.aliveCount != null) ? match.aliveCount : fighters.filter(f => f.alive).length;
  if (!match.finalTwoShown && match.lastAliveSeen > 2 && aliveNow <= 2 && aliveNow >= 1 && human.alive) {
    match.finalTwoShown = true;
    const dict = I18N[currentLang] || I18N.pt;
    showKillBanner('⚔️ ' + (dict.finalTwo || 'FINAL 2!'), 'final2');
    if (SFX.playFinalTwo) SFX.playFinalTwo();
  }
  match.lastAliveSeen = aliveNow;
  // 🎵 Trilha dinâmica: com 2–3 vivos a música acelera (reta final) e volta
  // ao normal se a contagem subir (não acontece em BR, mas protege duelos).
  if (!match.demoMode && match.running && !match.ended && (match.mode === 'SOLO' || isOnlineMode(match.mode))) {
    const musicWant = aliveNow <= 3 ? 'final' : 'battle';
    if (MUSIC.current !== musicWant && (MUSIC.current === 'battle' || MUSIC.current === 'final')) {
      MUSIC.play(musicWant);
    }
  }
}

/* ========================================================================
   14. INPUT
   ======================================================================== */
const keys = new Set();
const joystick = { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0 };
let selectedMode = 'SOLO';
let selectedMap = 'NEON';
let pendingEventMatch = false;

const KEYMAP = {
  p1: { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], bomb: ['Space'], dash: ['ShiftLeft'], tactical: ['KeyE'], cycle: ['KeyQ'], power: ['KeyF'] },
  p2: { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], bomb: ['Enter', 'NumpadEnter'], dash: ['ShiftRight'], tactical: ['Period', 'NumpadDecimal'], cycle: ['Comma'], power: ['Slash'] }
};
const DEFAULT_KEYMAP = JSON.parse(JSON.stringify(KEYMAP));
const KEYBIND_ACTIONS = [
  { id: 'up', label: 'Cima' }, { id: 'down', label: 'Baixo' },
  { id: 'left', label: 'Esquerda' }, { id: 'right', label: 'Direita' },
  { id: 'bomb', label: 'Bomba' }, { id: 'dash', label: 'Dash' },
  { id: 'tactical', label: 'Tática' }, { id: 'cycle', label: 'Trocar tática' },
  { id: 'power', label: 'Poder' }
];
let keybindCapture = null;

function keyLabel(code) {
  if (!code) return '—';
  return String(code)
    .replace(/^Key/, '')
    .replace(/^Digit/, '')
    .replace(/^Numpad/, 'Num ')
    .replace('Arrow', '')
    .replace('Left', 'E')
    .replace('Right', 'D')
    .replace('Shift', 'Shift ')
    .replace('Space', 'Espaço')
    .replace('Enter', 'Enter')
    .replace('Period', '.')
    .replace('Comma', ',')
    .replace('Slash', '/');
}
function applySavedKeybinds() {
  const saved = prefs.keybinds;
  if (!saved || typeof saved !== 'object') return;
  ['p1', 'p2'].forEach(slot => {
    if (!saved[slot] || typeof saved[slot] !== 'object') return;
    KEYBIND_ACTIONS.forEach(action => {
      const codes = saved[slot][action.id];
      if (Array.isArray(codes) && codes.length && codes.every(c => typeof c === 'string')) {
        KEYMAP[slot][action.id] = codes.slice(0, 3);
      }
    });
  });
}
function renderKeybindList() {
  const list = document.getElementById('keybindList');
  if (!list) return;
  let html = '';
  ['p1', 'p2'].forEach(slot => {
    html += `<div class="keybind-label" style="padding-top:.25rem">${slot === 'p1' ? 'JOGADOR 1' : 'JOGADOR 2'}</div>`;
    KEYBIND_ACTIONS.forEach(action => {
      const codes = KEYMAP[slot][action.id] || [];
      const keyText = codes.map(keyLabel).join(' / ') || '—';
      html += `<div class="keybind-row"><span class="keybind-label">${action.label}</span><button type="button" class="keybind-key" data-kb-slot="${slot}" data-kb-action="${action.id}">${keyText}</button></div>`;
    });
  });
  list.innerHTML = html;
  list.querySelectorAll('[data-kb-slot]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (keybindCapture) {
        const prev = keybindCapture.btn;
        if (prev) { prev.classList.remove('waiting'); prev.textContent = (KEYMAP[keybindCapture.slot][keybindCapture.action] || []).map(keyLabel).join(' / ') || '—'; }
      }
      keybindCapture = { slot: btn.dataset.kbSlot, action: btn.dataset.kbAction, btn };
      btn.classList.add('waiting');
      btn.textContent = 'Pressione…';
    });
  });
}
function saveKeybindCapture() {
  if (!keybindCapture) return;
  prefs.keybinds = JSON.parse(JSON.stringify(KEYMAP));
  savePrefs({ keybinds: prefs.keybinds });
  keybindCapture = null;
  renderKeybindList();
}
function bindKeybindEditor() {
  applySavedKeybinds();
  const open = document.getElementById('btnKeybinds');
  const modal = document.getElementById('keybindModal');
  const close = () => { if (modal) modal.classList.add('hidden'); keybindCapture = null; renderKeybindList(); };
  if (open) open.addEventListener('click', () => { renderKeybindList(); if (modal) modal.classList.remove('hidden'); });
  const closeBtn = document.getElementById('btnKeybindClose');
  if (closeBtn) closeBtn.addEventListener('click', close);
  const done = document.getElementById('btnKeybindDone');
  if (done) done.addEventListener('click', close);
  const reset = document.getElementById('btnKeybindReset');
  if (reset) reset.addEventListener('click', () => {
    ['p1', 'p2'].forEach(slot => { KEYMAP[slot] = JSON.parse(JSON.stringify(DEFAULT_KEYMAP[slot])); });
    prefs.keybinds = JSON.parse(JSON.stringify(KEYMAP));
    savePrefs({ keybinds: prefs.keybinds });
    renderKeybindList();
    showToast('⌨️ Teclas restauradas ao padrão.');
  });
  window.addEventListener('keydown', e => {
    if (!keybindCapture) return;
    e.preventDefault(); e.stopPropagation();
    if (e.code === 'Escape') {
      const { slot, action } = keybindCapture;
      keybindCapture = null;
      renderKeybindList();
      void slot; void action;
      return;
    }
    const slot = keybindCapture.slot;
    const action = keybindCapture.action;
    KEYMAP[slot][action] = [e.code];
    saveKeybindCapture();
  }, true);
}

const PAD_BUTTONS = [
  { action: 'bomb', btn: 0 }, { action: 'dash', btn: 1 },
  { action: 'tactical', btn: 2 }, { action: 'cycle', btn: 3 }
];

const pads = {
  axes: { p1: { x: 0, y: 0 }, p2: { x: 0, y: 0 } },
  prev: new Map(), startPrev: new Map(),
  connected: { p1: false, p2: false },
  // Mapeia cada slot para o gamepad.index real, para que o jogador 2
  // continue no mesmo controle mesmo se outro aparelho for conectado antes.
  slotIndex: { p1: null, p2: null },
  // Reatribuição de slots é cara (Array.from/Set/sort). Não precisa rodar a
  // cada frame: roda quando um controle conecta/desconecta (evento marca
  // `dirty`) e, na dúvida, no máximo 1x por segundo.
  dirty: true, lastSync: -1e9
};

function padList() {
  if (!navigator.getGamepads) return [];
  return Array.from(navigator.getGamepads()).filter(gp => gp && gp.connected);
}

function padBySlot(slot) {
  if (!navigator.getGamepads) return null;
  const idx = pads.slotIndex[slot];
  if (idx == null) return null;
  const gp = navigator.getGamepads()[idx];
  return gp && gp.connected ? gp : null;
}

// Reatribui os slots usando o index real de cada controle. Slots já
// ocupados são preservados; controles novos entram no primeiro slot livre.
function syncPadAssignments() {
  const list = padList();
  // Limpa o histórico de botões de controles que foram desconectados,
  // para um controle novo com o mesmo index não começar "travado".
  const live = new Set(list.map(gp => gp.index));
  for (const key of pads.prev.keys()) if (!live.has(key)) pads.prev.delete(key);
  for (const key of pads.startPrev.keys()) if (!live.has(key)) pads.startPrev.delete(key);
  const used = new Set();
  for (const slot of ['p1', 'p2']) {
    const idx = pads.slotIndex[slot];
    if (idx != null && list.some(gp => gp.index === idx) && !used.has(idx)) used.add(idx);
    else pads.slotIndex[slot] = null;
  }
  const free = list.filter(gp => !used.has(gp.index)).sort((a, b) => a.index - b.index);
  for (const slot of ['p1', 'p2']) {
    if (pads.slotIndex[slot] == null && free.length) pads.slotIndex[slot] = free.shift().index;
  }
}

function humanAlive() { const h = getHuman(); return !!(h && h.alive && match.running); }

function performAction(f, action) {
  if (!f || !f.alive || !match.running) return;
  if (action === 'bomb') { placeBombPair(f); updateHUD(); }
  else if (action === 'tactical') useTactical(f);
  else if (action === 'cycle') cycleTactical(f);
  else if (action === 'dash') { tryDash(f); updateHUD(); }
  else if (action === 'power') { if (!useCharacterPower(f)) tryDash(f); updateHUD(); }
}

function handleActionInput(slot, f, action) {
  if (!f || !f.alive || !match.running || match.demoMode || match.paused) return;
  if (match.controlsLocked) return;
  SFX.init();
  // Online: TODOS (inclusive quem criou a sala) mandam a ação para o servidor.
  if (match.netRole) { netQueueAction(action); return; }
  performAction(f, action);
}

function readMoveVector(slot) {
  let ix = 0, iy = 0;
  const map = KEYMAP[slot] || KEYMAP.p1;
  if (map.left.some(k => keys.has(k))) ix -= 1;
  if (map.right.some(k => keys.has(k))) ix += 1;
  if (map.up.some(k => keys.has(k))) iy -= 1;
  if (map.down.some(k => keys.has(k))) iy += 1;
  if (slot === 'p1' && joystick.active && Math.hypot(joystick.dx, joystick.dy) > Math.max(0.08, settings.deadzone / 100)) { ix = joystick.dx; iy = joystick.dy; }
  const stick = pads.axes[slot];
  if (stick && Math.hypot(stick.x, stick.y) > Math.max(0.08, settings.deadzone / 100)) { ix = stick.x; iy = stick.y; }
  const len = Math.hypot(ix, iy);
  if (len > 1) { ix /= len; iy /= len; }
  return { x: ix, y: iy };
}

function pollGamepads() {
  // Reatribuir slots a cada frame alocava Set/arrays/sort sem necessidade. Só
  // sincroniza quando algo muda (evento de conexão) ou 1x por segundo.
  const syncNow = performance.now();
  if (pads.dirty || syncNow - pads.lastSync > 1000) { pads.dirty = false; pads.lastSync = syncNow; syncPadAssignments(); }
  const slots = ['p1', 'p2'];
  const dz = Math.max(0.05, (parseInt(settings.deadzone, 10) || 22) / 100);
  let changed = false;
  for (const slot of slots) {
    const pad = padBySlot(slot);
    const nowConnected = !!pad;
    if (pads.connected[slot] !== nowConnected) changed = true;
    pads.connected[slot] = nowConnected;
    if (!pad) { pads.axes[slot].x = 0; pads.axes[slot].y = 0; continue; }
    let ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
    if (Math.hypot(ax, ay) < dz) { ax = 0; ay = 0; }
    const b = pad.buttons;
    if (b[14] && b[14].pressed) ax = -1;
    if (b[15] && b[15].pressed) ax = 1;
    if (b[12] && b[12].pressed) ay = -1;
    if (b[13] && b[13].pressed) ay = 1;
    pads.axes[slot].x = ax; pads.axes[slot].y = ay;
    let mask = 0;
    PAD_BUTTONS.forEach(pb => { if (b[pb.btn] && b[pb.btn].pressed) mask |= (1 << pb.btn); });
    const prev = pads.prev.get(pad.index) || 0;
    pads.prev.set(pad.index, mask);
    if (mask && match.running && !match.demoMode && isLocalControl(slot)) {
      const f = fighterForControl(slot);
      if (f) PAD_BUTTONS.forEach(pb => { const bit = 1 << pb.btn; if ((mask & bit) && !(prev & bit)) handleActionInput(slot, f, pb.action); });
    }
    // Só o controle do jogador 1 abre/fecha o menu, para dois controles
    // não alternarem a pausa ao mesmo tempo.
    if (slot === 'p1') {
      const startDown = !!(b[9] && b[9].pressed);
      const startPrev = pads.startPrev.get(pad.index) || false;
      pads.startPrev.set(pad.index, startDown);
      if (startDown && !startPrev) {
        const pauseOpen = UI.pauseModal && !UI.pauseModal.classList.contains('hidden');
        if (pauseOpen) resumeGame();
        else if (UI.startScreen.classList.contains('hidden')) pauseGame();
      }
    }
  }
  if (changed) updatePadStatus();
}

function updatePadStatus() {
  const el = document.getElementById('padStatus');
  if (!el) return;
  // Em telas de toque a linha de controles só ocupa espaço no lobby.
  if (document.body.classList.contains('is-touch')) {
    el.className = 'hidden';
    el.textContent = '';
    return;
  }
  const dict = I18N[currentLang];
  const count = (pads.connected.p1 ? 1 : 0) + (pads.connected.p2 ? 1 : 0);
  if (!count) { el.className = 'hidden'; el.textContent = ''; return; }
  el.className = 'flex items-center justify-center gap-1.5 text-[10px] font-bold text-cyan-300 bg-cyan-500/10 border border-cyan-500/40 rounded-xl px-2 py-1';
  el.textContent = `🎮 ${count > 1 ? dict.padTwo : dict.padOne}`;
}

