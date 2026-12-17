// Teste das regras puras de pontuação do ranking
const assert = require('assert');

function calculateRankedDelta(placement, humanCount = 1) {
  if (placement === 1) return humanCount > 1 ? 4 : 3;
  if (placement === 2 || placement === 3) return 0;
  if (placement >= 4 && placement <= 8) return -1;
  return -2;
}

function applyPoints(antes, delta) {
  return Math.max(0, antes + delta);
}

// 1. antes = 4, placement = 10 -> depois = 2 (delta = -2)
{
  const antes = 4;
  const delta = calculateRankedDelta(10, 1);
  const depois = applyPoints(antes, delta);
  assert.strictEqual(delta, -2, 'placement 10 deve ser delta -2');
  assert.strictEqual(depois, 2, '4 + (-2) deve ser 2');
}

// 2. antes = 4, placement = 2 -> depois = 4 (delta = 0)
{
  const antes = 4;
  const delta = calculateRankedDelta(2, 1);
  const depois = applyPoints(antes, delta);
  assert.strictEqual(delta, 0, 'placement 2 deve ser delta 0');
  assert.strictEqual(depois, 4, '4 + 0 deve ser 4');
}

// 3. antes = 1, placement = 9 -> depois = 0 (delta = -2, piso 0)
{
  const antes = 1;
  const delta = calculateRankedDelta(9, 1);
  const depois = applyPoints(antes, delta);
  assert.strictEqual(delta, -2, 'placement 9 deve ser delta -2');
  assert.strictEqual(depois, 0, '1 + (-2) com piso 0 deve ser 0');
}

// 4. antes = 0, placement = 1 (solo vs bots) -> depois = 3 (delta = +3)
{
  const antes = 0;
  const delta = calculateRankedDelta(1, 1);
  const depois = applyPoints(antes, delta);
  assert.strictEqual(delta, 3, 'placement 1 solo vs bots deve ser delta +3');
  assert.strictEqual(depois, 3, '0 + 3 deve ser 3');
}

// 5. antes = 0, placement = 1 (2+ humanos) -> depois = 4 (delta = +4)
{
  const antes = 0;
  const delta = calculateRankedDelta(1, 2);
  const depois = applyPoints(antes, delta);
  assert.strictEqual(delta, 4, 'placement 1 com 2 humanos deve ser delta +4');
  assert.strictEqual(depois, 4, '0 + 4 deve ser 4');
}

// 6. Anti-duplicidade: segunda chamada para o mesmo uid na mesma sala
{
  const scoredUids = new Set();
  const uid = 'user123';
  let applyCount = 0;
  function processMatchScore(playerUid) {
    if (scoredUids.has(playerUid)) return null;
    scoredUids.add(playerUid);
    applyCount++;
    return { uid: playerUid, delta: -1 };
  }
  const first = processMatchScore(uid);
  const second = processMatchScore(uid);
  assert.ok(first !== null, 'primeira chamada deve pontuar');
  assert.strictEqual(second, null, 'segunda chamada deve ser ignorada');
  assert.strictEqual(applyCount, 1, 'deve ter pontuado apenas 1 vez');
}

// 7. Quit já eliminado -> ignorada (delta = 0)
{
  function processQuit(fighter, roomState, scoredUids, uid) {
    if (roomState !== 'playing') return { delta: 0, reason: 'notPlaying' };
    if (scoredUids.has(uid)) return { delta: 0, reason: 'alreadyScored' };
    if (!fighter || !fighter.alive || fighter.eliminated || fighter.downed) {
      return { delta: 0, reason: 'alreadyEliminated' };
    }
    scoredUids.add(uid);
    return { delta: -2, reason: 'quit' };
  }
  const scoredUids = new Set();
  const deadFighter = { alive: false, eliminated: true, downed: false };
  const res = processQuit(deadFighter, 'playing', scoredUids, 'user999');
  assert.strictEqual(res.delta, 0, 'quit de jogador eliminado deve ser delta 0');
  assert.strictEqual(res.reason, 'alreadyEliminated');
  assert.strictEqual(scoredUids.has('user999'), false, 'uid nao deve ser marcado');
}

console.log('TODOS OS 7 TESTES DE REGRAS PURAS PASSARAM COM SUCESSO!');
