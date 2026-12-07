const GRID_SIZE = 35;
const TILE_SIZE = 40;
const CELL = { FLOOR: 0, CRUSHED: 1, PILLAR: 2, CRATE: 3, BUSH: 4, AIRDROP_CRATE: 5 };
const MATCH_TIME_LIMIT = 180;
const TICK_RATE = 20;
const TICK_MS = 50;
const BOMB_FUSE = 2.35;
const BOMB_FUSE_SHOCK = 1.35;
const BOMB_FUSE_CRYO = 1.15;
const BOMB_FUSE_C4 = 30;
const PLAYER_RADIUS = 14;

const ROLE_ORDER = ['host', 'guest', 'M3', 'M4', 'M5', 'M6'];
const SPAWN_COORDS = [{c:2,r:2},{c:32,r:2},{c:2,r:32},{c:32,r:32},{c:17,r:2},{c:17,r:32},{c:2,r:17},{c:32,r:17}];

function buildArena(grid) {}
function serializeStaticGrid(grid) { return ''; }
function indexByRole(r) { if (r === 'host') return 0; if (r === 'guest') return 1; const m = /^M(\d+)$/.exec(r); return m ? (Number(m[1]) - 1) : -1; }
function teamForIndex(i, cap) { const half = Math.floor((cap || 2) / 2); return i < half ? 1 : 2; }
function sanitizeName(raw, fallback) { return String(raw == null ? '' : raw).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24) || fallback; }
function sanitizeAvatar(raw) { const s = String(raw == null ? '' : raw).trim(); return s ? s.slice(0, 3) : '🐍'; }
const crypto = { randomBytes: (n) => Buffer.from('0'.repeat(n*2), 'hex') };

class GameRoom {
  constructor(code, mode, hostName, hostAvatar) {
    this.code = code;
    this.mode = mode;
    this.capacity = mode === '2v2' ? 4 : mode === '3v3' ? 6 : 2;
    this.created = Date.now();
    this.updated = Date.now();
    this.closed = false;
    this.hostMigrated = false;

    this.grid = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(CELL.FLOOR));
    buildArena(this.grid);
    this.staticGridB64 = serializeStaticGrid(this.grid);

    this.peers = {};
    const roles = ROLE_ORDER.slice(0, this.capacity);
    roles.forEach(r => { this.peers[r] = null; });
    const hostToken = crypto.randomBytes(16).toString('hex');
    this.peers.host = { token: hostToken, name: sanitizeName(hostName, 'Host'), avatar: sanitizeAvatar(hostAvatar), since: Date.now() };

    this.players = {};
    this.bombs = [];
    this.powerups = [];
    this.explosions = [];
    this.bombSeq = 0;
    this.powerupSeq = 0;
    this.explosionSeq = 0;

    this.matchStarted = false;
    this.matchStartTime = 0;
    this.matchTimeLeft = MATCH_TIME_LIMIT;
    this.tickInterval = null;
    this.lastTick = Date.now();

    this.sockets = {};
    roles.forEach(r => { this.sockets[r] = new Set(); });
  }

  addPlayer(role, name, avatar) {
    const token = crypto.randomBytes(16).toString('hex');
    this.peers[role] = { token, name: sanitizeName(name, role), avatar: sanitizeAvatar(avatar), since: Date.now() };
    this.initPlayerState(role);
    return { token, role, index: indexByRole(role), team: teamForIndex(indexByRole(role), this.capacity) };
  }

  initPlayerState(role) {
    const idx = indexByRole(role);
    const sp = SPAWN_COORDS[idx % SPAWN_COORDS.length];
    this.players[role] = {
      id: role, x: (sp.c + 0.5) * TILE_SIZE, y: (sp.r + 0.5) * TILE_SIZE,
      dir: { x: 0, y: 0 }, hp: 2, maxHp: 2, alive: true, hidden: false,
      maxBombs: 3, bombRange: 2, speedLevel: 1, canKick: false, shield: false,
      tacticalType: 'SHOCK', tacticalAmmo: { SHOCK: 3, CRYO: 0, C4: 0 }, score: 0
    };
  }

  startMatch() {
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
  }

  serializePlayersForStart() {
    const out = {};
    for (const role in this.players) {
      const p = this.players[role];
      out[role] = { id: p.id, x: p.x, y: p.y, hp: p.hp, maxHp: p.maxHp,
        maxBombs: p.maxBombs, bombRange: p.bombRange, speedLevel: p.speedLevel,
        canKick: p.canKick, shield: p.shield, tacticalType: p.tacticalType,
        tacticalAmmo: { ...p.tacticalAmmo }, team: teamForIndex(indexByRole(role), this.capacity) };
    }
    return out;
  }

  tick() {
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
  }

  processPlayerInputs(p, dt) {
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
        }
      }
    }
  }

  isSolid(c, r) {
    if (c < 0 || c >= GRID_SIZE || r < 0 || r >= GRID_SIZE) return true;
    const t = this.grid[r][c];
    return t === CELL.PILLAR || t === CELL.CRATE || t === CELL.AIRDROP_CRATE;
  }

  updateBombs(dt) {
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      if (b.exploded) { this.bombs.splice(i, 1); continue; }
      b.timer -= dt;
      if (b.timer <= 0) this.explodeBomb(b, i);
    }
  }

  explodeBomb(bomb, index) {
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
            this.powerups.push({ id: `PU_${++this.powerupSeq}`, x: (c+0.5)*TILE_SIZE, y: (r+0.5)*TILE_SIZE, kind: kinds[Math.floor(Math.random()*kinds.length)] });
          }
          cells.push({ c, r }); break;
        }
        cells.push({ c, r });
      }
    const blastTiles = new Set(cells.map(cc => `${cc.c},${cc.r}`));
    for (const role in this.players) {
      const p = this.players[role];
      if (!p.alive || p.invuln) continue;
      const pc = Math.floor(p.x / TILE_SIZE), pr = Math.floor(p.y / TILE_SIZE);
      if (blastTiles.has(`${pc},${pr}`)) this.damagePlayer(p, 1, bomb.ownerId);
    }
    this.broadcast('bomb_exploded', { bombId: bomb.id, cells, type: bomb.type, ownerId: bomb.ownerId });
  }

  applyPowerup(p, kind) {
    if (kind === 'BOMB') p.maxBombs = Math.min(6, p.maxBombs + 1);
    else if (kind === 'RANGE') p.bombRange = Math.min(7, p.bombRange + 1);
    else if (kind === 'SPEED') p.speedLevel = Math.min(5, p.speedLevel + 1);
    else if (kind === 'KICK') p.canKick = true;
    else if (kind === 'SHIELD') p.shield = true;
  }

  damagePlayer(p, amount, killerId) {
    if (!p.alive || p.shield || p.invuln) return;
    p.hp -= amount;
    if (p.hp <= 0) { p.alive = false; p.hp = 0; this.broadcast('player_eliminated', { victimId: p.id, killerId, cause: 'bomb' }); }
    else { p.invuln = true; setTimeout(() => p.invuln = false, 2000); this.broadcast('player_hit', { playerId: p.id, hp: p.hp, killerId }); }
  }

  checkMatchEnd() {
    const alive = Object.values(this.players).filter(p => p.alive);
    if (alive.length <= 1) this.endMatch(alive[0]?.id || null);
    else if (this.matchTimeLeft <= 0) {
      let winner = alive.reduce((a, b) => a.hp > b.hp ? a : b, alive[0]);
      this.endMatch(winner?.id || null);
    }
  }

  endMatch(winnerId) {
    if (this.closed) return;
    this.closed = true;
    if (this.tickInterval) { clearInterval(this.tickInterval); this.tickInterval = null; }
    const winner = winnerId ? this.players[winnerId] : null;
    this.broadcast('match_end', { winnerId, winnerName: winner?.name || 'Ninguém', players: this.serializePlayersForEnd(), duration: Math.floor((Date.now() - this.matchStartTime) / 1000) });
    setTimeout(() => this.cleanup(), 5000);
  }

  serializePlayersForEnd() {
    const out = {};
    for (const role in this.players) { const p = this.players[role]; out[role] = { id: p.id, name: p.name, hp: p.hp, score: p.score, alive: p.alive }; }
    return out;
  }

  cleanup() { /* rooms.delete(this.code); */ }

  handleInput(role, input) {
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
  }

  tryPlantBomb(role) {
    const p = this.players[role]; if (!p || !p.alive) return false;
    const activeNormal = this.bombs.filter(b => b.ownerId === role && b.type === 'NORMAL' && !b.exploded).length;
    if (activeNormal >= p.maxBombs) return false;
    const gc = Math.floor(p.x / TILE_SIZE), gr = Math.floor(p.y / TILE_SIZE);
    if (this.grid[gr][gc] !== CELL.FLOOR && this.grid[gr][gc] !== CELL.BUSH) return false;
    if (this.bombs.some(b => !b.exploded && b.c === gc && b.r === gr)) return false;
    const bomb = { id: `B_${++this.bombSeq}`, type: 'NORMAL', c: gc, r: gr, x: (gc+0.5)*TILE_SIZE, y: (gr+0.5)*TILE_SIZE, ownerId: role, range: p.bombRange, timer: 2.35, exploded: false };
    this.bombs.push(bomb); p.maxBombs--;
    this.broadcast('bomb_planted', { bombId: bomb.id, c: gc, r: gr, type: 'NORMAL', range: p.bombRange, ownerId: role });
    return true;
  }

  tryDash(role) {
    const p = this.players[role]; if (!p || !p.alive) return;
    p.dashing = true; p.dashEnd = Date.now() + 150; p.dashDir = { ...p.dir }; p.invuln = true;
    setTimeout(() => { p.dashing = false; p.invuln = false; }, 150);
    this.broadcast('player_dash', { playerId: role, dir: p.dir });
  }

  tryDetonateC4(role) {
    const p = this.players[role]; if (!p) return;
    const c4s = this.bombs.filter(b => b.ownerId === role && b.type === 'C4' && !b.exploded);
    c4s.forEach(b => { b.timer = 0.01; });
    if (c4s.length) this.broadcast('c4_detonated', { playerId: role });
  }

  tryUseTactical(role) {
    const p = this.players[role]; if (!p || p.tacticalAmmo[p.tacticalType] <= 0) return;
    const gc = Math.floor(p.x / TILE_SIZE), gr = Math.floor(p.y / TILE_SIZE);
    if (this.grid[gr][gc] !== CELL.FLOOR && this.grid[gr][gc] !== CELL.BUSH) return;
    if (this.bombs.some(b => !b.exploded && b.c === gc && b.r === gr)) return;
    const bomb = { id: `B_${++this.bombSeq}`, type: p.tacticalType, c: gc, r: gr, x: (gc+0.5)*TILE_SIZE, y: (gr+0.5)*TILE_SIZE, ownerId: role, range: p.bombRange, timer: 0, exploded: false };
    if (p.tacticalType === 'SHOCK') bomb.timer = 1.35;
    else if (p.tacticalType === 'CRYO') bomb.timer = 1.15;
    else if (p.tacticalType === 'C4') bomb.timer = 30;
    this.bombs.push(bomb); p.tacticalAmmo[p.tacticalType]--;
    this.broadcast('bomb_planted', { bombId: bomb.id, c: gc, r: gr, type: p.tacticalType, range: p.bombRange, ownerId: role });
  }

  cycleTactical(role) {
    const p = this.players[role]; if (!p) return;
    const order = ['SHOCK', 'CRYO', 'C4'];
    const idx = order.indexOf(p.tacticalType);
    p.tacticalType = order[(idx + 1) % order.length];
    this.broadcast('tactical_cycled', { playerId: role, type: p.tacticalType });
  }

  serializeRoomState() {
    const players = [];
    for (const role in this.players) {
      const p = this.players[role];
      players.push({ id: p.id, x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, dir: p.dir, hp: p.hp, alive: p.alive, hidden: p.hidden, maxBombs: p.maxBombs, bombRange: p.bombRange, tacticalType: p.tacticalType, tacticalAmmo: p.tacticalAmmo[p.tacticalType] });
    }
    const bombs = this.bombs.filter(b => !b.exploded).map(b => ({ id: b.id, c: b.c, r: b.r, type: b.type, timer: Math.round(b.timer * 10) / 10, ownerId: b.ownerId }));
    const powerups = this.powerups.map(pu => ({ id: pu.id, c: Math.floor(pu.x / TILE_SIZE), r: Math.floor(pu.y / TILE_SIZE), kind: pu.kind }));
    return { players, bombs, powerups, timeLeft: Math.round(this.matchTimeLeft) };
  }

  broadcast(event, data) { console.log('broadcast', event); }
  broadcastVolatile(event, data) { console.log('broadcastVolatile', event); }
} // FIM DA CLASS GameRoom

console.log('Class parsed successfully!');
const room = new GameRoom('TEST', '1v1', 'Host', '🐍');
console.log('Instance created:', room.code);