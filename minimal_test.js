class Test {
  method1() {
    console.log('method1');
  }

  applyPowerup(p, kind) {
    if (kind === 'BOMB') p.maxBombs = Math.min(6, p.maxBombs + 1);
    else if (kind === 'RANGE') p.bombRange = Math.min(7, p.bombRange + 1);
    else if (kind === 'SPEED') p.speedLevel = Math.min(5, p.speedLevel + 1);
    else if (kind === 'KICK') p.canKick = true;
    else if (kind === 'SHIELD') p.shield = true;
  }

  method2() {
    console.log('method2');
  }
}

console.log('OK');
const t = new Test();
t.applyPowerup({maxBombs: 3, bombRange: 2, speedLevel: 1, canKick: false, shield: false}, 'BOMB');
console.log('Result:', t);