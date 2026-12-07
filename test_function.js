const code = `class GameRoom {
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
        if (c < 0 || c >= 35 || r < 0 || r >= 35) break;
        const t = this.grid[r][c];
        if (t === 2) break;
        if (t === 3 || t === 5) {
          this.grid[r][c] = 0;
          if (Math.random() < 0.3) {
            const kinds = ['BOMB','RANGE','SPEED','KICK','SHIELD'];
            this.powerups.push({ id: 'PU_' + (++this.powerupSeq), x: (c+0.5)*40, y: (r+0.5)*40, kind: kinds[Math.floor(Math.random()*kinds.length)] });
          }
          cells.push({ c, r }); break;
        }
        cells.push({ c, r });
      }
    }
    const blastTiles = new Set(cells.map(cc => cc.c + ',' + cc.r));
    for (const role in this.players) {
      const p = this.players[role];
      if (!p.alive || p.invuln) continue;
      const pc = Math.floor(p.x / 40), pr = Math.floor(p.y / 40);
      if (blastTiles.has(pc + ',' + pr)) this.damagePlayer(p, 1, bomb.ownerId);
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
}

console.log('OK');`;

try {
  new Function(code)();
  console.log('Parsed successfully!');
} catch (e) {
  console.log('Error:', e.message);
}