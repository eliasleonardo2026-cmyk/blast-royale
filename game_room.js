'use strict';

const TILE_SIZE = 40;
const GRID_SIZE = 35;
const GRID_MID = Math.floor(GRID_SIZE / 2);
const WORLD_PX = GRID_SIZE * TILE_SIZE;
const PLAYER_RADIUS = 14;
const TICK_RATE = 20;
const TICK_MS = 1000 / TICK_RATE;
const MATCH_TIME_LIMIT = 180;

const CELL = { FLOOR: 0, CRUSHED: 1, PILLAR: 2, CRATE: 3, BUSH: 4, AIRDROP_CRATE: 5 };
const BOMB_FUSE = 2.35;
const BOMB_FUSE_SHOCK = 1.35;
const BOMB_FUSE_CRYO = 1.15;
const BOMB_FUSE_C4 = 30;

const POWERUP_TYPES = { BOMB: { kind: 'BOMB' }, RANGE: { kind: 'RANGE' }, SPEED: { kind: 'SPEED' }, KICK: { kind: 'KICK' }, SHIELD: { kind: 'SHIELD' }, GOLD: { kind: 'GOLD' } };
const TACTICAL_TYPES = { SHOCK: 'SHOCK', CRYO: 'CRYO', C4: 'C4' };

const SPAWN_COORDS = [
  { c: 2, r: 2 }, { c: GRID_SIZE-3, r: 2 }, { c: 2, r: GRID_SIZE-3 }, { c: GRID_SIZE-3, r: GRID_SIZE-3 },
  { c: GRID_MID, r: 2 }, { c: GRID_MID, r: GRID_SIZE-3 }, { c: 2, r: GRID_MID }, { c: GRID_SIZE-3, r: GRID_MID }
];

const ROLE_ORDER = ['host', 'guest', 'M3', 'M4', 'M5', 'M6'];

function buildArena(grid) {
  for (let c = 0; c < GRID_SIZE; c++) { grid[0][c] = CELL.PILLAR; grid[GRID_SIZE-1][c] = CELL.PILLAR; }
  for (let r = 0; r < GRID_SIZE; r++) { grid[r][0] = CELL.PILLAR; grid[r][GRID_SIZE-1] = CELL.PILLAR; }
  for (let r = 2; r < GRID_SIZE-2; r += 2) {
    for (let c = 2; c < GRID_SIZE-2; c += 2) { grid[r][c] = CELL.PILLAR; }
  }
  const spawnSet = new Set();
  SPAWN_COORDS.forEach(sp => { for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) spawnSet.add(`${sp.c+dc},${sp.r+dr}`); });
  for (let r = 1; r < GRID_SIZE-1; r++) {
    for (let c = 1; c < GRID_SIZE-1; c++) {
      if (grid[r][c] === CELL.FLOOR && !spawnSet.has(`${c},${r}`) && Math.random() < 0.7) grid[r][c] = CELL.CRATE;
    }
  }
  for (let r = 1; r < GRID_SIZE-1; r++) {
    for (let c = 1; c < GRID_SIZE-1; c++) {
      if (grid[r][c] === CELL.FLOOR && Math.random() < 0.08) grid[r][c] = CELL.BUSH;
    }
  }
}

function serializeStaticGrid(grid) {
  const arr = new Uint8Array(GRID_SIZE * GRID_SIZE);
  for (let r = 0; r < GRID_SIZE; r++) for (let c = 0; c < GRID_SIZE; c++) arr[r * GRID_SIZE + c] = grid[r][c];
  return Buffer.from(arr).toString('base64');
}

function createGameRoom(code, mode, hostName, hostAvatar) {
  const capacity = mode === '2v2' ? 4 : mode === '3v3' ? 6 : 2;
  const roles = ROLE_ORDER.slice(0, capacity);
  const hostToken = crypto.randomBytes(16).toString('hex');

  const room = {
    code, mode, capacity,
    created: Date.now(), updated: Date.now(), closed: false, hostMigrated: false,
    grid: Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(CELL.FLOOR)),
    peers: {},
    players: {},
    bombs: [],
    powerups: [],
    explosions: [],
    bombSeq: 0, powerupSeq: 0, explosionSeq: 0,
    matchStarted: false, matchStartTime: 0, matchTimeLeft: MATCH_TIME_LIMIT,
    tickInterval: null, lastTick: Date.now(),
    sockets: {}
  };

  buildArena(room.grid);
  room.staticGridB64 = serializeStaticGrid(room.grid);

  roles.forEach(r => { room.peers[r] = null; room.sockets[r] = new Set(); });
  room.peers.host = { token: hostToken, name: sanitizeName(hostName, 'Host'), avatar: sanitizeAvatar(hostAvatar), since: Date.now() };

  room.addPlayer = function(role, name, avatar) {
    const token = crypto.randomBytes(16).toString('hex');
    this.peers[role] = { token, name: sanitizeName(name, role), avatar: sanitizeAvatar(avatar), since: Date.now() };
    this.initPlayerState(role);
    return { token, role, index: indexByRole(role), team: teamForIndex(indexByRole(role), this.capacity) };
  };

  room.initPlayerState = function(role) {
    const idx = indexByRole(role);
    const sp = SPAWN_COORDS[idx % SPAWN_COORDS.length];
    this.players[role] = {
      id: role, x: (sp.c + 0.5) * TILE_SIZE, y: (sp.r + 0.5) * TILE_SIZE,
      dir: { x: 0, y: 0 }, hp: 2, maxHp: 2, alive: true, hidden: false,
      maxBombs: 3, bombRange: 2, speedLevel: 1, canKick: false, shield: false,
      tacticalType: 'SHOCK', tacticalAmmo: { SHOCK: 3, CRYO: 0, C4: 0 }, score: 0
    };
  };

  room.startMatch = function() {
    if (this.matchStarted) return;
    this.matchStarted = true;
    this.matchStartTime = Date.now();
    this.matchTimeLeft = MATCH_TIME_LIMIT;
    this.lastTick = Date.now();
    this.tickInterval = setInterval(() => this.tick(), TICK_MS);
    this.broadcast('match_start', {
      code: this.code, mode: this.mode, capacity: this.capacity,
      staticGrid: this.staticGridB64, players: this.serializePlayersForStart(),
      timeLeft: this.matchTimeLeft
    });
  };

  room.serializePlayersForStart = function() {
    const out = {};
    for (const role in this.players) {
      const p = this.players[role];
      out[role] = { id: p.id, x: p.x, y: p.y, hp: p.hp, maxHp: p.maxHp,
        maxBombs: p.maxBombs, bombRange: p.bombRange, speedLevel: p.speedLevel,
        canKick: p.canKick, shield: p.shield, tacticalType: p.tacticalType,
        tacticalAmmo: { ...p.tacticalAmmo }, team: teamForIndex(indexByRole(role), this.capacity) };
    }
    return out;
  };

  room.tick = function() {
    const now = Date.now();
    const dt = Math.min(0.1, (now - this.lastTick) / 1000);
    this.lastTick = now;
    if (!this.matchStarted || this.closed) return;

    this.matchTimeLeft = Math.max(0, MATCH_TIME_LIMIT - (now - this.matchStartTime) / 1000);

    for (const role in this.players) {
      const p = this.players[role];
      if (!p.alive) continue;
      this.processPlayerInputs(p, dt);
    }
    this.updateBombs(dt);
    this.explosions = this.explosions.filter(e => e.ttl > 0);
    this.explosions.forEach(e => e.ttl -= dt);
    this.checkMatchEnd();
    this.broadcastVolatile('room_state', this.serializeRoomState());
  };

  room.processPlayerInputs = function(p, dt) {
    const speed = 120 * p.speedLevel;
    const moveX = p.dir.x * speed * dt;
    const moveY = p.dir.y * speed * dt;
    if (moveX !== 0 || moveY !== 0) {
      const newX = p.x + moveX, newY = p.y + moveY;
      const radius = PLAYER_RADIUS;
      let finalX = newX, finalY = newY;
      let tileX = Math.floor((finalX + (moveX > 0 ? radius : -radius)) / TILE_SIZE);
      let tileY = Math.floor(p.y / TILE_SIZE);
      if (this.isSolid(tileX, tileY)) finalX = p.x;
      tileX = Math.floor(p.x / TILE_SIZE);
      tileY = Math.floor((finalY + (moveY > 0 ? radius : -radius)) / TILE_SIZE);
      if (this.isSolid(tileX, tileY)) finalY = p.y;
      for (const b of this.bombs) {
        if (b.exploded) continue;
        const bx = b.c * TILE_SIZE, by = b.r * TILE_SIZE;
        if (finalX + radius > bx && finalX - radius < bx + TILE_SIZE && finalY + radius > by && finalY - radius < by + TILE_SIZE) {
          const owner = this.players[b.ownerId];
          if (owner !== p) { finalX = p.x; finalY = p.y; break; }
        }
      }
      p.x = finalX; p.y = finalY;
      const gx = Math.floor(p.x / TILE_SIZE), gy = Math.floor(p.y / TILE_SIZE);
      p.hidden = this.grid[gy]?.[gx] === CELL.BUSH;
      for (let i = this.powerups.length - 1; i >= 0; i--) {
        const pu = this.powerups[i];
        const dx = p.x - pu.x, dy = p.y - pu.y;
        if (dx*dx + dy*dy < (TILE_SIZE*0.6)*(TILE_SIZE*0.6)) {
          this.applyPowerup(p, pu.kind);
          this.broadcast('item_picked', { playerId: p.id, powerupId: pu.id, kind: pu.kind });
          this.powerups.splice(i, 1);
          recordMetric('powerupPickups');
        }
      }
    }
  };

  room.isSolid = function(c, r) {
    if (c < 0 || c >= GRID_SIZE || r < 0 || r >= GRID_SIZE) return true;
    const t = this.grid[r][c];
    return t === CELL.PILLAR || t === CELL.CRATE || t === CELL.AIRDROP_CRATE;
  };

  room.updateBombs = function(dt) {
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      if (b.exploded) { this.bombs.splice(i, 1); continue; }
      b.timer -= dt;
      if (b.timer <= 0) this.explodeBomb(b, i);
    }
  };

  room.explodeBomb = function(bomb, index) {
    bomb.exploded = true;
    this.bombs.splice(index, 1);
    const owner = this.players[bomb.ownerId];
    if (owner) owner.maxBombs = Math.max(1, owner.maxBombs);

    const cells = [{ c: bomb.c, r: bomb.r }];
    const dirs = [[0,-1],[0,1],[-1,0],[1,0]];
    for (const [dx, dy] of dirs) {
      for (let i = 1; i <= bomb.range; i++) {
        const c = bomb.c + dx * i, r = bomb.r + dy * i;
        if (c < 0 || c >= GRID_SIZE || r < 0 || r >= GRID_SIZE) break;
        const t = this.grid[r][c];
        if (t === CELL.PILLAR) break;
        if (t === CELL.CRATE || t === CELL.AIRDROP_CRATE) {
          this.grid[r][c] = CELL.FLOOR;
          if (Math.random() < 0.3) {
            const kinds = ['BOMB','RANGE','SPEED','KICK','SHIELD'];
            this.powerups.push({ id: 'PU_' + (++this.powerupSeq), x: (c+0.5)*TILE_SIZE, y: (r+0.5)*TILE_SIZE, kind: kinds[Math.floor(Math.random()*kinds.length)] });
          }
          cells.push({ c, r }); break;
        }
        cells.push({ c, r });
      }
    const blastTiles = new Set(cells.map(cc => cc.c + ',' + cc.r));
    for (const role in this.players) {
      const p = this.players[role];
      if (!p.alive || p.invuln) continue;
      const pc = Math.floor(p.x / TILE_SIZE), pr = Math.floor(p.y / TILE_SIZE);
      if (blastTiles.has(pc + ',' + pr)) this.damagePlayer(p, 1, bomb.ownerId);
    }
    this.broadcast('bomb_exploded', { bombId: bomb.id, cells, type: bomb.type, ownerId: bomb.ownerId });
    recordMetric('bombPlacements');
  };

  room.applyPowerup = function(p, kind) {
    if (kind === 'BOMB') p.maxBombs = Math.min(6, p.maxBombs + 1);
    else if (kind === 'RANGE') p.bombRange = Math.min(7, p.bombRange + 1);
    else if (kind === 'SPEED') p.speedLevel = Math.min(5, p.speedLevel + 1);
    else if (kind === 'KICK') p.canKick = true;
    else if (kind === 'SHIELD') p.shield = true;
  };

  room.damagePlayer = function(p, amount, killerId) {
    if (!p.alive || p.shield || p.invuln) return;
    p.hp -= amount;
    if (p.hp <= 0) { p.alive = false; p.hp = 0; this.broadcast('player_eliminated', { victimId: p.id, killerId, cause: 'bomb' }); }
    else { p.invuln = true; setTimeout(() => p.invuln = false, 2000); this.broadcast('player_hit', { playerId: p.id, hp: p.hp, killerId }); }
  };

  room.checkMatchEnd = function() {
    const alive = Object.values(this.players).filter(p => p.alive);
    if (alive.length <= 1) this.endMatch(alive[0]?.id || null);
    else if (this.matchTimeLeft <= 0) {
      let winner = alive.reduce((a, b) => a.hp > b.hp ? a : b, alive[0]);
      this.endMatch(alive[0]?.id || null);
    }
  };

  room.endMatch = function(winnerId) {
    if (this.closed) return;
    this.closed = true;
    if (this.tickInterval) { clearInterval(this.tickInterval); this.tickInterval = null; }
    const winner = winnerId ? this.players[winnerId] : null;
    this.broadcast('match_end', { winnerId, winnerName: winner?.name || 'Ninguém', players: this.serializePlayersForEnd(), duration: Math.floor((Date.now() - this.matchStartTime) / 1000) });
    recordMetric('matchesEnded');
    setTimeout(() => this.cleanup(), 5000);
  };

  room.serializePlayersForEnd = function() {
    const out = {};
    for (const role in this.players) { const p = this.players[role]; out[role] = { id: p.id, name: p.name, hp: p.hp, score: p.score, alive: p.alive }; }
    return out;
  };

  room.cleanup = function() { rooms.delete(this.code); };

  room.handleInput = function(role, input) {
    const p = this.players[role];
    if (!p || !p.alive || !this.matchStarted) return;
    if (input.dir) { p.dir = input.dir; }
    if (input.action) {
      switch (input.action) {
        case 'plant_bomb': this.tryPlantBomb(role); break;
        case 'use_dash': this.tryDash(role); break;
        case 'detonate_c4': this.tryDetonateC4(role); break;
        case 'use_tactical': this.tryUseTactical(role); break;
        case 'cycle_tactical': this.cycleTactical(role); break;
        case 'emote': this.broadcast('emote', { playerId: role, type: input.emoteType }); break;
      }
    }
  };

  room.tryPlantBomb = function(role) {
    const p = this.players[role]; if (!p || !p.alive) return false;
    const activeNormal = this.bombs.filter(b => b.ownerId === role && b.type === 'NORMAL' && !b.exploded).length;
    if (activeNormal >= p.maxBombs) return false;
    const gc = Math.floor(p.x / TILE_SIZE), gr = Math.floor(p.y / TILE_SIZE);
    if (this.grid[gr][gc] !== CELL.FLOOR && this.grid[gr][gc] !== CELL.BUSH) return false;
    if (this.bombs.some(b => !b.exploded && b.c === gc && b.r === gr)) return false;
    const bomb = { id: 'B_' + (++this.bombSeq), type: 'NORMAL', c: gc, r: gr, x: (gc+0.5)*TILE_SIZE, y: (gr+0.5)*TILE_SIZE, ownerId: role, range: p.bombRange, timer: BOMB_FUSE, exploded: false };
    this.bombs.push(bomb); p.maxBombs--;
    this.broadcast('bomb_planted', { bombId: bomb.id, c: gc, r: gr, type: 'NORMAL', range: p.bombRange, ownerId: role });
    recordMetric('bombPlacements'); return true;
  };

  room.tryDash = function(role) {
    const p = this.players[role]; if (!p || !p.alive) return;
    p.dashing = true; p.dashEnd = Date.now() + 150; p.dashDir = { ...p.dir }; p.invuln = true;
    setTimeout(() => { p.dashing = false; p.invuln = false; }, 150);
    this.broadcast('player_dash', { playerId: role, dir: p.dir }); recordMetric('dashUses');
  };

  room.tryDetonateC4 = function(role) {
    const p = this.players[role]; if (!p) return;
    const c4s = this.bombs.filter(b => b.ownerId === role && b.type === 'C4' && !b.exploded);
    c4s.forEach(b => { b.timer = 0.01; });
    if (c4s.length) this.broadcast('c4_detonated', { playerId: role });
  };

  room.tryUseTactical = function(role) {
    const p = this.players[role]; if (!p || p.tacticalAmmo[p.tacticalType] <= 0) return;
    const gc = Math.floor(p.x / TILE_SIZE), gr = Math.floor(p.y / TILE_SIZE);
    if (this.grid[gr][gc] !== CELL.FLOOR && this.grid[gr][gc] !== CELL.BUSH) return;
    if (this.bombs.some(b => !b.exploded && b.c === gc && b.r === gr)) return;
    const bomb = { id: 'B_' + (++this.bombSeq), type: p.tacticalType, c: gc, r: gr, x: (gc+0.5)*TILE_SIZE, y: (gr+0.5)*TILE_SIZE, ownerId: role, range: p.bombRange, timer: 0, exploded: false };
    if (p.tacticalType === 'SHOCK') bomb.timer = BOMB_FUSE_SHOCK;
    else if (p.tacticalType === 'CRYO') bomb.timer = BOMB_FUSE_CRYO;
    else if (p.tacticalType === 'C4') bomb.timer = BOMB_FUSE_C4;
    this.bombs.push(bomb); p.tacticalAmmo[p.tacticalType]--;
    this.broadcast('bomb_planted', { bombId: bomb.id, c: gc, r: gr, type: p.tacticalType, range: p.bombRange, ownerId: role });
    recordMetric('tacticalUses', p.tacticalType);
  };

  room.cycleTactical = function(role) {
    const p = this.players[role]; if (!p) return;
    const order = ['SHOCK', 'CRYO', 'C4'];
    const idx = ['SHOCK', 'CRYO', 'C4'].indexOf(p.tacticalType);
    p.tacticalType = ['SHOCK', 'CRYO', 'C4'][(idx + 1) % 3];
    this.broadcast('tactical_cycled', { playerId: role, type: p.tacticalType });
  };

  room.serializeRoomState = function() {
    const players = [];
    for (const role in this.players) {
      const p = this.players[role];
      players.push({ id: p.id, x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, dir: p.dir, hp: p.hp, alive: p.alive, hidden: p.hidden, maxBombs: p.maxBombs, bombRange: p.bombRange, tacticalType: p.tacticalType, tacticalAmmo: p.tacticalAmmo[p.tacticalType] });
    }
    const bombs = this.bombs.filter(b => !b.exploded).map(b => ({ id: b.id, c: b.c, r: b.r, type: b.type, timer: Math.round(b.timer * 10) / 10, ownerId: b.ownerId }));
    const powerups = this.powerups.map(pu => ({ id: pu.id, c: Math.floor(pu.x / TILE_SIZE), r: Math.floor(pu.y / TILE_SIZE), kind: pu.kind }));
    return { players, bombs, powerups, timeLeft: Math.round(this.matchTimeLeft) };
  };

  room.broadcast = function(event, data) {
    for (const role in this.sockets) for (const ws of this.sockets[role]) try { ws.emit(event, data); } catch (e) { }
  };
  room.broadcastVolatile = function(event, data) {
    for (const role in this.sockets) for (const ws of this.sockets[role]) try { ws.volatile.emit(event, data); } catch (e) { }
  };

  return room;
}

module.exports = { createGameRoom, buildArena, serializeStaticGrid, CELL, TILE_SIZE, GRID_SIZE, PLAYER_RADIUS, TICK_RATE, TICK_MS, MATCH_TIME_LIMIT, BOMB_FUSE, BOMB_FUSE_SHOCK, BOMB_FUSE_CRYO, BOMB_FUSE_C4, POWERUP_TYPES, TACTICAL_TYPES, SPAWN_COORDS, ROLE_ORDER, GRID_SIZE, GRID_MID, WORLD_PX, PLAYER_RADIUS, TICK_RATE, TICK_MS, MATCH_TIME_LIMIT };