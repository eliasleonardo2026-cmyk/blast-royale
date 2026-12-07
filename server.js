'use strict';
/* =========================================================================
   BLAST ROYALE — Servidor Autoritativo Socket.IO + HTTP API
   ========================================================================= */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { Server } = require('socket.io');

// ========== CONSTANTES ==========
const ROOT = __dirname;
const PORT = Number(process.env.PORT || 8123);
const HOST = process.env.HOST || '0.0.0.0';
const ROOM_TTL_MS = 120 * 60 * 1000;
const MAX_BODY = 256 * 1024;
const MAX_QUEUE = 240;
const POLL_TIMEOUT_MS = 4000;
const TILE_SIZE = 40;
const GRID_SIZE = 35;
const GRID_MID = 17;
const WORLD_PX = GRID_SIZE * TILE_SIZE;
const PLAYER_RADIUS = 14;
const TICK_RATE = 20;
const TICK_MS = 50;
const MATCH_TIME_LIMIT = 180;
const CELL = { FLOOR: 0, CRUSHED: 1, PILLAR: 2, CRATE: 3, BUSH: 4, AIRDROP_CRATE: 5 };
const BOMB_FUSE = 2.35;
const BOMB_FUSE_SHOCK = 1.35;
const BOMB_FUSE_CRYO = 1.15;
const BOMB_FUSE_C4 = 30;
const SPAWN_COORDS = [{c:2,r:2},{c:32,r:2},{c:2,r:32},{c:32,r:32},{c:17,r:2},{c:17,r:32},{c:2,r:17},{c:32,r:17}];
const ROLE_ORDER = ['host','guest','M3','M4','M5','M6'];
const POWERUP_TYPES = { BOMB: {kind:'BOMB'}, RANGE: {kind:'RANGE'}, SPEED: {kind:'SPEED'}, KICK: {kind:'KICK'}, SHIELD: {kind:'SHIELD'}, GOLD: {kind:'GOLD'} };
const TACTICAL_TYPES = { SHOCK: 'SHOCK', CRYO: 'CRYO', C4: 'C4' };

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://www.gstatic.com https://*.firebaseio.com https://*.googleapis.com https://apis.google.com https://accounts.google.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https:; img-src 'self' data: blob: https:; media-src 'self' data: blob:; connect-src 'self' https: wss: ws: blob:; worker-src 'self' blob:; frame-src 'self' https://*.firebaseio.com https://*.googleapis.com https://*.firebaseapp.com https://accounts.google.com; object-src 'none'; base-uri 'self'; form-action 'self' https://*.firebaseapp.com https://accounts.google.com; frame-ancestors 'self'"
};

const rateBuckets = new Map();
const TRUST_PROXY = !/^(0|false|no|off)$/i.test(String(process.env.TRUST_PROXY || ''));
function clientIp(req) { if (TRUST_PROXY) { const fwd = req.headers['x-forwarded-for']; if (fwd) { const p = fwd.split(',').map(s=>s.trim()).filter(Boolean); if (p.length) return p[p.length-1]; } } return (req.socket && req.socket.remoteAddress) || 'unknown'; }
const ALLOWED_ORIGINS = new Set(String(process.env.ALLOWED_ORIGINS || '').split(',').map(s=>s.trim()).filter(Boolean));
function originAllowed(req) { const o = req.headers.origin; if (!o) return true; if (ALLOWED_ORIGINS.has(o)) return true; try { const u = new URL(o); const h = String(req.headers.host||'').toLowerCase(); if (u.host.toLowerCase()===h) return true; if (u.hostname==='localhost'||u.hostname==='127.0.0.1') return true; } catch(e){} return false; }
function rateLimit(bucket, limit, windowMs) { const now = Date.now(); let e = rateBuckets.get(bucket); if (!e || now >= e.reset) { e = {count:0, reset:now+windowMs}; rateBuckets.set(bucket,e); } e.count++; return e.count <= limit; }

// ========== SALAS ==========
const rooms = new Map();
const queue = new Map();
const metrics = { matchesStarted:0, matchesEnded:0, matchesByMode:{}, bombPlacements:0, powerupPickups:0, dashUses:0, tacticalUses:{}, errors:[], hostMigrations:0, rejoins:0, queueJoins:0, queueMatches:0 };
metrics.startedAt = Date.now();

function recordMetric(key, val=1) { if (metrics[key]!==undefined) { if (typeof metrics[key]==='number') metrics[key]+=val; else if (typeof metrics[key]==='object'&&metrics[key]) metrics[key][val]=(metrics[key][val]||0)+1; else if (Array.isArray(metrics[key])) metrics[key].push(val); } }
function getMetricsSnapshot() { const now=Date.now(); return { ts:now, matchesStarted:metrics.matchesStarted, matchesEnded:metrics.matchesEnded, matchesByMode:{...metrics.matchesByMode}, bombPlacements:metrics.bombPlacements, powerupPickups:metrics.powerupPickups, dashUses:metrics.dashUses, tacticalUses:{...metrics.tacticalUses}, errorsCount:metrics.errors.length, activeRooms:rooms.size, hostMigrations:metrics.hostMigrations, rejoins:metrics.rejoins, queueJoins:metrics.queueJoins, queueMatches:metrics.queueMatches, uptimeSec:Math.floor((now-metrics.startedAt)/1000) }; }

function roomCode() { const a='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; for(let t=0;t<50;t++){ const b=crypto.randomBytes(4); let c=''; for(let i=0;i<4;i++) c+=a[b[i]%a.length]; if(!rooms.has(c)) return c; } return String(Date.now()).slice(-5); }
function roleByIndex(i) { return ROLE_ORDER[i]||('M'+(i+1)); }
function indexByRole(r) { if (r==='host') return 0; if (r==='guest') return 1; const m=/^M(\d+)$/.exec(r); return m?Number(m[1])-1:-1; }
function teamForIndex(i,cap) { const h=Math.floor((cap||2)/2); return i<h?1:2; }
function sanitizeName(raw,fb) { return String(raw==null?'':raw).replace(/[\u0000-\u001f\u007f<>]/g,'').replace(/\s+/g,' ').trim().slice(0,24)||fb; }
function sanitizeAvatar(raw) { const s=String(raw==null?'':raw).trim(); return s?s.slice(0,3):'🐍'; }
function peersInfo(room) { const cap=room.capacity||2; return ROLE_ORDER.slice(0,cap).map(r=>{ const m=room.peers[r]; const idx=indexByRole(r); return {role, index:idx, team:teamForIndex(idx,cap), name:m?String(m.name):'', av:m?(m.avatar||'🐍'):'', present:!!m}; }); }
function countPresent(room) { let n=0; for(const r in room.peers) if(room.peers[r]) n++; return n; }
function peerRole(room,token) { if(!room||!token) return null; for(const r in room.peers) if(room.peers[r]&&room.peers[r].token===token) return r; return null; }
function firstFreeRole(room) { for(const r of ROLE_ORDER.slice(0,room.capacity||2)) if(!room.peers[r]) return r; return null; }
function teamForIndex(i,cap) { const h=Math.floor((cap||2)/2); return i<h?1:2; }
function sanitizeName(raw,fb) { return String(raw==null?'':raw).replace(/[\u0000-\u001f\u007f<>]/g,'').replace(/\s+/g,' ').trim().slice(0,24)||fb; }
function sanitizeAvatar(raw) { const s=String(raw==null?'':raw).trim(); return s?s.slice(0,3):'🐍'; }

// ========== BUILD ARENA ==========
function buildArena(grid) {
  for(let c=0;c<35;c++){grid[0][c]=2;grid[34][c]=2;}
  for(let r=0;r<35;r++){grid[r][0]=2;grid[r][34]=2;}
  for(let r=2;r<33;r+=2){for(let c=2;c<33;c+=2)grid[r][c]=2;}
  const spawnSet=new Set(); SPAWN_COORDS.forEach(sp=>{for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++)spawnSet.add(`${sp.c+dc},${sp.r+dr}`);});
  for(let r=1;r<34;r++){for(let c=1;c<34;c++){if(grid[r][c]===0&&!spawnSet.has(c+','+r)&&Math.random()<0.7)grid[r][c]=3;}}
  for(let r=1;r<34;r++){for(let c=1;c<34;c++){if(grid[r][c]===0&&Math.random()<0.08)grid[r][c]=4;}}
}

function serializeStaticGrid(grid) { const arr=new Uint8Array(35*35); for(let r=0;r<35;r++)for(let c=0;c<35;c++)arr[r*35+c]=grid[r][c]; return Buffer.from(arr).toString('base64'); }

// ========== GAME ROOM FACTORY ==========
function createGameRoom(code, mode, hostName, hostAvatar) {
  const capacity = mode==='2v2'?4:mode==='3v3'?6:2;
  const roles = ROLE_ORDER.slice(0,capacity);
  const hostToken = crypto.randomBytes(16).toString('hex');

  const room = {
    code, mode, capacity, created:Date.now(), updated:Date.now(), closed:false, hostMigrated:false,
    grid: Array.from({length:35},()=>Array(35).fill(0)),
    peers:{}, players:{}, bombs:[], powerups:[], explosions:[],
    bombSeq:0, powerupSeq:0, explosionSeq:0,
    matchStarted:false, matchStartTime:0, matchTimeLeft:180,
    tickInterval:null, lastTick:Date.now(), sockets:{}
  };

  buildArena(room.grid);
  room.staticGridB64 = Buffer.from((()=>{const arr=new Uint8Array(35*35); for(let r=0;r<35;r++)for(let c=0;c<35;c++)arr[r*35+c]=room.grid[r][c]; return arr;})()).toString('base64');

  roles.forEach(r=>{room.peers[r]=null; room.sockets[r]=new Set();});
  room.peers.host = { token:hostToken, name:sanitizeName(hostName,'Host'), avatar:sanitizeAvatar(hostAvatar), since:Date.now() };

  room.addPlayer = function(role,name,avatar) {
    const token = crypto.randomBytes(16).toString('hex');
    this.peers[role] = { token, name:sanitizeName(name,role), avatar:sanitizeAvatar(avatar), since:Date.now() };
    this.initPlayerState(role);
    return { token, role, index:indexByRole(role), team:teamForIndex(indexByRole(role),this.capacity) };
  };

  room.initPlayerState = function(role) {
    const idx = indexByRole(role);
    const sp = SPAWN_COORDS[idx % SPAWN_COORDS.length];
    this.players[role] = { id:role, x:(sp.c+0.5)*40, y:(sp.r+0.5)*40, dir:{x:0,y:0}, hp:2, maxHp:2, alive:true, hidden:false, maxBombs:3, bombRange:2, speedLevel:1, canKick:false, shield:false, tacticalType:'SHOCK', tacticalAmmo:{SHOCK:3,CRYO:0,C4:0}, score:0 };
  };

  room.startMatch = function() {
    if (this.matchStarted) return;
    this.matchStarted = true; this.matchStartTime = Date.now(); this.matchTimeLeft = 180; this.lastTick = Date.now();
    this.tickInterval = setInterval(() => this.tick(), 50);
    this.broadcast('match_start', { code:this.code, mode:this.mode, capacity:this.capacity, staticGrid:this.staticGridB64, players:this.serializePlayersForStart(), timeLeft:this.matchTimeLeft });
  };

  room.serializePlayersForStart = function() {
    const out = {};
    for (const role in this.players) { const p=this.players[role]; out[role] = { id:p.id, x:p.x, y:p.y, hp:p.hp, maxHp:p.maxHp, maxBombs:p.maxBombs, bombRange:p.bombRange, speedLevel:p.speedLevel, canKick:p.canKick, shield:p.shield, tacticalType:p.tacticalType, tacticalAmmo:{...p.tacticalAmmo}, team:teamForIndex(indexByRole(role),this.capacity) }; }
    return out;
  };

  room.tick = function() {
    const now = Date.now(); const dt = Math.min(0.1, (now - this.lastTick)/1000); this.lastTick = now;
    if (!this.matchStarted || this.closed) return;
    this.matchTimeLeft = Math.max(0, 180 - (now - this.matchStartTime)/1000);
    for (const role in this.players) { const p=this.players[role]; if (!p.alive) continue; this.processPlayerInputs(p, dt); }
    this.updateBombs(dt);
    this.explosions = this.explosions.filter(e=>e.ttl>0); this.explosions.forEach(e=>e.ttl-=dt);
    this.checkMatchEnd();
    this.broadcastVolatile('room_state', this.serializeRoomState());
  };

  room.processPlayerInputs = function(p, dt) {
    const speed = 120 * p.speedLevel;
    const moveX = p.dir.x * speed * dt, moveY = p.dir.y * speed * dt;
    if (moveX!==0 || moveY!==0) {
      let newX = p.x + moveX, newY = p.y + moveY; const radius = 14;
      let fx = newX, fy = newY;
      let tx = Math.floor((fx + (moveX>0?radius:-radius))/40), ty = Math.floor(p.y/40);
      if (this.isSolid(tx,ty)) fx = p.x;
      tx = Math.floor(p.x/40); ty = Math.floor((fy + (moveY>0?radius:-radius))/40);
      if (this.isSolid(tx,ty)) fy = p.y;
      for (const b of this.bombs) { if (b.exploded) continue; const bx=b.c*40,by=b.r*40; if (fx+radius>bx && fx-radius<bx+40 && fy+radius>by && fy-radius<by+40) { const o=this.players[b.ownerId]; if (o!==p) { fx=p.x; fy=p.y; break; } } }
      p.x = fx; p.y = fy;
      const gx = Math.floor(p.x/40), gy = Math.floor(p.y/40); p.hidden = this.grid[gy]?.[gx]===4;
      for (let i=this.powerups.length-1;i>=0;i--) { const pu=this.powerups[i]; const dx=p.x-pu.x, dy=p.y-pu.y; if (dx*dx+dy*dy < 576) { this.applyPowerup(p, pu.kind); this.broadcast('item_picked',{playerId:p.id,powerupId:pu.id,kind:pu.kind}); this.powerups.splice(i,1); recordMetric('powerupPickups'); } }
    }
  };

  room.isSolid = function(c,r) { if (c<0||c>=35||r<0||r>=35) return true; const t=this.grid[r][c]; return t===2||t===3||t===5; };

  room.updateBombs = function(dt) {
    for (let i=this.bombs.length-1;i>=0;i--) { const b=this.bombs[i]; if (b.exploded) { this.bombs.splice(i,1); continue; } b.timer -= dt; if (b.timer<=0) this.explodeBomb(b,i); }
  };

  room.explodeBomb = function(bomb, index) {
    bomb.exploded = true; this.bombs.splice(index,1);
    const owner = this.players[bomb.ownerId]; if (owner) owner.maxBombs = Math.max(1, owner.maxBombs);
    const cells = [{c:bomb.c, r:bomb.r}]; const dirs = [[0,-1],[0,1],[-1,0],[1,0]];
    for (const [dx,dy] of dirs) { for (let i=1;i<=bomb.range;i++) { const c=bomb.c+dx*i, r=bomb.r+dy*i; if (c<0||c>=35||r<0||r>=35) break; const t=this.grid[r][c]; if (t===2) break; if (t===3||t===5) { this.grid[r][c]=0; if (Math.random()<0.3) { const kinds=['BOMB','RANGE','SPEED','KICK','SHIELD']; this.powerups.push({id:'PU_'+(++this.powerupSeq), x:(c+0.5)*40, y:(r+0.5)*40, kind:kinds[Math.floor(Math.random()*kinds.length)] }); } cells.push({c,r}); break; } cells.push({c,r}); } }
    const blastTiles = new Set(cells.map(cc=>cc.c+','+cc.r));
    for (const role in this.players) { const p=this.players[role]; if (!p.alive||p.invuln) continue; const pc=Math.floor(p.x/40), pr=Math.floor(p.y/40); if (blastTiles.has(pc+','+pr)) this.damagePlayer(p,1,bomb.ownerId); }
    this.broadcast('bomb_exploded', {bombId:bomb.id, cells, type:bomb.type, ownerId:bomb.ownerId});
    recordMetric('bombPlacements');
  };

  room.applyPowerup = function(p, kind) { if (kind==='BOMB') p.maxBombs=Math.min(6,p.maxBombs+1); else if (kind==='RANGE') p.bombRange=Math.min(7,p.bombRange+1); else if (kind==='SPEED') p.speedLevel=Math.min(5,p.speedLevel+1); else if (kind==='KICK') p.canKick=true; else if (kind==='SHIELD') p.shield=true; };
  room.damagePlayer = function(p, amount, killerId) { if (!p.alive||p.shield||p.invuln) return; p.hp -= amount; if (p.hp<=0) { p.alive=false; p.hp=0; this.broadcast('player_eliminated',{victimId:p.id,killerId,cause:'bomb'}); } else { p.invuln=true; setTimeout(()=>p.invuln=false,2000); this.broadcast('player_hit',{playerId:p.id,hp:p.hp,killerId}); } };

  room.checkMatchEnd = function() { const alive=Object.values(this.players).filter(p=>p.alive); if (alive.length<=1) this.endMatch(alive[0]?.id||null); else if (this.matchTimeLeft<=0) { let w=alive.reduce((a,b)=>a.hp>b.hp?a:b,alive[0]); this.endMatch(w?.id||null); } };
  room.endMatch = function(winnerId) { if (this.closed) return; this.closed=true; if (this.tickInterval) {clearInterval(this.tickInterval); this.tickInterval=null;} const w=winnerId?this.players[winnerId]:null; this.broadcast('match_end',{winnerId,winnerName:w?.name||'Ninguém',players:this.serializePlayersForEnd(),duration:Math.floor((Date.now()-this.matchStartTime)/1000)}); recordMetric('matchesEnded'); setTimeout(()=>this.cleanup(),5000); };
  room.serializePlayersForEnd = function() { const out={}; for(const r in this.players){const p=this.players[r];out[r]={id:p.id,name:p.name,hp:p.hp,score:p.score,alive:p.alive};} return out; };
  room.cleanup = function() { rooms.delete(this.code); };

  room.handleInput = function(role, input) { const p=this.players[role]; if (!p||!p.alive||!this.matchStarted) return; if (input.dir) p.dir = input.dir; if (input.action) { switch(input.action) { case 'plant_bomb': this.tryPlantBomb(role); break; case 'use_dash': this.tryDash(role); break; case 'detonate_c4': this.tryDetonateC4(role); break; case 'use_tactical': this.tryUseTactical(role); break; case 'cycle_tactical': this.cycleTactical(role); break; case 'emote': this.broadcast('emote',{playerId:role,type:input.emoteType}); break; } } };

  room.tryPlantBomb = function(role) { const p=this.players[role]; if (!p||!p.alive) return false; const active=this.bombs.filter(b=>b.ownerId===role&&b.type==='NORMAL'&&!b.exploded).length; if (active>=p.maxBombs) return false; const gc=Math.floor(p.x/40),gr=Math.floor(p.y/40); if (this.grid[gr][gc]!==0 && this.grid[gr][gc]!==4) return false; if (this.bombs.some(b=>!b.exploded&&b.c===gc&&b.r===gr)) return false; const bomb = {id:'B_'+(++this.bombSeq), type:'NORMAL', c:gc, r:gr, x:(gc+0.5)*40, y:(gr+0.5)*40, ownerId:role, range:p.bombRange, timer:2.35, exploded:false}; this.bombs.push(bomb); p.maxBombs--; this.broadcast('bomb_planted',{bombId:bomb.id,c:gc,r:gr,type:'NORMAL',range:p.bombRange,ownerId:role}); recordMetric('bombPlacements'); return true; };
  room.tryDash = function(role) { const p=this.players[role]; if (!p||!p.alive) return; p.dashing=true; p.dashEnd=Date.now()+150; p.dashDir={...p.dir}; p.invuln=true; setTimeout(()=>{p.dashing=false;p.invuln=false;},150); this.broadcast('player_dash',{playerId:role,dir:p.dir}); recordMetric('dashUses'); };
  room.tryDetonateC4 = function(role) { const p=this.players[role]; if (!p) return; const c4s=this.bombs.filter(b=>b.ownerId===role&&b.type==='C4'&&!b.exploded); c4s.forEach(b=>{b.timer=0.01;}); if (c4s.length) this.broadcast('c4_detonated',{playerId:role}); };
  room.tryUseTactical = function(role) { const p=this.players[role]; if (!p||p.tacticalAmmo[p.tacticalType]<=0) return; const gc=Math.floor(p.x/40),gr=Math.floor(p.y/40); if (this.grid[gr][gc]!==0 && this.grid[gr][gc]!==4) return; if (this.bombs.some(b=>!b.exploded&&b.c===gc&&b.r===gr)) return; const bomb = {id:'B_'+(++this.bombSeq), type:p.tacticalType, c:gc, r:gr, x:(gc+0.5)*40, y:(gr+0.5)*40, ownerId:role, range:p.bombRange, timer:0, exploded:false}; if (p.tacticalType==='SHOCK') bomb.timer=1.35; else if (p.tacticalType==='CRYO') bomb.timer=1.15; else if (p.tacticalType==='C4') bomb.timer=30; this.bombs.push(bomb); p.tacticalAmmo[p.tacticalType]--; this.broadcast('bomb_planted',{bombId:bomb.id,c:gc,r:gr,type:p.tacticalType,range:p.bombRange,ownerId:role}); recordMetric('tacticalUses',p.tacticalType); };
  room.cycleTactical = function(role) { const p=this.players[role]; if (!p) return; const order=['SHOCK','CRYO','C4']; const idx=order.indexOf(p.tacticalType); p.tacticalType=order[(idx+1)%3]; this.broadcast('tactical_cycled',{playerId:role,type:p.tacticalType}); };

  room.serializeRoomState = function() {
    const players = []; for (const role in this.players) { const p=this.players[role]; players.push({id:p.id, x:Math.round(p.x*10)/10, y:Math.round(p.y*10)/10, dir:p.dir, hp:p.hp, alive:p.alive, hidden:p.hidden, maxBombs:p.maxBombs, bombRange:p.bombRange, tacticalType:p.tacticalType, tacticalAmmo:p.tacticalAmmo[p.tacticalType]}); }
    const bombs = this.bombs.filter(b=>!b.exploded).map(b=>({id:b.id,c:b.c,r:b.r,type:b.type,timer:Math.round(b.timer*10)/10,ownerId:b.ownerId}));
    const powerups = this.powerups.map(pu=>({id:pu.id,c:Math.floor(pu.x/40),r:Math.floor(pu.y/40),kind:pu.kind}));
    return { players, bombs, powerups, timeLeft:Math.round(this.matchTimeLeft) };
  };

  room.broadcast = function(event, data) { for (const role in this.sockets) for (const ws of this.sockets[role]) try { ws.emit(event, data); } catch (e) {} };
  room.broadcastVolatile = function(event, data) { for (const role in this.sockets) for (const ws of this.sockets[role]) try { ws.volatile.emit(event, data); } catch (e) {} };

  return room;
}

// ========== SOCKET ROOMS ==========
const socketRooms = new Map();

// ========== HTTP SERVER ==========
const httpServer = http.createServer((req,res) => {
  let url;
  try { url = new URL(req.url, `http://${req.headers.host||'localhost'}`); } catch (err) { return sendText(res,400,'Bad request'); }
  if (url.pathname.startsWith('/api/')) { handleApi(req,res,url).catch(err=>{ const status=err.message==='body-too-large'?413:err.message==='invalid-json'?400:500; sendJson(res,status,{ok:false,error:err.message||'server-error'}); }); return; }
  if (req.method!=='GET' && req.method!=='HEAD') return sendText(res,405,'Method not allowed');
  serveStatic(req,res,url);
});

// Socket.IO
const io = new Server(httpServer, { cors:{origin:'*',methods:['GET','POST']}, pingInterval:5000, pingTimeout:10000, transports:['websocket','polling'] });

io.on('connection', (socket) => {
  let currentRoom = null, currentRole = null;
  socket.on('join_room', ({code,token,role,name,avatar,playerId}) => {
    const roomCode = String(code||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,4);
    let room = socketRooms.get(roomCode);
    if (!room) { socket.emit('error',{message:'Sala não encontrada. Crie a sala primeiro via menu.'}); return; }
    const actualRole = peerRole(room, token);
    if (!actualRole) { socket.emit('error',{message:'Token inválido'}); return; }
    currentRoom = room; currentRole = actualRole;
    socket.join(roomCode);
    room.sockets[actualRole].add(socket);
    if (!room.players[actualRole]) room.initPlayerState(actualRole);
    socket.emit('room_state', room.serializeRoomState());
    socket.emit('joined', {role:actualRole, players:room.serializePlayersForStart(), timeLeft:room.matchTimeLeft});
    if (room.matchStarted) socket.emit('match_start', {code:room.code, mode:room.mode, capacity:room.capacity, staticGrid:room.staticGridB64, players:room.serializePlayersForStart(), timeLeft:room.matchTimeLeft});
    socket.to(roomCode).emit('player_joined', {role:actualRole, name:room.peers[actualRole]?.name});
  });
  socket.on('player_input', (input) => { if (!currentRoom||!currentRole) return; if (input.dir) { const len=Math.hypot(input.dir.x,input.dir.y); if (len>1) { input.dir.x/=len; input.dir.y/=len; } } currentRoom.handleInput(currentRole, input); });
  socket.on('ping_check', (data) => { socket.emit('pong_check', {timestamp:data?.timestamp||Date.now()}); });
  socket.on('start_match', () => { if (!currentRoom||currentRole!=='host') return; currentRoom.startMatch(); });
  socket.on('leave_room', () => { if (currentRoom&&currentRole) { currentRoom.sockets[currentRole].delete(socket); socket.leave(currentRoom.code); currentRoom.broadcast('player_left',{role:currentRole}); currentRoom=null; currentRole=null; } });
  socket.on('disconnect', () => { if (currentRoom&&currentRole) { currentRoom.sockets[currentRole].delete(socket); } });
});



// ========== HTTP HANDLERS ==========
const MIME = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.json':'application/json; charset=utf-8', '.webmanifest':'application/manifest+json; charset=utf-8', '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.svg':'image/svg+xml', '.ico':'image/x-icon' };
const BLOCKED_DIRS = new Set(['node_modules','data','api','_backup-v6','neon-rivals','.git','.screenshots','.vercel']);
const BLOCKED_FILES = new Set(['server.js','package.json','package-lock.json','vercel.json','dockerfile','procfile','render.yaml','readme-servidor.md','deploy.md']);
function isBlockedStatic(segments) { if (!segments.length) return false; if (segments.some(s=>BLOCKED_DIRS.has(s.toLowerCase())||s.startsWith('.'))) return true; return BLOCKED_FILES.has(segments[segments.length-1].toLowerCase()); }
function pickEncoding(req) { const ae=String(req.headers['accept-encoding']||''); if (/\bbr\b/.test(ae)) return 'br'; if (/\bgzip\b/.test(ae)) return 'gzip'; return ''; }
async function compressBuffer(buf, encoding) { return new Promise(resolve => { const done=(err,out)=>resolve(err?null:out); if (encoding==='br') zlib.brotliCompress(buf,{params:{[zlib.constants.BROTLI_PARAM_QUALITY]:6}},done); else zlib.gzip(buf,{level:6},done); }); }

async function handleApi(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean);
  const ip = clientIp(req);

  if (parts[1]==='health' && req.method==='GET') { return sendJson(res,200,{ok:true,server:'blast-royale',rooms:rooms.size,uptime:Date.now()-metrics.startedAt}); }
  if (parts[1]==='metrics' && req.method==='GET') { return sendJson(res,200,{ok:true,data:getMetricsSnapshot()}); }
  if (parts[1]==='queue' && parts[2]==='status' && req.method==='GET') { queuePrune(); return sendJson(res,200,{ok:true,waiting:queueWaiting(),queued:queueWaiting(),estimatedWaitSec:queueWaiting()>0?Math.round(queueWaiting()*15):0}); }

  if (parts[1]==='rooms') {
    if (parts.length===2 && req.method==='POST') {
      if (!rateLimit('rooms:'+ip,12,60000)) return sendJson(res,429,{ok:false,error:'rate-limited'});
      const body = await readBody(req);
      const mode = body.mode==='2v2'||body.mode==='3v3'?body.mode:'1v1';
      const room = createGameRoom(roomCode(), mode, sanitizeName(body.name,'Host'), sanitizeAvatar(body.avatar));
      rooms.set(room.code, room);
      return sendJson(res,201,{ok:true,code:room.code,mode:room.mode,capacity:room.capacity,role:'host',index:0,team:1,token:room.peers.host.token,peers:peersInfo(room)});
    }
    if (parts.length===4 && parts[3]==='join' && req.method==='POST') {
      const room = rooms.get(String(parts[2]||'').toUpperCase());
      if (!room||room.closed) return sendJson(res,404,{ok:false,error:'room-not-found'});
      if (!firstFreeRole(room)) return sendJson(res,409,{ok:false,error:'room-full'});
      const body = await readBody(req);
      const freeRole = firstFreeRole(room);
      if (!freeRole) return sendJson(res,409,{ok:false,error:'room-full'});
      const index = indexByRole(freeRole);
      room.peers[freeRole] = { token:crypto.randomBytes(16).toString('hex'), name:sanitizeName(body.name,freeRole==='guest'?'Guest':'Player'), avatar:sanitizeAvatar(body.avatar), since:Date.now() };
      room.updated = Date.now();
      return sendJson(res,200,{ok:true,code:room.code,mode:room.mode,capacity:room.capacity,role:freeRole,index,team:teamForIndex(index,room.capacity),token:room.peers[freeRole].token,peers:peersInfo(room)});
    }
    if (parts.length===4 && parts[3]==='leave' && req.method==='POST') {
      const room = rooms.get(String(parts[2]||'').toUpperCase());
      if (!room) return sendJson(res,200,{ok:true});
      const body = await readBody(req);
      const role = peerRole(room,body.token);
      if (!role) return sendJson(res,403,{ok:false,error:'invalid-token'});
      room.peers[role]=null; room.updated=Date.now();
      return sendJson(res,200,{ok:true,other:role==='host'?'guest':'host'});
    }
    if (parts.length===4 && parts[3]==='state' && req.method==='GET') {
      const room = rooms.get(String(parts[2]||'').toUpperCase());
      if (!room||room.closed) return sendJson(res,404,{ok:false,error:'room-not-found'});
      const token = url.searchParams.get('token')||'';
      const role = peerRole(room,token);
      if (!role) return sendJson(res,403,{ok:false,error:'invalid-token'});
      return sendJson(res,200,{ok:true,code:room.code,mode:room.mode,capacity:room.capacity,seq:room.seq,role,peers:peersInfo(room),hostMigrated:!!room.hostMigrated});
    }
    if (parts.length===3 && req.method==='GET') {
      const room = rooms.get(String(parts[2]||'').toUpperCase());
      if (!room||room.closed) return sendJson(res,404,{ok:true,exists:false});
      return sendJson(res,200,{ok:true,exists:true,peers:peersInfo(room)});
    }
  }

  if (parts[1]==='queue' && parts[2]==='join' && req.method==='POST') {
    if (!rateLimit('queue:'+ip,6,60000)) return sendJson(res,429,{ok:false,error:'rate-limited'});
    const body = await readBody(req);
    const ticket = { id:crypto.randomBytes(12).toString('hex'), name:sanitizeName(body.name,'Player'), avatar:sanitizeAvatar(body.avatar), mode:body.mode||'1v1', since:Date.now(), lastSeen:Date.now(), matched:null, matchedAt:0, waiters:new Set() };
    queue.set(ticket.id, ticket);
    recordMetric('queueJoins');
    matchmake(ticket);
    return sendJson(res,200,{ok:true,ticket:ticket.id,...queuePayload(ticket)});
  }
  if (parts[1]==='queue' && parts[2]==='poll' && req.method==='POST') {
    const body = await readBody(req);
    const entry = queue.get(String(body.ticket||''));
    if (!entry) return sendJson(res,410,{ok:false,error:'ticket-expired'});
    entry.lastSeen = Date.now();
    if (entry.matched) return sendJson(res,200,queuePayload(entry));
    const waiter = { res, done:false, timer:null };
    entry.waiters.add(waiter);
    waiter.timer = setTimeout(()=>{ entry.waiters.delete(waiter); if (!waiter.done) { waiter.done=true; clearTimeout(waiter.timer); try { sendJson(waiter.res,200,queuePayload(entry)); } catch (err) {} } }, POLL_TIMEOUT_MS);
    req.on('close', () => { waiter.done=true; clearTimeout(waiter.timer); entry.waiters.delete(waiter); });
    return;
  }
  if (parts[1]==='queue' && parts[2]==='leave' && req.method==='POST') {
    const body = await readBody(req);
    const entry = queue.get(String(body.ticket||''));
    if (entry) { if (entry.matched) { const room = rooms.get(entry.matched.code); const role = peerRole(room,entry.matched.token); if (room&&!room.closed&&role) { room.peers[role]=null; room.updated=Date.now(); } } entry.waiters.forEach(waiter=>{ if (waiter.done) return; waiter.done=true; clearTimeout(waiter.timer); try { sendJson(waiter.res,200,{ok:true,state:'left'}); } catch (err) {} }); queue.delete(entry.id); }
    return sendJson(res,200,{ok:true});
  }
  return sendJson(res,404,{ok:false,error:'not-found'});
}

function queuePrune() { const now=Date.now(); queue.forEach((e,id)=>{ if (e.matched) { if (now-e.matchedAt>60000) queue.delete(id); } else if (now-e.lastSeen>12000) queue.delete(id); }); }
function queueWaiting() { let n=0; queue.forEach(e=>{if (!e.matched) n++;}); return n; }
function queuePayload(entry) { if (entry.matched) return {ok:true,state:'matched',room:entry.matched}; return {ok:true,state:'waiting',waited:Math.round((Date.now()-entry.since)/1000),queued:queueWaiting()}; }
function matchmake(ticket) { const now=Date.now(); const other=Array.from(queue.values()).find(e=>e!==ticket&&!e.matched&&now-e.lastSeen<12000&&e.name!==ticket.name); if (!other) return false; const room=createGameRoom(roomCode(),'1v1',other.name); room.peers.guest={token:crypto.randomBytes(16).toString('hex'),name:ticket.name,since:now}; ticket.matched={code:room.code,role:'guest',token:room.peers.guest.token,peers:peersInfo(room)}; other.matched={code:room.code,role:'host',token:room.peers.host.token,peers:peersInfo(room)}; ticket.matchedAt=other.matchedAt=now; queueFlush(other); queueFlush(ticket); recordMetric('queueMatches'); recordMetric('matchesByMode',room.mode); recordMetric('matchesStarted'); return true; }
function queueFlush(entry) { if (!entry||!entry.waiters) return; const list=Array.from(entry.waiters); entry.waiters.clear(); list.forEach(w=>{ if (w.done) return; w.done=true; clearTimeout(w.timer); try { sendJson(w.res,200,queuePayload(entry)); } catch (err) {} }); }

// ========== ESTÁTICOS ==========
function serveStatic(req,res,url) {
  let pathname;
  try { pathname=decodeURIComponent(url.pathname); } catch(err) { return sendText(res,400,'Bad request'); }
  if (pathname==='/'||pathname==='') pathname='/index.html';
  const relSegments = pathname.replace(/\\/g,'/').split('/').filter(Boolean);
  if (isBlockedStatic(relSegments)) return sendText(res,404,'Not found');
  const target = path.resolve(ROOT,'.'+pathname);
  if (target!==ROOT && !target.startsWith(ROOT+path.sep)) return sendText(res,403,'Forbidden');
  fs.stat(target, (err,stat) => {
    if (err||!stat.isFile()) return sendText(res,404,'Not found');
    const ext=path.extname(target).toLowerCase();
    const type=MIME[ext]||'application/octet-stream';
    const noCache=/\.(html|js|css|webmanifest)$/i.test(target) || path.basename(target)==='sw.js';
    const cacheControl=noCache?'no-cache':'public, max-age=86400';
    const etag=`W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
    const headers={'Content-Type':type,'Cache-Control':cacheControl,'ETag':etag,'Last-Modified':stat.mtime.toUTCString(),'Vary':'Accept-Encoding',...SECURITY_HEADERS};
    const inm=String(req.headers['if-none-match']||''); const ims=Date.parse(String(req.headers['if-modified-since']||''));
    if ((inm&&inm===etag)||(!inm&&Number.isFinite(ims)&&Math.floor(stat.mtimeMs/1000)<=Math.floor(ims/1000))) { res.writeHead(304,headers); return res.end(); }
    const encoding=pickEncoding(req);
    const writeBody=(body,extra)=>{ res.writeHead(200,{...headers,...extra,'Content-Length':body.length}); if (req.method==='HEAD') return res.end(); res.end(body); };
    if (path.basename(target)==='index.html') { return fs.readFile(target,'utf8',async (readErr,html)=>{ if (readErr) return sendText(res,500,'Read error'); const flag='<script>window.__BLAST_SERVER__=true;</script>'; const out=html.includes('</head>')?html.replace('</head>',flag+'</head>'):flag+html; const raw=Buffer.from(out); if (!encoding) return writeBody(raw); const compressed=await compressBuffer(raw,encoding); if (!compressed) return writeBody(raw); writeBody(compressed,{'Content-Encoding':encoding}); }); }
    if (!encoding) { res.writeHead(200,{...headers,'Content-Length':stat.size}); if (req.method==='HEAD') return res.end(); return fs.createReadStream(target).pipe(res); }
    const key=`${target}:${stat.mtimeMs}:${stat.size}:${encoding}`; const cached=compressedCache.get(key);
    if (cached) return writeBody(cached,{'Content-Encoding':encoding});
    fs.readFile(target, async (readErr,raw)=>{ if (readErr) return sendText(res,500,'Read error'); const compressed=await compressBuffer(raw,encoding); if (!compressed) return writeBody(raw); if (compressedCache.size>40) compressedCache.clear(); compressedCache.set(key,compressed); writeBody(compressed,{'Content-Encoding':encoding}); });
  });
}

function sendJson(res,status,body) { const data=JSON.stringify(body); res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Content-Length':Buffer.byteLength(data),'Cache-Control':'no-store','Access-Control-Allow-Origin':'*',...SECURITY_HEADERS}); res.end(data); }
function sendText(res,status,text) { res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store',...SECURITY_HEADERS}); res.end(text); }
async function readBody(req) { return new Promise((resolve,reject)=>{ let size=0; const chunks=[]; req.on('data',chunk=>{ size+=chunk.length; if (size>MAX_BODY) { reject(new Error('body-too-large')); req.destroy(); return; } chunks.push(chunk); }); req.on('end',()=>{ if (!chunks.length) return resolve({}); try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (err) { reject(new Error('invalid-json')); } }); req.on('error',reject); }); }

// ========== INICIALIZAÇÃO ==========
httpServer.listen(PORT, HOST, () => {
  console.log('\n  Blast Royale server (Socket.IO authoritative)');
  console.log('  ➜  http://'+(HOST==='0.0.0.0'?'localhost':HOST)+':'+PORT);
  console.log('  ➜  Socket.IO em /socket.io/ | Tick: '+TICK_RATE+'Hz');
  console.log('  ➜  Health: /api/health');
});

process.on('SIGINT', () => { socketRooms.forEach(r=>{ if (r.tickInterval) clearInterval(r.tickInterval); }); process.exit(0); });
process.on('SIGTERM', () => { socketRooms.forEach(r=>{ if (r.tickInterval) clearInterval(r.tickInterval); }); process.exit(0); });