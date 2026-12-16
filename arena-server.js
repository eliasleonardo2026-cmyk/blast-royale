'use strict';

/* ============================================================================
   SIMULADOR AUTORITATIVO DO ONLINE (lado servidor)
   ----------------------------------------------------------------------------
   O navegador do host só gera o mapa (grid) e o elenco inicial; a partir daí
   quem simula movimento, bombas, explosões, caixas, power-ups, dano, zona e
   fim de partida é este módulo. Os clientes mandam input e recebem snapshots
   no MESMO formato que o antigo host enviava (`t:'s'`), então o renderizador
   existente continua funcionando sem reescrever o motor gráfico.
   ========================================================================== */

const TILE = 48;
const PLAYER_RADIUS = 14.5;
const CELL = { FLOOR: 0, CRUSHED: 1, PILLAR: 2, CRATE: 3, BUSH: 4, AIRDROP_CRATE: 5 };
const DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]];
const TACTICAL_ORDER = ['SHOCK', 'CRYO', 'C4', 'SMOKE'];
const POWERUP_KEYS = ['BOMB', 'RANGE', 'SPEED', 'KICK', 'SHIELD', 'SHOCK', 'CRYO', 'C4', 'SMOKE', 'DOUBLE', 'GOLD'];
const SMOKE_RADIUS = 1.85 * TILE;
const SMOKE_DURATION = 5;

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

function tileHash(c, r) {
  let h = (c * 374761393 + r * 668265263) ^ 0x5bf03635;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
  return arr;
}

function round1(n) { return Math.round((Number(n) || 0) * 10) / 10; }
function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }

function createArena(init) {
  init = init || {};
  const size = clamp(Number(init.size) || 0, 9, 64) || 35;
  const world = size * TILE;
  const mid = (size - 1) / 2;
  const maxRing = Math.ceil(size / 2);

  const srcGrid = Array.isArray(init.grid) ? init.grid : null;
  if (!srcGrid || srcGrid.length !== size) throw new Error('invalid-grid');
  const grid = srcGrid.map(row => (Array.isArray(row) ? row.slice(0, size) : []));
  for (const row of grid) while (row.length < size) row.push(CELL.FLOOR);

  const safeSet = new Set(Array.isArray(init.safe) ? init.safe : []);

  const st = {
    size, world, mid, maxRing,
    grid,
    rev: Number(init.rv) || 0,
    mapId: String(init.map || 'NEON'),
    mode: String(init.mode || 'ONLINE'),
    hazard: String(init.hz || ''),
    teamMode: !!init.tm,
    portals: Array.isArray(init.portals) ? init.portals.map(p => ({ ...p })) : [],
    fighters: [],
    bombs: [],
    explosions: [],
    powerups: [],
    smokeZones: [],
    cryoTiles: new Map(),
    safeRing: clamp(Number(init.sr) || 0, 0, maxRing),
    stormInterval: Number(init.si) || 21,
    stormTimer: Number(init.st) || 35,
    stormTick: 0,
    stormWarning: false,
    totalCollapse: false,
    collapseAt: 150,
    timeLimit: 210,
    warningDuration: Number(init.wd) || 4.5,
    airdropTimer: Number(init.at) || 9,
    activeAirdrop: null,
    elapsed: 0,
    ended: false,
    winner: 0,
    gridRev: 0,
    lastGridSent: -1,
    bombSeq: 0,
    explosionSeq: 0,
    feedSeq: 0,
    feed: [],
    feedSent: 0,
    pickupSeq: 0,
    pickups: [],
    pickupSent: 0,
    eliminationSeq: 0,
    eliminations: [],
    eliminationSent: 0
  };

  (Array.isArray(init.fighters) ? init.fighters : []).forEach((d, idx) => {
    const dev = String(d.dev || d.d || ('p' + (idx + 1)));
    const ammo = Array.isArray(d.ta) ? d.ta : [];
    const f = {
      id: String(d.i || ('F_' + idx)),
      device: dev,
      name: String(d.n || ('Jogador ' + (idx + 1))).slice(0, 16),
      color: d.c || '#38bdf8',
      visor: d.v || '#e0f2fe',
      team: Number(d.tm) || (idx < Math.floor(size / 2) ? 1 : 2),
      x: Number(d.x) || world / 2,
      y: Number(d.y) || world / 2,
      hp: Number(d.hp != null ? d.hp : d.mhp) || 2,
      maxHp: Number(d.mhp) || 2,
      alive: true,
      downed: false, reviveTimer: 0, reviveBar: 0,
      dying: false, dyingTime: 0, eliminated: false,
      kills: 0,
      shield: !!d.sh,
      canKick: !!d.ck,
      inBush: false,
      maxBombs: clamp(Number(d.mb) || 3, 1, 6),
      activeBombs: 0,
      bombRange: clamp(Number(d.br) || 2, 1, 7),
      speedLevel: clamp(Number(d.sl) || 1, 1, 5),
      tacticalType: TACTICAL_ORDER.includes(d.tt) ? d.tt : 'SHOCK',
      tacticalAmmo: {
        SHOCK: clamp(Number(ammo[0]) || 0, 0, 9),
        CRYO: clamp(Number(ammo[1]) || 0, 0, 9),
        C4: clamp(Number(ammo[2]) || 0, 0, 9),
        SMOKE: clamp(Number(ammo[3]) || 0, 0, 3)
      },
      invulnTimer: 0,
      invulnerableUntil: 0,
      facingAngle: 0,
      slideX: 0, slideY: 0,
      kbX: 0, kbY: 0,
      dashTimer: 0, dashCooldown: 0, dashCooldownMax: 0,
      dashDirX: 0, dashDirY: 1, dashCount: 0, dashChargeLevel: 0,
      portalCooldown: 0.8,
      lavaTime: 0,
      inputX: 0, inputY: 0,
      lastInput: 0,
      actions: [],
      cosmeticSkin: d.cs || null,
      trailId: d.tr || 'none',
      explosionSkin: d.xs || 'classic',
      bombSkinId: d.bs || 'classic',
      avatar: d.av || '',
      characterId: String(d.cid || (d.i ? d.i.slice(0,2).replace(/[^a-z]/g,'') : 'kuro')).slice(0, 12),
      // Poderes específicos
      phantomTimer: 0,          // Kuro — Passo Fantasma (ativa atravessar bombas)
      voltShieldUp: String(d.cid || '') === 'volt', // Volt — Blindagem (só o Volt)
      rexBombCounter: 0,        // Rex — Bomba Pesada (a cada 3)
      flashyDashTimer: 0,       // Flashy — Arrancada (dash ativo)
      brutusKick: 0,            // Brutus — Chute Canhão (multiplicador)
      powerCooldown: 0,         // recarga do poder ativo (Kuro 15 s / Flashy 12 s)
      powerCooldownMax: 0,
      doubleBombs: 0,           // cargas de Bomba Dupla
      shieldPoof: 0,
      isBot: /^bot/.test(String(dev || '')),
      botThink: Math.random() * 0.15, botBombCd: 0.8 + Math.random() * 1.5, botGoal: null, botFleeing: false, botFleeUntil: 0,
      botNearTime: 0, botIdleTime: 0, botLastX: 0, botLastY: 0, botLastBombAt: 0,
      botEscape: null, botTrap: false, botSmokeCd: 0, botPanicUntil: 0,
      tieSeed: Math.random(),
      reviveFrom: null          // Clara — revive de quem
    };
    if (f.characterId === 'brutus') f.canKick = true;
    if (f.characterId === 'volt') f.voltShieldUp = true;
    st.fighters.push(f);
  });

  if (!st.fighters.length) throw new Error('no-fighters');

  function inBounds(c, r) { return c >= 0 && r >= 0 && c < st.size && r < st.size; }
  function worldToGrid(x, y) { return { c: Math.floor(x / TILE), r: Math.floor(y / TILE) }; }
  function center(c, r) { return { x: (c + 0.5) * TILE, y: (r + 0.5) * TILE }; }
  function fighterByDevice(dev) { return st.fighters.find(f => f.device === dev) || null; }
  function fighterByIndex(i) { return fighterByDevice('p' + (Number(i) + 1)); }

  function circleOverlapsTile(x, y, c, r, radius) {
    const minX = c * TILE, minY = r * TILE;
    const nx = clamp(x, minX, minX + TILE);
    const ny = clamp(y, minY, minY + TILE);
    const dx = x - nx, dy = y - ny;
    return dx * dx + dy * dy < radius * radius;
  }

  function walkable(c, r, f) {
    if (!inBounds(c, r)) return false;
    const t = st.grid[r][c];
    if (t !== CELL.FLOOR && t !== CELL.BUSH) return false;
    for (const b of st.bombs) {
      if (b.exploded) continue;
      // Kuro — Passo Fantasma: atravessa bombas sem ser bloqueado
      if (f && f.phantomTimer > 0) continue;
      if (b.c === c && b.r === r && !(f && b.pass.has(f.id))) return false;
    }
    return true;
  }

  function canOccupy(x, y, radius, f) {
    const minC = Math.floor((x - radius) / TILE);
    const maxC = Math.floor((x + radius) / TILE);
    const minR = Math.floor((y - radius) / TILE);
    const maxR = Math.floor((y + radius) / TILE);
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) if (!walkable(c, r, f)) return false;
    }
    return true;
  }

  function hazardFloor() { return st.hazard; }

  function hazardCellType(c, r) {
    const hz = st.hazard;
    if (hz !== 'lava' && hz !== 'water') return null;
    if (!inBounds(c, r)) return null;
    if (c <= 0 || r <= 0 || c >= st.size - 1 || r >= st.size - 1) return null;
    if (st.grid[r][c] !== CELL.FLOOR) return null;
    if (safeSet.has(c + ',' + r)) return null;
    const cc = st.size <= 15 ? Math.min(c, st.size - 1 - c) : c;
    const rr = st.size <= 15 ? Math.min(r, st.size - 1 - r) : r;
    const h = tileHash(cc + 17, rr + 31);
    if (hz === 'lava') return h < 0.045 ? 'lava' : null;
    return h < 0.07 ? 'water' : null;
  }

  function feedEvent(killer, victim, mode) {
    st.feedSeq++;
    st.feed.push({
      sq: st.feedSeq,
      k: killer ? killer.name : '',
      kc: killer ? killer.color : '',
      v: victim ? victim.name : '',
      vc: victim ? victim.color : '',
      m: mode || 'pvp'
    });
    if (st.feed.length > 60) st.feed.shift();
  }

  function queuePickup(f, type) {
    st.pickupSeq++;
    st.pickups.push({
      sq: st.pickupSeq, ty: type,
      x: round1(f.x), y: round1(f.y), d: f.device
    });
    if (st.pickups.length > 80) st.pickups.shift();
  }

  function dropPowerups(victim) {
    const drops = [];
    // Base de fábrica: 3 bombas, 2 de alcance, 1 de velocidade. Só dropa o que
    // o jogador GANHOU acima disso (antes a bomba usava base 1 → 2 de graça).
    for (let i = 3; i < victim.maxBombs; i++) drops.push('BOMB');
    for (let i = 2; i < victim.bombRange; i++) drops.push('RANGE');
    for (let i = 1; i < victim.speedLevel; i++) drops.push('SPEED');
    if (victim.canKick) drops.push('KICK');
    if (victim.shield) drops.push('SHIELD');
    TACTICAL_ORDER.forEach(t => {
      const n = Math.min(2, victim.tacticalAmmo[t] || 0);
      for (let i = 0; i < n; i++) drops.push(t);
    });
    shuffle(drops).slice(0, 6).forEach(type => {
      const ang = Math.random() * Math.PI * 2;
      const d = 10 + Math.random() * 18;
      st.powerups.push({
        type,
        x: clamp(victim.x + Math.cos(ang) * d, TILE, world - TILE),
        y: clamp(victim.y + Math.sin(ang) * d, TILE, world - TILE),
        bobPhase: Math.random() * 6
      });
    });
  }

  function eliminate(victim, killer, cause) {
    if (!victim || victim.eliminated) return;
    const normalizedCause = (cause === 'airdrop') ? 'airdrop'
      : (killer && killer === victim) ? 'self'
      : (killer ? 'player' : 'zone');
    victim.eliminated = true;
    victim.alive = false;
    victim.hp = 0;
    // Colocação segura: conta quem CONTINUA vivo depois da morte.
    // Se sobrou 1 vivo, placement = 1 + 1 = 2 (nunca 9+ por engano).
    const aliveAfterDeath = st.fighters.filter(f => f.alive).length;
    const placement = aliveAfterDeath + 1;
    victim.downed = false;
    victim.reviveTimer = 0;
    victim.reviveBar = 0;
    victim.dying = true;
    victim.dyingTime = 1.5;
    victim.inputX = 0; victim.inputY = 0;
    victim.kbX = 0; victim.kbY = 0;
    dropPowerups(victim);
    // Evento completo de eliminação (para o card/resumo no cliente).
    st.eliminationSeq++;
    st.eliminations.push({
      sq: st.eliminationSeq,
      victimId: victim.id,
      victimName: victim.name,
      killerName: killer && killer !== victim ? killer.name : '',
      killerCharacterId: killer ? (killer.characterId || '') : '',
      killerSkinId: killer ? (killer.cosmeticSkin || '') : '',
      killerColor: killer ? (killer.color || '') : '',
      killerAvatar: killer ? (killer.avatar || '') : '',
      cause: normalizedCause,
      placement,
      totalPlayers: st.fighters.length,
      kills: victim.kills || 0,
      survivalTime: Math.round(st.elapsed * 10) / 10,
      coinsEarned: Math.max(0, Math.min(40, (placement <= 3 ? 15 : placement <= 8 ? 8 : 3) + (victim.kills || 0) * 2))
    });
    if (st.eliminations.length > 40) st.eliminations.shift();
    if (cause === 'lava') feedEvent(null, victim, 'lava');
    else if (cause === 'storm') feedEvent(null, victim, 'storm');
    else if (cause === 'airdrop') feedEvent(null, victim, 'airdrop');
    else if (killer && killer !== victim) { killer.kills++; feedEvent(killer, victim, 'pvp'); }
    else if (killer === victim) feedEvent(null, victim, 'self');
    else feedEvent(null, victim, cause || 'storm');
  }

  function damageFighter(f, amount, killer, cause) {
    if (!f.alive || f.invulnTimer > 0 || amount <= 0) return;
    if (f.invulnerableUntil && st.elapsed < f.invulnerableUntil) return;
    if (killer && killer !== f && f.team !== 0 && killer.team === f.team) return;
    // Escudo (item) e Blindagem do Volt: absorvem 100% do dano, quebram com
    // efeito e concedem 1,5 s de invulnerabilidade para os frames seguintes da
    // MESMA explosão não atravessarem o escudo já quebrado.
    if ((f.shield || f.voltShieldUp) && amount > 0 && killer !== f && cause !== 'storm' && cause !== 'lava' && cause !== 'airdrop') {
      if (f.voltShieldUp) { f.voltShieldUp = false; f.voltShieldPoof = 0.5; }
      if (f.shield) f.shield = false;
      f.shieldPoof = 0.5;
      f.invulnTimer = Math.max(f.invulnTimer, 1.5);
      f.invulnerableUntil = st.elapsed + 1.5;
      return;
    }
    f.hp -= amount;
    if (f.hp > 0) { f.invulnTimer = 2; return; }
    f.hp = 0;
    f.alive = false;
    // NOCAUTE em modo time: se o time ainda tem alguém de pé, o jogador cai
    // por 6 s em vez de morrer. Se não houver aliado vivo, elimina normal.
    if (st.teamMode) {
      const allyAlive = st.fighters.some(o => o !== f && o.team === f.team && o.alive && !o.downed);
      if (allyAlive) { f.downed = true; f.reviveTimer = 6; f.reviveBar = 0; f.hp = 0; f.alive = false; return; }
    }
    eliminate(f, killer, cause);
  }

  function damageInCells(cells, owner, amount) {
    const set = new Set(cells.map(c => c.c + ',' + c.r));
    for (const f of st.fighters) {
      if (!f.alive) continue;
      const g = worldToGrid(f.x, f.y);
      if (set.has(g.c + ',' + g.r)) damageFighter(f, amount, owner);
    }
  }

  function destroyCrate(c, r, isAirdrop) {
    st.grid[r][c] = CELL.FLOOR;
    st.gridRev++;
    const wx = (c + 0.5) * TILE, wy = (r + 0.5) * TILE;
    if (isAirdrop) {
      const pool = ['SHIELD', 'RANGE', 'BOMB', 'KICK', 'SHOCK', 'CRYO', 'C4', 'SMOKE', 'DOUBLE'];
      for (let i = 0; i < 3; i++) {
        const type = pool[(i + Math.floor(Math.random() * pool.length)) % pool.length];
        const ang = (i / 3) * Math.PI * 2;
        st.powerups.push({ type, x: wx + Math.cos(ang) * 18, y: wy + Math.sin(ang) * 18, bobPhase: Math.random() * 6 });
      }
      return;
    }
    if (Math.random() < 0.55) {
      const roll = Math.random();
      let type = 'BOMB';
      if (roll < 0.22) type = 'BOMB';
      else if (roll < 0.42) type = 'RANGE';
      else if (roll < 0.58) type = 'SPEED';
      else if (roll < 0.68) type = 'KICK';
      else if (roll < 0.78) type = 'SHIELD';
      else if (roll < 0.84) type = 'SHOCK';
      else if (roll < 0.89) type = 'CRYO';
      else if (roll < 0.94) type = 'SMOKE';
      else if (roll < 0.97) type = 'DOUBLE';
      else type = 'C4';
      st.powerups.push({ type, x: wx, y: wy, bobPhase: Math.random() * 6 });
    }
  }

  function crossCells(bomb, isHeavy) {
    const bc = Math.floor(bomb.x / TILE), br = Math.floor(bomb.y / TILE);
    const cells = [{ c: bc, r: br }];
    for (const [dx, dy] of DIRS) {
      for (let i = 1; i <= bomb.range; i++) {
        const c = bc + dx * i, r = br + dy * i;
        if (!inBounds(c, r)) break;
        const t = st.grid[r][c];
        if (t === CELL.CRUSHED || t === CELL.PILLAR) break;
        if (t === CELL.CRATE || t === CELL.AIRDROP_CRATE) {
          // Rex — Bomba Pesada: atravessa a primeira caixa sem parar
          if (isHeavy && i === 1) { destroyCrate(c, r, t === CELL.AIRDROP_CRATE); cells.push({ c, r }); continue; }
          destroyCrate(c, r, t === CELL.AIRDROP_CRATE);
          cells.push({ c, r });
          break;
        }
        cells.push({ c, r });
      }
    }
    return cells;
  }

  function explodeBomb(bomb) {
    if (bomb.exploded) return;
    bomb.exploded = true;
    const owner = st.fighters.find(f => f.id === bomb.ownerId) || null;
    if (owner && bomb.type === 'NORMAL') owner.activeBombs = Math.max(0, owner.activeBombs - 1);

    if (bomb.type === 'SHOCK') {
      const radiusPx = 1.6 * TILE;
      st.explosions.push({
        id: ++st.explosionSeq, type: 'shock', x: bomb.x, y: bomb.y,
        radius: radiusPx, cells: [], color: '#fbbf24', center: '#fef3c7',
        timer: 0.55, maxTimer: 0.55
      });
      for (const f of st.fighters) {
        if (!f.alive) continue;
        if (owner && f !== owner && f.team !== 0 && f.team === owner.team) continue;
        const dx = f.x - bomb.x, dy = f.y - bomb.y;
        const d = Math.hypot(dx, dy);
        if (d > radiusPx || d < 0.001) continue;
        const push = (1 - d / radiusPx) * 560;
        f.kbX += (dx / d) * push;
        f.kbY += (dy / d) * push;
        damageFighter(f, 1, owner);
      }
      for (const b of st.bombs) {
        if (b === bomb || b.exploded) continue;
        const dx = b.x - bomb.x, dy = b.y - bomb.y;
        const d = Math.hypot(dx, dy);
        if (d > radiusPx || d < 0.001) continue;
        const push = (1 - d / radiusPx) * 460;
        b.vx += (dx / d) * push;
        b.vy += (dy / d) * push;
        b.pass.clear();
      }
      return;
    }

    if (bomb.type === 'SMOKE') {
      st.smokeZones.push({
        id: ++st.explosionSeq, x: bomb.x, y: bomb.y,
        radius: SMOKE_RADIUS, until: st.elapsed + SMOKE_DURATION,
        ownerId: bomb.ownerId || '', teamId: bomb.teamId || 0
      });
      if (st.smokeZones.length > 24) st.smokeZones.shift();
      st.explosions.push({
        id: ++st.explosionSeq, type: 'smoke', x: bomb.x, y: bomb.y,
        radius: SMOKE_RADIUS, cells: [], color: '#cbd5e1', center: '#f8fafc',
        timer: 0.5, maxTimer: 0.5
      });
      return;
    }

    if (bomb.type === 'CRYO') {
      const bc = Math.floor(bomb.x / TILE), br = Math.floor(bomb.y / TILE);
      const cells = [{ c: bc, r: br }];
      for (const [dx, dy] of DIRS) {
        for (let i = 1; i <= bomb.range; i++) {
          const c = bc + dx * i, r = br + dy * i;
          if (!inBounds(c, r)) break;
          const t = st.grid[r][c];
          if (t === CELL.CRUSHED || t === CELL.PILLAR || t === CELL.CRATE || t === CELL.AIRDROP_CRATE) break;
          cells.push({ c, r });
        }
      }
      for (const cell of cells) st.cryoTiles.set(cell.c + ',' + cell.r, 7);
      st.explosions.push({
        id: ++st.explosionSeq, type: 'cryo', x: bomb.x, y: bomb.y,
        cells, color: '#67e8f9', center: '#ecfeff', timer: 0.6, maxTimer: 0.6
      });
      damageInCells(cells, owner, 1);
      return;
    }

    const cells = crossCells(bomb, bomb.isHeavy);
    st.explosions.push({
      id: ++st.explosionSeq, type: 'cross', x: bomb.x, y: bomb.y,
      cells, color: bomb.type === 'C4' ? '#fb7185' : '#fb923c',
      center: '#fef3c7', timer: 0.45, maxTimer: 0.45
    });
    damageInCells(cells, owner, bomb.type === 'C4' ? 2 : 1);
    // Explosões queimam moitas.
    for (const cell of cells) {
      if (!inBounds(cell.c, cell.r)) continue;
      if (st.grid[cell.r][cell.c] === CELL.BUSH) { st.grid[cell.r][cell.c] = CELL.FLOOR; st.gridRev++; }
    }
    for (const o of st.bombs) {
      if (o === bomb || o.exploded) continue;
      if (cells.some(cell => cell.c === o.c && cell.r === o.r)) {
        o.fuse = 0.02;
        o.chainedFrom = owner;
      }
    }
  }

  function placeBomb(f, type, at, freeSlot) {
    if (!f.alive || st.bombs.length > 70) return null;
    const g = at || worldToGrid(f.x, f.y);
    if (!inBounds(g.c, g.r)) return null;
    const tile = st.grid[g.r][g.c];
    if (tile !== CELL.FLOOR && tile !== CELL.BUSH) return null;
    if (st.bombs.some(b => !b.exploded && b.c === g.c && b.r === g.r)) return null;
    if (type === 'NORMAL' && !freeSlot && f.activeBombs >= f.maxBombs) return null;
    // Rex — Bomba Pesada: a cada 3 plantações a bomba fica reforçada
    let heavy = false;
    if (type === 'NORMAL' && f.characterId === 'rex') {
      f.rexBombCounter = (f.rexBombCounter || 0) + 1;
      heavy = f.rexBombCounter >= 3;
      if (heavy) f.rexBombCounter = 0;
    }
    const bomb = {
      id: 'B_' + (++st.bombSeq), type,
      x: (g.c + 0.5) * TILE, y: (g.r + 0.5) * TILE,
      c: g.c, r: g.r, ownerId: f.id, teamId: f.team, range: f.bombRange,
      fuse: type === 'SHOCK' ? 1.35 : type === 'SMOKE' ? 0.85 : type === 'CRYO' ? 1.15 : type === 'C4' ? 30 : 2.35,
      vx: 0, vy: 0, exploded: false, seed: Math.random() * 10,
      pass: new Set(), blastId: f.explosionSkin || 'classic',
      skinId: f.bombSkinId || 'classic',
      isHeavy: heavy, ownerChar: f.characterId
    };
    st.bombs.push(bomb);
    updateBombPass(bomb);
    if (type === 'NORMAL') f.activeBombs++;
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
    const at = { c: g.c + dc, r: g.r + dr };
    const second = placeBomb(f, 'NORMAL', at, true);
    if (second) f.doubleBombs--;
  }

  function useTactical(f) {
    if (!f.alive) return;
    const type = f.tacticalType;
    if (type === 'C4') {
      const live = st.bombs.filter(b => !b.exploded && b.type === 'C4' && b.ownerId === f.id);
      if (live.length) { live.forEach(b => { b.fuse = 0.01; }); return; }
    }
    if ((f.tacticalAmmo[type] || 0) <= 0) return;
    const bomb = placeBomb(f, type);
    if (!bomb) return;
    f.tacticalAmmo[type]--;
  }

  function cycleTactical(f) {
    const idx = TACTICAL_ORDER.indexOf(f.tacticalType);
    f.tacticalType = TACTICAL_ORDER[(idx + 1) % TACTICAL_ORDER.length];
  }

  function doDash(f) {
    let dx = f.inputX, dy = f.inputY;
    const len = Math.hypot(dx, dy);
    if (len < 0.15) { dx = Math.cos(f.facingAngle); dy = Math.sin(f.facingAngle); }
    else { dx /= len; dy /= len; }
    f.dashDirX = dx; f.dashDirY = dy;
    f.dashTimer = 0.16;
    f.dashCooldownMax = f.dashCount > 0 ? 1 : 5 * ++f.dashChargeLevel;
    f.dashCooldown = f.dashCooldownMax;
    f.invulnTimer = Math.max(f.invulnTimer, 0.3);
  }

  function tryDash(f) {
    if (!f.alive || f.dashCooldown > 0) return;
    f.dashCount = f.dashCount > 0 ? 0 : 1;
    doDash(f);
  }

  function applyPowerup(f, type) {
    if (type === 'BOMB') f.maxBombs = Math.min(6, f.maxBombs + 1);
    else if (type === 'RANGE') f.bombRange = Math.min(7, f.bombRange + 1);
    else if (type === 'SPEED') f.speedLevel = Math.min(5, f.speedLevel + 1);
    else if (type === 'KICK') f.canKick = true;
    else if (type === 'SHIELD') f.shield = true;
    else if (type === 'SHOCK' || type === 'CRYO' || type === 'C4') {
      f.tacticalAmmo[type] = Math.min(9, (f.tacticalAmmo[type] || 0) + 2);
    }
    else if (type === 'SMOKE') {
      f.tacticalAmmo.SMOKE = Math.min(3, (f.tacticalAmmo.SMOKE || 0) + 1);
    }
    else if (type === 'DOUBLE') {
      f.doubleBombs = Math.min(3, (f.doubleBombs || 0) + 1);
    }
  }

  function updateBombPass(b) {
    if (b.exploded) return;
    b.pass = new Set();
    const owner = st.fighters.find(f => f.id === b.ownerId);
    if (owner && owner.alive) b.pass.add(owner.id);
    for (const f of st.fighters) {
      if (!f.alive) continue;
      const fc = Math.floor(f.x / TILE), fr = Math.floor(f.y / TILE);
      if ((fc === b.c && fr === b.r) || circleOverlapsTile(f.x, f.y, b.c, b.r, PLAYER_RADIUS + 1.5)) {
        b.pass.add(f.id);
      }
    }
  }

  /* ========================= IA DOS BOTS (SERVIDOR) =========================
     Bots preenchem assentos vazios de salas online. Pensam a cada ~0,2 s:
     fogem de explosões, caçam o inimigo mais próximo, quebram caixas e plantam
     bomba quando têm rota de fuga. Movimento usa o mesmo input autoritativo. */
  function botBlastCells(c, r, range, isHeavy) {
    const cells = [{ c, r }];
    for (const [dx, dy] of DIRS) {
      for (let i = 1; i <= range; i++) {
        const nc = c + dx * i, nr = r + dy * i;
        if (!inBounds(nc, nr)) break;
        const t = st.grid[nr][nc];
        if (t === CELL.CRUSHED || t === CELL.PILLAR) break;
        cells.push({ c: nc, r: nr });
        if (t === CELL.CRATE || t === CELL.AIRDROP_CRATE) break;
      }
    }
    return cells;
  }

  function botThreatCells() {
    const set = new Set();
    // Bombas + reações em cadeia (até 3 elos).
    let frontier = st.bombs.filter(b => !b.exploded);
    const processed = new Set();
    for (let pass = 0; pass < 3 && frontier.length; pass++) {
      const next = [];
      for (const b of frontier) {
        if (processed.has(b)) continue;
        processed.add(b);
        for (const cell of botBlastCells(b.c, b.r, b.range, b.isHeavy)) {
          set.add(cell.c + ',' + cell.r);
          const chained = st.bombs.find(o => !o.exploded && o !== b && o.c === cell.c && o.r === cell.r);
          if (chained && !processed.has(chained)) next.push(chained);
        }
      }
      frontier = next;
    }
    // Airdrop a caminho: área de esmagamento 0,85 tile.
    if (st.activeAirdrop && !st.activeAirdrop.landed) {
      const ad = st.activeAirdrop;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (inBounds(ad.c + dc, ad.r + dr)) set.add((ad.c + dc) + ',' + (ad.r + dr));
        }
      }
    }
    // Zona vermelha: tudo fora do anel é letal.
    if (st.safeRing > 0) {
      const lo = st.safeRing, hi = st.size - 1 - st.safeRing;
      for (let r = 0; r < st.size; r++) {
        for (let c = 0; c < st.size; c++) {
          if (c < lo || c > hi || r < lo || r > hi) set.add(c + ',' + r);
        }
      }
    }
    return set;
  }

  function botTrapScore(target, g, threats) {
    if (!target) return 9;
    const tg = worldToGrid(target.x, target.y);
    const blast = new Set(botBlastCells(g.c, g.r, 2, false).map(c => c.c + ',' + c.r));
    let exits = 0;
    for (const [dx, dy] of DIRS) {
      const c = tg.c + dx, r = tg.r + dy;
      const key = c + ',' + r;
      if (!walkable(c, r, null)) continue;
      if (blast.has(key) || threats.has(key)) continue;
      exits++;
    }
    return exits;
  }

  function botFindKick(f, target) {
    if (!f.canKick || !target) return null;
    for (const b of st.bombs) {
      if (b.exploded) continue;
      if (b.ownerId === f.id) continue;      // nunca volta para a própria bomba
      if ((b.fuse || 0) < 1.1) continue;     // sem tempo hábil: prioriza fugir
      const dx = b.x - f.x, dy = b.y - f.y;
      const dist = Math.hypot(dx, dy);
      if (dist > TILE * 3.2 || dist < 1) continue;
      const alignedX = Math.abs(dy) < TILE * 0.6;
      const alignedY = Math.abs(dx) < TILE * 0.6;
      if (!alignedX && !alignedY) continue;
      // O próprio corpo não pode estar na área da explosão desse chute.
      const myCell = worldToGrid(f.x, f.y);
      if (botBlastCells(b.c, b.r, b.range, b.isHeavy).some(c => c.c === myCell.c && c.r === myCell.r)) continue;
      const edx = target.x - b.x, edy = target.y - b.y;
      const sameDir = alignedX ? Math.sign(edx) === Math.sign(dx) : Math.sign(edy) === Math.sign(dy);
      if (!sameDir) continue;
      if (Math.hypot(edx, edy) > dist + 0.5) return b;
    }
    return null;
  }

  function botBfsStep(f, sc, sr, threats, goalCheck) {
    const startKey = sc + ',' + sr;
    const queue = [{ c: sc, r: sr, first: null, d: 0 }];
    const seen = new Set([startKey]);
    let nodes = 0;
    while (queue.length && nodes++ < 700) {
      const cur = queue.shift();
      if (goalCheck(cur.c, cur.r, cur.d)) {
        return cur.first || { c: cur.c, r: cur.r };
      }
      if (cur.d >= 15) continue;
      for (const [dx, dy] of DIRS) {
        const nc = cur.c + dx, nr = cur.r + dy;
        const key = nc + ',' + nr;
        if (seen.has(key)) continue;
        if (!walkable(nc, nr, f)) continue;
        if (threats.has(key) && !(nc === sc && nr === sr)) continue;
        seen.add(key);
        queue.push({ c: nc, r: nr, first: cur.first || { c: nc, r: nr }, d: cur.d + 1 });
      }
    }
    return null;
  }

  /* Igual ao botBfsStep, mas devolve a CÉLULA DE DESTINO (não o primeiro
     passo). Usado para fixar o ponto de fuga no plantio. */
  function botBfsTarget(f, sc, sr, threats, goalCheck, allowThreats) {
    const queue = [{ c: sc, r: sr, d: 0 }];
    const seen = new Set([sc + ',' + sr]);
    let nodes = 0;
    while (queue.length && nodes++ < 900) {
      const cur = queue.shift();
      if (goalCheck(cur.c, cur.r, cur.d)) return { c: cur.c, r: cur.r };
      if (cur.d >= 18) continue;
      for (const [dx, dy] of DIRS) {
        const nc = cur.c + dx, nr = cur.r + dy;
        const key = nc + ',' + nr;
        if (seen.has(key)) continue;
        if (!walkable(nc, nr, f)) continue;
        // Caminho normal evita células ameaçadas; a variante allowThreats
        // aceita atravessá-las (o pavio de 2,35 s cobre alguns passos).
        if (!allowThreats && threats.has(key) && !(nc === sc && nr === sr)) continue;
        seen.add(key);
        queue.push({ c: nc, r: nr, d: cur.d + 1 });
      }
    }
    return null;
  }

  function botEscapeStep(f, sc, sr, threats) {
    const safe = botBfsStep(f, sc, sr, threats, (c, r, d) => d >= 2 && !threats.has(c + ',' + r));
    if (safe) return safe;
    // Rota segura pode exigir atravessar a área da explosão antes do pavio.
    const rush = botBfsStep(f, sc, sr, new Set(), (c, r, d) => d >= 2 && !threats.has(c + ',' + r));
    if (rush) return rush;
    // Sem rota 100% segura: pelo menos se afasta da célula ameaçada.
    let best = null, bestScore = -Infinity;
    for (const [dx, dy] of DIRS) {
      const nc = sc + dx, nr = sr + dy;
      if (!walkable(nc, nr, f)) continue;
      let score = 0;
      for (const b of st.bombs) {
        if (b.exploded) continue;
        score += Math.hypot((nc + 0.5) * TILE - b.x, (nr + 0.5) * TILE - b.y);
      }
      if (score > bestScore) { bestScore = score; best = { c: nc, r: nr }; }
    }
    return best;
  }

  function botNearestOpen(c, r, f) {
    if (inBounds(c, r) && walkable(c, r, f)) return { c, r };
    for (let rad = 1; rad <= 5; rad++) {
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          if (Math.max(Math.abs(dr), Math.abs(dc)) !== rad) continue;
          if (inBounds(c + dc, r + dr) && walkable(c + dc, r + dr, f)) return { c: c + dc, r: r + dr };
        }
      }
    }
    return { c, r };
  }

  function botNearestEnemy(f) {
    let best = null, bestD = Infinity;
    for (const o of st.fighters) {
      if (!o.alive || o === f) continue;
      if (st.teamMode && f.team !== 0 && o.team === f.team) continue;
      const d = Math.hypot(o.x - f.x, o.y - f.y);
      if (d < bestD) { bestD = d; best = o; }
    }
    return best;
  }

  /* Planta uma bomba SÓ se existir rota de fuga que termine fora da explosão.
     Usado tanto pela decisão tática quanto pelo anti-idle (que antes plantava
     sem checar saída e fazia o bot se explodir). */
  function botPlaceSafe(f, g, threats, aggro) {
    if (st.elapsed < f.botBombCd) return false;
    if (f.activeBombs >= f.maxBombs) return false;
    // Não empilha bombas: espera a anterior explodir (mais humano e sem
    // fechar o próprio corredor).
    if (f.botFleeing || f.activeBombs > 0) return false;
    if (st.bombs.some(b => !b.exploded && b.c === g.c && b.r === g.r)) return false;
    const cells = botBlastCells(g.c, g.r, f.bombRange, f.characterId === 'rex' && f.rexBombCounter >= 2);
    const newThreat = new Set(threats);
    for (const cell of cells) newThreat.add(cell.c + ',' + cell.r);
    // Pode atravessar a área antes do pavio (2,35 s), como um jogador faria.
    // O destino é FIXADO: perseguir "a célula segura mais próxima" a cada tick
    // fazia o bot ir e voltar e morrer na própria explosão.
    // A rota de fuga NÃO pode atravessar a área da explosão: o caminho é
    // buscado com as células ameaçadas já bloqueadas (evita autobomba).
    let target = botBfsTarget(f, g.c, g.r, newThreat,
      (c, r, d) => d >= 1 && !newThreat.has(c + ',' + r), false);
    if (!target && st.size - 2 * st.safeRing <= 7) {
      // Zona final minúscula: não existe fuga "limpa". Um jogador planta
      // mesmo assim e corre atravessando o raio. Aceita até 4 passos.
      target = botBfsTarget(f, g.c, g.r, newThreat,
        (c, r, d) => d >= 1 && d <= 4 && !newThreat.has(c + ',' + r), true);
    }
    if (!target) return false;
    if (!placeBomb(f, 'NORMAL')) return false;
    f.botBombCd = st.elapsed + (aggro ? 0.55 : 1.2) + Math.random() * (aggro ? 0.5 : 1.4);
    f.botFleeing = true;
    f.botEscape = target;
    f.botGoal = target;
    // Cobre todo o pavio (2,35 s) para o bot não voltar para a própria bomba.
    f.botFleeUntil = st.elapsed + (aggro ? 2.2 : 2.6);
    f.botLastBombAt = st.elapsed;
    f.botNearTime = 0;
    // "80% humano": a vítima às vezes demora a reagir e é pega na explosão.
    if (target && target.isBot && target.alive && Math.random() < 0.22) {
      target.botPanicUntil = st.elapsed + 1.9 + Math.random() * 0.5;
    }
    return true;
  }

  function botTryPlant(f, target, g, threats, aggro) {
    if (st.elapsed < f.botBombCd) return false;
    if (f.activeBombs >= f.maxBombs) return false;
    if (st.bombs.some(b => !b.exploded && b.c === g.c && b.r === g.r)) return false;
    const cells = botBlastCells(g.c, g.r, f.bombRange, f.characterId === 'rex' && f.rexBombCounter >= 2);
    const cellSet = new Set(cells.map(c => c.c + ',' + c.r));
    let hitsEnemy = false, hitsCrate = false;
    if (target) {
      const tg = worldToGrid(target.x, target.y);
      if (cellSet.has(tg.c + ',' + tg.r)) hitsEnemy = true;
    }
    for (const cell of cells) {
      const t = st.grid[cell.r][cell.c];
      if (t === CELL.CRATE || t === CELL.AIRDROP_CRATE) { hitsCrate = true; break; }
    }
    if (!hitsEnemy && !hitsCrate && !aggro) return false;
    // Armadilha de corredor: quantas saídas o alvo teria depois da bomba?
    let targetExits = 9;
    if (hitsEnemy && target) {
      const tg = worldToGrid(target.x, target.y);
      targetExits = 0;
      for (const [dx, dy] of DIRS) {
        const nc = tg.c + dx, nr = tg.r + dy, k = nc + ',' + nr;
        if (!walkable(nc, nr, target)) continue;
        if (cellSet.has(k) || threats.has(k)) continue;
        targetExits++;
      }
    }
    const trapKill = hitsEnemy && targetExits <= 1;
    // Sem armadilha montada e sem agressão, às vezes reposiciona em vez de
    // desperdiçar a bomba (hesitação tática).
    if (hitsEnemy && !trapKill && !aggro && Math.random() < 0.25) return false;
    // Nunca detonar um aliado de time.
    if (st.teamMode && f.team !== 0 && st.fighters.some(o => o.alive && o !== f && o.team === f.team && cellSet.has(Math.floor(o.x / TILE) + ',' + Math.floor(o.y / TILE)))) return false;
    if (!botPlaceSafe(f, g, threats, aggro)) return false;
    f.botTrap = trapKill;
    return true;
  }

  function updateBot(f, dt) {
    if (!f.alive) return;
    // Anti-idle: posição + tempo perto do inimigo + fase final.
    const moved = Math.hypot(f.x - (f.botLastX || f.x), f.y - (f.botLastY || f.y));
    if (moved < 1.5) f.botIdleTime += dt;
    else { f.botIdleTime = 0; f.botLastX = f.x; f.botLastY = f.y; }
    const nearEnemy = botNearestEnemy(f);
    const nearDist = nearEnemy ? Math.hypot(nearEnemy.x - f.x, nearEnemy.y - f.y) : Infinity;
    if (nearEnemy && nearDist <= TILE * 2.5) f.botNearTime += dt;
    else f.botNearTime = 0;
    const safeWidth = st.size - 2 * st.safeRing;
    const finalPhase = st.totalCollapse || safeWidth <= 7;
    const trap = nearEnemy ? botTrapScore(nearEnemy, worldToGrid(f.x, f.y), new Set()) : 9;
    const aggro = finalPhase
      || trap <= 1
      || (nearEnemy && nearDist <= TILE * 2.5 && f.botNearTime >= 1.5)
      || (nearEnemy && nearDist <= TILE * 2.5 && (f.shield || f.voltShieldUp) && f.hp > (nearEnemy.hp || 0));
    f.botAggro = aggro;
    if (f.botIdleTime >= 1 && nearEnemy) {
      const gIdle = worldToGrid(f.x, f.y);
      const idleThreats = botThreatCells();
      let step = null;
      const dirs = DIRS.slice().sort(() => Math.random() - 0.5);
      // Não escolhe destino que esteja prestes a explodir.
      for (const [dx, dy] of dirs) {
        const nc = gIdle.c + dx, nr = gIdle.r + dy;
        if (walkable(nc, nr, f) && !idleThreats.has(nc + ',' + nr)) { step = { c: nc, r: nr }; break; }
      }
      if (step) {
        const ct = center(step.c, step.r);
        const dx = ct.x - f.x, dy = ct.y - f.y, d = Math.hypot(dx, dy) || 1;
        f.botGoal = step; f.botFleeing = false; f.botFleeUntil = 0;
        f.inputX = dx / d; f.inputY = dy / d;
      }
      // Planta com rota de fuga validada (antes plantava sem checar e morria).
      if (botPlaceSafe(f, gIdle, idleThreats, true)) {
        f.botTrap = false;
      }
      f.botIdleTime = 0;
      f.botThink = 0.12;
    }
    f.botThink -= dt;
    if (f.botThink > 0) {
      if (f.botGoal) {
        const ct = center(f.botGoal.c, f.botGoal.r);
        const dx = ct.x - f.x, dy = ct.y - f.y;
        const d = Math.hypot(dx, dy);
        if (d > 5) { f.inputX = dx / d; f.inputY = dy / d; }
        else { f.botGoal = null; f.inputX = 0; f.inputY = 0; }
      }
      return;
    }
    f.botThink = 0.18 + Math.random() * 0.06;
    if (Math.random() < 0.2) f.botThink += 0.12; // hesitação tática (~20%)
    const g = worldToGrid(f.x, f.y);
    const threats = botThreatCells();
    const key = g.c + ',' + g.r;
    const inDanger = threats.has(key);
    // Fuga pós-plantio: persegue o alvo de fuga escolhido no plantio (sem
    // recalcular a cada tick, que causava vaivém e morte na própria bomba).
    if (f.botFleeing) {
      let esc = f.botEscape;
      const validTarget = esc && !threats.has(esc.c + ',' + esc.r) && walkable(esc.c, esc.r, f);
      if (!validTarget) {
        esc = botBfsTarget(f, g.c, g.r, threats, (c, r) => !threats.has(c + ',' + r)) || null;
        f.botEscape = esc;
      }
      if (esc) {
        if (g.c === esc.c && g.r === esc.r) {
          // No destino seguro: espera o pavio queimar.
          if (!inDanger && st.elapsed >= (f.botFleeUntil || 0)) {
            f.botFleeing = false; f.botGoal = null; f.botEscape = null;
          } else {
            f.botGoal = null; f.inputX = 0; f.inputY = 0;
            return;
          }
        } else {
          const step = botBfsStep(f, g.c, g.r, threats, (c, r) => c === esc.c && r === esc.r)
            || botBfsStep(f, g.c, g.r, new Set(), (c, r) => c === esc.c && r === esc.r);
          if (step) {
            const ct = center(step.c, step.r);
            const dx = ct.x - f.x, dy = ct.y - f.y, dd = Math.hypot(dx, dy) || 1;
            f.botGoal = step;
            f.inputX = dx / dd; f.inputY = dy / dd;
            return;
          }
        }
      }
      if (!inDanger) {            // sem alvo e fora de perigo: solta a fuga
        f.botFleeing = false;
        f.botGoal = null;
        f.botEscape = null;
      }
    }
    const target = botNearestEnemy(f);
    f.botFleeing = false;
    f.botGoal = null;

    // Zona: fora do anel, corre para o centro.
    let goalCell = null;
    // Chute inteligente: bomba alinhada com o inimigo dentro de 3 tiles.
    if (!inDanger) {
      const kickBomb = botFindKick(f, target);
      if (kickBomb) {
        const ct = center(kickBomb.c, kickBomb.r);
        const dx = ct.x - f.x, dy = ct.y - f.y, dd = Math.hypot(dx, dy) || 1;
        f.botGoal = { c: kickBomb.c, r: kickBomb.r };
        f.inputX = dx / dd; f.inputY = dy / dd;
        return;
      }
    }
    // Kuro: Passo Fantasma para sair de corredor sem saída.
    if (f.characterId === 'kuro' && f.powerCooldown <= 0 && (inDanger || trap <= 1)) {
      useCharacterPower(f);
    }
    // Clara: prioriza reviver aliado nocauteado, cobrindo com fumaça.
    if (st.teamMode) {
      const downed = st.fighters.find(o => o !== f && o.team === f.team && !o.alive && o.downed);
      if (downed && !inDanger) {
        goalCell = worldToGrid(downed.x, downed.y);
        if ((f.tacticalAmmo.SMOKE || 0) > 0) {
          f.tacticalType = 'SMOKE';
          if (Math.hypot(downed.x - f.x, downed.y - f.y) < TILE * 2.5) useTactical(f);
        }
      }
    }
    if (st.safeRing > 0) {
      const lo = st.safeRing, hi = st.size - 1 - st.safeRing;
      if (g.c < lo || g.c > hi || g.r < lo || g.r > hi) goalCell = botNearestOpen(st.mid | 0, st.mid | 0, f);
    }
    if (inDanger) {
      // Reação atrasada (erro humano): não foge de imediato.
      if (st.elapsed < (f.botPanicUntil || 0)) return;
      const step = botEscapeStep(f, g.c, g.r, threats);
      if (step) { f.botGoal = step; f.botFleeing = true; }
    } else {
      if (!goalCell && target) {
        const tg = worldToGrid(target.x, target.y);
        const sameCell = g.c === tg.c && g.r === tg.r;
        if (sameCell) {
          // Dois lutadores no mesmo tile travavam a partida: abre espaço.
          const opts = DIRS.map(([dx, dy]) => ({ c: g.c + dx, r: g.r + dy }))
            .filter(p => walkable(p.c, p.r, f) && !threats.has(p.c + ',' + p.r));
          if (opts.length) goalCell = opts[Math.floor(Math.random() * opts.length)];
        }
        if (!goalCell) {
          const near = botBfsTarget(f, g.c, g.r, threats,
            (c, r) => Math.abs(c - tg.c) + Math.abs(r - tg.r) <= 1 && !threats.has(c + ',' + r));
          goalCell = near || { c: tg.c, r: tg.r };
        }
      }
      if (!goalCell) {
        // Sem alvo: procura power-up próximo ou vagueia pelo centro.
        let pu = null, pd = Infinity;
        for (const p of st.powerups) {
          const d = Math.hypot(p.x - f.x, p.y - f.y);
          if (d < pd && d < TILE * 8) { pd = d; pu = p; }
        }
        goalCell = pu ? worldToGrid(pu.x, pu.y) : botNearestOpen(st.mid | 0, st.mid | 0, f);
      }
      if (botTryPlant(f, target, g, threats, aggro)) {
        f.botGoal = f.botGoal || botEscapeStep(f, g.c, g.r, threats);
      } else {
        const tgNow = target ? worldToGrid(target.x, target.y) : null;
        const adjacent = tgNow && Math.abs(g.c - tgNow.c) + Math.abs(g.r - tgNow.r) <= 1;
        if (adjacent && goalCell && goalCell.c === g.c && goalCell.r === g.r) {
          // Encurralado sem rota de fuga: recua em vez de congelar no alvo.
          const curD = Math.abs(g.c - tgNow.c) + Math.abs(g.r - tgNow.r);
          let best = null, bestD = curD;
          for (const [dx, dy] of DIRS) {
            const nc = g.c + dx, nr = g.r + dy;
            if (!walkable(nc, nr, f) || threats.has(nc + ',' + nr)) continue;
            const dd = Math.abs(nc - tgNow.c) + Math.abs(nr - tgNow.r);
            if (dd > bestD) { bestD = dd; best = { c: nc, r: nr }; }
          }
          if (best) goalCell = best;
        }
        const step = botBfsStep(f, g.c, g.r, threats, (c, r) => c === goalCell.c && r === goalCell.r)
          || botBfsStep(f, g.c, g.r, new Set(), (c, r) => c === goalCell.c && r === goalCell.r);
        if (step) f.botGoal = step;
        else {
          // Fallback: anda na direção do objetivo (paredes deslizam).
          const ct = center(goalCell.c, goalCell.r);
          const dx = ct.x - f.x, dy = ct.y - f.y, d = Math.hypot(dx, dy) || 1;
          f.inputX = dx / d; f.inputY = dy / d;
          return;
        }
      }
    }
    if (f.botGoal) {
      const ct = center(f.botGoal.c, f.botGoal.r);
      const dx = ct.x - f.x, dy = ct.y - f.y, d = Math.hypot(dx, dy) || 1;
      f.inputX = dx / d; f.inputY = dy / d;
    } else {
      f.inputX = 0; f.inputY = 0;
    }
    // Dash ofensivo ocasional.
    if (!inDanger && target && f.dashCooldown <= 0 && Math.random() < (aggro ? 0.55 : 0.2)) {
      const dd = Math.hypot(target.x - f.x, target.y - f.y);
      if (dd > TILE * 2 && dd < TILE * 6) {
        f.facingAngle = Math.atan2(target.y - f.y, target.x - f.x);
        f.inputX = Math.cos(f.facingAngle);
        f.inputY = Math.sin(f.facingAngle);
        tryDash(f);
      }
    }
    // Fase final: usa SHOCK ofensivo quando tem vantagem de vida/escudo.
    if (aggro && target && f.tacticalType === 'SHOCK' && (f.tacticalAmmo.SHOCK || 0) > 0) {
      const dd = Math.hypot(target.x - f.x, target.y - f.y);
      if (dd <= TILE * 1.6 && (f.shield || f.voltShieldUp || f.hp > (target.hp || 0))) {
        useTactical(f);
        f.botFleeing = true;
        f.botFleeUntil = st.elapsed + 0.8;
        f.botNearTime = 0;
      }
    }
    // Flashy: dash para fugir de explosão iminente.
    if (inDanger && f.characterId === 'flashy' && f.powerCooldown <= 0) {
      let bx = 0, by = 0, bd = Infinity;
      for (const b of st.bombs) {
        if (b.exploded) continue;
        const d = Math.hypot(b.x - f.x, b.y - f.y);
        if (d < bd) { bd = d; bx = f.x - b.x; by = f.y - b.y; }
      }
      const len = Math.hypot(bx, by) || 1;
      f.facingAngle = Math.atan2(by / len, bx / len);
      f.inputX = bx / len; f.inputY = by / len;
      useCharacterPower(f);
    }
    // 1 coração: fumaça defensiva para escapar. Com vida cheia e vantagem,
    // usa fumaça para emboscar (cooldown próprio de ~6 s).
    if ((f.tacticalAmmo.SMOKE || 0) > 0 && nearEnemy && nearDist <= TILE * 3
      && st.elapsed >= (f.botSmokeCd || 0)) {
      const ambush = f.hp >= 2 && (f.shield || f.voltShieldUp) && f.hp > (nearEnemy.hp || 0);
      if (f.hp <= 1 || (aggro && ambush && Math.random() < 0.5)) {
        f.tacticalType = 'SMOKE';
        useTactical(f);
        f.botSmokeCd = st.elapsed + 6;
      }
    }
  }

  function updateBots(dt) {
    for (const f of st.fighters) if (f.isBot) updateBot(f, dt);
  }

  function fighterSpeed(f) {
    let spd = 118 + f.speedLevel * 18;
    const g = worldToGrid(f.x, f.y);
    if (st.cryoTiles.has(g.c + ',' + g.r)) spd *= 0.55;
    return spd;
  }

  function moveFighter(f, dx, dy) {
    const R = PLAYER_RADIUS;
    const advance = (horizontal, step) => {
      if (Math.abs(step) <= 0.001) return;
      const probe = (d) => horizontal
        ? canOccupy(f.x + d, f.y, R, f)
        : canOccupy(f.x, f.y + d, R, f);
      if (probe(step)) { if (horizontal) f.x += step; else f.y += step; return; }
      let free = 0, wall = step;
      for (let i = 0; i < 10; i++) {
        const m = (free + wall) / 2;
        if (probe(m)) free = m; else wall = m;
      }
      if (horizontal) f.x += free; else f.y += free;
    };
    advance(true, dx);
    advance(false, dy);
    f.x = clamp(f.x, R, world - R);
    f.y = clamp(f.y, R, world - R);
  }

  function unstick(f) {
    const R = PLAYER_RADIUS;
    if (canOccupy(f.x, f.y, R, f)) return;
    for (let radius = TILE * 0.25; radius <= TILE * 1.5; radius += TILE * 0.25) {
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2;
        const x = clamp(f.x + Math.cos(ang) * radius, R, world - R);
        const y = clamp(f.y + Math.sin(ang) * radius, R, world - R);
        if (canOccupy(x, y, R, f)) { f.x = x; f.y = y; return; }
      }
    }
  }

  function applyMovement(f, dt) {
    const floor = hazardFloor();
    const g0 = worldToGrid(f.x, f.y);
    const cellHz = hazardCellType(g0.c, g0.r);
    let speed = fighterSpeed(f);
    if (cellHz === 'water') speed *= 0.7;
    if (floor === 'lowgrav') speed *= 1.06;

    let moveX, moveY;
    if (f.dashTimer > 0) {
      speed *= 3.1 * (floor === 'lowgrav' ? 1.12 : 1);
      moveX = f.dashDirX * speed;
      moveY = f.dashDirY * speed;
    } else {
      const len = Math.hypot(f.inputX, f.inputY);
      if (len > 0.01) { moveX = (f.inputX / len) * speed; moveY = (f.inputY / len) * speed; }
      else { moveX = 0; moveY = 0; }
    }

    if (f.dashTimer > 0) {
      f.slideX = moveX; f.slideY = moveY;
    } else if (floor === 'ice' || floor === 'lowgrav') {
      const moving = Math.hypot(moveX, moveY) > 1;
      const grip = floor === 'ice' ? (moving ? 6.0 : 2.1) : (moving ? 30 : 4.0);
      const k = 1 - Math.exp(-grip * dt);
      f.slideX += (moveX - f.slideX) * k;
      f.slideY += (moveY - f.slideY) * k;
      const sl = Math.hypot(f.slideX, f.slideY);
      const cap = speed * (floor === 'ice' ? 1.25 : 1.15);
      if (sl > cap) { f.slideX = (f.slideX / sl) * cap; f.slideY = (f.slideY / sl) * cap; }
      moveX = f.slideX; moveY = f.slideY;
    } else {
      f.slideX = moveX; f.slideY = moveY;
    }

    moveX += f.kbX; moveY += f.kbY;
    const decay = floor === 'lowgrav' ? 3.2 : 7;
    f.kbX *= Math.exp(-decay * dt); f.kbY *= Math.exp(-decay * dt);
    if (Math.abs(f.kbX) < 1) f.kbX = 0;
    if (Math.abs(f.kbY) < 1) f.kbY = 0;
    if (Math.abs(moveX) > 1 || Math.abs(moveY) > 1) f.facingAngle = Math.atan2(moveY, moveX);

    if (f.canKick && (Math.abs(moveX) > 20 || Math.abs(moveY) > 20)) {
      const probeX = f.x + Math.sign(moveX || 0) * (PLAYER_RADIUS + 8);
      const probeY = f.y + Math.sign(moveY || 0) * (PLAYER_RADIUS + 8);
      const pg = worldToGrid(probeX, probeY);
      let kicked = false;
      for (const b of st.bombs) {
        if (b.exploded) continue;
        // Em modo time, aliado pode chutar bomba do aliado (pass do dono cobre)
        if (st.teamMode && b.ownerId && b.ownerId !== f.id) {
          const owner = st.fighters.find(x => x.id === b.ownerId);
          if (owner && owner.team === f.team && owner.team !== 0) { /* passa, liberado para chutar */ }
          else if (b.pass.has(f.id)) continue;
        } else if (b.pass.has(f.id)) continue;
        if (b.c !== pg.c || b.r !== pg.r) continue;
        const kickSpd = (f.characterId === 'brutus') ? 680 : 340;
        if (Math.abs(moveX) >= Math.abs(moveY)) { b.vx = Math.sign(moveX) * kickSpd; b.vy = 0; }
        else { b.vx = 0; b.vy = Math.sign(moveY) * kickSpd; }
        b.kickX = b.x; b.kickY = b.y; b.kickMax = 3 * TILE;
        b.pass.clear();
        kicked = true;
      }
      if (kicked) f.kbX *= 0.4;
    }

    moveFighter(f, moveX * dt, moveY * dt);

    if (f.portalCooldown <= 0) {
      for (const p of st.portals) {
        const pc = center(p.c, p.r);
        if (Math.hypot(f.x - pc.x, f.y - pc.y) < TILE * 0.42) {
          const dest = st.portals.find(o => o.id === p.pairId) || st.portals.find(o => o.pairId === p.id);
          if (dest) {
            const target = center(dest.c, dest.r);
            f.x = target.x; f.y = target.y;
            f.portalCooldown = 1.4;
          }
          break;
        }
      }
    }

    for (let i = st.powerups.length - 1; i >= 0; i--) {
      const pu = st.powerups[i];
      if (Math.hypot(pu.x - f.x, pu.y - f.y) >= PLAYER_RADIUS + 10) continue;
      st.powerups.splice(i, 1);
      applyPowerup(f, pu.type);
      queuePickup(f, pu.type);
    }

    const g = worldToGrid(f.x, f.y);
    f.inBush = inBounds(g.c, g.r) && st.grid[g.r][g.c] === CELL.BUSH;
    const hz = hazardCellType(g.c, g.r);
    if (hz === 'lava') {
      f.lavaTime += dt;
      if (f.lavaTime >= 0.7) {
        f.lavaTime = 0;
        if (f.invulnTimer <= 0) damageFighter(f, 1, null, 'lava');
      }
    } else if (f.lavaTime > 0) {
      f.lavaTime = Math.max(0, f.lavaTime - dt * 2);
    }
  }

  function useCharacterPower(f) {
    if (!f.alive || f.powerCooldown > 0) return;
    if (f.characterId === 'kuro') {
      if (f.phantomTimer > 0) return;
      f.phantomTimer = 2.5;
      f.powerCooldownMax = 15;
      f.powerCooldown = 15;
    } else if (f.characterId === 'flashy') {
      if (f.flashyDashTimer > 0) return;
      f.flashyDashTimer = 0.35;
      const spd = 380;
      f.kbX += Math.cos(f.facingAngle) * spd;
      f.kbY += Math.sin(f.facingAngle) * spd;
      f.powerCooldownMax = 12;
      f.powerCooldown = 12;
    }
  }

  function processActions(f) {
    while (f.actions.length) {
      const action = f.actions.shift();
      if (action === 'bomb') placeBombPair(f);
      else if (action === 'tactical') useTactical(f);
      else if (action === 'cycle') cycleTactical(f);
      else if (action === 'dash') tryDash(f);
      else if (action === 'power') useCharacterPower(f);
      else if (action === 'phantom') { if (f.characterId === 'kuro' && f.phantomTimer <= 0) f.phantomTimer = 2.5; }
      else if (action === 'flashyDash') { if (f.characterId === 'flashy' && f.flashyDashTimer <= 0) { f.flashyDashTimer = 0.35; const spd = 380; f.kbX += Math.cos(f.facingAngle) * spd; f.kbY += Math.sin(f.facingAngle) * spd; } }
    }
  }

  function rescueSpot(f, ring) {
    const lo = ring + 1, hi = st.size - 2 - ring;
    if (lo > hi) return null;
    const g = worldToGrid(f.x, f.y);
    let best = null, bestD = Infinity;
    for (let r = lo; r <= hi; r++) {
      for (let c = lo; c <= hi; c++) {
        if (!walkable(c, r, f)) continue;
        if (st.fighters.some(o => o !== f && o.alive && Math.floor(o.x / TILE) === c && Math.floor(o.y / TILE) === r)) continue;
        const d = (c - g.c) * (c - g.c) + (r - g.r) * (r - g.r);
        if (d < bestD) { bestD = d; best = center(c, r); }
      }
    }
    return best;
  }

  function crushRing(ring) {
    const min = ring, max = st.size - 1 - ring;
    for (let r = min; r <= max; r++) {
      for (let c = min; c <= max; c++) {
        if (!(r === min || r === max || c === min || c === max)) continue;
        if (st.grid[r][c] === CELL.CRUSHED) continue;
        st.grid[r][c] = CELL.CRUSHED;
        st.cryoTiles.delete(c + ',' + r);
        st.powerups = st.powerups.filter(pu => {
          const g = worldToGrid(pu.x, pu.y);
          return !(g.c === c && g.r === r);
        });
      }
    }
    st.gridRev++;
    st.bombs = st.bombs.filter(b => {
      const g = worldToGrid(b.x, b.y);
      if (!inBounds(g.c, g.r) || st.grid[g.r][g.c] !== CELL.CRUSHED) return true;
      const owner = st.fighters.find(f => f.id === b.ownerId);
      if (owner && b.type === 'NORMAL') owner.activeBombs = Math.max(0, owner.activeBombs - 1);
      return false;
    });
    for (const f of st.fighters) {
      if (!f.alive) continue;
      const g = worldToGrid(f.x, f.y);
      if (!inBounds(g.c, g.r) || st.grid[g.r][g.c] !== CELL.CRUSHED) continue;
      if (f.shield) {
        f.shield = false;
        f.invulnTimer = 1.5;
        f.x = (mid + (Math.random() - 0.5) * 2) * TILE;
        f.y = (mid + (Math.random() - 0.5) * 2) * TILE;
      } else {
        const spot = rescueSpot(f, ring);
        damageFighter(f, 1, null, 'storm');
        if (!f.alive) continue;
        if (spot) {
          f.x = spot.x; f.y = spot.y;
          f.kbX = 0; f.kbY = 0;
        }
        f.invulnTimer = Math.max(f.invulnTimer, 1.2);
      }
    }
  }

  function updateStorm(dt) {
    // Colapso Total: a partir de ~02:30 (ou quando a área já está minúscula)
    // a zona acelera o ritmo para 1 anel a cada ~6 s, com aviso de 2,5 s,
    // até o 3x3 central. Antes fechava 2 anéis por ciclo, com aviso de 1,2 s
    // e cortando o ciclo em andamento para 2,5 s: dava a sensação de a zona
    // fechar "do nada" em cima do jogador.
    const safeWidth = st.size - 2 * st.safeRing;
    if (!st.totalCollapse && (st.elapsed >= st.collapseAt || safeWidth <= 7 || st.safeRing >= st.maxRing - 3)) {
      st.totalCollapse = true;
      st.stormInterval = Math.min(st.stormInterval, 6);
      st.warningDuration = Math.min(st.warningDuration, 2.5);
      // O ciclo em andamento continua com o aviso já dado (sem corte seco).
    }
    st.stormTimer -= dt;
    if (!st.stormWarning && st.stormTimer <= st.warningDuration && st.safeRing < st.maxRing - 2) {
      st.stormWarning = true;
    }
    if (st.stormTimer <= 0) {
      st.stormWarning = false;
      // Nunca esmaga a última área segura: fecha até um 3x3 central e para.
      // Sem isso a zona virava 0x0 e todos morriam de uma vez (empate).
      if (st.safeRing < st.maxRing - 2) {
        crushRing(st.safeRing);
        st.safeRing++;
      }
      st.stormTimer = st.stormInterval;
    }
    if (st.safeRing > 0) {
      st.stormTick += dt;
      if (st.stormTick >= 0.8) {
        st.stormTick = 0;
        const lo = st.safeRing, hi = st.size - 1 - st.safeRing;
        for (const f of st.fighters) {
          if (!f.alive) continue;
          const g = worldToGrid(f.x, f.y);
          if (g.c >= lo && g.c <= hi && g.r >= lo && g.r <= hi) continue;
          damageFighter(f, 1, null, 'storm');
        }
      }
    } else {
      st.stormTick = 0;
    }

    // Airdrop: beacon cai dentro do anel, vira caixa especial e solta loot.
    // Na zona final minúscula não cai: o esmagamento instantâneo varria a
    // área segura inteira e decidia a partida no sorteio.
    if (st.size - 2 * st.safeRing > 7) {
      if (!st.activeAirdrop) {
        st.airdropTimer -= dt;
        if (st.airdropTimer <= 0) { spawnAirdropBeacon(); st.airdropTimer = 28; }
      } else if (!st.activeAirdrop.landed) {
        st.activeAirdrop.timer -= dt;
        if (st.activeAirdrop.timer <= 0) {
          const ad = st.activeAirdrop;
          ad.landed = true;
          ad.landedTimer = 1.5;  // o cliente vê "pousou" por 1,5 s
          // Airdrop esmagador: quem estiver embaixo no instante do pouso morre.
          const cx = (ad.c + 0.5) * TILE, cy = (ad.r + 0.5) * TILE;
          for (const f of st.fighters) {
            if (!f.alive) continue;
            if (Math.hypot(f.x - cx, f.y - cy) > 0.85 * TILE) continue;
            eliminate(f, null, 'airdrop');
          }
          if (inBounds(ad.c, ad.r) && (st.grid[ad.r][ad.c] === CELL.FLOOR || st.grid[ad.r][ad.c] === CELL.BUSH)) {
            st.grid[ad.r][ad.c] = CELL.AIRDROP_CRATE;
            st.gridRev++;
          }
        }
      } else {
        // Mantém o estado "landed" no ar por um instante antes de sumir — antes
        // setava activeAirdrop=null na mesma hora e o cliente nunca via o pouso.
        st.activeAirdrop.landedTimer = (st.activeAirdrop.landedTimer || 0) - dt;
        if (st.activeAirdrop.landedTimer <= 0) st.activeAirdrop = null;
      }
    }
  }

  function spawnAirdropBeacon() {
    const ring = clamp(st.safeRing, 1, Math.max(1, st.maxRing - 1));
    const minC = ring + 1, maxC = st.size - 2 - ring;
    const spots = [];
    for (let r = minC; r <= maxC; r++) {
      for (let c = minC; c <= maxC; c++) {
        if (!inBounds(c, r)) continue;
        if (st.grid[r][c] !== CELL.FLOOR && st.grid[r][c] !== CELL.BUSH) continue;
        const occupied = st.fighters.some(f => f.alive && worldToGrid(f.x, f.y).c === c && worldToGrid(f.x, f.y).r === r);
        if (!occupied) spots.push({ c, r });
      }
    }
    if (!spots.length) { st.airdropTimer = 20; return; }
    const pick = spots[Math.floor(Math.random() * spots.length)];
    st.activeAirdrop = { c: pick.c, r: pick.r, timer: 7, landed: false };
  }

  /* Ranking final determinístico: preenche 1..N para quem sobreviveu (por
     vida, abates e sorteio estável) e preserva as posições de quem caiu.
     Evita empate/winner 0, que quebrava a pontuação oficial. */
  function computePlacements() {
    const alive = st.fighters.filter(f => f.alive && !f.downed);
    alive.sort((a, b) => (b.hp - a.hp) || ((b.kills || 0) - (a.kills || 0))
      || ((a.tieSeed || 0) - (b.tieSeed || 0)));
    const map = {};
    for (const e of st.eliminations || []) map[e.victimId] = e.placement;
    const used = new Set(Object.values(map));
    let next = 1;
    for (const f of alive) {
      while (used.has(next)) next++;
      map[f.id] = next++;
    }
    st.placements = map;
    st.winnerId = alive.length ? alive[0].id : (st.timeWinnerId || null);
    return alive[0] || null;
  }

  function finishByTimeout() {
    if (st.ended) return;
    const alive = st.fighters.filter(f => f.alive && !f.downed);
    if (alive.length <= 1) return;
    st.ended = true;
    st.endReason = 'timeout';
    st.timeWinnerId = null;
    const best = computePlacements();
    st.winner = best ? (best.team || 1) : 0;
    st.timeWinnerId = best ? best.id : null;
  }

  function checkEnd() {
    if (st.ended) return;
    if (st.teamMode) {
      // Em modo time, nocauteado NÃO conta como vivo: se só sobrarem
      // nocauteados, o time perdeu.
      const t1 = st.fighters.filter(f => f.team === 1 && f.alive && !f.downed).length;
      const t2 = st.fighters.filter(f => f.team === 2 && f.alive && !f.downed).length;
      if (t1 === 0 && t2 === 0) { st.ended = true; st.winner = 0; }
      else if (t1 === 0) { st.ended = true; st.winner = 2; }
      else if (t2 === 0) { st.ended = true; st.winner = 1; }
      return;
    }
    const alive = st.fighters.filter(f => f.alive);
    if (alive.length <= 1) {
      st.ended = true;
      st.winner = alive.length === 1 ? (alive[0].team || 1) : 0;
      computePlacements();
      // Sem sobreviventes (wipeout simultâneo): quem ficou em 1º nas
      // colocações vence, para não terminar em empate/winner 0.
      if (!st.winner && st.placements) {
        const w = st.fighters.find(f => st.placements[f.id] === 1);
        if (w) { st.winner = w.team || 1; st.winnerId = w.id; st.timeWinnerId = w.id; }
      }
    }
  }

  function snapshot() {
    const snap = {
      t: 's',
      rv: st.rev,
      // ms de precisão: o cliente usa tm para interpolar o adversário liso
      // entre snapshots (com 2 casas o passo de 33 ms "pulsava").
      tm: Math.round(st.elapsed * 1000) / 1000,
      run: st.ended ? 0 : 1,
      e: st.ended ? 1 : 0,
      aliveCount: st.fighters.filter(f => f.alive).length,
      totalPlayers: st.fighters.length,
      mp: st.mapId,
      mm: st.mode,
      w: st.winner,
      sr: st.safeRing,
      st: round1(st.stormTimer),
      sw: st.stormWarning ? 1 : 0,
      ad: st.activeAirdrop ? {
        c: st.activeAirdrop.c, r: st.activeAirdrop.r,
        timer: round1(st.activeAirdrop.timer), landed: !!st.activeAirdrop.landed
      } : null,
      f: st.fighters.map(f => ({
        i: f.id, d: f.device, n: f.name, c: f.color, v: f.visor, tm: f.team,
        x: round1(f.x), y: round1(f.y), a: round2(f.facingAngle),
        q: f.inputSeq || 0,
        hp: f.hp, mhp: f.maxHp, sh: f.shield ? 1 : 0, ck: f.canKick ? 1 : 0,
        ib: f.inBush ? 1 : 0, al: f.alive ? 1 : 0, dn: f.downed ? 1 : 0, rv: round1(f.reviveBar), k: f.kills,
        dy: f.dying ? 1 : 0, dyt: round2(f.dyingTime || 0),
        tt: f.tacticalType,
        ta: [f.tacticalAmmo.SHOCK, f.tacticalAmmo.CRYO, f.tacticalAmmo.C4, f.tacticalAmmo.SMOKE],
        mb: f.maxBombs, br: f.bombRange, sl: f.speedLevel,
        dc: round2(f.dashCooldown), dm: f.dashCooldownMax, it: round2(f.invulnTimer),
        cs: f.cosmeticSkin || '', tr: f.trailId || 'none', xs: f.explosionSkin || 'classic',
        cid: f.characterId || 'kuro', sv: f.voltShieldUp ? 1 : 0, rt: f.phantomTimer > 0 ? 1 : 0, bt: f.isBot ? 1 : 0,
        pc: round2(f.powerCooldown), pm: f.powerCooldownMax, rc: f.rexBombCounter || 0,
        db: f.doubleBombs || 0,
        av: f.avatar || '', rk: 0
      })),
      b: st.bombs.filter(b => !b.exploded).map(b => ({
        i: b.id, t: b.type, x: round1(b.x), y: round1(b.y), c: b.c, r: b.r,
        s: round2(b.seed), f: round2(b.fuse), sk: b.skinId || 'classic',
        rg: b.range, o: b.ownerId || '', hvy: b.isHeavy ? 1 : 0
      })),
      x: st.explosions.map(ex => ({
        i: ex.id, t: ex.type, x: round1(ex.x), y: round1(ex.y),
        cells: ex.cells, rad: ex.radius || 0, col: ex.color, ct: ex.center,
        rt: 0, tm: round2(ex.timer), mt: ex.maxTimer
      })),
      p: st.powerups.map(pu => ({ t: pu.type, x: round1(pu.x), y: round1(pu.y), b: round2(pu.bobPhase) })),
      sm: st.smokeZones.map(z => ({
        i: z.id, x: round1(z.x), y: round1(z.y), r: z.radius,
        l: round2(Math.max(0, z.until - st.elapsed)), o: z.ownerId, tm: z.teamId
      })),
      cy: Array.from(st.cryoTiles.entries()).map(([k, v]) => [k, round1(v)])
    };
    if (st.gridRev !== st.lastGridSent) {
      snap.g = st.grid;
      snap.gv = st.gridRev;
      st.lastGridSent = st.gridRev;
    }
    if (st.feed.length) {
      const fresh = st.feed.filter(ev => ev.sq > st.feedSent);
      if (fresh.length) {
        snap.kf = fresh;
        st.feedSent = fresh[fresh.length - 1].sq;
      }
    }
    if (st.pickups.length) {
      const fresh = st.pickups.filter(ev => ev.sq > st.pickupSent);
      if (fresh.length) {
        snap.pk = fresh;
        st.pickupSent = fresh[fresh.length - 1].sq;
      }
    }
    if (st.eliminations.length) {
      const freshEl = st.eliminations.filter(ev => ev.sq > st.eliminationSent);
      if (freshEl.length) {
        snap.el = freshEl;
        st.eliminationSent = freshEl[freshEl.length - 1].sq;
      }
    }
    return snap;
  }

  function input(index, pkt) {
    if (!pkt || typeof pkt !== 'object') return;
    const f = fighterByIndex(index);
    if (!f) return;
    f.inputX = clamp(Number(pkt.x) || 0, -1, 1);
    f.inputY = clamp(Number(pkt.y) || 0, -1, 1);
    f.lastInput = st.elapsed;
    // Sequência do input: o cliente reaplica só o que o servidor ainda não
    // confirmou (reconciliação padrão de jogos online).
    const seq = Number(pkt.sq) || 0;
    if (seq > 0) f.inputSeq = Math.max(f.inputSeq || 0, seq);
    if (pkt.b) f.actions.push('bomb');
    if (pkt.d) f.actions.push('dash');
    if (pkt.q) f.actions.push('tactical');
    if (pkt.c) f.actions.push('cycle');
    if (pkt.p) f.actions.push('power');
    if (f.actions.length > 12) f.actions.splice(0, f.actions.length - 12);
  }

  function hello(index, msg) {
    const f = fighterByIndex(index);
    if (!f || !msg) return;
    if (msg.n) f.name = String(msg.n).slice(0, 14);
    if (msg.cs) f.cosmeticSkin = String(msg.cs).slice(0, 32);
    if (msg.tr) f.trailId = String(msg.tr).slice(0, 32);
    if (msg.xs) f.explosionSkin = String(msg.xs).slice(0, 32);
    if (msg.bs) f.bombSkinId = String(msg.bs).slice(0, 32);
    if (msg.av) f.avatar = String(msg.av).slice(0, 8);
  }

  function tick(dt) {
    dt = clamp(Number(dt) || 0, 0.001, 0.1);
    if (st.ended) return;
    st.elapsed += dt;
    if (st.elapsed >= st.timeLimit) {
      finishByTimeout();
      if (st.ended) return;
    }

    // Decaimento dos timers de personagem
    for (const f of st.fighters) {
      if (f.phantomTimer > 0) f.phantomTimer = Math.max(0, f.phantomTimer - dt);
      if (f.flashyDashTimer > 0) f.flashyDashTimer = Math.max(0, f.flashyDashTimer - dt);
      if (f.voltShieldPoof > 0) f.voltShieldPoof = Math.max(0, f.voltShieldPoof - dt);
      if (f.shieldPoof > 0) f.shieldPoof = Math.max(0, f.shieldPoof - dt);
      if (f.invulnerableUntil > 0 && st.elapsed >= f.invulnerableUntil) f.invulnerableUntil = 0;
    }

    for (const [key, val] of st.cryoTiles.entries()) {
      const left = val - dt;
      if (left <= 0) st.cryoTiles.delete(key);
      else st.cryoTiles.set(key, left);
    }

    updateStorm(dt);
    updateBots(dt);

    for (const b of st.bombs) if (!b.exploded) updateBombPass(b);

    for (const f of st.fighters) {
      f.invulnTimer = Math.max(0, f.invulnTimer - dt);
      if (f.dying) {
        f.dyingTime = Math.max(0, f.dyingTime - dt);
        if (f.dyingTime <= 0) f.dying = false;
      }
      f.powerCooldown = Math.max(0, f.powerCooldown - dt);
      f.dashCooldown = Math.max(0, f.dashCooldown - dt);
      f.dashTimer = Math.max(0, f.dashTimer - dt);
      f.portalCooldown = Math.max(0, f.portalCooldown - dt);
      // NOCAUTE: timer regressivo
      if (f.downed) {
        f.reviveTimer -= dt;
        if (f.reviveTimer <= 0) { eliminate(f, null, 'timeout'); f.downed = false; continue; }
        // Revive por aliado: 1,5 s encostado (0,75 s com a Clara), 40% da vida
        // (60% se quem revive é a Clara).
        const reviver = st.fighters.find(o => o !== f && o.team === f.team && o.alive && !o.downed && Math.hypot(o.x - f.x, o.y - f.y) < TILE * 0.9);
        if (reviver) {
          const clara = reviver.characterId === 'clara';
          f.reviveBar += dt;
          if (f.reviveBar >= (clara ? 0.75 : 1.5)) {
            f.downed = false; f.alive = true;
            f.hp = Math.max(1, Math.round(f.maxHp * (clara ? 0.6 : 0.4)));
            f.reviveBar = 0;
            f.invulnTimer = 1.2;
            feedEvent(reviver, f, 'revive');
          }
        }
        else f.reviveBar = Math.max(0, f.reviveBar - dt * 1.6);
        continue;
      }
      if (!f.alive) continue;
      // Sem input recente (aba em segundo plano, rede caiu), o lutador para.
      // O cliente SEMPRE manda o direcional (inclusive 0,0) ao soltar, então
      // este timeout é só uma rede de segurança. Com jitter/ping alto, 0,15 s
      // fazia o servidor parar no meio do caminho e o cliente "puxar de
      // volta" (tremida). 0,5 s cobre picos de jitter sem escorregar, porque
      // a soltura real chega no pacote seguinte (≤ 33 ms).
      if (!f.isBot && st.elapsed - f.lastInput > 0.5) { f.inputX = 0; f.inputY = 0; }
      unstick(f);
      processActions(f);
      applyMovement(f, dt);
    }

    for (let i = st.bombs.length - 1; i >= 0; i--) {
      const b = st.bombs[i];
      if (b.exploded) { st.bombs.splice(i, 1); continue; }
      if (Math.abs(b.vx) > 4 || Math.abs(b.vy) > 4) {
        const nx = b.x + b.vx * dt, ny = b.y + b.vy * dt;
        const nc = Math.floor(nx / TILE), nr = Math.floor(ny / TILE);
        const tile = inBounds(nc, nr) ? st.grid[nr][nc] : CELL.CRUSHED;
        const free = (tile === CELL.FLOOR || tile === CELL.BUSH)
          && !st.bombs.some(o => o !== b && !o.exploded && o.c === nc && o.r === nr);
        // Distância máxima de 3 quadrados desde o ponto do chute
        const overKick = b.kickX != null && Math.hypot(nx - b.kickX, ny - b.kickY) > (b.kickMax || 3 * TILE);
        if (free && !overKick) { b.x = nx; b.y = ny; b.c = nc; b.r = nr; }
        else { const ct = center(b.c, b.r); b.x = ct.x; b.y = ct.y; b.vx = 0; b.vy = 0; }
        b.vx *= Math.exp(-2.4 * dt);
        b.vy *= Math.exp(-2.4 * dt);
      }
      b.fuse -= dt;
      if (b.fuse <= 0) { explodeBomb(b); st.bombs.splice(i, 1); }
    }

    for (let i = st.smokeZones.length - 1; i >= 0; i--) {
      if (st.smokeZones[i].until <= st.elapsed) st.smokeZones.splice(i, 1);
    }

    for (let i = st.explosions.length - 1; i >= 0; i--) {
      st.explosions[i].timer -= dt;
      if (st.explosions[i].timer <= 0) st.explosions.splice(i, 1);
    }

    checkEnd();
  }

  return { tick, input, hello, snapshot, state: st };
}

module.exports = { createArena };
