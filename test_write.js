class GameRoom {
  explodeBomb(bomb, index) {
    bomb.exploded = true;
    this.bombs.splice(index, 1);
    const owner = this.players[bomb.ownerId];
    if (owner) owner.maxBombs = Math.max(1, owner.maxBombs);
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

console.log('OK');